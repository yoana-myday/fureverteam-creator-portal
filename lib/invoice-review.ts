import "server-only";
import { dbSql as sql } from "@/lib/db-client";
import { ensureSubmissionTable, getSubmissionById } from "@/lib/submission-store";
import type { StaffIdentity } from "@/lib/admin-auth";

export type Decision = "approved" | "declined" | "paid";
export type ReviewReceipt = {
  invoice_id: string;
  phase: string;
  reviewer_id: string;
  decision: Decision;
  started_at: string;
  completed_at: string | null;
  state: "processing" | "completed";
};

export async function claimDecision(id: string, decision: Decision, staff: StaffIdentity) {
  // A serverless process-local lock cannot protect financial operations.
  if (![process.env.storage_POSTGRES_URL, process.env.storage_DATABASE_URL,
    process.env.POSTGRES_URL, process.env.POSTGRES_URL_NON_POOLING,
    process.env.DATABASE_URL].some(Boolean)) {
    throw new Error("Durable invoice storage is required for reviews.");
  }
  await ensureSubmissionTable();
  const phase = decision === "paid" ? "payment" : "review";
  const expectedStatus = decision === "paid" ? "approved" : "pending";
  const result = await sql`
    INSERT INTO invoice_review_receipts (invoice_id, phase, reviewer_id, decision)
    SELECT id, ${phase}, ${staff.id}, ${decision} FROM creator_submissions
    WHERE id = ${id} AND invoice_status = ${expectedStatus}
    ON CONFLICT (invoice_id, phase) DO NOTHING
    RETURNING invoice_id
  `;
  return result.rowCount === 1;
}

export async function completeDecision(
  id: string, decision: Decision, staff: StaffIdentity, recordId?: string,
) {
  const phase = decision === "paid" ? "payment" : "review";
  // Status + audit completion commit in ONE database statement/transaction.
  const result = await sql`
    WITH receipt AS (
      UPDATE invoice_review_receipts SET state = 'completed', completed_at = NOW()
      WHERE invoice_id = ${id} AND phase = ${phase} AND state = 'processing'
        AND reviewer_id = ${staff.id} AND decision = ${decision}
      RETURNING invoice_id
    )
    UPDATE creator_submissions SET invoice_status = ${decision},
      approved_at = CASE WHEN ${decision}::text = 'approved' THEN NOW() ELSE approved_at END,
      declined_at = CASE WHEN ${decision}::text = 'declined' THEN NOW() ELSE declined_at END,
      paid_at = CASE WHEN ${decision}::text = 'paid' THEN NOW() ELSE paid_at END,
      feishu_record_id = COALESCE(${recordId ?? null}, feishu_record_id),
      feishu_synced_at = CASE WHEN ${recordId ?? null}::text IS NOT NULL THEN NOW() ELSE feishu_synced_at END,
      videos_json = (SELECT COALESCE(jsonb_agg(v || jsonb_build_object('approved', ${decision !== "declined"}::boolean)), '[]'::jsonb)
        FROM jsonb_array_elements(videos_json) v)
    WHERE id IN (SELECT invoice_id FROM receipt)
    RETURNING id
  `;
  if (result.rowCount !== 1) throw new Error("Decision receipt could not be completed.");
  return getSubmissionById(id);
}

export async function listReviewReceipts(): Promise<ReviewReceipt[]> {
  await ensureSubmissionTable();
  const result = await sql<ReviewReceipt>`
    SELECT invoice_id, phase, reviewer_id, decision, started_at, completed_at, state
    FROM invoice_review_receipts ORDER BY started_at DESC
  `;
  return result.rows;
}

export async function executeDecision(
  claim: () => Promise<boolean>, sync: () => Promise<string | undefined>,
  complete: (recordId?: string) => Promise<unknown>,
) {
  if (!await claim()) return false;
  // Never release/retry a claim after a network timeout: Feishu may have accepted it.
  const recordId = await sync();
  await complete(recordId);
  return true;
}
