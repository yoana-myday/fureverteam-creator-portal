import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const state = vi.hoisted(() => ({ db: null as unknown as PGlite }));
vi.mock("@/lib/db-client", () => ({ dbSql: async (strings: TemplateStringsArray, ...values: unknown[]) => {
  const query = strings.reduce((text, part, i) => text + (i ? `$${i}` : "") + part, "");
  const result = await state.db.query(query, values);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} }));
vi.mock("@/lib/submission-store", () => ({
  ensureSubmissionTable: async () => {},
  getSubmissionById: async (id: string) => ({ id }),
}));
vi.mock("@/lib/feishu-sync", () => ({ upsertApprovedInvoiceToFeishu: vi.fn() }));

import { authenticateStaff, canSetInvoiceStatus } from "@/lib/admin-auth";
import { claimDecision, completeDecision, executeDecision, listReviewReceipts } from "@/lib/invoice-review";
import { PATCH } from "@/app/api/admin/submissions/[id]/route";
import { upsertApprovedInvoiceToFeishu } from "@/lib/feishu-sync";

const free = { id: "free", role: "reviewer" } as const;
const finance = { id: "finance", role: "finance" } as const;
const secret = "test-only-free-secret-01234567890123456789";
const request = (identity: string, code: string, status = "approved") => new Request("https://portal.test/api/admin/submissions/invoice-1", {
  method: "PATCH", headers: { "x-staff-id": identity, "x-admin-code": code, "Content-Type": "application/json" },
  body: JSON.stringify({ status }),
});

beforeAll(async () => {
  state.db = new PGlite();
  await state.db.exec(`
    CREATE TABLE creator_submissions (id text PRIMARY KEY, invoice_status text,
      approved_at timestamptz, declined_at timestamptz, paid_at timestamptz,
      feishu_record_id text, feishu_synced_at timestamptz, videos_json jsonb);
    CREATE TABLE invoice_review_receipts (invoice_id text REFERENCES creator_submissions(id),
      phase text, reviewer_id text, decision text, started_at timestamptz DEFAULT NOW(),
      completed_at timestamptz, state text DEFAULT 'processing', PRIMARY KEY(invoice_id, phase));
  `);
});
beforeEach(async () => {
  vi.stubEnv("POSTGRES_URL", "postgres://test-only");
  vi.stubEnv("ADMIN_CODE", "test-finance-code");
  vi.stubEnv("FREE_REVIEW_CODE", secret);
  vi.stubEnv("FREE_REVIEW_ENABLED", "true");
  await state.db.exec(`DELETE FROM invoice_review_receipts; DELETE FROM creator_submissions;
    INSERT INTO creator_submissions VALUES ('invoice-1', 'pending', NULL, NULL, NULL, NULL, NULL, '[{"approved": false}]');`);
});
afterAll(async () => { vi.unstubAllEnvs(); await state.db.close(); });

describe("staff authority", () => {
  it("binds credentials to identity and rejects spoofed finance", () => {
    expect(authenticateStaff(request("free", secret))).toEqual(free);
    expect(authenticateStaff(request("finance", secret))).toBeNull();
    expect(authenticateStaff(request("free", "test-finance-code"))).toBeNull();
    expect(authenticateStaff(request("someone", secret))).toBeNull();
    expect(authenticateStaff(request("finance", "test-finance-code"))).toEqual(finance);
  });
  it("revokes and rotates Free on the next request", () => {
    vi.stubEnv("FREE_REVIEW_ENABLED", "false");
    expect(authenticateStaff(request("free", secret))).toBeNull();
    vi.stubEnv("FREE_REVIEW_ENABLED", "true");
    vi.stubEnv("FREE_REVIEW_CODE", secret + "rotated");
    expect(authenticateStaff(request("free", secret))).toBeNull();
    expect(authenticateStaff(request("free", secret + "rotated"))).toEqual(free);
  });
  it("fails closed if unconfigured or credentials are shared", () => {
    vi.stubEnv("FREE_REVIEW_CODE", "");
    expect(authenticateStaff(request("free", secret))).toBeNull();
    vi.stubEnv("FREE_REVIEW_CODE", secret);
    vi.stubEnv("ADMIN_CODE", secret);
    expect(authenticateStaff(request("free", secret))).toBeNull();
  });
  it("allows review but reserves payment for finance", async () => {
    expect(canSetInvoiceStatus(free, "approved")).toBe(true);
    expect(canSetInvoiceStatus(free, "declined")).toBe(true);
    expect(canSetInvoiceStatus(free, "paid")).toBe(false);
    expect((await PATCH(request("free", secret, "paid"), { params: Promise.resolve({ id: "invoice-1" }) })).status).toBe(403);
    expect((await PATCH(request("free", "wrong"), { params: Promise.resolve({ id: "invoice-1" }) })).status).toBe(401);
  });
});

describe("durable decisions using PostgreSQL SQL", () => {
  it("the real route accepts one approval and returns 409 on replay", async () => {
    vi.mocked(upsertApprovedInvoiceToFeishu).mockResolvedValue({ recordId: "feishu-1", action: "created" });
    const context = { params: Promise.resolve({ id: "invoice-1" }) };
    expect((await PATCH(request("free", secret), context)).status).toBe(200);
    expect((await PATCH(request("free", secret), context)).status).toBe(409);
    expect((await PATCH(request("finance", "test-finance-code", "declined"), context)).status).toBe(409);
  });
  it("rolls back audit completion if the status update fails", async () => {
    expect(await claimDecision("invoice-1", "approved", free)).toBe(true);
    await state.db.exec("ALTER TABLE creator_submissions ADD CONSTRAINT fail_test CHECK (invoice_status = 'pending')");
    await expect(completeDecision("invoice-1", "approved", free)).rejects.toThrow();
    expect((await listReviewReceipts())[0].state).toBe("processing");
    await state.db.exec("ALTER TABLE creator_submissions DROP CONSTRAINT fail_test");
  });
  it("20 concurrent decisions produce one success and one external sync", async () => {
    const sync = vi.fn(async () => "feishu-1");
    const results = await Promise.all(Array.from({ length: 20 }, () => executeDecision(
      () => claimDecision("invoice-1", "approved", free), sync,
      (recordId) => completeDecision("invoice-1", "approved", free, recordId),
    )));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(sync).toHaveBeenCalledTimes(1);
    const receipts = await listReviewReceipts();
    expect(receipts).toHaveLength(1);
    expect(receipts[0]).toMatchObject({ invoice_id: "invoice-1", reviewer_id: "free", decision: "approved", state: "completed" });
    expect(receipts[0].completed_at).toBeTruthy();
    const rows = await state.db.query<{ invoice_status: string; feishu_record_id: string }>("SELECT * FROM creator_submissions");
    expect(rows.rows[0]).toMatchObject({ invoice_status: "approved", feishu_record_id: "feishu-1" });
    expect(await claimDecision("invoice-1", "declined", finance)).toBe(false);
    expect(await claimDecision("invoice-1", "paid", finance)).toBe(true);
    await completeDecision("invoice-1", "paid", finance);
    expect(await claimDecision("invoice-1", "paid", finance)).toBe(false);
    expect(await listReviewReceipts()).toHaveLength(2);
  });
  it("keeps an uncertain external result blocked across retries", async () => {
    const sync = vi.fn(async () => { throw new Error("timeout after provider acceptance"); });
    await expect(executeDecision(() => claimDecision("invoice-1", "approved", free), sync, vi.fn())).rejects.toThrow("timeout");
    expect(await claimDecision("invoice-1", "approved", free)).toBe(false);
    expect(await claimDecision("invoice-1", "declined", finance)).toBe(false);
    expect(await claimDecision("invoice-1", "paid", finance)).toBe(false);
    expect((await listReviewReceipts())[0].state).toBe("processing");
    expect(sync).toHaveBeenCalledTimes(1);
  });
  it("decline records the reviewer and cannot be repeated", async () => {
    expect(await claimDecision("invoice-1", "declined", free)).toBe(true);
    await completeDecision("invoice-1", "declined", free);
    expect(await claimDecision("invoice-1", "approved", finance)).toBe(false);
    expect((await listReviewReceipts())[0].decision).toBe("declined");
  });
});
