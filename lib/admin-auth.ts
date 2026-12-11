import "server-only";

import { timingSafeEqual } from "node:crypto";

export function isAdminCodeValid(candidate: string | null): boolean {
  const expected = process.env.ADMIN_CODE;
  if (!candidate || !expected) {
    return false;
  }

  const candidateBuffer = Buffer.from(candidate);
  const expectedBuffer = Buffer.from(expected);
  if (candidateBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(candidateBuffer, expectedBuffer);
}

export type StaffIdentity = { id: "finance" | "free"; role: "finance" | "reviewer" };

export function authenticateStaff(request: Request): StaffIdentity | null {
  const identity = request.headers.get("x-staff-id") || "finance";
  const candidate = request.headers.get("x-admin-code");
  if (identity === "finance") {
    return isAdminCodeValid(candidate) ? { id: "finance", role: "finance" } : null;
  }
  const expected = process.env.FREE_REVIEW_CODE;
  if (identity !== "free" || process.env.FREE_REVIEW_ENABLED !== "true" || !expected ||
      expected.length < 32 || !candidate || expected === process.env.ADMIN_CODE) return null;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b)
    ? { id: "free", role: "reviewer" } : null;
}

export function canSetInvoiceStatus(staff: StaffIdentity, status: string): boolean {
  return status === "approved" || status === "declined" ||
    (status === "paid" && staff.role === "finance");
}
