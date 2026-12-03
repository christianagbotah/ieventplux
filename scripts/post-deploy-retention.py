#!/usr/bin/env python3
"""Project-scoped post-deploy retention entry point. Default: proposal only.

A trusted deployment operator/controller must supply the actual acceptance
receipt from a verified forward rollout after releasing deployment locks.
Never generates acceptance, switches services, or directly removes runtimes.
"""
import argparse
import fcntl
import importlib.util
import os
from pathlib import Path
import subprocess
import sys

spec = importlib.util.spec_from_file_location('planner', Path(__file__).with_name('plan-runtime-retention-refresh.py'))
planner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(planner)
retention = planner.retention
MANIFEST = Path('/home/lightworld/private/ieventplux/runtime-retention-manifest.json')
SERVICE = 'ieventplux-runtime-retention.service'


def check_completed(plan, receipt, root):
    planner.validate_acceptance(plan, receipt)
    protected = {retention.entry(root, i) for i in list(plan['active'].values()) + plan['rollback']}
    if len(protected) != 2 * len(retention.COMPONENTS):
        raise ValueError('Require two distinct coherent runtime sets')
    for i in list(plan['active'].values()) + plan['rollback']:
        retention.local_identity(retention.entry(root, i), i)
    pending = []
    for i in plan['candidates']:
        path = retention.entry(root, i)
        if path not in protected and path.exists():
            pending.append(path.name)
    # Unknown directories are not nominated automatically. Report them for
    # independent review rather than silently treating a service exit as proof.
    known = protected | {retention.entry(root, i) for i in plan['candidates']}
    unknown = [p.name for p in root.iterdir() if (p.is_dir() or p.is_symlink()) and p not in known]
    return sorted(pending), sorted(unknown)


def run_hook(selection_path, acceptance_path, apply=False):
    selection = planner.private_json(selection_path)
    receipt = planner.private_json(acceptance_path)
    if set(selection) != {'active', 'rollback'}:
        raise ValueError('Hook requires explicit active and rollback identities only')
    planner.validate_acceptance(selection, receipt)
    args = [sys.executable, str(Path(__file__).with_name('plan-runtime-retention-refresh.py')),
            '--manifest', str(MANIFEST), '--selection', str(selection_path), '--advance-rollout']
    if apply:
        args += ['--activate', '--acceptance', str(acceptance_path)]
    subprocess.run(args, check=True, timeout=900)
    if not apply:
        print('PROPOSAL_ONLY; no manifest activation or retention service invocation')
        return 0
    # Planner released both deployment locks. The existing watcher and this
    # explicit start target the same oneshot, never competing cleanup services.
    subprocess.run(['systemctl', 'start', SERVICE], check=True, timeout=2800)
    if retention.command('systemctl', 'show', SERVICE, '-p', 'Result', '--value') != 'success':
        raise RuntimeError('Retention service did not complete successfully')
    locks = []
    try:
        for name in retention.LOCKS:
            f = open(name, 'r+')
            locks.append(f)
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        plan = planner.private_json(MANIFEST)
        if plan['repo'] != retention.REPOSITORY or plan['locks'] != retention.LOCKS or Path(plan['root']) != retention.RELEASE_ROOT:
            raise ValueError('Unexpected retention manifest scope')
        planner.validate_acceptance(plan, receipt)
        retention.check_health(plan, retention.RELEASE_ROOT)
        pending, unknown = check_completed(plan, receipt, retention.RELEASE_ROOT)
        for name in pending:
            print('HOLD_REVIEWED_RUNTIME', name)
        for name in unknown:
            print('HOLD_UNREVIEWED_PATH', name)
        if pending or unknown:
            print('RETENTION_REVIEW_REQUIRED', len(pending), len(unknown))
            return 2
        print('RETENTION_VERIFIED_TWO_COHERENT_SETS')
        return 0
    finally:
        for f in reversed(locks):
            f.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--selection', required=True)
    ap.add_argument('--acceptance', required=True)
    ap.add_argument('--apply', action='store_true', help='Activate verified manifest and invoke existing retention service')
    args = ap.parse_args()
    if os.geteuid() != 0:
        raise SystemExit('Authorized root deployment controller required')
    raise SystemExit(run_hook(args.selection, args.acceptance, args.apply))


if __name__ == '__main__':
    main()
