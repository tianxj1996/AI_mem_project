"""Validate this specification package, not an implemented platform.

Requires jsonschema (Draft 2020-12 support). No network/provider calls or secrets.
Run from any directory: python validate_contracts.py
"""
from __future__ import annotations

import copy
import hashlib
import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent
C = ROOT / 'contracts'
REPORT = ROOT / 'contract-validation-report.json'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def fixture_digest(value):
    """ASCII/int fixture subset only; NOT a production RFC 8785 implementation."""
    return hashlib.sha256(json.dumps(value, ensure_ascii=True, sort_keys=True,
                                    separators=(',', ':')).encode()).hexdigest()


def main():
    checks = []

    def record(name, passed, detail=''):
        checks.append({'name':name, 'passed':bool(passed), 'detail':detail})

    schema = read(C / 'harness.schema.json')
    Draft202012Validator.check_schema(schema)
    checker = FormatChecker()

    @checker.checks('date-time', raises=ValueError)
    def timestamp_profile(value):
        if not isinstance(value, str):
            return True  # type validation is handled by Schema
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})', value):
            return False
        return datetime.fromisoformat(value.replace('Z', '+00:00')).utcoffset() is not None

    validator = Draft202012Validator(schema, format_checker=checker)
    record('schema.meta_validation', True)

    examples = {}
    for path in sorted((C / 'examples').glob('*.json')):
        data = read(path)
        examples[path.name] = data
        errors = list(validator.iter_errors(data))
        record('positive.' + path.name, not errors,
               '; '.join(e.message[:180] for e in errors[:2]))

    request = examples['tool-request.example.json']
    result = examples['tool-result-mock.example.json']
    accepted = examples['tool-result-accepted.example.json']
    unknown = examples['tool-result-unknown.example.json']

    def negative(name, source, mutate):
        item = copy.deepcopy(source)
        mutate(item)
        record('negative.'+name, not validator.is_valid(item), 'Expected schema rejection')

    negative('missing_tenant', request, lambda x:x['context'].pop('tenant_id'))
    negative('unknown_context_field', request, lambda x:x['context'].update({'admin':True}))
    negative('missing_idempotency_key', request, lambda x:x.pop('idempotency_key'))
    negative('numeric_money', request, lambda x:x['budget'].update({'max_cost':1.25}))
    negative('exponent_money', request, lambda x:x['budget'].update({'max_cost':'1e3'}))
    negative('bad_artifact_hash', request, lambda x:x['input_refs'][0]['artifact'].update({'sha256':'bad'}))
    negative('negative_asset_size', request, lambda x:x['input_refs'][0]['artifact'].update({'size_bytes':-1}))
    negative('zero_attempt', request, lambda x:x.update({'attempt':0}))
    negative('bad_deadline', request, lambda x:x.update({'deadline':'tomorrow'}))
    negative('accepted_without_job', accepted, lambda x:x.update({'external_job':None}))
    negative('failed_without_error', result, lambda x:x.update({'status':'FAILED'}))
    negative('unknown_blind_retry', unknown, lambda x:x['error'].update({'retryable':True}))
    def disguise_unknown(x):
        x.update({'status':'FAILED','completed_at':'2026-10-24T00:00:01Z'})
        x['error']['retryable']=True
    negative('unknown_disguised_as_retryable_failure',unknown,disguise_unknown)
    negative('mock_claims_engineering', result, lambda x:x.update({'evidence_class':'ENGINEERING_SIMULATION'}))
    negative('unknown_check_status', result, lambda x:x['domain_checks'][0].update({'status':'probably_ok'}))
    negative('empty_review_target', examples['review-decision.example.json'], lambda x:x.update({'targets':[]}))
    negative('invalid_event_version', examples['event.example.json'], lambda x:x.update({'aggregate_version':0}))
    negative('ready_publication_without_review', examples['publication-draft.example.json'], lambda x:x.update({'release_status':'READY'}))
    pub=copy.deepcopy(examples['publication-draft.example.json'])
    pub['items'][0]['review_id']='review_demo_approved'
    pub.update({'release_status':'READY','audience':'customer'})
    record('negative.customer_publication_without_authorization',not validator.is_valid(pub))

    # Registry and workflow structural compatibility (not real adapter execution).
    registry = read(C / 'tool-registry.v1.json')
    tools = {t['name']:t for t in registry['tools']}
    record('registry.unique_names',len(tools)==len(registry['tools']))
    for tool in registry['tools']:
        Draft202012Validator.check_schema(tool['params_schema'])
    record('registry.params_schemas',True)
    record('registry.proposed_status',all(t['implementation_status']=='PROPOSED' for t in tools.values()))
    selected = tools[request['tool']['name']]
    pv = Draft202012Validator(selected['params_schema'],format_checker=checker)
    record('registry.request_params',pv.is_valid(request['params']))
    wrong = {**request['params'],'mode':'physical_robot'}
    record('negative.unregistered_physical_mode',not pv.is_valid(wrong))
    record('registry.request_input_roles',set(selected['required_input_roles']).issubset({b['role'] for b in request['input_refs']}))
    def required_roles_registered(tool, parameters):
        roles=set(tool['required_input_roles'])
        for condition in tool.get('conditional_input_requirements',[]):
            if all(parameters.get(k)==v for k,v in condition['when_params_equal'].items()):
                roles.update(condition['additional_required_input_roles'])
        return roles
    emitter=tools['program.build']
    base_roles=set(emitter['required_input_roles'])
    emit_roles=required_roles_registered(emitter,{'mode':'validated_emit'})
    record('registry.validated_emit_requires_frozen_ir',{'program_ir','simulation_result','approved_ir_review'}.issubset(emit_roles))
    record('negative.validated_emit_with_only_draft_inputs',not emit_roles.issubset(base_roles))
    def valid_input_roles(bindings, entry, parameters):
        counts=Counter(b['role'] for b in bindings)
        rules=entry['input_role_cardinality']
        if not entry['unknown_input_roles_allowed'] and not set(counts).issubset(rules):
            return False
        if any(counts.get(role,0)<rule['min'] or counts.get(role,0)>rule['max'] for role,rule in rules.items()):
            return False
        return required_roles_registered(entry,parameters).issubset(counts)
    record('registry.input_role_cardinality',valid_input_roles(request['input_refs'],selected,request['params']))
    duplicated=copy.deepcopy(request['input_refs'])
    conflict=copy.deepcopy(duplicated[0])
    conflict['artifact']['artifact_id']='artifact_demo_conflict'
    conflict['artifact']['sha256']='f'*64
    duplicated.append(conflict)
    record('negative.conflicting_duplicate_input_role',not valid_input_roles(duplicated,selected,request['params']))
    def unique_check_ids(r):
        ids=[c['check_id'] for c in r['domain_checks']]
        return len(ids)==len(set(ids))
    record('result.unique_check_ids',unique_check_ids(result))
    conflicting_checks=copy.deepcopy(result)
    duplicate_check=copy.deepcopy(conflicting_checks['domain_checks'][0])
    duplicate_check['status']='PASS'
    conflicting_checks['domain_checks'].append(duplicate_check)
    record('negative.conflicting_duplicate_check_id',not unique_check_ids(conflicting_checks))
    record('registry.paid_submit_one_attempt',all(t['maximum_attempts']==1 and t['unknown_outcome_policy']=='RECONCILE_NO_RESUBMIT'
                                                for t in tools.values() if t['side_effect']=='EXTERNAL_PAID'))

    workflow = read(C / 'workflow.palletizing.v1.json')
    nodes = {n['node_id']:n for n in workflow['nodes']}
    record('workflow.unique_nodes',len(nodes)==len(workflow['nodes']))
    record('workflow.known_tools',all(t in tools for n in nodes.values() for t in n['allowed_tools']))
    record('workflow.known_dependencies',all(d in nodes for n in nodes.values() for d in n['depends_on']))
    remaining = set(nodes)
    resolved = set()
    while remaining:
        ready = {n for n in remaining if set(nodes[n]['depends_on']).issubset(resolved)}
        if not ready:
            break
        remaining -= ready
        resolved |= ready
    record('workflow.acyclic',not remaining)
    record('workflow.review_gates',all(bool(n['review_gate']) for n in nodes.values()))
    record('workflow.io_contracts',all(isinstance(n['required_input_roles'],list) and n['output_roles'] for n in nodes.values()))
    record('workflow.no_automatic_external_submission',workflow['automatic_bank_submission'] is False and
           workflow['automatic_physical_control'] is False and nodes['T10']['execution_type']=='HUMAN_ONLY')
    expected_states={'PENDING','READY','RUNNING','WAITING_INPUT','WAITING_REVIEW','WAITING_EXTERNAL','RETRY_WAIT',
                     'RECONCILING','SUCCEEDED','FAILED','CANCEL_REQUESTED','CANCELLED'}
    record('workflow.run_state_vocabulary',set(workflow['run_states'])==expected_states)

    manifest = read(C / 'fixture-manifest.json')
    artifacts = {}
    for item in manifest['artifacts']:
        raw=(C/item['path']).read_bytes()
        valid=hashlib.sha256(raw).hexdigest()==item['sha256'] and len(raw)==item['size_bytes']
        record('fixture.content_hash.'+item['path'],valid)
        artifacts[item['artifact_id']]=item
    base=examples['baseline.example.json']
    body={k:v for k,v in base.items() if k!='manifest_sha256'}
    record('baseline.fixture_manifest_digest',fixture_digest(body)==base['manifest_sha256'])
    record('baseline.resolved_fixture_refs',all(b['artifact']['sha256']==artifacts[b['artifact']['artifact_id']]['sha256'] for b in base['inputs']))
    publication=examples['publication-draft.example.json']
    pub_body={k:v for k,v in publication.items() if k!='manifest_sha256'}
    record('publication.fixture_manifest_digest',fixture_digest(pub_body)==publication['manifest_sha256'])
    fingerprint=fixture_digest({'tool':request['tool'],'input_refs':request['input_refs'],
                                'params':request['params'],'baseline_id':request['context']['baseline_id']})
    record('request.fixture_fingerprint',fingerprint==request['input_fingerprint'])
    record('request_result.correlation',request['request_id']==result['request_id'] and request['invocation_id']==result['invocation_id'])

    # Explicit specification examples: they are not installed production policy code.
    def engineering_accepts(r):
        required={'collision','reachability'}
        checks_by_id={x['check_id']:x for x in r['domain_checks']}
        return (r['status']=='SUCCEEDED' and r['error'] is None and unique_check_ids(r)
                and r['execution_mode']=='live' and r['evidence_class'] in {'ENGINEERING_SIMULATION','CONTROLLER_VERIFIED','FIELD_MEASURED'}
                and not r['missing_fields'] and all(k in checks_by_id and checks_by_id[k]['status']=='PASS' for k in required))
    record('policy_example.mock_blocked',not engineering_accepts(result))
    dishonest=copy.deepcopy(result)
    for ch in dishonest['domain_checks']:
        ch['status']='PASS'
    record('policy_example.mock_booleans_do_not_override_evidence_class',not engineering_accepts(dishonest))
    synthetic_success=copy.deepcopy(dishonest)
    synthetic_success.update({'execution_mode':'live','evidence_class':'ENGINEERING_SIMULATION','missing_fields':[]})
    record('policy_example.synthetic_success_shape_accepted',engineering_accepts(synthetic_success),
           'Synthetic predicate example only, not real engineering evidence')
    for status in ['FAILED','ACCEPTED','UNKNOWN']:
        other=copy.deepcopy(synthetic_success)
        other['status']=status
        if status in ['FAILED','UNKNOWN']:
            other['error']={'code':'EXAMPLE','category':'PERMANENT','message':'synthetic','retryable':False,'details':{}}
        record('policy_example.'+status.lower()+'_does_not_pass_engineering_gate',not engineering_accepts(other))
    duplicate_live=copy.deepcopy(synthetic_success)
    duplicate_live['domain_checks'].insert(0,{**duplicate_live['domain_checks'][0],'status':'FAIL'})
    record('policy_example.duplicate_conflicting_check_not_last_wins',not engineering_accepts(duplicate_live))
    decision=examples['review-decision.example.json']
    dependencies=fixture_digest({'tool':request['tool'],'input_refs':request['input_refs'],'params':request['params']})
    record('review.fixture_dependency_digest',decision['dependency_fingerprint']==dependencies)
    record('review.fixture_targets_digest',fixture_digest(decision['targets'])==decision['target_manifest_sha256'])
    altered=copy.deepcopy(decision['targets'])
    altered[0]['artifact']['sha256']='0'*64
    record('policy_example.changed_review_target_detected',fixture_digest(altered)!=decision['target_manifest_sha256'])
    # Stage extension preserves all consumed inputs; design change does not.
    consumed={b['role']:b['artifact']['sha256'] for b in request['input_refs']}
    extension={**consumed,'unrelated_bank_receipt':'1'*64}
    changed={**extension,'scene':'2'*64}
    compatible=lambda current:all(current.get(k)==v for k,v in consumed.items())
    record('policy_example.ancestor_reuse_stage_extension',compatible(extension))
    record('policy_example.design_change_invalidates',not compatible(changed))

    report={'generated_at':datetime.now(timezone.utc).isoformat(),
            'scope':'Specification contracts and synthetic fixtures only; no platform, provider, engineering or finance integration tests executed.',
            'summary':{'checks':len(checks),'passed':sum(c['passed'] for c in checks),
                       'failed':sum(not c['passed'] for c in checks),'positive_examples':len(examples),
                       'registered_proposed_tools':len(tools),'workflow_nodes':len(nodes)},
            'checks':checks}
    REPORT.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(report['summary'],ensure_ascii=False))
    if report['summary']['failed']:
        for c in checks:
            if not c['passed']:
                print('FAILED:',c['name'],c['detail'])
        raise SystemExit(1)


if __name__=='__main__':
    main()
