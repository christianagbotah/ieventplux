#!/usr/bin/env python3
import copy
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('planner', Path(__file__).with_name('plan-runtime-retention-refresh.py'))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


def item(kind, sha):
    return {'component':kind,'name':f'{kind}-{sha[:7]}-20261128','sha':sha}


class PlannerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        kinds = ('web','worker','realtime','monitor','sfu-guard')
        self.old = {'active':{f'unit-{k}':item(k,'a'*40) for k in kinds},'rollback':[item(k,'b'*40) for k in kinds],'candidates':[dict(item('web','c'*40),durable=True),dict(item('worker','d'*40),run_id='123')],'health_urls':['https://example.invalid/health'],'required_units':['guard','monitor'],'reference_paths':['/private/config'],'link_roots':['/private/runtime']}
        self.selection = {'active':{f'unit-{k}':item(k,'e'*40) for k in kinds},'rollback':[item(k,'a'*40) for k in kinds]}
    def test_preserves_policy_and_does_not_nominate_old_runtime(self):
        old = copy.deepcopy(self.old)
        out = p.propose(self.old,self.selection,self.root)
        self.assertEqual(self.old,old)
        self.assertEqual(out['candidates'],old['candidates'])
        self.assertEqual(out['required_units'],old['required_units'])
        self.assertEqual(out['reference_paths'],old['reference_paths'])
        self.assertNotIn(item('web','b'*40),out['candidates'])
    def test_protects_prior_candidate_selected_as_active(self):
        self.selection['active']['unit-web'] = item('web','c'*40)
        self.assertEqual(p.propose(self.old,self.selection,self.root)['candidates'],[self.old['candidates'][1]])
    def test_refuses_invalid_service_mapping(self):
        for mutator in (lambda x:x['active'].__setitem__('unit-web',item('worker','e'*40)),lambda x:x.update(candidates=[]),lambda x:x['active'].__setitem__('unit-web',item('web','a'*40))):
            sel=copy.deepcopy(self.selection);mutator(sel)
            with self.assertRaises(ValueError):p.propose(self.old,sel,self.root)
    def test_refuses_duplicate_and_traversal(self):
        self.old['candidates'].append(self.old['candidates'][0])
        with self.assertRaises(ValueError):p.propose(self.old,self.selection,self.root)
        self.old['candidates'].pop()
        self.selection['active']['unit-web']['name']='../web-eeeeeee-20261128'
        with self.assertRaises(ValueError):p.propose(self.old,self.selection,self.root)

    def test_explicit_legacy_upgrade(self):
        full = copy.deepcopy(self.selection)
        full['active'] = {'ieventplux-'+k+'.service':item(k,'e'*40) for k in p.retention.COMPONENTS}
        full['upgrade_components'] = True
        old = copy.deepcopy(self.old)
        old['active'] = {'ieventplux-'+k+'.service':item(k,'a'*40) for k in p.retention.LEGACY_COMPONENTS}
        old['rollback'] = [item(k,'b'*40) for k in p.retention.LEGACY_COMPONENTS]
        self.assertEqual(p.propose(old,full,self.root)['active'],full['active'])
        full.pop('upgrade_components')
        with self.assertRaises(ValueError):p.propose(old,full,self.root)
        full['upgrade_components']=True
        full['active'].pop('ieventplux-monitor.service')
        with self.assertRaises(ValueError):p.propose(old,full,self.root)
    def test_explicit_durable_candidates_only(self):
        candidate = dict(item('worker','f'*40),durable=True)
        self.selection['reviewed_candidates'] = [candidate]
        out = p.propose(self.old,self.selection,self.root)
        self.assertIn(candidate,out['candidates'])
        self.assertNotIn('reviewed_candidates',out)
        for invalid in (dict(candidate,durable=False),dict(item('worker','a'*40),durable=True),self.old['candidates'][0]):
            self.selection['reviewed_candidates'] = [invalid]
            with self.assertRaises(ValueError): p.propose(self.old,self.selection,self.root)
    def test_acceptance_is_bound_to_exact_runtime_set(self):
        plan = p.propose(self.old,self.selection,self.root)
        receipt = {k:copy.deepcopy(plan[k]) for k in ('active','rollback')}
        receipt.update(deployment_verified=True,database_compatibility_passed=True,isolated_rollback_passed=True,evidence_id='isolated-acceptance-001')
        p.validate_acceptance(plan,receipt)
        for key in ('deployment_verified','database_compatibility_passed','isolated_rollback_passed'):
            bad = dict(receipt,**{key:False})
            with self.assertRaises(ValueError): p.validate_acceptance(plan,bad)
        bad = copy.deepcopy(receipt)
        bad['rollback'][0]['sha'] = 'f'*40
        with self.assertRaises(ValueError): p.validate_acceptance(plan,bad)
    def test_atomic_activation_checks_previous_state(self):
        import json
        from unittest.mock import patch
        manifest = self.root / 'manifest.json'
        manifest.write_text(json.dumps(self.old))
        manifest.chmod(0o600)
        plan = p.propose(self.old,self.selection,self.root)
        with patch.object(p,'private_json',side_effect=lambda path:json.loads(Path(path).read_text())):
            p.activate_manifest(manifest,plan,self.old)
            self.assertEqual(json.loads(manifest.read_text()),plan)
            self.assertEqual(manifest.stat().st_mode & 0o777,0o600)
            with self.assertRaises(ValueError): p.activate_manifest(manifest,self.old,self.old)
            self.assertEqual(json.loads(manifest.read_text()),plan)


    def rollout_fixture(self):
        old=copy.deepcopy(self.old)
        old['active']={'ieventplux-'+k+'.service':item(k,'a'*40) for k in p.retention.COMPONENTS}
        old['rollback']=[item(k,'b'*40) for k in sorted(p.retention.COMPONENTS)]
        sel={'active':{'ieventplux-'+k+'.service':item(k,'e'*40) for k in p.retention.COMPONENTS},
             'rollback':list(copy.deepcopy(old['active']).values())}
        for i in old['rollback']:
            path=self.root/i['name']
            path.mkdir()
            (path/'.source_sha_verified').write_text(i['sha']+'\n')
        return old,sel

    def test_forward_rollout_retires_exact_previous_rollback_only(self):
        old,sel=self.rollout_fixture()
        proposed=p.rollout_selection(old,sel,self.root)
        self.assertEqual(proposed['reviewed_candidates'],[dict(i,durable=True) for i in old['rollback']])
        out=p.propose(old,proposed,self.root)
        self.assertEqual(out['rollback'],sel['rollback'])
        self.assertEqual(len(out['candidates']),len(old['candidates'])+5)
        self.assertEqual(p.rollout_selection(out,sel,self.root),sel)
        self.assertEqual(p.propose(out,sel,self.root),out)

    def test_rollout_refuses_skip_rollback_and_unsafe_transitions(self):
        old,sel=self.rollout_fixture()
        for mutator in (
            lambda s:s.update(rollback=copy.deepcopy(old['rollback'])),
            lambda s:s.update(reviewed_candidates=[]),
            lambda s:s['active'].__setitem__('ieventplux-web.service',dict(item('web','a'*40),name='web-aaaaaaa-20261129')),
            lambda s:s.update(active=copy.deepcopy(old['active'])),
            lambda s:s.update(active={'ieventplux-'+i['component']+'.service':i for i in old['rollback']}),
        ):
            bad=copy.deepcopy(sel);mutator(bad)
            with self.assertRaises(ValueError):p.rollout_selection(old,bad,self.root)

    def test_web_only_rollout_retains_every_other_rollback(self):
        old,_ = self.rollout_fixture()
        active = copy.deepcopy(old['active'])
        active['ieventplux-web.service'] = item('web','e'*40)
        rollback = [copy.deepcopy(old['active']['ieventplux-web.service'] if i['component']=='web' else i)
                    for i in old['rollback']]
        sel = dict(active=active, rollback=rollback)
        result = p.rollout_selection(old,sel,self.root)
        self.assertEqual(result['reviewed_candidates'],[dict(item('web','b'*40),durable=True)])
        manifest = p.propose(old,result,self.root)
        self.assertEqual(manifest['rollback'],rollback)
        self.assertEqual(p.rollout_selection(manifest,sel,self.root),sel)

        # Rolling an unaffected component's rollback forward is not allowed.
        wrong = copy.deepcopy(sel)
        idx = next(j for j,i in enumerate(rollback) if i['component']=='worker')
        wrong['rollback'][idx] = old['active']['ieventplux-worker.service']
        with self.assertRaises(ValueError):
            p.rollout_selection(old,wrong,self.root)

    def test_new_forward_rollout_can_start_from_mixed_active_and_rollback(self):
        old,_ = self.rollout_fixture()
        unit = 'ieventplux-web.service'
        old['active'][unit] = item('web','e'*40)
        old['rollback'] = [item('web','a'*40) if i['component']=='web' else i for i in old['rollback']]
        for i in old['rollback']:
            path = self.root/i['name']
            path.mkdir(exist_ok=True)
            (path/'.source_sha_verified').write_text(i['sha'])
        active = copy.deepcopy(old['active'])
        active['ieventplux-monitor.service'] = item('monitor','f'*40)
        rollback = [old['active']['ieventplux-monitor.service'] if i['component']=='monitor' else i
                    for i in old['rollback']]
        sel = dict(active=active,rollback=rollback)
        self.assertEqual(p.rollout_selection(old,sel,self.root)['reviewed_candidates'],
                         [dict(item('monitor','b'*40),durable=True)])

    def test_rollout_refuses_missing_previous_rollback_even_if_already_candidate(self):
        old,sel=self.rollout_fixture()
        old['candidates'].append(dict(old['rollback'][0],durable=True))
        (self.root/old['rollback'][0]['name'] / '.source_sha_verified').write_text('wrong')
        with self.assertRaises(ValueError):p.rollout_selection(old,sel,self.root)

    def test_rollout_refuses_missing_or_changed_previous_rollback(self):
        old,sel=self.rollout_fixture()
        (self.root/old['rollback'][0]['name']/'.source_sha_verified').write_text('wrong')
        with self.assertRaises(ValueError):p.rollout_selection(old,sel,self.root)

if __name__=='__main__':unittest.main(verbosity=2)
