# Optional marketplace AI reconstruction pilot

This is an intentionally limited, disabled-by-default Meshy v2 geometry-only integration, not launch certification. The provider contract is documented at https://docs.meshy.ai/en/api/v2/multi-image-to-3d and https://docs.meshy.ai/en/api/v2/tasks. No provider task was submitted during implementation.

## Approval and usage
- Obtain explicit provider/account, photo processing/retention, licensing, moderation and spending approval. Use a dedicated approved API account with independently enforced credit limit.
- Configure the private server environment only. Set MARKETPLACE_AI_MESHY_ENABLED=true, MARKETPLACE_AI_MESHY_API_KEY and MARKETPLACE_AI_MESHY_APPROVAL with a unique operator-generated approval ID, exact seller ID, product ID, current product revision, current model revision (or none), and ISO expiry within 24 hours. Never commit the private values.
- The single approval allows one generation attempt. Seller selects one to four authorized product-only photos (front first), explicitly consents to send them to Meshy, and submits. Server checks ownership, listing lifecycle, exact revisions and model quota. Input is bounded, decoded, resized, re-encoded without metadata and sent only to the fixed provider endpoint. Do not upload personal or confidential material.
- An immutable audit reservation precedes external submission. The provider task receipt is recorded separately. A lost response or receipt is a manual reconciliation hold, not permission to retry or issue another approval. Verify actual provider records before approving any replacement attempt. Preserve audit reservations.
- Status is refreshed on explicit request; no background polling or automatic generation. Only the task created under this approval is queried. The import path downloads from the fixed HTTPS asset host with no API credential or redirect and enforces the existing 2 MiB strict GLB validation. The private AI-assisted draft requires exact rendered review and explicit publication.
- Provider models may be too large or use unsupported GLB attributes/extensions. Rejection is expected, not a license to loosen validators. First pilot uses untextured low-poly geometry, not verified colors, logos, dimensions or unseen detail. Retain photographs/specifications. Supported textured reconstruction needs a separate bounded conversion and acceptance exercise.

## Acceptance before enabling
1. Exact source CI, tests with injected synthetic provider transport and no secrets.
2. Separately authorized real provider task on licensed synthetic product images; confirm one reservation, actual provider task and credit consumption, cancellation/failure/uncertain outcomes, input rights, provider retention and actual GLB compatibility.
3. Verify draft validation, account isolation, stale revision denial, owner rendered review and buyer approximation disclosure, on web and physical Android/iOS. Never treat a mock or a successful HTTP response as real provider certification.
4. Confirm the release and migration/rollback evidence under GO_LIVE. Keep flag false if any applicable gate is missing.
