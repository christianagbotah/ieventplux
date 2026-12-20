# Ticket lifecycle acceptance follow-up (2026-12-20)
- Wallet API derives expired, cancelled and postponed status from the current event while preserving stored terminal ticket states. Checked-in displays as Used. No historical order or ticket rows are deleted by this change.
- Filters are applied before pagination: event title, status, year, year + month, inclusive from/to UTC calendar dates. Offline filters apply only to saved unfiltered rows. No filtered fetch replaces the complete wallet cache.
- New wallet clients suppress QR on inactive passes; old clients retain compatible detail response fields, but server check-in and transfer predicates reject invalid events. Offline advisory roster expiry is capped at the event end. Offline sync received after the cutoff is rejected rather than trusting client timestamps; captured timestamp remains in the scan audit for staff review. Test this policy against the venue workflow before rollout.
- Original transfer behavior changes ownership and rotates credentials. A separate former-owner history record is not implemented by this change.
- No schema migration. Source-level tests are not proof of production or physical-device acceptance.
