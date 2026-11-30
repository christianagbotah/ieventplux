# Purchase history navigation
Private buyer/seller history is bounded to 50 items per page. Stable descending creation-time/id keyset, account/role-scoped cursor lookup in a repeatable-read transaction; no counts, participant account IDs or foreign cursor disclosure. Native and web older/newer/latest controls preserve the current role; page refreshes are scoped and stale replies fenced. The public API remains backward-compatible for older clients. No schema changes or payment activation. CI tests cover owned, foreign and malformed cursor requests; physical device acceptance remains outstanding.

A 52-row synthetic same-timestamp fixture verifies both role pages, bounded first page, unique rows and stable tie-breaking in the existing isolated marketplace smoke.
