# Runtime-only hosting and release retention

## Promotion and recovery

1. Build and test outside the VPS in the source-light release artifact workflow.
2. Promote successful, same-repository CI artifacts through the manual **Preserve verified runtime candidate** workflow. Supply its successful run ID and the full source SHA. The resulting prerelease includes web, worker and realtime archives, and SFU guard/monitor archives when present, source and run markers, and SHA256SUMS. It is not a production deployment certification.
3. Deploy only the needed archives after verifying their checksums and archive policy. Maintain the permanent application entry path, private environment configuration, database, media and backup storage separately.
4. Verify public API/database, worker/realtime and other required service health. Verify the compatible prior runtime set against the durable recovery archives. Do not use a live worker or production database to rehearse a rollback; use an isolated acceptance environment.
5. Write the root-owned 0600 retention manifest atomically only after deployment acceptance. Do not include credentials or customer information. Do not commit the real manifest.

## Manifest contract

The manifest contains a repository identifier, canonical release root, deployment lock paths, active service-to-runtime mapping, one coherent rollback revision with three component entries, explicitly reviewed superseded candidates and their successful CI run IDs, health URLs, required systemd units, reference paths and link roots. Every runtime entry contains its component, exact directory name and full source SHA; candidates may set durable=true when their matching preserved prerelease exists. An optional tracked_uploads map permits only individually reviewed, source-tracked immutable asset paths with exact SHA-256 values; unknown uploads are never eligible. A reviewed asset does not authorize accessing or deleting persistent media.

The deployed script is `scripts/prune-runtime-releases.py`. It defaults to dry-run. The operator or deploy hook may use `--apply` only with a verified private manifest. It refuses stale active service paths, unrecognized local files, source checkouts, active process/service/symlink/mount references, failed health checks and unrecoverable packages. Before removing an obsolete source-light directory, it downloads its exact GitHub recovery archive, verifies checksum and byte-compares files. It independently verifies the previous coherent rollback set. Logs record exact paths, allocated directory size and filesystem free-space change separately.

Use a local oneshot service to invoke this script after the verified deployment manifest is updated; if a deployment lock is busy, retry after the lock clears. Never override the deployment lock. The operator must refresh the manifest after every deployment, not reuse stale active or rollback entries. The script intentionally refuses source checkouts, legacy full tracing-root builds and unreviewed generated files: preserve and reconcile them separately. Keep the public repository free of private operations evidence.

## Testing

The Runtime retention safety tests workflow checks archive path traversal, unexpected local data, changed files, source checkout protection, compiled upload route separation and reviewed source-asset handling on Python 3.9. Recovery publication is independently verified by the promotion workflow. Neither workflow switches services or migrates a live database.

## Private refresh proposal

After a verified deployment, the operator can prepare a new root-owned 0600 selection file containing only `active` (same service keys, explicit component/name/SHA per service) and `rollback` (three distinct paths from one SHA). Run `python3 scripts/plan-runtime-retention-refresh.py --manifest <private-manifest> --selection <private-selection>`. The planner locks against deployments, checks actual active service paths and health, verifies local provenance and durable release metadata, byte-compares the selected rollback archives, and writes a new 0600 proposal under a unique private `/tmp` directory. It removes newly protected entries from the existing candidate list and never nominates old active/rollback paths. It does **not** update the watched manifest, authorize deletion, or invoke retention. Review the proposal and all reference/candidate evidence before any separate authorized atomic activation; the retention script independently rechecks its gates. Guard and monitor remain outside the three-component deletion allowlist.

## Verified manifest activation (explicit deploy-controller entry point)

The private selection may include `reviewed_candidates`, an explicit list of exact component/name/SHA identities with `durable: true`. Protected or duplicate paths are rejected; each new candidate must exist locally with verified source identity and a durable recovery release. The planner still does not discover or automatically nominate arbitrary directories.

After the isolated acceptance environment has verified the previous coherent runtime set and database compatibility, the trusted deployment controller can supply a separate root-owned 0600 JSON receipt with the exact `active` and `rollback` selections, boolean `deployment_verified`, `database_compatibility_passed`, `isolated_rollback_passed` (all true), and a private `evidence_id` identifying the actual recorded acceptance. Never synthesize a successful receipt from archive availability alone.

Run the planner with `--manifest <private-manifest> --selection <private-selection> --activate --acceptance <private-receipt>` only after the successful deployment and after releasing its deployment locks. It re-acquires the locks, checks live health and identities, validates recovery metadata and compares rollback bytes, then atomically replaces the watched manifest with a mode-0600 file. The default remains proposal-only. The planner itself never deletes releases; the separate retention service independently rechecks safety before removal. The controller must verify retention completion and retry after lock release if the watcher collided with the planner. This entry point does not by itself install a deployment controller, extend the current three-component policy, or certify rollback boot compatibility.

## Consumed deployment archive retention

The bounded archive cleaner is separate from runtime directory retention. It requires the shared and project locks, healthy web/database/worker/realtime, an already-consumed source-identified runtime, a 24-hour minimum age, a matching local checksum and exact immutable GitHub release asset digest, matching source/run markers, and reference checks. It removes only recognized individual archive files, not deployment logs, sidecars, scripts, databases, or directories. Run dry-run first; apply with `--apply --limit 8` only after review. A lock collision is a hold, not permission to bypass the lock. The script is not a substitute for isolated rollback acceptance. Do not deploy it until CI passes and operational review confirms appropriate reference roots.
