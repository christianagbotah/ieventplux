# Reviewed job publication — first slice
- Ghana-only pilot. A verified active organization owner submits a bounded vacancy and deadline, pending independent elevated administrator review. Admin approval/rejection and owner withdrawal are audited and serializable.
- Public preview and detail expose only eligible unexpired approved listings, with an explicit public projection. No applicant profiles, CV collection, money handling, automatic application or paid promotion.
- Approval is a content review, not a guarantee of an employer or vacancy. Next: organization publishing UI, moderation workspace, native/web discovery and detail, pagination, application-safety copy and report flow, isolated database and HTTP authorization tests, migration rehearsal/backup, verified deployment. Do not apply this migration to staging before those gates.
- Existing paid event promotions are a different model; do not silently reuse event billing for service promotion.

Web slice: public vacancy list/detail with cursor pagination, homepage teaser rail, employer submission/withdrawal, admin review tab. No direct applicant data collection. Native UI, end-to-end authorization/migration and report workflow remain open.

Native public vacancy directory and detail, paginated public browse and real-data homepage cards added; vacancy studio entry in organizer workspace; native employer tools remain pending. Branch reconciled with main account/theme release 54ab1be. No migration applied.

Native employer studio now includes authenticated entry, active owner dropdown, bounded form with Ghana closing date, submission status and confirmed withdrawal. Server remains authoritative for verified organization eligibility. Applicant reports, isolated integration/migration acceptance and release remain pending.

Abuse reports: signed-in public vacancy detail can submit a bounded reason; repeat open reports are deduplicated; private administrator review shows counts; rejection or owner withdrawal resolves open reports. Existing moderation ledger reused. Isolated seeded HTTP smoke covers real authentication, role/elevation gates, pending/public projections, reports and withdrawal. Migration rehearsal and live deployment remain pending.

Dedicated review now prevents generic moderation bypass, permits elevated independent dismissal of reports, and supports password confirmation in the review workspace. Public cursor validation added. Isolated migration rehearsal applies the additive SQL twice and checks FK/status/employment/publication constraints.

Live vacancy lookup: title, employer and city, bounded literal query, 250 ms debounce, stale-result cancellation, query-scoped pagination and distinct no-match state. Public eligibility remains mandatory.
