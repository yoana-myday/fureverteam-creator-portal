## Problem and behavior

The shared finance gate offered no independently revocable reviewer identity.
Approvals called Feishu before persisting status, so concurrent requests could
both create payment records. This adds a Free reviewer at the existing `/admin`
entry with server-side identity binding and finance-only payment confirmation.

Free credentials are provided only via Netlify server environment variables.
They are disabled by default and checked on every request. PostgreSQL claims a
unique invoice/phase before external sync; duplicate/concurrent calls return 409.
Audit records retain invoice ID, reviewer, decision, and database timestamps.
Completion updates audit and invoice status atomically. Uncertain Feishu outcomes
remain locked for operator reconciliation and are never automatically retried.

## Scope and rollout

- First commit preserves previously deployed but uncommitted form, PDF and Feishu
  changes from the user's current worktree. The second commit contains this role
  feature. The original worktree is untouched.
- Existing finance credentials and approved → paid workflow remain. A declined
  invoice can no longer return to pending under the same ID, enforcing one review
  per invoice; corrections require a new invoice.
- New audit table is additive, initialized through the existing DDL connection.
- This PR is not merged or deployed. Free is not yet granted access. See
  `INVOICE_REVIEW_ACCESS.md` for full URL and exact Netlify grant/revoke steps.
- No production database, Base, credentials, real reviews or payments were changed
  during verification. No historical reviewer attribution is fabricated.

## Verification

- `npm test`: 9 tests passed, including 20 concurrent approvals with one external
  sync, 401/403 route checks, replay 409, revocation/rotation, approve/decline
  exclusion, finance payment, failure rollback and uncertain-network lock.
- PostgreSQL SQL is exercised through isolated PGlite; Feishu is mocked. Live
  PostgreSQL role grants and Netlify login still require rollout verification.
- `npm run lint`, `npm run build`, `npx tsc --noEmit`, `git diff --check` passed.
- Existing dependency advisories remain outside this feature; newly introduced
  Vitest is 4.1.11 (patched against the advisories on the initially tested version).
