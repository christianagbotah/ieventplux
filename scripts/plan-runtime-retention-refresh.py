#!/usr/bin/env python3
"""Prepare a private retention proposal or activate it with explicit acceptance evidence. Never delete runtimes."""
import argparse
import copy
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import tempfile

spec = importlib.util.spec_from_file_location('retention', Path(__file__).with_name('prune-runtime-releases.py'))
retention = importlib.util.module_from_spec(spec)
spec.loader.exec_module(retention)


def propose(previous, selection, root):
    if not {'active', 'rollback'} <= set(selection) <= {'active', 'rollback', 'reviewed_candidates', 'upgrade_components'}:
        raise ValueError('Selection must contain explicit active and rollback entries and optional reviewed candidates')
    if not isinstance(selection['active'], dict):
        raise ValueError('Invalid active mapping')
    upgrade = selection.get('upgrade_components', False)
    if upgrade is True:
        if ({unit: item['component'] for unit, item in previous['active'].items()}
            != {unit: c for unit, c in retention.UNIT_COMPONENTS.items() if c in retention.LEGACY_COMPONENTS}
            or {unit: item['component'] for unit, item in selection['active'].items()} != retention.UNIT_COMPONENTS):
            raise ValueError('Only exact legacy-to-five-component service mapping may be upgraded')
    elif upgrade is not False or set(selection['active']) != set(previous['active']):
        raise ValueError('Active service mapping changed; explicit policy review required')
    active, rollback = list(selection['active'].values()), selection['rollback']
    for items in (active, rollback):
        if not isinstance(items, list) or len(items) != len(retention.COMPONENTS) or {i['component'] for i in items} != retention.COMPONENTS:
            raise ValueError('Require exactly one runtime per component')
        for i in items:
            if set(i) != {'component', 'name', 'sha'}:
                raise ValueError('Invalid selected runtime fields')
            retention.entry(root, i)
    for unit, item in selection['active'].items():
        if unit in previous['active'] and item['component'] != previous['active'][unit]['component']:
            raise ValueError('Service component mapping changed')
    if len({i['sha'] for i in rollback}) != 1:
        raise ValueError('Rollback must be one coherent source revision')
    protected = {retention.entry(root, i) for i in active + rollback}
    if len(protected) != 2 * len(retention.COMPONENTS):
        raise ValueError('Active and rollback paths must be distinct')
    result = copy.deepcopy(previous)
    result.update({k: copy.deepcopy(selection[k]) for k in ("active", "rollback")})
    # Keep only the previous explicitly reviewed candidates; never nominate the
    # old active or rollback runtime just because a newer one was deployed.
    seen = set()
    result['candidates'] = []
    for i in previous['candidates']:
        p = retention.entry(root, i)
        if p in seen:
            raise ValueError('Duplicate prior candidate')
        seen.add(p)
        if p not in protected:
            result['candidates'].append(copy.deepcopy(i))
    reviewed = selection.get('reviewed_candidates', [])
    if not isinstance(reviewed, list):
        raise ValueError('Reviewed candidates must be a list')
    for i in reviewed:
        if not isinstance(i, dict) or set(i) != {'component', 'name', 'sha', 'durable'} or i['durable'] is not True:
            raise ValueError('New candidate requires explicit durable recovery identity')
        p = retention.entry(root, i)
        if p in protected or p in seen:
            raise ValueError('Reviewed candidate is protected or duplicated')
        seen.add(p)
        result['candidates'].append(copy.deepcopy(i))
    return result



def rollout_selection(previous, selection, root):
    """Advance exactly one accepted forward rollout; never discover arbitrary paths.

    The old active set is the new rollback, and only the old rollback is
    nominated for retirement. Replaying the same receipt is idempotent.
    """
    if set(selection) != {'active', 'rollback'}:
        raise ValueError('Forward rollout requires only explicit active and rollback identities')
    for mapping in (previous['active'], selection['active']):
        if {u: i['component'] for u, i in mapping.items()} != retention.UNIT_COMPONENTS:
            raise ValueError('Require exact five-component service mapping')
        if len({i['sha'] for i in mapping.values()}) != 1:
            raise ValueError('Require coherent active revision')
    def identity(items):
        if len(items) != len(retention.COMPONENTS) or {i['component'] for i in items} != retention.COMPONENTS:
            raise ValueError('Require one identity for each component')
        if len({i['sha'] for i in items}) != 1:
            raise ValueError('Require coherent revision')
        for i in items:
            if set(i) != {'component', 'name', 'sha'}:
                raise ValueError('Unexpected selected runtime fields')
            retention.entry(root, i)
        return {i['component']: i for i in items}
    old_active = identity(list(previous['active'].values()))
    old_rollback = identity(previous['rollback'])
    new_active = identity(list(selection['active'].values()))
    new_rollback = identity(selection['rollback'])
    result = copy.deepcopy(selection)
    if new_active == old_active and new_rollback == old_rollback:
        return result
    if new_rollback != old_active:
        raise ValueError('Forward rollout must retain the exact previous active set')
    if next(iter(new_active.values()))['sha'] in {
        next(iter(old_active.values()))['sha'], next(iter(old_rollback.values()))['sha']
    }:
        raise ValueError('Rollback or same-source deployment requires explicit review')
    known = {retention.entry(root, i): i for i in previous['candidates']}
    reviewed = []
    for i in previous['rollback']:
        path = retention.entry(root, i)
        retention.local_identity(path, i)
        if path in known:
            if known[path].get('durable') is not True or any(known[path].get(k) != v for k,v in i.items()):
                raise ValueError('Conflicting prior recovery candidate')
            continue
        # Missing previously protected runtime is an integrity incident, not a
        # reason to silently skip retirement evidence.
        reviewed.append(dict(i, durable=True))
    result['reviewed_candidates'] = reviewed
    return result

def validate_acceptance(plan, receipt):
    required = {'active', 'rollback', 'deployment_verified', 'database_compatibility_passed',
                'isolated_rollback_passed', 'evidence_id'}
    if not isinstance(receipt, dict) or set(receipt) != required:
        raise ValueError('Acceptance receipt fields missing or unexpected')
    if receipt['active'] != plan['active'] or receipt['rollback'] != plan['rollback']:
        raise ValueError('Acceptance receipt does not match selected runtime identities')
    if any(receipt[k] is not True for k in ('deployment_verified', 'database_compatibility_passed', 'isolated_rollback_passed')):
        raise ValueError('Deployment, database and isolated rollback acceptance required')
    if not isinstance(receipt['evidence_id'], str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,127}', receipt['evidence_id']):
        raise ValueError('Invalid private acceptance evidence identifier')


def activate_manifest(path, plan, previous):
    path = Path(path)
    if private_json(path) != previous:
        raise ValueError('Manifest changed during verification')
    fd, tmp = tempfile.mkstemp(prefix='.retention-manifest-', dir=str(path.parent))
    try:
        with os.fdopen(fd, 'w') as f:
            json.dump(plan, f, indent=2)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
        parent = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(parent)
        finally:
            os.close(parent)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def private_json(path):
    flags = os.O_RDONLY | os.O_NOFOLLOW
    fd = os.open(path, flags)
    with os.fdopen(fd) as f:
        meta = os.fstat(f.fileno())
        if not stat.S_ISREG(meta.st_mode) or meta.st_uid != 0 or meta.st_mode & 0o077:
            raise ValueError('Require a root-owned private regular input file')
        return json.load(f)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--manifest', required=True)
    ap.add_argument('--selection', required=True)
    ap.add_argument('--activate', action='store_true', help='Atomically refresh watched manifest; never remove releases')
    ap.add_argument('--advance-rollout', action='store_true', help='Nominate only the superseded previous rollback after an accepted forward deployment')
    ap.add_argument('--acceptance', help='Private root-owned exact deployment/rollback acceptance receipt')
    args = ap.parse_args()
    if args.activate != bool(args.acceptance):
        ap.error('--activate and --acceptance must be provided together')
    if os.geteuid() != 0:
        raise SystemExit('Run as authorized root operator')
    previous = private_json(args.manifest)
    selection = private_json(args.selection)
    root = Path(previous['root'])
    if root != retention.RELEASE_ROOT or root.is_symlink() or root.resolve() != root or not root.is_dir():
        raise ValueError('Invalid release root')
    if previous['repo'] != retention.REPOSITORY or previous['locks'] != retention.LOCKS:
        raise ValueError('Unexpected repository or deployment locks')
    locks = []
    try:
        for name in previous['locks']:
            # Open existing lock only; do not create a new lock accidentally.
            f = open(name, 'r+')
            locks.append(f)
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if private_json(args.manifest) != previous:
            raise ValueError('Manifest changed while acquiring deployment locks')
        if args.advance_rollout:
            selection = rollout_selection(previous, selection, root)
        plan = propose(previous, selection, root)
        if {unit: item['component'] for unit, item in plan['active'].items()} != retention.UNIT_COMPONENTS or len({i['sha'] for i in plan['active'].values()}) != 1:
            raise ValueError('Require exact coherent five-component production mapping')
        if args.activate:
            validate_acceptance(plan, private_json(args.acceptance))
        retention.check_health(plan, root)
        for i in list(plan['active'].values()) + plan['rollback']:
            retention.local_identity(retention.entry(root, i), i)
            retention.release_metadata(plan['repo'], i)
        for i in selection.get('reviewed_candidates', []):
            retention.local_identity(retention.entry(root, i), i)
            retention.release_metadata(plan['repo'], i)
        for i in plan['rollback']:
            with tempfile.TemporaryDirectory(prefix='ievx-retention-proof-') as tmp:
                archive = retention.download(plan['repo'], i, Path(tmp), durable=True)
                retention.compare_archive(retention.entry(root, i), archive, i['component'], tracked_uploads=plan.get('tracked_uploads', {}))
        retention.check_health(plan, root)
        if args.activate:
            activate_manifest(args.manifest, plan, previous)
            print('VERIFIED_MANIFEST_ACTIVATED; no runtime removed by planner')
            return
        # The watched manifest is never written. Output is a new 0600 file in a
        # unique private scratch directory for separate operator review.
        directory = Path(tempfile.mkdtemp(prefix='ievx-retention-proposal-', dir='/tmp'))
        output = directory / 'manifest.proposed.json'
        fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'w') as f:
            json.dump(plan, f, indent=2)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
        print('PRIVATE_PROPOSAL_READY', output)
        print('No watched manifest change or runtime deletion performed.')
    finally:
        for f in reversed(locks):
            f.close()

if __name__ == '__main__':
    main()
