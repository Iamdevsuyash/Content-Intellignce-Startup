# Billing: plan payments by UPI QR

Businesses pay for their plan (Starter, Growth, Pro) by scanning Sitare's UPI QR code. A billing admin
confirms each payment against the bank statement, and the plan starts or renews. Code: `src/lib/billing`,
behind the flags `plans` **and** `billing` (both off on `main`).

## How a payment flows

1. **Owner pays.** On `/plan`, the owner picks a plan and 1, 3 or 12 months. The page shows the QR, the
   exact amount (list price × months, plus GST if configured), the UPI id, and on phones a "Pay with a UPI
   app" button that opens their app pre-filled. The UPI note carries a short workspace code.
2. **Owner reports it.** They enter the 12-digit UTR, the payer's name, the date, and optionally their
   UPI id and a screenshot. It is saved as **pending**. Nothing about the plan changes yet. One pending
   payment per workspace at a time; a UTR can be used once across all workspaces.
3. **Admin confirms.** On `/billing-admin` the admin finds the UTR in the bank statement, checks the
   amount, then **approves** (the plan starts) or **rejects** with a reason the owner sees.
4. **Period.** An approved payment covers its months. Paying again for the same plan while it is active
   (or in its grace days) continues from the current end, so paying early loses nothing. Switching to a
   different plan starts it at approval and converts the unused days of the old plan, by price, into
   extra days on the new one.
5. **Renewal.** `/plan` warns the owner from `BILLING_REMINDER_DAYS` before the end. After the end there are
   `BILLING_GRACE_DAYS` of grace; then the daily cron `/api/cron/billing` moves the workspace back to
   `starter`. Workspaces that never paid are never touched.

**Why approval is manual:** a static QR code sends Sitare no confirmation, so anyone could type a made-up
UTR. Only someone looking at the bank statement can confirm money arrived. It also means a static QR
cannot debit automatically: "recurring" is a reminder to pay each period. For automatic monthly debits,
add a gateway with UPI AutoPay (e.g. Razorpay or Cashfree subscriptions); its webhook would replace steps
2–3 and reuse the same `Payment` table and period rules.

**What is stored** (`Payment` table, RLS on): plan, months, expected amount, UTR, payer name, optional
payer UPI id, payment date, optional screenshot (in storage under `billing/<workspaceId>/`, served only
to the workspace's members and billing admins), status, who decided and when, and the period paid for.
No card or bank account numbers, and no UPI PIN, are ever asked for or stored. Payment rows are kept
even if a workspace is removed (`ON DELETE RESTRICT`).

## Setting it up

1. Put your QR image in `public/billing/upi-qr.png` (PNG/JPEG/WebP, a crisp, square crop of the code), or
   host it on https.
2. Set the variables below, then sign up in Sitare with each admin email **before** listing it, so nobody
   else can register that address.
3. Apply the migration (`npm run db:deploy`), flip `plans` and `billing` to `true` in
   `src/lib/features.ts`, and deploy.
4. Pay a small test yourself from a second workspace and approve it end to end.

| Variable | Default | Description |
|---|---|---|
| `BILLING_UPI_ID` | unset | Payee UPI id (VPA) shown on the page and used in the pay-by-app link. |
| `BILLING_PAYEE_NAME` | `Sitare` | Name shown in the payer's UPI app. |
| `BILLING_UPI_QR_IMAGE` | unset | QR image: a path under `public/` (e.g. `/billing/upi-qr.png`) or an `https://` URL. Anything else is ignored. |
| `BILLING_ADMIN_EMAILS` | unset | Comma-separated emails of the people who confirm payments (`/billing-admin`). Unset = nobody. |
| `BILLING_GST_PERCENT` | `0` | GST added on top of list prices (0–28). |
| `BILLING_GRACE_DAYS` | `3` | Days after the period ends that the plan keeps working. |
| `BILLING_REMINDER_DAYS` | `5` | Days before the end when the page asks for the next payment. |

Payments are taken only when there is a UPI id or QR image **and** at least one admin; otherwise the page
says payment is not set up.

## Routes

| Method | Path | Who | What |
|---|---|---|---|
| `GET` | `/api/billing` | Workspace member | Subscription, payments, amounts, where to pay |
| `POST` | `/api/billing/payments` | Signed-in owner | Multipart: `plan`, `months`, `reference`, `payerName`, `payerVpa`, `paidOn`, `proof` |
| `GET` | `/api/billing/payments/[id]/proof` | Member or admin | The screenshot |
| `GET` | `/api/billing/admin/payments?status=` | Billing admin | Payments by status, default `pending` |
| `POST` | `/api/billing/admin/payments/[id]` | Billing admin | `{ decision: "approve"\|"reject", note }` |
| `GET` | `/api/cron/billing` | Cron (`CRON_SECRET`) | Moves lapsed workspaces to `starter` |

While `billing` is on, `PUT /api/plan` no longer switches a real workspace's plan (403): the plan changes
only through an approved payment. The demo workspace can still switch freely.

## Not decided yet

- **What an unpaid workspace loses.** Lapsed and never-paid workspaces are on `starter`, and the MVP
  modules are not plan-gated, so today non-payers keep everything in the MVP. Locking it is a product
  decision, made in `src/lib/plans.ts`.
- **Invoices / GST receipts** are not generated.
