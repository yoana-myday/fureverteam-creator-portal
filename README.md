# FureverTeam Creator Portal

Internal invoice review and Free access: [authorization, revocation and rollout guide](INVOICE_REVIEW_ACCESS.md).

Creator invoice collection portal with:

- country-first flow
- dynamic invoice form fields
- preview-before-submit step
- one-click PDF generation
- hidden auto-submission to your email inbox

## Run locally

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

## Environment variables

Copy `.env.example` to `.env.local` and fill in your mail server:

```bash
cp .env.example .env.local
```

Required variables:

- `SMTP_HOST`
- `SMTP_PORT` (`587` for TLS, `465` for SSL)
- `SMTP_USER`
- `SMTP_PASS`
- `OWNER_EMAIL` (your inbox)
- `FROM_EMAIL` (optional, defaults to `SMTP_USER`)

## Notes

- Instagram verification uses `APIFY_API_TOKEN` first (official `apify/instagram-scraper`), then the existing EasyKOL credentials if Apify is unavailable or returns no matching media. Set the token as a Secret in Netlify's production environment; never use a `NEXT_PUBLIC_` variable. The current Netlify plan does not support Functions-only variable scopes, so the platform's default scopes are used; only server code references the token.
- Verification has an approximately 30-second total budget: Apify waits at most 10 seconds (remote run timeout 8 seconds), then EasyKOL receives the remaining budget. Each Apify run requests one result, caps charges at $0.01 and disables automatic restarts. No subscription is purchased by the integration.
- Only a matching Instagram shortcode and an author from Apify can pass. Provider failures/empty data do not pass verification. A successful lookup is cached for 10 minutes and concurrent identical lookups are coalesced **within one warm server instance** (not a durable or cross-instance cache). This does not prove the submitting person owns the Instagram account.
- Rollback: remove `APIFY_API_TOKEN` and redeploy to use EasyKOL only, or restore the previous Netlify deployment. Invoice submission, reviewer access and payment permissions are unchanged.

- Current PDF layout is a clean default template.
- When you upload your final invoice format, we can map this data to that exact template next.
