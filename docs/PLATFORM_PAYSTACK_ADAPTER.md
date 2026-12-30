# Paystack checkout adapter contracts (sandbox, not wired)
Reference: https://paystack.com/docs/api/transaction/ and https://paystack.com/docs/payments/split-payments/ and https://paystack.com/docs/payments/webhooks/.
Constructs direct vs single-subaccount split request from a persisted server-resolved intent and matching test recipient. Accepts only positive purchases; zero-commission splits are gated pending provider evidence. Platform bears processing fees in this initial contract; not a final commercial policy. Verification checks test domain, successful status, exact reference, amount, currency and intended subaccount. Checkout URL is constrained to the official HTTPS origin. Legacy raw-byte HMAC verifier is test-only; new signing-secret format must be implemented separately. The module has no provider network calls, public endpoint, ledger or fulfillment changes. A confirmed collection does not prove split allocation or settlement. Real sandbox responses, provider capabilities, durable attempt orchestration, idempotent callbacks and allocation reconciliation remain certification gates. Do not enable live credentials or replace existing Hubtel checkout.

## 2026-12-02 — Fee-inclusive sandbox reconciliation
A provider test receipt may report a requested purchase of 100 minor units, a charge of 102 and fees of 2. Keep these three quantities distinct; the requested purchase is never inflated to gross charge. Exact-amount legacy signed notifications may lack fee fields; a fee-inclusive notification must supply the exact requested amount and matching fee. A notification is still only an identity hint. Independent test-domain verification must validate the receipt, reference, currency, recipient and integer amounts. The additive nullable evidence columns preserve older unknown amounts; an entirely unknown receipt may be completed only by fresh independent verification under the existing attempt lock. Partial or conflicting evidence is held for review. No live fulfillment, settlement, payout or commission recognition is enabled. Isolated migration rehearsal and real provider test evidence remain required.

## 2026-12-02 — Fresh sandbox recipient check
Before a new split checkout, independently read the provider test collection subaccount and Ghana channel directory, require the currently approved destination and unchanged local approval, and refuse changed or missing evidence before initializing. Historical verification rebuilds from the immutable stored attempt recipient and the original checkout request hash even when the beneficiary becomes ineligible; no new checkout authority is granted by historical evidence. Masked account comparison detects some destination changes, but cannot distinguish two accounts with identical last four digits; production requires stronger provider-owned destination identity/version and durable concurrency controls. No live authorization, settlement or ledger mutation. Provider access remains externally unverified.

## 2026-12-02 — Read-only settlement batch observation
Official source: https://paystack.com/docs/api/settlement/ and https://paystack.com/docs/payments/settlement-transactions/. The elevated finance console can inspect a numeric test settlement ID against an independently verified own-case receipt using GET /settlement/:id/transactions, with bounded complete pagination. Exact test domain, currency, reference, safe integer identity, charged amount, fee evidence and recipient are required; duplicate or inconsistent pages fail closed. An absent record in one batch is not proof of non-settlement. No allocation, settlement status, account credit or bank delivery is certified by membership. No payouts, fulfillment, journal or live-mode operations. Actual provider access, larger batches, unsigned-64-bit precision support, independent allocation amounts and settlement account proof remain certification tasks.

## Existing refund observation
GET /refund/:id (https://paystack.com/docs/api/refund/#fetch-refund) verifies test-domain original transaction ID, refund ID, currency, charged amount bound and deduction consistency. Pending and processed remain distinct; never certifies customer receipt, split reversal or cumulative refund total. Elevated own-case finance action and audit only; no refund creation or accounting mutation. Provider access and real test response remain necessary.

## 2026-12-03 — Keyed full test recipient identity
The server derives a domain-separated HMAC key from the existing high-entropy APP_SECRET, with an independent HMAC over the exact test account code, verified bank ID, settlement destination, currency and complete account digits. Store only the fingerprint and masked account, not raw digits; public DTOs and audit records omit the fingerprint. APP_SECRET rotation intentionally invalidates previous evidence, requiring independent finance re-review using the same existing claim. Legacy null fingerprints cannot initialize a new split checkout but historical reconciliation stays available. Re-review requires owner mapping attestation and unchanged request timestamp; the claim cannot be reassigned. No proof of actual account ownership, settlement or atomic provider-side destination version is implied. Real provider acceptance and the residual interval between provider read and checkout initialization remain certification gates.

## Duplicate checkout link suppression
Once an authenticated test webhook binds a provider transaction to an attempt, the
test checkout link is no longer offered by the checkout service or marketplace
status route. The buyer must use independent verification, even if the original
checkout was redirected and the stock hold is still active. The signed
notification alone does not certify collection or enable fulfillment. The
application cannot revoke links a browser already received or detect a charge
before notification/verification; the existing single persisted provider
reference and provider-side duplicate protections still apply.


## Direct collection group-split fence
The Paystack transaction API distinguishes a single `subaccount` from a group
`split_code` (https://paystack.com/docs/api/transaction/). Direct certification
plans request neither. If the verified provider transaction or its settlement
batch row contains non-empty or malformed `split` data or a non-empty
`split_code`, treat the observation as unresolved rather than platform-direct.
An absent/null/empty split object remains compatible with direct test evidence.
This is a conservative synthetic regression fence, not proof of the provider's
actual response or allocation semantics. Single-recipient split plans remain
review-required; no live checkout, refund, journal or settlement is enabled.
