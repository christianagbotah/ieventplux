# iEventPlux VPS storage and release policy

## Scope and authority
GitHub is authoritative for reviewed source, versioned installers and signed or checksum-verified runtime archives. Repository visibility is unchanged. Production and staging receive verified ready-to-run artifacts, not development clones or compilation trees. Existing shared Lightworld deployment and project locks must both be acquired for maintenance. Never interfere with another project or bypass a busy lock.

## Retention and promotion
For each environment keep the current verified coherent release and previous known-good compatible release, including web, worker, realtime, guard and monitor where required. Additional copies require a documented active dependency, investigation, migration or recovery exception. A release is removable only after exact source identity, durable GitHub release assets, checksums, local byte comparison, reference inspection and recovery compatibility have been established. Expiring Actions artifacts alone are insufficient. Preserve unique local commits, stashes and dirty work privately; remove registered worktrees using Git without force. Do not publish secrets, private config, databases, customer data or internal audit evidence.

After successful deployment and health verification, the trusted controller must supply the verified deployment, database compatibility and isolated rollback acceptance receipt to the existing manifest planner described in [RUNTIME_RETENTION.md](RUNTIME_RETENTION.md). Activate the reviewed private manifest atomically after deployment locks are released; the existing path watcher invokes the independently gated retention service. Verify completion and retry lock collisions safely. A stale manifest, unavailable recovery evidence or unverified rollback is a hard hold, never grounds for overriding a check. The five-component source policy requires an explicit legacy manifest upgrade, exact canonical service mapping and durable recovery; do not install or activate it before CI and isolated rollback acceptance. Do not silently treat a source merge or successful archive comparison as a rollback boot test.

## Project-scoped maintenance
Use the existing runtime and generated-cache dry-run/apply tools and bounded consumed-archive cleaner. Review exact resolved paths, ownership, Git provenance, service/process/open-file references, mounts, symlinks, deployment and scheduler dependencies. Retain unknown content. Delete only individually verified inactive, recoverable or regenerable entries. The archive cleaner requires a root-owned explicit digest review. No broad recursive deletion, force-removal of dirty worktrees, global Docker prune, or shared cache purge. Rotate/compress only project-owned operational logs under existing log policy; preserve audit and financial evidence. Do not reduce backup retention to meet a disk target.

Protect database and volumes, backups and recovery evidence, uploads/media, KYC, customer records, transaction/financial and audit history, configuration, credentials/signing assets, TLS certificates, required dependencies/models/datasets and active deployments. Verify backup checksums, isolated restoration and secure off-server availability before any separate authorized backup expiration.

## Storage thresholds
| Root filesystem utilization | Action |
|---|---|
| Below 65% | Healthy |
| 65% to below 75% | Monitor |
| 75% to below 85% | Warning; proactive cleanup |
| 85% to below 90% | Mandatory verified cleanup |
| 90% or greater | Critical incident; defer discretionary VPS builds |

Use existing central storage monitoring, not a competing server-wide cleanup job. Record baseline/final filesystem bytes, exact removed paths and allocated bytes, protected/held paths, durable artifact evidence, release identities, locks and health results in a restricted operations report. Filesystem free-space changes may include other concurrent activity and must not be attributed to project cleanup without evidence.

## Verification
Before and after apply verify public web/API/database, workers, realtime, timers, authentication and uploaded media, critical workflows, backup and isolated rollback capability, CI and release evidence. Record unavailable tests as unverified. Keep production available; do not run destructive workflow tests against live customer data.

## Outstanding implementation
The five-component retention implementation and private manifest upgrade have been installed and activated following passing CI and an isolated rollback boot against a disposable PostgreSQL schema. The existing path watcher and cache timer remain the project-scoped mechanism. Integrate receipt/manifest refresh into every successful deployment; complete archive maintenance integration, log rotation, full backup restore and offsite recovery verification before claiming full automated compliance. See the execution backlog.

### Historical metadata and build directories
Historical deployment configuration snapshots must not be mistaken for installed systemd fragments. Review exact paths, root ownership, mode, checksum, allowed path-only directives, active/rollback identity and actual process/configuration references under both locks. Archive confirmed inert snapshots privately with original directory provenance; do not delete recovery evidence or move any active/previous rollback configuration. Recheck references and the live services before pruning. Leave unknown local content, source changes, signing material, cross-tree symlink dependencies and unrecoverable packages on hold. Regenerable ignored dependency/cache directories require a clean exact source revision reachable from GitHub, explicit path review, mount/process/symlink checks and sensitive filename review. Report allocated bytes separately from measured filesystem space because build trees may share hardlinks.


### Verified historical release cleanup completion — 2026-12-03
The release root was reduced from 190 directories / 47,817,494,528 allocated bytes to exactly ten protected directories / 1,752,494,080 bytes. Removed 156 durable runtime directories, 18 committed-source build/checkouts and six legacy web runtimes. Actual release-tree reduction: 46,065,000,448 bytes. The final active and verified rollback component sets remain intact. Private audit records contain each removed path, SHA, allocated bytes and observed free-space delta. Historical static files were compressed and deduplicated privately; obsolete systemd path overrides and asset helper dependencies were retired with effective restart configuration verified unchanged. For six expired original CI artifacts, exact committed sources were rebuilt on GitHub-hosted CI, published as distinct recovery-only prereleases, downloaded and checksum-verified; exact original installed bytes remain in private compressed escrow (654,438,400 allocated bytes). Rebuilt packages are not claimed to be byte-identical originals. No private VPS artifacts were uploaded. This was a reviewed historical cleanup exception, not a relaxation of normal automated retention gates. Production read-only smoke and backup service health passed. Full/offsite backup restoration and controller-wide automatic manifest refresh remain separate open acceptance gates.

### December 6 follow-up: duplicate deployment storage

The production VPS must not keep unpacked copies of already verified runtime packages after deployment or completed isolated acceptance. Under both deployment locks, compare each exact component with its retained checksum-verified archive and immutable GitHub release asset digest; reject unknown or changed content, external symlinks, mounts and live references. Preserve database dumps, private evidence, source/run markers, checksums and protected release sets. Reclaim individual verified archive files only after the unpacked copies are no longer required and durable recovery is confirmed. Record allocated bytes and actual free-space change separately. Do not treat a directory-level reduction as a filesystem-level saving, especially for shared hardlinks.

For clean linked worktrees, verify the exact tree is reachable in the canonical remote, check tracked/untracked/ignored status, effective references and mounts, then use non-forced Git worktree removal. Preserve dirty or unverified worktrees. Never delete a source root merely to meet a storage threshold.

Install `ops/logrotate/ieventplux-runtime-retention` as root-owned mode 0644 at `/etc/logrotate.d/ieventplux-runtime-retention` after `logrotate --debug` validation. This rotates only the recurring operational retention log, not immutable cleanup receipts, financial audit logs or backups. Delayed compression accommodates the bounded oneshot writer. Existing GitHub Actions artifact retention is 3–7 days; durable recovery prereleases are separate and must not be automatically expired.

The post-deploy retention controller still requires genuine isolated rollback acceptance and deployment integration. Do not claim that the watcher alone guarantees two-set retention.
