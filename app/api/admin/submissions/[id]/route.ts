import { NextResponse } from "next/server";
import { authenticateStaff, canSetInvoiceStatus } from "@/lib/admin-auth";
import { upsertApprovedInvoiceToFeishu } from "@/lib/feishu-sync";
import { getSubmissionById } from "@/lib/submission-store";
import { claimDecision, completeDecision, executeDecision, type Decision } from "@/lib/invoice-review";

export const runtime = "nodejs";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = authenticateStaff(request);
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  if (!body || !["approved", "declined", "paid"].includes(body.status)) {
    return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  }
  if (!canSetInvoiceStatus(staff, body.status)) {
    return NextResponse.json({ error: "Finance permission is required to confirm payment." }, { status: 403 });
  }
  const decision = body.status as Decision;
  const { id } = await params;
  const submission = await getSubmissionById(id);
  if (!submission) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  try {
    const completed = await executeDecision(
      () => claimDecision(id, decision, staff),
      async () => decision === "approved"
        ? (await upsertApprovedInvoiceToFeishu(submission)).recordId : undefined,
      (recordId) => completeDecision(id, decision, staff, recordId),
    );
    if (!completed) return NextResponse.json({
      error: "This invoice has already been processed, is processing, or is not eligible for this action.",
    }, { status: 409 });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Invoice decision requires reconciliation", { invoiceId: id, reviewer: staff.id, error });
    return NextResponse.json({
      error: "Decision not confirmed. Finance must check the audit receipt and Feishu before retrying; automatic retries are blocked.",
    }, { status: 503 });
  }
}
