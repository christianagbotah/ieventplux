#!/usr/bin/env python3
import copy
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('hook', Path(__file__).with_name('post-deploy-retention.py'))
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)


class HookTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        def items(sha):
            return [{'component': c, 'name': c+'-'+sha[:7]+'-20261203', 'sha': sha} for c in sorted(h.retention.COMPONENTS)]
        active, rollback = items('a'*40), items('b'*40)
        self.candidate = dict(items('c'*40)[0], durable=True)
        self.plan = {'active': {'ieventplux-'+i['component']+'.service': i for i in active}, 'rollback': rollback, 'candidates': [self.candidate]}
        self.selection = {k: copy.deepcopy(self.plan[k]) for k in ('active','rollback')}
        self.receipt = dict(copy.deepcopy(self.selection), deployment_verified=True, database_compatibility_passed=True, isolated_rollback_passed=True, evidence_id='isolated-test')
        for i in active+rollback:
            p = self.root/i['name']
            p.mkdir()
            (p/'.source_sha_verified').write_text(i['sha']+'\n')

    def test_completion_requires_actual_absence_and_protected_identity(self):
        self.assertEqual(h.check_completed(self.plan,self.receipt,self.root),([],[]))
        candidate = self.root/self.candidate['name']
        candidate.mkdir()
        (self.root/'legacy-source').mkdir()
        self.assertEqual(h.check_completed(self.plan,self.receipt,self.root),([candidate.name],['legacy-source']))
        (self.root/self.plan['rollback'][0]['name']/'.source_sha_verified').write_text('wrong')
        with self.assertRaises(ValueError):
            h.check_completed(self.plan,self.receipt,self.root)

    def test_proposal_does_not_invoke_service(self):
        with patch.object(h.planner,'private_json',side_effect=[self.selection,self.receipt]), patch.object(h.subprocess,'run') as run:
            self.assertEqual(h.run_hook('selection','receipt'),0)
            self.assertEqual(run.call_count,1)
            args=run.call_args.args[0]
            self.assertIn('--advance-rollout',args)
            self.assertNotIn('--activate',args)

    def test_unverified_receipt_never_invokes_planner_or_service(self):
        bad=dict(self.receipt,isolated_rollback_passed=False)
        with patch.object(h.planner,'private_json',side_effect=[self.selection,bad]), patch.object(h.subprocess,'run') as run:
            with self.assertRaises(ValueError):
                h.run_hook('selection','receipt',True)
            run.assert_not_called()

    def test_failed_activation_never_invokes_service(self):
        with patch.object(h.planner,'private_json',side_effect=[self.selection,self.receipt]), patch.object(h.subprocess,'run',side_effect=RuntimeError('hold')) as run:
            with self.assertRaises(RuntimeError):
                h.run_hook('selection','receipt',True)
            self.assertEqual(run.call_count,1)

if __name__ == '__main__':
    unittest.main(verbosity=2)
