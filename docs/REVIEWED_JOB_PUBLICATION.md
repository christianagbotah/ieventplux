# Reviewed job publication — first slice
- Ghana-only pilot. A verified active organization owner submits a bounded vacancy and deadline, pending independent elevated administrator review. Admin approval/rejection and owner withdrawal are audited and serializable.
- Public preview and detail expose only eligible unexpired approved listings, with an explicit public projection. No applicant profiles, CV collection, money handling, automatic application or paid promotion.
- Approval is a content review, not a guarantee of an employer or vacancy. Next: organization publishing UI, moderation workspace, native/web discovery and detail, pagination, application-safety copy and report flow, isolated database and HTTP authorization tests, migration rehearsal/backup, verified deployment. Do not apply this migration to staging before those gates.
- Existing paid event promotions are a different model; do not silently reuse event billing for service promotion.

Web slice: public vacancy list/detail with cursor pagination, homepage teaser rail, employer submission/withdrawal, admin review tab. No direct applicant data collection. Native UI, end-to-end authorization/migration and report workflow remain open.
