# Internal invoice review

## Entry and existing deployment

Full production entry: https://fureverteam-creator-portal.netlify.app/admin

Deploy this PR before enabling Free. The existing linked Netlify site is
`fureverteam-creator-portal` (site ID `a61a0570-2f75-4447-a98a-e0317ab0ad3d`).
It builds with `npm run build` and the Netlify Next.js runtime. Existing finance
access uses server-only `ADMIN_CODE`; PostgreSQL uses `lib/db-client.ts` and its
existing scoped `creator_portal_app` role. Existing local production changes are
preserved as a separate baseline commit because Git main lagged the deployed app.

## Grant Free access (Netlify platform operator)

1. Merge this PR and deploy the site through its existing Netlify workflow.
2. In Netlify, open **Projects → fureverteam-creator-portal → Project configuration →
   Environment variables**.
3. Add `FREE_REVIEW_CODE`: a newly generated, unique random secret of at least
   32 characters. Use a password manager; never reuse `ADMIN_CODE`. Store it only
   in Netlify server/Functions scope, Production context. Do not use a `NEXT_PUBLIC_`
   variable or place it in source code, PRs, build logs, URLs or client storage.
4. Add `FREE_REVIEW_ENABLED` with exact value `true`, in the same scope/context.
5. Redeploy Production so all running functions receive the new environment.
   Keep reviewer credentials disabled in deploy previews; use separate synthetic
   data and credentials for staging.
6. Share the secret with Free through the team's password manager. At the full
   entry URL above, Free selects **Free - Invoice Reviewer**, then enters their
   secret. No finance credential is required. Credentials live only in the open
   browser page's memory; Sign out clears them.

Free can view invoice/payment details, preview/download invoices, approve or
decline. Only Finance can mark payment successful. Both roles use the same
dashboard; every API call authenticates independently. A forged identity header
without the matching secret grants nothing.

## Revoke or rotate

1. Set `FREE_REVIEW_ENABLED=false` (or delete `FREE_REVIEW_CODE`) in Netlify.
2. Redeploy Production and wait for the production deploy to become live.
3. Verify Free's old credential receives HTTP 401 on the submissions endpoint.
   Open pages have no reusable server session: subsequent reads and actions are
   rejected, even if their old data remains visible in that browser.
4. Rotation: replace `FREE_REVIEW_CODE` with a fresh secret, redeploy, verify the
   old secret fails, and share the replacement through the password manager.

Revocation applies to subsequent requests on the new deployment, not an external
request that already passed authentication and is in flight. Do not promise
instant revocation before Netlify has activated the new function environment.
Finance credentials and historical audit records are independent of Free.

## Persistence, single execution, and finance

The existing database initialization adds `invoice_review_receipts` on first
authenticated access. It needs the existing DDL/admin connection; scoped runtime
gets SELECT/INSERT/UPDATE only on the new table. No historic review attribution is
invented. Existing invoices retain their status and payment information.

`(invoice_id, phase)` is the durable primary key: phase `review` permits one
approve OR decline; phase `payment` permits one finance payment confirmation after
approval. A conditional PostgreSQL INSERT claims the action before any external
Feishu call. Concurrent/replayed requests receive 409. An in-memory serverless
fallback is deliberately rejected for writes.

Approval continues the existing Feishu invoice sync. Status and audit completion
are committed in one SQL statement. History shows invoice ID, authenticated actor
(`free` or legacy `finance`), decision, start/completion timestamp and state.
Legacy shared finance credentials identify the finance role, not a particular
person; Free's secret must not be shared with other staff.

Decline is final for that invoice ID. The old Return to Pending control is removed
to enforce the requested one-review-per-invoice rule. Corrected invoices need a
new invoice ID. Existing approved invoices can still be marked paid by Finance.

## Uncertain external result

A timeout/crash may occur after Feishu accepted the write. The receipt remains
`processing`, visible in history; no automatic lease expiry, lock deletion or
external retry occurs. This is at-most-once execution, not a distributed transaction
with Feishu. The operator must reconcile the exact Invoice ID in PostgreSQL and
Feishu before completing the existing receipt. Do not reset/delete the receipt
or click Approve on another copy. If no Feishu record exists, resolve that specific
incident under operator control before publishing a corrected invoice.

No live Base writes or real invoice approvals are part of this PR's tests.

## Verification

Run `npm ci`, `npm test`, `npm run lint`, and `npm run build`. Tests use isolated
PGlite PostgreSQL tables and mocked external sync, never production credentials.
They cover credential binding/revocation/rotation, server-side 401/403, concurrent
approvals, mutually exclusive approve/decline, finance-only payment, durable
audit completion and uncertain external results. Production rollout still needs
a platform operator to configure Free's secret and verify login after deploy.
