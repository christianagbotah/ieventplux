#!/usr/bin/env python3
"""Prepare a private retention proposal; never replace the watched manifest or delete a runtime."""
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
    if set(selection) != {'active', 'rollback'}:
        raise ValueError('Selection must contain only explicit active and rollback entries')
    if not isinstance(selection['active'], dict) or set(selection['active']) != set(previous['active']):
        raise ValueError('Active service mapping changed; explicit policy review required')
    active, rollback = list(selection['active'].values()), selection['rollback']
    for items in (active, rollback):
        if not isinstance(items, list) or len(items) != 3 or {i['component'] for i in items} != retention.COMPONENTS:
            raise ValueError('Require exactly one runtime per component')
        for i in items:
            if set(i) != {'component', 'name', 'sha'}:
                raise ValueError('Invalid selected runtime fields')
            retention.entry(root, i)
    for unit, item in selection['active'].items():
        if item['component'] != previous['active'][unit]['component']:
            raise ValueError('Service component mapping changed')
    if len({i['sha'] for i in rollback}) != 1:
        raise ValueError('Rollback must be one coherent source revision')
    protected = {retention.entry(root, i) for i in active + rollback}
    if len(protected) != 6:
        raise ValueError('Active and rollback paths must be distinct')
    result = copy.deepcopy(previous)
    result.update(copy.deepcopy(selection))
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
    return result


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
    args = ap.parse_args()
    if os.geteuid() != 0:
        raise SystemExit('Run as authorized root operator')
    previous = private_json(args.manifest)
    selection = private_json(args.selection)
    root = Path(previous['root'])
    if not root.is_absolute() or root.is_symlink() or root.resolve() != root or not root.is_dir():
        raise ValueError('Invalid release root')
    if not re.fullmatch(r'[\w.-]+/[\w.-]+', previous['repo']):
        raise ValueError('Invalid repository')
    locks = []
    try:
        for name in previous['locks']:
            # Open existing lock only; do not create a new lock accidentally.
            f = open(name, 'r+')
            locks.append(f)
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        plan = propose(previous, selection, root)
        retention.check_health(plan, root)
        for i in list(plan['active'].values()) + plan['rollback']:
            retention.local_identity(retention.entry(root, i), i)
            retention.release_metadata(plan['repo'], i)
        for i in plan['rollback']:
            with tempfile.TemporaryDirectory(prefix='ievx-retention-proof-') as tmp:
                archive = retention.download(plan['repo'], i, Path(tmp), durable=True)
                retention.compare_archive(retention.entry(root, i), archive, i['component'], tracked_uploads=plan.get('tracked_uploads', {}))
        retention.check_health(plan, root)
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
