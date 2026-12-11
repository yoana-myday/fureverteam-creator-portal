import { NextResponse } from "next/server";
import { authenticateStaff } from "@/lib/admin-auth";
import { listReviewReceipts } from "@/lib/invoice-review";
import { getAllSubmissions } from "@/lib/submission-store";

export async function GET(request: Request) {
  const staff = authenticateStaff(request);
  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const submissions = await getAllSubmissions();
  const paidTotal = submissions
    .filter((item) => item.invoiceStatus === "paid")
    .reduce((sum, item) => sum + item.invoiceTotal, 0);
  const pendingPaymentTotal = submissions
    .filter((item) => item.invoiceStatus === "approved")
    .reduce((sum, item) => sum + item.invoiceTotal, 0);

  return NextResponse.json(
    {
      submissions,
      staff,
      reviews: await listReviewReceipts(),
      metrics: {
        paidTotal,
        pendingPaymentTotal,
      },
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
