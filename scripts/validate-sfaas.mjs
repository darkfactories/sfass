/**
 * Validate published contracts, documentation fixtures and lifecycle trace vectors.
 * The trace reducer below checks event order for one work item; it is not a factory or client.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const base = new URL('../', import.meta.url);
const githubRaw = 'https://raw.githubusercontent.com/darkfactories/sfass/main/';
const schemaUrl = new URL('schema.json', githubRaw).href;
const openapiUrl = new URL('openapi.json', githubRaw).href;
// Reviewer independence, weakest first.
const independenceRank = { same_agent: 0, shared_model: 1, separate_model: 2 };
const readJson = async name => JSON.parse(await readFile(new URL(name, base), 'utf8'));
const [schema, api, examples] = await Promise.all(['schema.json', 'openapi.json', 'examples.json'].map(readJson));
assert.equal(schema.$id, schemaUrl, 'JSON Schema identifier must match its public URL');
const ajv = new Ajv2020({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, allowUnionTypes: true });
for (const keyword of ['x-protocol-version', 'x-event-groups', 'x-event-type', 'x-group', 'x-work-scoped', 'x-run-scoped', 'x-work-transitions', 'x-terminal-work-states']) {
  ajv.addKeyword({ keyword, valid: true });
}
addFormats(ajv);
assert(ajv.validateSchema(schema), ajv.errorsText());
ajv.addSchema(schema);
const validators = new Map();
function validate(definition, value, expected = true) {
  if (!validators.has(definition)) validators.set(definition, ajv.getSchema(`${schema.$id}#/$defs/${definition}`));
  const check = validators.get(definition);
  assert(check, `Unresolvable schema ${definition}`);
  const valid = check(value);
  assert.equal(valid, expected, `${definition}: expected ${expected ? 'valid' : 'invalid'}; ${ajv.errorsText(check.errors)}`);
}
for (const name of Object.keys(schema.$defs)) {
  assert(ajv.getSchema(`${schema.$id}#/$defs/${name}`), `Cannot compile ${name}`);
}
for (const [name, definition] of Object.entries({ descriptor: 'Descriptor', work: 'WorkInput', event: 'Event', receipt: 'CommandReceipt', target: 'EvidenceTarget', decision: 'DecisionInput', replay: 'EventPage' })) {
  validate(definition, examples[name]);
}
// These criteria contain only ASCII strings, so JSON.stringify is their RFC 8785 form.
assert.equal(examples.target.acceptance_criteria_hash, 'sha256:' + createHash('sha256').update(JSON.stringify(examples.work.acceptance_criteria)).digest('hex'));
assert.deepEqual(examples.target, examples.event.data.target);
assert.deepEqual(examples.target, examples.decision.target);
assert.deepEqual(examples.replay.events, [examples.event]);
const clone = value => structuredClone(value);
const mutate = (definition, source, change) => { const value = clone(source); change(value); validate(definition, value, false); };
mutate('Event', examples.event, event => { event.type = 'sfaas.gate.evaluated'; });
mutate('Event', examples.event, event => { event.sequence = 18342; });
mutate('Event', examples.event, event => { event.sequence = '018342'; });
mutate('Event', examples.event, event => { delete event.principal; });
mutate('Event', examples.event, event => { delete event.workrevision; });
mutate('Event', examples.event, event => { delete event.workid; });
mutate('Event', examples.event, event => { delete event.data.target.head_sha; });
mutate('Event', examples.event, event => { event.data.target.acceptance_criteria_hash = 'unhashed criteria'; });
mutate('Event', examples.event, event => { event.data.verdict = 'approved'; });
mutate('Event', examples.event, event => { event.actor = 'anonymous'; });
mutate('Event', examples.event, event => { event.data.kind = 'tests'; });
const { reviewer: _reviewer, ...nonReviewData } = examples.event.data;
validate('Event', { ...examples.event, data: { ...nonReviewData, kind: 'tests', job_ids: ['job_1'] } });
// A reviewer-agent verdict discloses who reviewed and whether it shares models with the authoring steps.
mutate('Event', examples.event, event => { delete event.data.reviewer; });
mutate('Event', examples.event, event => { event.data.reviewer.independence = 'unknown'; });
mutate('Event', examples.event, event => { event.data.reviewer.models = []; });
mutate('Event', examples.event, event => { event.data.decided_by = 'system'; });
mutate('Event', examples.event, event => { event.data.kind = 'tests'; event.data.job_ids = ['job_1']; });
validate('GateRule', { gate_id: 'review', kind: 'tests', waivable: false, required_test_spec_hashes: [examples.event.data.evidence_hash], required_independence: 'separate_model' }, false);
validate('GateRule', { gate_id: 'review-agent', kind: 'reviewer_agent', waivable: false, required_independence: 'separate_model' });
// Downstream evidence and escape attribution come from principals outside the factory.
for (const outsider of ['agent:reviewer-1', 'operator:support', 'policy:default', 'system']) {
  mutate('MeasurementPlan', examples.measurement_plan, plan => { plan.downstream_observers = [outsider]; });
}
const attribution = { signal_id: 'sig_77', acceptance_id: 'acc_4812_1', attribution_revision: '1', verdict: 'confirmed', reason: 'Incident traced to this revision', evidence_refs: ['https://monitor.example.com/incidents/77'], decided_by: 'client:quality' };
validate('signal_attributedData', attribution);
for (const insider of ['agent:triage', 'operator:support', 'system']) {
  mutate('signal_attributedData', attribution, value => { value.decided_by = insider; });
}
mutate('WorkInput', examples.work, work => { work.accepted_by = 'human:spoofed'; });
mutate('WorkInput', examples.work, work => { work.acceptance_criteria = []; });
validate('WorkInput', { ...examples.work, unit_class: 'U4', acceptance_criteria: [] });
mutate('DecisionInput', examples.decision, decision => { delete decision.human_context; });
mutate('DecisionInput', examples.decision, decision => { decision.human_context.subject = 'client:service'; });
mutate('DecisionInput', examples.decision, decision => { delete decision.target.policy_version; });
mutate('DecisionInput', examples.decision, decision => { decision.gate_id = 'review'; });
mutate('DecisionInput', examples.decision, decision => { decision.decision = 'approve'; });
validate('DecisionInput', { ...examples.decision, decision: 'approve', gate_id: 'review' });
// Signals, attributions and escapes name exactly one subject: an acceptance or an unaccepted merged revision.
const signal = { external_id: 'INC-77', kind: 'incident', acceptance_id: 'acc_4812_1', observed_at: '2026-12-05T10:00:00Z', ref: 'https://monitor.example.com/incidents/77', summary: 'Checkout errors after release' };
validate('SignalInput', signal);
const { acceptance_id: _accepted, ...unacceptedSignal } = signal;
validate('SignalInput', { ...unacceptedSignal, unaccepted_delivery: { delivery_id: 'dlv_4812', delivery_revision: 1 } });
mutate('SignalInput', signal, value => { delete value.acceptance_id; });
mutate('SignalInput', signal, value => { value.unaccepted_delivery = { delivery_id: 'dlv_4812', delivery_revision: 1 }; });
mutate('MetricReport', examples.metric_report, value => { delete value.unaccepted_merged_count; });
const gateRule = { ...examples.test_gate_evidence.rule, waivable: true, waivable_after_failure: true };
validate('GateRule', gateRule);
const testSpecDigests = examples.test_gate_evidence.job_spec_json.map(body =>
  'sha256:' + createHash('sha256').update(body).digest('hex'));
assert.deepEqual(testSpecDigests, gateRule.required_test_spec_hashes);
mutate('GateRule', gateRule, value => { value.waivable = false; });
mutate('GateRule', gateRule, value => { value.kind = 'human'; delete value.required_test_spec_hashes; });
mutate('Event', examples.waived_gate, value => { delete value.data.waived_verdict; });
mutate('Event', examples.event, value => { value.data.waived_verdict = 'fail'; });
validate('Event', examples.historical_merge.update_event);
validate('Event', examples.historical_merge.merge_event);
validate('DeliveryState', examples.historical_merge.delivery_state);
validate('Event', examples.parallel_effect.event);
validate('EffectState', examples.parallel_effect.snapshot_effect);
mutate('delivery_updatedData', examples.historical_merge.update_event.data, value => { delete value.after_acceptance; });
mutate('work_reopenedData', { reason: 'delivery_changed' }, value => { value.acceptance_id = 'acc_4812_1'; });
validate('Counter', '2147483648'); // Beyond the CloudEvents Integer range, safely a string.
validate('Counter', '99999999999999999999');
validate('Counter', '100000000000000000000', false);
const halt = { scope: 'work', work_id: 'wrk_4812', timeout_seconds: 30, reason: 'Operator stop' };
validate('HaltInput', halt);
mutate('HaltInput', halt, value => { delete value.work_id; });
mutate('HaltInput', halt, value => { value.scope = 'factory'; });
const coverage = { profile_id: examples.measurement_plan.profile.profile_id, profile_version: examples.measurement_plan.profile.profile_version, human_inputs: [], coverage_type: 'downstream', unit_classes: ['U1'], source_binding_id: 'bnd_repo_shop', from: '2026-10-01T00:00:00Z', through: '2026-11-01T00:00:00Z', kinds: ['incident', 'revert'], status: 'complete', evidence_ref: 'https://observer.example.com/audit/coverage_1' };
validate('CoverageInput', coverage);
mutate('CoverageInput', coverage, value => { delete value.source_binding_id; });
mutate('CoverageInput', coverage, value => { value.kinds = []; });
validate('CoverageInput', { ...coverage, coverage_type: 'human_input', kinds: [], human_inputs: examples.measurement_plan.profile.required_human_inputs });
mutate('CoverageInput', coverage, value => { value.coverage_type = 'human_input'; });
const mcp = examples.mcp_observability;
assert.equal(examples.local_descriptor.profiles.mcp, true);
assert.deepEqual(mcp.binding_created.data, {
  binding_id: mcp.binding.binding_id,
  revision: mcp.binding.revision,
  kind: mcp.binding_input.kind,
  endpoint: mcp.binding_input.endpoint,
  scopes: mcp.binding_input.scopes,
});
const workKeySchema = api.paths['/v0/work'].post.parameters.find(param => param.name === 'Idempotency-Key').schema;
assert(ajv.validate(workKeySchema, examples.scheduled_work.idempotency_key), ajv.errorsText());
const sourceUpdate = { delivery_revision: 1, head_sha: examples.target.head_sha, status: 'updated', new_head_sha: 'd'.repeat(40), observed_at: '2026-12-01T10:00:00Z', ref: 'https://source.example.com/pull/4812' };
validate('DeliveryObservationInput', sourceUpdate);
mutate('DeliveryObservationInput', sourceUpdate, value => { delete value.new_head_sha; });
const escalation = { escalation_id: 'esc_1', resolution: 'expired', resolved_by: 'system' };
validate('escalation_resolvedData', escalation);
mutate('escalation_resolvedData', escalation, value => { value.answer_ref = 'https://example.com/implicit-approval'; });
const extension = { ...examples.event, type: 'com.example.factory.cache_warmed', data: { cache: 'ready' } };
validate('Event', extension);
mutate('Event', extension, value => { value.type = 'work.vendor_extension'; });
mutate('Event', extension, value => { value.type = 'sfaas.work.accepted'; });
const initialPolicy = { policy_version: 'pol_0', revision: '0', effective_at: '2026-12-01T00:00:00Z', rules: { classes: { U1: { autonomy_target: 'L0', acceptance: 'human', required_gates: [], allowed_binding_ids: [], allowed_tools: [], measurement_plan: examples.measurement_plan, budget: { max_duration_seconds: 7200 } } } } };
validate('Policy', initialPolicy);
validate('SnapshotPage', { snapshot_id: 'snap_1', as_of_sequence: '18342', expires_at: '2026-12-01T09:30:00Z', history_from: '2026-09-01T00:00:00Z', factory_status: 'online', policy: initialPolicy, bindings: [], halts: [], subscriptions: [], work_items: [], next_page: null });

// Static specimen consistency checks, not a lifecycle reducer or factory implementation.
// They check declared state and evidence; they cannot establish actual remote quiescence.
const terminalRuns = new Set(['completed', 'failed', 'interrupted']);
const terminalEffects = new Set(['completed', 'failed', 'cancelled']);
const targetKey = target => JSON.stringify([target.delivery_id, target.delivery_revision, target.head_sha,
  target.acceptance_criteria_hash, target.policy_version, target.plan_revision]);
function checkPinnedPlan(run, unitClass) {
  const { classification, policy } = run;
  assert.equal(run.policy_version, policy.policy_version);
  assert.equal(run.policy_version, classification.policy_version);
  assert.equal(classification.unit_class, unitClass);
  const rules = policy.rules.classes[unitClass];
  assert(rules, 'Run class must be authorized by its pinned policy');
  assert(rules.acceptance !== 'human' || classification.acceptance === 'human', 'Run plan cannot permit policy acceptance when pinned policy requires human acceptance');
  assert.deepEqual(classification.measurement_plan, rules.measurement_plan);
  const planned = new Map(classification.required_gates.map(gate => [gate.gate_id, gate]));
  assert.equal(planned.size, classification.required_gates.length, 'Duplicate gate identity');
  for (const required of rules.required_gates) {
    const gate = planned.get(required.gate_id);
    assert(gate?.kind === required.kind, 'Run plan lost a required policy gate');
    assert(required.waivable || !gate.waivable, 'Plan cannot weaken a non-waivable policy gate');
    assert(required.waivable_after_failure === true || gate.waivable_after_failure !== true, 'Plan cannot expand policy failure-waiver authority (absent means false)');
    if (required.required_independence) {
      assert((independenceRank[gate.required_independence] ?? -1) >= independenceRank[required.required_independence],
        'Plan cannot lower the reviewer independence required by policy');
    }
    if (required.kind === 'tests') {
      assert(required.required_test_spec_hashes.every(hash => gate.required_test_spec_hashes.includes(hash)),
        'Run plan dropped a required test specification');
    }
  }
}
const isAuthoringStep = step => ['implement', 'fix'].includes(step.station);
const sortedStrings = values => [...values].sort();
function evaluationSteps(verdict, runId, planned, steps) {
  assert(planned?.kind === 'evaluation', 'Evaluation gate must be declared in the pinned run plan');
  const assigned = [...steps].filter(([, step]) => step.run_id === runId && step.evaluation_gate_id === verdict.gate_id &&
    targetKey(step.evaluation_target) === targetKey(verdict.target));
  assert(assigned.every(([, step]) => step.closed), 'Evaluation evidence requires finished steps');
  assert.deepEqual(new Set(verdict.evaluation_step_ids), new Set(assigned.map(([id]) => id)),
    'Evaluation must cite every assigned step');
  const modeled = assigned.filter(([, step]) => step.models.size > 0);
  assert(Boolean(verdict.reviewer) === (modeled.length > 0), 'Model-graded evaluation requires reviewer disclosure');
  if (!verdict.reviewer) {
    assert(verdict.verdict !== 'pass' || !planned.required_independence,
      'Evaluation cannot pass an independence requirement without model evidence');
  }
  for (const [, step] of assigned) step.used_as_review_evidence = true;
  return modeled;
}
function checkReviewerIndependence(verdict, runId, planned, steps, authors, evaluated) {
  const { reviewer } = verdict;
  assert.equal(verdict.decided_by, 'agent:' + reviewer.agent_id, 'Reviewer must be the deciding agent');
  const reviews = reviewer.step_ids.map(id => steps.get(id));
  if (evaluated) {
    assert.deepEqual(new Set(reviewer.step_ids), new Set(evaluated.map(([id]) => id)),
      'Evaluation disclosure must cite every model-using evaluation step');
    assert(reviews.some(step => step.agent_id === reviewer.agent_id), 'Deciding evaluator must own a model-using step');
  } else {
    assert(reviews.every(step => step?.run_id === runId && step.agent_id === reviewer.agent_id && step.closed && step.station === 'review'),
      'Reviewer must cite completed steps of the deciding agent in the same run');
  }
  const models = new Set(reviews.flatMap(step => [...step.models]));
  assert.deepEqual(new Set(reviewer.models), models, 'Reviewer models must match logged usage for the cited steps');
  for (const step of reviews) step.used_as_review_evidence = true;
  const reviewers = new Set(reviews.map(step => step.agent_id));
  const sameAgent = authors.some(step => reviewers.has(step.agent_id));
  const sharedModel = authors.some(step => [...step.models].some(model => models.has(model)));
  const actual = sameAgent ? 'same_agent' : sharedModel ? 'shared_model' : 'separate_model';
  assert.equal(reviewer.independence, actual, `Reviewer independence must be ${actual}`);
  if (verdict.verdict === 'pass' && planned?.required_independence) {
    assert(independenceRank[actual] >= independenceRank[planned.required_independence], 'Reviewer is less independent than the gate requires');
  }
}
function checkTestEvidence(verdict, runId, run, jobs) {
  const rule = run?.classification.required_gates.find(gate => gate.gate_id === verdict.gate_id);
  assert(rule?.kind === 'tests', 'Tests gate must be declared in the pinned run plan');
  const digests = verdict.job_ids.map(id => {
    const job = jobs.get(id);
    assert(job?.kind === 'test' && job.status === 'passed' && job.run_id === runId &&
      targetKey(job.target) === targetKey(verdict.target), 'Tests gate requires passed test jobs for its run and target');
    return job.spec_hash;
  });
  assert.deepEqual(digests.sort(), [...rule.required_test_spec_hashes].sort(), 'Tests gate must prove exactly its pinned specification digests');
}
function checkSnapshot(value) {
  for (const work of value.work_items ?? [value]) {
    if (work.classification) {
      assert.equal(work.classification.unit_class, work.unit_class);
      const gates = work.classification.required_gates.map(gate => gate.gate_id);
      assert.equal(new Set(gates).size, gates.length, 'Duplicate gate identity');
    }
    const active = work.runs.filter(run => !terminalRuns.has(run.status));
    assert(active.length <= 1, 'At most one running or quiescing attempt');
    if (work.current_run_id !== null) assert(work.runs.some(run => run.run_id === work.current_run_id));
    if (work.current_target) {
      const current = work.runs.find(run => run.run_id === work.current_run_id);
      assert(current, 'Candidate must identify its current attempt');
      assert.equal(work.current_target.policy_version, current.policy_version);
      assert.equal(work.current_target.plan_revision, current.classification.plan_revision);
      assert.equal(work.current_target.acceptance_criteria_hash, work.acceptance_criteria_hash);
      if (work.state === 'delivered') {
        assert(work.deliveries.some(delivery => delivery.delivery_id === work.current_target.delivery_id &&
          delivery.status !== 'closed'), 'Delivered snapshot requires a delivery that is not closed');
      }
    }
    for (const run of work.runs) {
      checkPinnedPlan(run, work.unit_class);
      if (terminalRuns.has(run.status)) {
        assert(run.steps.every(step => !['running', 'quiescing'].includes(step.status)), 'Terminal run has open steps');
        assert(work.effects.filter(effect => effect.run_id === run.run_id).every(effect => terminalEffects.has(effect.status)), 'Terminal run still has live or unknown effects');
        assert(work.jobs.filter(job => job.run_id === run.run_id).every(job => ['not_started', 'quiescent'].includes(job.execution_status)), 'Terminal run still has unresolved runner execution');
      }
    }
    for (const effect of work.effects) {
      const owner = work.runs.find(run => run.run_id === effect.run_id);
      assert(owner?.steps.some(step => step.step_id === effect.step_id), 'Snapshot effect must name a step in its run');
    }
    const jobs = new Map(work.jobs.map(job => [job.job_id, job]));
    for (const verdict of work.gates.filter(gate => gate.kind === 'tests' && gate.verdict === 'pass')) {
      checkTestEvidence(verdict, verdict.run_id, work.runs.find(run => run.run_id === verdict.run_id), jobs);
    }
    if (work.state === 'accepted') assert.equal(active.length, 0, 'Acceptance requires quiescence');
  }
}
function checkSuccessor(event, before) {
  validate('WorkStateSnapshot', before);
  checkSnapshot(before);
  assert(before.runs.every(run => terminalRuns.has(run.status)), 'Predecessor still running or quiescing');
  assert.equal(event.workid, before.work_id);
  assert.equal(event.runid, event.data.run_id);
  assert.deepEqual(event.data.classification, before.classification);
  checkPinnedPlan(event.data, event.unitclass);
  const prior = before.runs.find(run => run.run_id === before.current_run_id);
  assert(prior, 'Example successor must have a predecessor');
  const proof = event.data.predecessor;
  assert.equal(proof.run_id, prior.run_id);
  assert.equal(proof.outcome, prior.status);
  assert.equal(proof.quiesced_at, prior.quiesced_at);
  assert.equal(proof.terminal_event_id, prior.terminal_event_id);
  assert.equal(event.data.attempt, prior.attempt + 1);
  assert.equal(BigInt(event.workrevision), BigInt(before.revision) + 1n);
}
const revisionKey = value => `${value.delivery_id}/${value.delivery_revision}`;
function recordedBy(event, cutoff) {
  const difference = Date.parse(event.time) - Date.parse(cutoff);
  if (difference !== 0) return difference < 0;
  // Date.parse rounds to milliseconds. Compare the remaining RFC 3339 precision at the boundary.
  const fraction = time => (time.match(/\.(\d+)(?=Z|[+-])/i)?.[1] ?? '').replace(/0+$/, '');
  return fraction(event.time) <= fraction(cutoff);
}
const escapeSubjectKey = data => data.unaccepted_delivery
  ? `delivery:${revisionKey(data.unaccepted_delivery)}`
  : `acceptance:${data.acceptance_id}`;
function checkEscapeEvidence(event, { signals, attributions, escapes, pendingEffects }, resolveSubject) {
  const { data } = event;
  const received = signals.get(data.signal_id);
  const signal = received?.event;
  if (event.type === 'signal.received') {
    assert(!signal, 'Signal identity must be unique');
    const subject = resolveSubject(data, event);
    assert(subject?.measurement_plan.downstream_observers.includes(event.principal),
      'Downstream signal must come from an observer pinned to the subject');
    signals.set(data.signal_id, { event, measurement_plan: subject.measurement_plan });
    return;
  }
  const attribution = attributions.get(data.signal_id);
  if (event.type === 'signal.attributed') {
    assert(!pendingEffects.has(data.signal_id), 'A previous attribution still needs its escape event');
    assert(signal?.workid === event.workid && BigInt(signal.sequence) < BigInt(event.sequence) &&
      escapeSubjectKey(signal.data) === escapeSubjectKey(data),
      'Attribution must name the reported signal and its exact subject');
    const { decided_by } = data;
    assert(event.actor === decided_by && (event.principal === decided_by ||
      (decided_by.startsWith('human:') && event.principal.startsWith('client:'))),
    'Attribution must come from the authenticated external decision authority');
    const assigned = received.measurement_plan.attribution_principals;
    assert(assigned?.includes(event.principal) && assigned.includes(decided_by),
      'Attribution authority must be pinned to the subject');
    assert.equal(BigInt(data.attribution_revision), BigInt(attribution?.data.attribution_revision ?? '0') + 1n,
      'Attribution revisions must advance in order');
    if (data.verdict === 'confirmed') assert(data.evidence_refs.includes(signal.data.ref),
      'Confirmed attribution must cite the original system-of-record evidence');
    attributions.set(data.signal_id, event);
    if ((data.verdict === 'confirmed') !== escapes.has(data.signal_id)) pendingEffects.add(data.signal_id);
    return;
  }
  const previous = escapes.get(data.signal_id);
  if (event.type === 'escape.retracted') {
    assert(previous && escapeSubjectKey(previous) === escapeSubjectKey(data), 'Escape retraction must match the active signal and subject');
  }
  const verdict = event.type === 'escape.recorded' ? 'confirmed' : 'dismissed';
  assert(attribution?.workid === event.workid && BigInt(attribution.sequence) < BigInt(event.sequence) &&
    attribution.data.verdict === verdict &&
    escapeSubjectKey(attribution.data) === escapeSubjectKey(data) && event.causationid === attribution.id &&
    event.commandid === attribution.commandid && recordedBy(attribution, event.time) && recordedBy(event, attribution.time),
  `Escape event must cite the current ${verdict} attribution for this exact subject and command`);
  assert(pendingEffects.delete(data.signal_id), 'Only a change of attribution may emit an escape event');
  if (event.type === 'escape.retracted') {
    escapes.delete(data.signal_id);
    return;
  }
  assert(!previous, 'An active signal cannot be confirmed again without retraction');
  assert.equal(data.observed_at, signal.data.observed_at, 'Escape must preserve the original source observation time');
  const subject = resolveSubject(data, event);
  if (data.acceptance_id) assert.deepEqual(data.target, subject?.target, 'Escape must name the exact accepted evidence target');
  else assert(subject?.head_sha === data.target.head_sha && revisionKey(data.target) === revisionKey(data.unaccepted_delivery),
    'Escape must match the exact unaccepted merge revision and head');
  const gateIds = data.acceptance_id && !subject.first_merge_without_acceptance ? subject.gates.map(gate => gate.gate_id) : [];
  assert.deepEqual(data.gate_ids, gateIds,
    'Escape gate IDs must match the frozen acceptance gates or be empty without acceptance');
  escapes.set(data.signal_id, data);
}
function effectiveCoverage(observations, cutoff) {
  const known = new Map(), replaced = new Set();
  for (const event of observations) {
    validate('Event', event);
    assert.equal(event.type, 'observation.reported');
    if (!recordedBy(event, cutoff)) continue;
    const data = event.data;
    assert(Date.parse(data.from) < Date.parse(data.through), 'Empty or reversed coverage interval');
    assert(!known.has(data.observation_id), 'Duplicate observation identity');
    if (data.supersedes_observation_id) {
      const previous = known.get(data.supersedes_observation_id);
      assert(previous && !replaced.has(data.supersedes_observation_id), 'Correction must reference an earlier, unsuperseded report');
      assert.equal(event.factoryid, previous.factoryid);
      assert.equal(event.principal, previous.principal, 'Another observer cannot erase a gap');
      for (const key of ['profile_id', 'profile_version', 'coverage_type', 'source_binding_id', 'from', 'through']) {
        assert.equal(data[key], previous.data[key], `Correction changes ${key}`);
      }
      for (const key of ['unit_classes', 'kinds', 'human_inputs']) {
        assert.deepEqual([...data[key]].sort(), [...previous.data[key]].sort(), `Correction changes ${key}`);
      }
      replaced.add(data.supersedes_observation_id);
    }
    known.set(data.observation_id, event);
  }
  return [...known.values()].filter(event => !replaced.has(event.data.observation_id));
}
function checkMetric(report, observations = examples.coverage_events) {
  assert(report.escaped_count <= report.denominator);
  assert(report.denominator <= report.mature_count);
  assert(report.unaccepted_merged_escaped_count <= report.unaccepted_merged_count);
  assert.equal(report.unaccepted_merge_refs.length, report.unaccepted_merged_count);
  if (report.escape_rate !== null) assert.equal(report.escape_rate, report.escaped_count / report.denominator);
  const start = Date.parse(report.cohort_start);
  const cohortEnd = Date.parse(report.cohort_end);
  const cutoff = Date.parse(report.observation_cutoff);
  assert(start < cohortEnd);
  const effective = effectiveCoverage(observations, report.observation_cutoff);
  if (report.coverage !== 'complete') return;
  const profile = report.measurement_plan.profile;
  const end = cohortEnd + profile.follow_up_days * 86400000;
  assert(end <= cutoff, 'Mature cohort must have finished follow-up');
  assert.equal(report.denominator, report.mature_count, 'A complete headline cohort cannot hide an uncovered subset');
  for (const principal of report.measurement_plan.downstream_observers) {
    for (const binding of report.source_binding_ids) {
      for (const kind of profile.required_signal_kinds) {
        const matching = effective.filter(event => {
          const d = event.data;
          return event.factoryid === report.factory_id && event.principal === principal && d.coverage_type === 'downstream' &&
            d.profile_id === profile.profile_id && d.profile_version === profile.profile_version &&
            d.source_binding_id === binding && d.unit_classes.includes(report.unit_class) && d.kinds.includes(kind) &&
            Date.parse(d.from) < end && Date.parse(d.through) > start;
        });
        assert(matching.every(event => event.data.status === 'complete'), `Uncorrected ${kind} observation gap from ${principal}`);
        const intervals = matching.map(({data}) => [Date.parse(data.from), Date.parse(data.through)]).sort((a, b) => a[0] - b[0]);
        let coveredThrough = start;
        for (const [from, through] of intervals) {
          assert(from <= coveredThrough, `Gap in ${kind} coverage from ${principal}`);
          coveredThrough = Math.max(coveredThrough, through);
        }
        assert(coveredThrough >= end, `Missing complete ${kind} observation from ${principal} for ${binding}`);
      }
    }
  }
}
function checkMergeAccounting(report, context) {
  const present = (events, types) => events.filter(event => {
    validate('Event', event);
    assert(types.includes(event.type), 'Unexpected event in metric evidence');
    return event.factoryid === report.factory_id && event.unitclass === report.unit_class && recordedBy(event, report.observation_cutoff);
  });
  const mergeEvents = present(context.merges, ['delivery.merged']);
  const acceptances = present(context.acceptances, ['work.accepted']);
  const byAcceptanceId = new Map(acceptances.map(event => [event.data.acceptance_id, event]));
  assert.equal(acceptances.length, byAcceptanceId.size, 'Duplicate acceptance in metric evidence');
  for (const { data } of acceptances) {
    const ids = data.gates.map(gate => gate.gate_id);
    assert.deepEqual(ids, sortedStrings(new Set(ids)), 'Frozen acceptance gates must have unique, ordered IDs');
  }
  for (const event of mergeEvents) {
    const merge = event.data;
    if (merge.acceptance_id_at_merge !== null) {
      const acceptance = byAcceptanceId.get(merge.acceptance_id_at_merge);
      assert(acceptance && revisionKey(acceptance.data.target) === revisionKey(merge) && acceptance.data.target.head_sha === merge.head_sha);
      assert(BigInt(acceptance.sequence) < BigInt(event.sequence) && Date.parse(acceptance.data.accepted_at) <= Date.parse(merge.observed_at),
        'Late acceptance cannot become prior acceptance');
    }
  }
  const merged = mergeEvents.map(event => event.data);
  const unaccepted = merged.filter(m => m.acceptance_id_at_merge === null);
  const inCohort = time => Date.parse(time) >= Date.parse(report.cohort_start) && Date.parse(time) < Date.parse(report.cohort_end);
  const cohort = unaccepted.filter(m => inCohort(m.observed_at));
  assert.equal(new Set(merged.map(revisionKey)).size, merged.length);
  assert.deepEqual(report.unaccepted_merge_refs.map(revisionKey).sort(), cohort.map(revisionKey).sort(), 'First-merge disclosure must reflect merges recorded by cutoff');
  const eligible = acceptances.map(event => event.data).filter(a =>
    !unaccepted.some(m => revisionKey(m) === revisionKey(a.target)) && inCohort(a.accepted_at));
  const normalizePlan = plan => ({
    profile: plan.profile,
    downstream_observers: [...plan.downstream_observers].sort(),
    human_observers: [...plan.human_observers].sort(),
    attribution_principals: [...plan.attribution_principals].sort(),
  });
  const reportPlan = normalizePlan(report.measurement_plan);
  for (const subject of [...cohort, ...eligible]) {
    assert.deepEqual(normalizePlan(subject.measurement_plan), reportPlan, 'Report must match the pinned measurement plan of every cohort revision');
  }
  checkMetric(report, context.observations);
  assert.equal(report.denominator, eligible.length, 'Accepted cohort must reflect acceptances and first merges recorded by cutoff');
  const evidence = { signals: new Map(), attributions: new Map(), escapes: new Map(), pendingEffects: new Set() };
  const mergeByRevision = new Map(mergeEvents.filter(event => event.data.acceptance_id_at_merge === null)
    .map(event => [revisionKey(event.data), event]));
  const resolveSubject = (data, event) => {
    const subject = data.acceptance_id ? byAcceptanceId.get(data.acceptance_id) : mergeByRevision.get(revisionKey(data.unaccepted_delivery));
    if (subject?.workid !== event.workid || BigInt(subject.sequence) >= BigInt(event.sequence)) return;
    if (!data.acceptance_id) return subject.data;
    const merge = mergeByRevision.get(revisionKey(subject.data.target));
    if (merge && BigInt(merge.sequence) < BigInt(event.sequence)) {
      return { ...subject.data, measurement_plan: merge.data.measurement_plan, first_merge_without_acceptance: true };
    }
    return subject.data;
  };
  const escapeEvents = [...present(context.signals, ['signal.received', 'signal.attributed']),
    ...present(context.escapes, ['escape.recorded', 'escape.retracted'])];
  escapeEvents.sort((a, b) => {
    const difference = BigInt(a.sequence) - BigInt(b.sequence);
    return difference < 0n ? -1 : difference > 0n ? 1 : 0;
  });
  for (const event of escapeEvents) checkEscapeEvidence(event, evidence, resolveSubject);
  assert.equal(evidence.pendingEffects.size, 0, 'Attribution must commit its required escape event');
  const confirmed = [...evidence.escapes.values()].map(data => ({
    subject: data.unaccepted_delivery ?? byAcceptanceId.get(data.acceptance_id)?.data.target,
    observedAt: Date.parse(data.observed_at),
  }));
  const hasEscape = (target, start, days) => confirmed.some(({ subject, observedAt }) =>
    subject && revisionKey(subject) === revisionKey(target) && start <= observedAt && observedAt < start + days * 86400000);
  const escaped = cohort.filter(m => hasEscape(m, Date.parse(m.observed_at), m.measurement_plan.profile.follow_up_days));
  assert.equal(report.unaccepted_merged_escaped_count, escaped.length, 'Current first-merge escape count must reflect retractions at cutoff');
  const escapedAcceptances = eligible.filter(a => hasEscape(a.target, Date.parse(a.accepted_at), a.measurement_plan.profile.follow_up_days));
  assert.equal(report.escaped_count, escapedAcceptances.length, 'Accepted escape count must reflect retractions at cutoff');
}
function checkDescriptor(descriptor) {
  assert.equal(descriptor.schema_url, schemaUrl, 'Descriptor example must link to the public JSON Schema');
  assert.equal(descriptor.openapi_url, openapiUrl, 'Descriptor example must link to the public OpenAPI document');
  const scopes = new Set(descriptor.auth.scopes);
  for (const [path, methods] of Object.entries(api.paths)) {
    if (path === '/v0/events/stream' && !descriptor.event_delivery.includes('sse')) continue;
    if (path.startsWith('/v0/sessions') && !descriptor.profiles.interaction) continue;
    if (path.startsWith('/v0/subscriptions') && !descriptor.event_delivery.includes('webhook')) continue;
    for (const operation of Object.values(methods)) {
      if ([operation['x-sfaas-profile'], operation['x-sfaas-requires-profile']].includes('source_management') &&
          !descriptor.profiles.source_management) continue;
      if (operation['x-sfaas-requires-capability'] === 'private_access' &&
          !descriptor.profiles.source_management?.private_access) continue;
      for (const required of operation.security[0]?.oauth2 ?? []) assert(scopes.has(required), `Descriptor missing scope ${required} for ${path}`);
    }
  }
}
function checkRepair(input) {
  validate('RepairSubject', input.repair_of);
  if (input.repair_of.acceptance_id) assert.equal(input.repair_of.acceptance_id, examples.original_acceptance.acceptance_id);
  else {
    assert.deepEqual(input.repair_of.unaccepted_delivery, { delivery_id: examples.merge_record.delivery_id, delivery_revision: examples.merge_record.delivery_revision });
    assert.equal(examples.merge_record.acceptance_id_at_merge, null);
  }
  assert.equal(input.source_binding_id, examples.work.source_binding_id);
  assert.equal(input.unit_class, 'U1');
  assert(input.budget.max_duration_seconds > 0);
  assert(!('received_at' in input), 'A repair cannot rewrite the original receipt time');
}
function checkRepairExchange(problem, exchange) {
  const operation = api.paths[exchange.path][exchange.method.toLowerCase()];
  for (const parameter of operation.parameters.filter(p => p.required && p.in === 'header')) {
    const header = exchange.request_headers[parameter.name];
    assert(ajv.validate(parameter.schema, header), `Invalid example header: ${parameter.name}`);
  }
  const response = operation.responses[exchange.response.status];
  assert(response, 'Example response status must be declared in OpenAPI');
  const definition = api.components.responses[response.$ref.split('/').at(-1)];
  const media = definition.content[exchange.response.content_type];
  assert(media, 'Example response media type must be declared in OpenAPI');
  const request = operation.requestBody.content[exchange.request_headers['Content-Type']];
  assert(request, 'Example request media type must be declared in OpenAPI');
  validate(request.schema.$ref.split('/').at(-1), exchange.request);
  validate(media.schema.$ref.split('/').at(-1), problem);
  assert.equal(problem.status, exchange.response.status);
  assert.throws(() => checkRepair(exchange.request), 'The repair link must fail before intake');
}
function checkWaiver(input, classification, scopes = ['waivers:write'], currentVerdict = 'pending', policyRules = examples.delivered_work.runs.at(-1).policy.rules.classes.U1) {
  assert(scopes.includes('waivers:write'), 'decisions:write does not grant waiver authority');
  const gate = classification.required_gates.find(gate => gate.gate_id === input.gate_id);
  assert(gate?.waivable, 'Gate is absent or not waivable');
  assert(['pending', 'fail'].includes(currentVerdict), 'Only a pending or failed verdict can be waived');
  const policyGate = policyRules.required_gates.find(rule => rule.gate_id === gate.gate_id);
  assert(policyGate?.waivable, 'Pinned policy must authorize waiver');
  if (currentVerdict === 'fail') assert(gate.waivable_after_failure === true && policyGate.waivable_after_failure === true && gate.kind !== 'human', 'Both pinned policy and plan must permit failure waiver');
  assert.equal(input.target.policy_version, classification.policy_version);
  assert.equal(input.target.plan_revision, classification.plan_revision);
  assert.deepEqual(input.target, examples.target);
}
function checkInteractiveWork(work, session) {
  const { session_id, workspace_path, parts } = work.interaction;
  assert.equal(session_id, session.session_id, 'Prompt must name the session');
  const workspace = session.workspaces.find(entry => entry.source_binding_id === work.source_binding_id && entry.path === workspace_path);
  assert(workspace, 'Work must target an authorized session workspace');
  checkWorkspaceBase(work, workspace);
  checkInteractionMedia(parts);
}
function checkWorkspaceBase(work, workspace) {
  if (work.base_sha && workspace.base_sha) {
    assert.equal(work.base_sha, workspace.base_sha, 'Explicit work base must match its pinned workspace');
  }
}
function checkInteractionMedia(parts) {
  const profile = examples.interaction.descriptor.profiles.interaction;
  for (const part of parts.filter(part => part.type !== 'text')) {
    assert(profile[part.type + '_media_types'].includes(part.media_type), 'Attachment must use advertised media');
    const decoded = Buffer.from(part.data, 'base64');
    assert.equal(decoded.toString('base64'), part.data, 'Attachment must use canonical padded base64');
    assert(decoded.length <= profile.max_attachment_bytes, 'Attachment exceeds the decoded size limit');
  }
}
function checkListPage(page, context, kind) {
  const { query, pages, visible_ids } = context;
  const sessions = kind === 'session';
  const id = sessions ? 'session_id' : 'work_id';
  const items = sessions ? 'sessions' : 'work_items';
  const date = sessions ? 'updated_at' : 'received_at';
  validate(sessions ? 'SessionListQuery' : 'WorkListQuery', query);
  const matches = item => {
    if (!visible_ids.includes(item[id])) return false;
    if (sessions) {
      const sourceIds = query.source_binding_ids ?? (query.source_binding_id ? [query.source_binding_id] : []);
      if (!sourceIds.length) return true;
      const bound = sourceIds.map(sourceId => (!context.visible_source_ids || context.visible_source_ids.includes(sourceId)) &&
        item.workspaces.some(workspace =>
          workspace.source_binding_id === sourceId && (!query.workspace_path || workspace.path === query.workspace_path)));
      return query.source_match === 'all' ? bound.every(Boolean) : bound.some(Boolean);
    }
    return (!query.source_binding_id || item.source_binding_id === query.source_binding_id) &&
      (!query.state || item.state === query.state) &&
      (!query.session_id || item.interaction?.session_id === query.session_id) &&
      (!query.group_id || item.interaction?.group_id === query.group_id);
  };
  const expected = [...context[sessions ? 'sessions' : 'work']].filter(matches).sort((a, b) =>
    Date.parse(b[date]) - Date.parse(a[date]) || (a[id] > b[id]) - (a[id] < b[id]));
  const limit = query.limit ?? 25;
  const selected = [page, ...pages.slice(1)];
  assert.deepEqual(selected.flatMap(part => part[items]), expected, 'Server-side list filters and ordering must select the exact authorized items');
  assert.equal(selected.length, Math.max(1, Math.ceil(expected.length / limit)), 'Pagination must use the requested limit');
  const cursors = new Set();
  for (const [index, part] of selected.entries()) {
    validate(sessions ? 'SessionListPage' : 'WorkListPage', part);
    assert.deepEqual(part[items], expected.slice(index * limit, (index + 1) * limit), 'Each cursor must resume the same stable list');
    assert.equal(part.as_of_sequence, page.as_of_sequence, 'Cursor cannot change the high watermark');
    assert.equal(part.expires_at, page.expires_at, 'Cursor cannot extend its view lifetime');
    assert.equal(part.next_cursor === null, index === selected.length - 1, 'Only the last page has no continuation token');
    if (part.next_cursor !== null) {
      assert(!cursors.has(part.next_cursor), 'Cursor must advance the list');
      cursors.add(part.next_cursor);
      validate(sessions ? 'SessionListQuery' : 'WorkListQuery', { cursor: part.next_cursor });
    }
  }
}
function checkInstructionApplication(message, context) {
  const { before, input, audit } = context;
  validate('SessionMessageInput', input);
  assert.equal(message.status, 'applied', 'An applied instruction needs a terminal status');
  assert.equal(message.work_id, input.work_id);
  assert.equal(message.run_id, input.run_id);
  assert.equal(message.actor, input.human_context.subject);
  assert.deepEqual(message.parts, input.parts);
  checkInteractionMedia(input.parts);
  assert(before.work_state === 'running' && before.run_status === 'running' &&
    before.work_id === message.work_id && before.run_id === message.run_id && !before.halted,
    'An instruction may only apply to the authorized active run');
  validate('Event', audit.touch);
  assert.equal(audit.touch.type, 'human.touch');
  assert.equal(audit.touch.commandid, audit.command_id);
  assert.equal(audit.touch.workid, message.work_id);
  assert.equal(audit.touch.runid, message.run_id);
  assert.equal(audit.touch.data.human, message.actor);
  assert.equal(audit.touch.data.identity_assurance, 'verified');
  assert.equal(audit.touch.data.touch, 'clarify');
}
function checkSessionTranscript(interaction) {
  const { session, instruction_input, comment_input, messages, session_events, transcript, work_list } = interaction;
  validate('Session', session);
  validate('SessionMessageInput', instruction_input);
  validate('SessionMessageInput', comment_input);
  validate('SessionMessageListPage', transcript);
  for (const message of Object.values(messages)) validate('SessionMessage', message);
  assert.equal(messages.comment.reply_to_message_id, messages.response.message_id);
  assert.equal(messages.comment.work_id, messages.response.work_id);
  assert.equal(messages.comment.run_id, messages.response.run_id);
  const projected = new Map();
  for (const [index, event] of session_events.entries()) {
    validate('SessionEvent', event);
    assert.equal(event.sequence, String(index + 1));
    const { message } = event;
    const previous = projected.get(message.message_id);
    const work = work_list.work.find(work => work.work_id === message.work_id);
    assert.equal(work?.interaction?.session_id, session.session_id, 'Session update must belong to session work');
    if (message.kind === 'prompt') assert.equal(work.interaction.prompt_message_id, message.message_id);
    if (event.type === 'message.created') {
      assert(!previous, 'A message is created once');
    } else {
      assert.equal(previous?.status, 'queued', 'Only a queued instruction can change status');
      const { status: _status, reason: _reason, ...identity } = message;
      const { status: _previousStatus, ...previousIdentity } = previous;
      assert.deepEqual(identity, previousIdentity);
    }
    projected.set(message.message_id, message);
  }
  assert.equal(transcript.as_of_sequence, session_events.at(-1).sequence);
  assert.deepEqual(transcript.messages, [...projected.values()], 'Session replay and paginated transcript must agree');
}
function checkDependencyGraph(edges) {
  const visited = new Set(), active = new Set();
  const visit = id => {
    if (visited.has(id)) return;
    assert(!active.has(id), 'Group dependencies must be acyclic');
    active.add(id);
    for (const upstream of edges.get(id)) {
      assert(upstream !== id, 'A member cannot depend on itself');
      assert(edges.has(upstream), 'A dependency must be in the same group');
      visit(upstream);
    }
    active.delete(id);
    visited.add(id);
  };
  for (const id of edges.keys()) visit(id);
}
function checkDependencyPins(member, pins, members) {
  const expected = (member.depends_on ?? []).map(workId => {
    const upstream = members.get(workId);
    assert(upstream?.state === 'delivered' && upstream.delivery?.status === 'open',
      'A dependency must have a ready upstream delivery');
    return { work_id: workId, run_id: upstream.delivery.run_id, target: upstream.delivery.target };
  });
  assert.deepEqual(sortedGroupTargets(pins ?? []), sortedGroupTargets(expected),
    'Dependency pins must match the exact prerequisite deliveries');
}
function checkDependentStart(event, context) {
  assert.equal(event.type, 'run.started');
  const members = new Map(context.group.members.map(member => [member.work_id, member]));
  const member = members.get(event.workid);
  assert(member && ['classified', 'running', 'reopened'].includes(member.state));
  assert(context.prior_run_status === null || terminalRuns.has(context.prior_run_status), 'The prior run must be quiescent');
  for (const id of member.depends_on ?? []) {
    assert(context.upstream_gates.some(entry => entry.work_id === id && entry.gates_satisfied), 'A dependency needs a ready upstream delivery with current gate evidence');
  }
  checkDependencyPins(member, event.data.dependencies, members);
}
function checkDependencyStop(event, { member, upstream }) {
  assert.equal(event.workid, member.work_id);
  assert.equal(event.data.dependency_work_id, upstream.work_id);
  assert(event.causationid, 'Derived dependency events must cite the upstream event');
  assert(member.depends_on.includes(upstream.work_id), 'A stop must name a direct prerequisite');
  if (event.type === 'work.failed') {
    assert.equal(event.data.reason, 'dependency_failed');
    assert(['failed', 'cancelled', 'rejected'].includes(upstream.state), 'Dependency failure requires a terminally unsuccessful prerequisite');
  } else {
    assert.equal(event.type, 'work.reopened');
    assert.equal(event.data.reason, 'dependency_changed');
    assert.equal(member.state, 'delivered');
    assert(upstream.state !== 'delivered' || upstream.delivery?.status !== 'open' ||
      !member.delivery.dependencies.some(pin => pin.work_id === upstream.work_id &&
        pin.run_id === upstream.delivery.run_id && targetKey(pin.target) === targetKey(upstream.delivery.target)),
    'Reopening requires a previously pinned prerequisite delivery to have changed');
  }
}
function checkAdapterDelivery(event) {
  const { binding, base_manifest, candidate_manifest } = examples.adapter_source;
  validate('Binding', binding);
  assert.equal(event.type, 'delivery.created');
  assert.equal(event.data.source_binding_id, binding.binding_id);
  assert.equal(event.data.change_request_kind, 'review_artifact');
  for (const [field, manifest] of [['base_sha', base_manifest], ['head_sha', candidate_manifest]]) {
    validate('SourceRevisionManifest', manifest);
    assert.equal(manifest.source_kind, binding.source_kind);
    // Example manifest properties are flat ASCII strings. Key order yields their RFC 8785 bytes.
    const canonical = JSON.stringify(manifest, Object.keys(manifest).sort());
    assert.equal(event.data[field], createHash('sha256').update(canonical).digest('hex'), 'Wire revision key must match its manifest digest');
  }
}
function checkSourceRegistration(input, context) {
  const { descriptor, approved_urls, local_roots, import_receipt, import_owned, now } = context;
  const { providers, origins } = descriptor.profiles.source_management;
  assert(providers.includes(input.provider) && origins.includes(input.origin.kind) &&
    descriptor.source_kinds.includes(input.source_kind), 'Source provider, origin and kind must be advertised');
  if (input.origin.kind === 'remote') {
    if (input.origin.grant_id) {
      const { grant, assignee_principals, principal, upstream_access } = context;
      assert(descriptor.profiles.source_management.private_access, 'Private source access must be advertised');
      assert(grant?.grant_id === input.origin.grant_id && grant.status === 'active' && assignee_principals.includes(principal),
        'Grant must be active and assigned for use by this principal');
      assert(grant.expires_at === null || Date.parse(grant.expires_at) > Date.parse(now), 'Grant must still be unexpired');
      assert(grant.provider === input.provider && grant.source_kind === input.source_kind, 'Grant must match the source provider and kind');
      assert(upstream_access, 'Grant must still provide access at the provider');
      assert.equal(grant.access.state, 'connected', 'Grant registration requires verified connected access');
      return;
    }
    assert(approved_urls.includes(input.origin.url), 'Remote source must be operator-approved');
  } else if (input.origin.kind === 'local') {
    assert(local_roots.includes(input.origin.root_id), 'Local source must use an approved root');
  } else {
    assert(import_owned && input.origin.import_id === import_receipt.import_id &&
      Date.parse(import_receipt.expires_at) > Date.parse(now), 'Source import must be owned, unused and unexpired');
  }
}
function checkGrantPublication(grant, context) {
  const { input, connection, principal, now, event } = context;
  validate('SourceGrantInput', input);
  validate('Event', event);
  assert.equal(input.connection_id, connection.connection_id);
  assert(connection.managers.includes(principal), 'Only assigned connection managers can publish grants');
  assert(connection.upstream_access, 'Grant publication requires verified upstream access');
  assert(input.permissions.every(permission => connection.permissions.includes(permission)), 'Grant cannot exceed approved connection permissions');
  assert(input.assignee_principals.every(assignee => connection.allowed_assignees.includes(assignee)), 'Each grant assignee must be approved');
  const expiries = [input.expires_at, connection.expires_at].filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b));
  assert.equal(grant.expires_at, expiries[0] ?? null, 'Grant expiry cannot exceed the requested or connection expiry');
  assert(grant.expires_at === null || Date.parse(grant.expires_at) > Date.parse(now), 'Published grant must be usable now');
  assert.equal(grant.status, 'active');
  assert.equal(grant.access.state, 'connected');
  assert.equal(grant.revision, '1');
  assert.equal(grant.repository_label, connection.repository_label);
  assert.equal(grant.provider, connection.provider);
  assert.equal(grant.source_kind, connection.source_kind);
  assert.deepEqual(new Set(grant.permissions), new Set(input.permissions));
  const { repository_label, status, ...data } = grant;
  assert.equal(event.type, 'source_grant.created');
  assert.deepEqual(event.data, data);
}
function checkGrantListing(page, { grants, assigned_ids, query }) {
  validate('SourceGrantListQuery', query);
  const expected = grants.filter(grant => assigned_ids.includes(grant.grant_id) && grant.status === (query.status ?? 'active'));
  expected.sort((a, b) => (a.grant_id > b.grant_id) - (a.grant_id < b.grant_id));
  const limit = query.limit ?? 25;
  assert.deepEqual(page.grants, expected.slice(0, limit), 'Grant list must filter and authorize before paging');
  assert.equal(page.next_cursor === null, expected.length <= limit);
}
function checkGrantAttachment(source, { input, registration, binding, event }) {
  validate('SourceInput', input);
  validate('Binding', binding);
  validate('Event', event);
  checkSourceRegistration(input, registration);
  assert.equal(source.grant_id, input.origin.grant_id);
  assert.equal(source.source_binding_id, binding.binding_id);
  assert.equal(source.revision, binding.revision);
  assert.equal(source.provider, input.provider);
  assert.equal(source.source_kind, input.source_kind);
  assert.equal(source.status, 'active');
  assert.equal(binding.source_grant_id, source.grant_id, 'Binding must keep the selected private grant');
  assert.deepEqual(source.permissions, registration.grant.permissions);
  assert.equal(event.type, 'binding.created');
  const { status, ...bindingData } = binding;
  assert.deepEqual(event.data, bindingData);
}
function activeGrantBindings(bindings, grantId) {
  return bindings.filter(binding => binding.status === 'active' && binding.source_grant_id === grantId)
    .sort((a, b) => (a.binding_id > b.binding_id) - (a.binding_id < b.binding_id));
}
function checkGrantRevocation(receipt, context) {
  const { before, bindings, events, reason, principal, managers, if_match, now, provider_revoked } = context;
  assert.equal(before.status, 'active');
  if (reason === 'factory_revoked') {
    assert(managers.includes(principal), 'Factory revocation requires grant management authority');
    assert.equal(if_match, '"' + before.revision + '"', 'Grant revocation requires the current grant revision');
    if (context.confirmation) {
      checkGrantRevocationPreviewConfirmation(context.confirmation.token, { ...context.confirmation, current:context });
    }
  } else if (reason === 'provider_revoked') {
    assert(provider_revoked, 'Provider revocation requires verified upstream access loss');
  } else {
    assert.equal(reason,'expired');
    assert(before.expires_at && Date.parse(before.expires_at) <= Date.parse(now), 'Expiry fence requires a grant past its expiry');
  }
  const revision = String(BigInt(before.revision) + 1n);
  const access = { state:'revoked', reason, observed_at:events[0]?.time, credential_expires_at:null };
  assert.deepEqual(receipt.grant, { ...before, status:'revoked', revision, access });
  const linked = activeGrantBindings(bindings, before.grant_id);
  const ids = linked.map(binding => binding.binding_id);
  assert.deepEqual(receipt.revoked_binding_ids, ids, 'Receipt must include every active binding of the grant only');
  assert.deepEqual(events.map(event => event.type), ['source_grant.revoked', ...linked.map(() => 'binding.revoked')],
    'Grant and linked binding fences must be recorded together');
  for (const event of events) validate('Event', event);
  if (reason !== 'factory_revoked') assert.equal(events[0].actor, 'system');
  if (reason === 'expired') assert(Date.parse(events[0].time) >= Date.parse(before.expires_at), 'Expiry must be recorded at or after the grant expiry');
  assert.deepEqual(events[0].data, { grant_id: before.grant_id, revision, reason, revoked_binding_ids: ids });
  for (const [index, binding] of linked.entries()) {
    const event = events[index + 1];
    assert.equal(event.commandid, events[0].commandid);
    assert.equal(event.causationid, events[0].id);
    assert.equal(event.data.binding_id, binding.binding_id);
    assert.equal(event.data.revision, String(BigInt(binding.revision) + 1n));
    assert.equal(event.data.revocation_cause, 'source_grant');
    assert.equal(event.data.source_grant_id, before.grant_id);
    assert.deepEqual(event.data.remaining_effect_ids, binding.remaining_effect_ids, 'Revocation must retain all unresolved effects');
  }
  if (context.confirmation) {
    checkRevocationInterruptions(grantRevocationImpact(context).run_interruptions, events, context.interruption_events);
  }
}
function checkRevocationInterruptions(affected, events, requests) {
  const expected = affected.filter(run => run.action === 'request_interruption');
  for (const event of requests) validate('Event', event);
  const actual = requests.map(event => {
    assert.equal(event.type, 'run.interruption_requested');
    assert.equal(event.commandid, events[0].commandid);
    assert.equal(event.data.interruption.reason, 'binding_revoked');
    return { work_id:event.workid, run_id:event.runid, cause:event.causationid };
  }).sort(compareRunIds);
  assert.deepEqual(actual, expected.map(run => ({ work_id:run.work_id, run_id:run.run_id,
    cause:events.find(event => event.type === 'binding.revoked' && event.data.binding_id === run.binding_id).id })),
  'Revocation must request interruption exactly for the previewed running attempts');
}
function checkSourceGrantProposal(input, context) {
  const { before, binding_before, previous_grant, proposed, managers, principal, source_principals,
    if_match, now, source_target } = context;
  validate('Source', before);
  validate('Binding', binding_before);
  validate('SourceGrant', previous_grant);
  validate('SourceGrant', proposed.grant);
  assert(managers.includes(principal), 'Replacing access requires source management authority');
  assert.equal(if_match, '"' + before.revision + '"', 'Grant replacement needs the current binding revision');
  assert(before.status === 'revoked' && before.revocation_cause === 'source_grant' && previous_grant.status === 'revoked',
    'Only a source fenced by its previous grant can be reattached');
  assert.equal(before.grant_id, previous_grant.grant_id);
  assert.equal(binding_before.binding_id, before.source_binding_id);
  assert.equal(binding_before.source_grant_id, previous_grant.grant_id);
  assert.equal(binding_before.revocation_cause, before.revocation_cause);
  assert.equal(input.grant_id, proposed.grant.grant_id);
  assert.notEqual(input.grant_id, previous_grant.grant_id, 'Replacement must use a different approved grant');
  assert(proposed.grant.status === 'active' && proposed.grant.access.state === 'connected' &&
    (proposed.grant.expires_at === null || Date.parse(proposed.grant.expires_at) > Date.parse(now)),
    'Replacement requires a usable unexpired grant');
  assert(proposed.assignees.includes(principal), 'Caller must be assigned to use the replacement grant');
  assert(proposed.verified && proposed.verified_generation === proposed.current_generation,
    'Replacement must verify the current provider connection');
  assert.equal(proposed.grant.provider, before.provider);
  assert.equal(proposed.grant.source_kind, before.source_kind);
  for (const field of ['provider_instance', 'repository_id', 'path']) {
    assert.equal(proposed.target[field], source_target[field], 'New grant must cover the exact upstream repository and path');
  }
  const mode = input.access_mode ?? 'preserve';
  const permissions = before.permissions.filter(permission => proposed.grant.permissions.includes(permission));
  if (mode === 'preserve') {
    assert.deepEqual(permissions, before.permissions, 'New grant must cover existing source permissions and principal assignments');
    assert(source_principals.every(identity => proposed.assignees.includes(identity)),
      'New grant must cover existing source permissions and principal assignments');
  } else {
    assert(input.assignee_principals.every(identity =>
      proposed.assignees.includes(identity) && context.delegable_assignees.includes(identity)),
    'Replacement assignees must be authorized on the source and new grant');
  }
  return { mode, permissions, assignees: input.assignee_principals ?? source_principals };
}
function checkSourceGrantReplacement(source, context) {
  const { before, binding_before, binding_after, input, event, retained_before, retained_after } = context;
  validate('SourceGrantReplacementInput', input);
  validate('Binding', binding_after);
  validate('Event', event);
  const { mode, permissions, assignees } = checkSourceGrantProposal(input, context);
  const revision = String(BigInt(before.revision) + 1n);
  const { revocation_cause: sourceCause, ...sourceIdentity } = before;
  const { revocation_cause: bindingCause, ...bindingIdentity } = binding_before;
  assert.deepEqual(source, { ...sourceIdentity, grant_id:input.grant_id, status:'active', revision, permissions },
    'Replacement must preserve the registered source, permissions and refs');
  assert.deepEqual(binding_after, { ...bindingIdentity, source_grant_id:input.grant_id, status:'active', revision,
    scopes:mode === 'preserve' ? binding_before.scopes : permissions },
    'Replacement must preserve the binding identity and scopes');
  for (const retained of [retained_before, retained_after]) {
    validate('Session', retained.session);
    validate('WorkSummary', retained.work);
    assert(retained.session.workspaces.some(workspace => workspace.source_binding_id === before.source_binding_id));
    assert.equal(retained.work.source_binding_id, before.source_binding_id);
  }
  assert.deepEqual(retained_after, retained_before, 'Replacement must preserve sessions, workspace pins and work history');
  assert.equal(event.type, 'source.grant_replaced');
  assert.deepEqual(event.data, { source_binding_id:before.source_binding_id, previous_grant_id:before.grant_id,
    grant_id:input.grant_id, revision, access_mode:mode, permissions });
  if (context.confirmation) {
    checkSourceGrantPreviewConfirmation(input, { ...context.confirmation, current:context });
  }
  if (context.impacts) {
    checkReplacementImpacts(source, assignees, before.permissions, event, context.impacts);
  }
}
function sourceReader(sourceId, assignees, otherReaders) {
  return (identity, bindingId) => (bindingId === sourceId ? assignees : otherReaders[bindingId] ?? []).includes(identity);
}
function sessionAudiences(sessions, canRead) {
  return new Map(sessions.map(({ session, participants }) => {
    validate('Session', session);
    const readers = participants.filter(identity =>
      session.workspaces.every(workspace => canRead(identity, workspace.source_binding_id)));
    return [session.session_id, readers];
  }));
}
function sessionAccessLosses(prior, next) {
  return [...prior].map(([session_id, principals]) =>
    ({ session_id, principals:principals.filter(identity => !next.get(session_id).includes(identity)).sort() }))
    .filter(row => row.principals.length)
    .sort((left, right) => (left.session_id > right.session_id) - (left.session_id < right.session_id));
}
function replacementStops(source, audiences, canRead, previousPermissions, work, affectedSessions) {
  const direct = new Map();
  const active = work.filter(item => !schema['x-terminal-work-states'].includes(item.state));
  for (const item of active) {
    if (item.source_binding_id !== source.source_binding_id && !affectedSessions.has(item.session_id)) continue;
    const required = item.permissions ?? previousPermissions;
    if (!item.principal) {
      direct.set(item.work_id, { source_access_failure:'authorization_unverifiable' });
    } else if (!canRead(item.principal, item.source_binding_id) ||
        (item.session_id && !audiences.get(item.session_id).includes(item.principal))) {
      direct.set(item.work_id, { source_access_failure:'principal_removed' });
    } else if (item.source_binding_id === source.source_binding_id && required.some(permission => !source.permissions.includes(permission))) {
      direct.set(item.work_id, { source_access_failure:'permissions_removed' });
    }
  }
  return replacementStopClosure(active, direct);
}
function replacementStopClosure(active, direct) {
  const stopped = transitiveWorkIds(active, direct.keys());
  return active.filter(item => stopped.has(item.work_id)).map(({ work_id, state, depends_on }) =>
    direct.has(work_id)
      ? { work_id, state, reason:'source_access_reduced', ...direct.get(work_id) }
      : { work_id, state, reason:'dependency_failed', dependency_work_id:depends_on.filter(id => stopped.has(id)).sort()[0] })
    .sort((left, right) => (left.work_id > right.work_id) - (left.work_id < right.work_id));
}
function transitiveWorkIds(active, roots) {
  const stopped = new Set(roots);
  let size;
  do {
    size = stopped.size;
    for (const item of active) {
      if (item.depends_on?.some(id => stopped.has(id))) stopped.add(item.work_id);
    }
  } while (size !== stopped.size);
  return stopped;
}
function sessionsUsingSource(sessions, sourceId) {
  return new Set(sessions.filter(({ session }) =>
    session.workspaces.some(workspace => workspace.source_binding_id === sourceId)).map(({ session }) => session.session_id));
}
function checkReplacementImpacts(source, assignees, previousPermissions, event, impacts) {
  const { sessions, work, other_readers, visible_history, failure_events } = impacts;
  const canRead = sourceReader(source.source_binding_id, assignees, other_readers);
  const audiences = sessionAudiences(sessions, canRead);
  assert.deepEqual(visible_history, Object.fromEntries(audiences), 'Existing history requires the original audience and current read on all sources');
  const affected = sessionsUsingSource(sessions, source.source_binding_id);
  const failures = new Map(replacementStops(source, audiences, canRead, previousPermissions, work, affected)
    .map(stop => [stop.work_id, stop]));
  const observed = new Set();
  for (const failure of failure_events) {
    validate('Event', failure);
    assert.equal(failure.type, 'work.failed');
    assert.equal(failure.commandid, event.commandid);
    const expected = failures.get(failure.workid);
    assert(!observed.has(failure.workid) && expected?.reason === failure.data.reason,
      'Replacement may fail only affected work under its original authorization');
    if (expected.reason === 'source_access_reduced') {
      assert.equal(failure.data.source_binding_id, source.source_binding_id);
      assert.equal(failure.causationid, event.id);
      assert.equal(expected.source_access_failure, failure.data.source_access_failure);
    } else {
      const prerequisite = failure_events.find(item => item.workid === expected.dependency_work_id);
      assert.equal(failure.data.dependency_work_id, expected.dependency_work_id);
      assert.equal(failure.causationid, prerequisite?.id);
    }
    observed.add(failure.workid);
  }
  assert.deepEqual(observed, new Set(failures.keys()), 'Replacement must fail every affected work item that lost authorization');
}
function replacementPreviewImpact(plan, context) {
  const { before, proposed, source_principals, impacts } = context;
  const { sessions, work, other_readers } = impacts;
  const { mode, permissions, assignees } = checkSourceGrantProposal(plan, context);
  const sourceId = before.source_binding_id;
  const prior = sessionAudiences(sessions, sourceReader(sourceId, source_principals, other_readers));
  const canRead = sourceReader(sourceId, assignees, other_readers);
  const next = sessionAudiences(sessions, canRead);
  const losses = sessionAccessLosses(prior, next);
  const stops = mode === 'preserve' ? [] : replacementStops({ ...before, permissions }, next, canRead, before.permissions, work,
    sessionsUsingSource(sessions, sourceId));
  return { source_binding_id:sourceId, source_revision:before.revision, grant_id:plan.grant_id, grant_revision:proposed.grant.revision,
    permissions, session_access_losses:losses, work_stops:stops };
}
function checkPreviewWindow(expiresAt, now, grantExpiresAt) {
  const duration = Date.parse(expiresAt) - Date.parse(now);
  assert(duration > 0 && duration <= 300000 &&
    (grantExpiresAt === null || Date.parse(expiresAt) <= Date.parse(grantExpiresAt)),
    'Preview expiry must be within its confirmation window and grant lifetime');
}
function checkSourceGrantPreview(preview, context) {
  const { input, disclosure, now, proposed } = context;
  validate('SourceGrantReplacementPlan', input);
  const impact = replacementPreviewImpact(input, context);
  const session_access_losses = impact.session_access_losses.filter(row => disclosure.session_ids.includes(row.session_id));
  const work_stops = impact.work_stops.filter(row => disclosure.work_ids.includes(row.work_id)).map(row => {
    if (!row.dependency_work_id || disclosure.work_ids.includes(row.dependency_work_id)) return row;
    const { dependency_work_id, ...safeRow } = row;
    return safeRow;
  });
  const { preview_token, expires_at, ...projection } = preview;
  checkPreviewWindow(expires_at, now, proposed.grant.expires_at);
  assert.deepEqual(projection, { ...impact, visibility:'authorized_only', session_access_losses, work_stops },
    'Preview must show only authorized session losses and work stops');
}
function normalizedReplacementPlan(input) {
  const { grant_id, access_mode = 'preserve', assignee_principals } = input;
  return { grant_id, access_mode, ...(assignee_principals ? { assignee_principals:[...assignee_principals].sort() } : {}) };
}
function checkSourceGrantPreviewConfirmation(input, { preview, issued, current }) {
  assert.equal(input.preview_token, preview.preview_token, 'Confirmation needs the preview token');
  assert(Date.parse(current.now) < Date.parse(preview.expires_at), 'Preview token has expired');
  assert.equal(current.factoryid, issued.factoryid, 'Preview token is bound to the factory');
  assert.equal(current.principal, issued.principal, 'Preview token is bound to the caller');
  assert.deepEqual(normalizedReplacementPlan(input), normalizedReplacementPlan(issued.input),
    'Confirmation must match the previewed plan');
  assert.deepEqual(current.disclosure, issued.disclosure, 'Preview disclosure authority has changed');
  assert.deepEqual(replacementPreviewImpact(input, current), replacementPreviewImpact(issued.input, issued),
    'Confirmation requires the same revisions and full replacement impact');
}
function compareSourceBindingIds(a, b) {
  return (a.source_binding_id > b.source_binding_id) - (a.source_binding_id < b.source_binding_id);
}
function batchReplacementCandidates(input, context) {
  const targets = [...input.sources].sort(compareSourceBindingIds);
  assert.equal(new Set(targets.map(target => target.source_binding_id)).size, targets.length, 'Batch replacement source IDs must be distinct');
  const byId = new Map(context.pairs.map(pair => [pair.before.source_binding_id, pair]));
  assert(targets.every(({ source_binding_id }) => {
    const pair = byId.get(source_binding_id);
    return pair?.managers.includes(context.principal) && pair.proposed.assignees.includes(context.principal);
  }), 'Batch replacement requires authority over every selected source and grant');
  return targets.map(({ source_binding_id, source_revision, ...plan }) => {
    const pair = byId.get(source_binding_id);
    assert.equal(source_revision, pair.before.revision, 'Batch replacement needs every source revision to be current');
    const current = { ...pair, principal:context.principal, now:context.now, if_match:'"' + source_revision + '"' };
    const effect = checkSourceGrantProposal(plan, current);
    return { source_binding_id, source_revision, grant_id:plan.grant_id, grant_revision:pair.proposed.grant.revision, ...effect };
  });
}
function replacementReaders(candidates, pairs, otherReaders) {
  const pairById = new Map(pairs.map(pair => [pair.before.source_binding_id, pair]));
  const prior = Object.fromEntries(candidates.map(({ source_binding_id }) =>
    [source_binding_id, pairById.get(source_binding_id).source_principals]));
  const next = Object.fromEntries(candidates.map(({ source_binding_id, assignees }) => [source_binding_id, assignees]));
  return { prior:{ ...otherReaders, ...prior }, next:{ ...otherReaders, ...next } };
}
function batchReplacementStops(candidates, pairs, impacts, prior, next) {
  const { sessions, work } = impacts;
  const changing = new Map(candidates.filter(source => source.mode === 'replace').map(source => [source.source_binding_id, source]));
  const pairById = new Map(pairs.map(pair => [pair.before.source_binding_id, pair]));
  const active = work.filter(item => !schema['x-terminal-work-states'].includes(item.state));
  const sessionById = new Map(sessions.map(({ session }) => [session.session_id, session]));
  const losses = new Map(sessionAccessLosses(prior, next).map(row => [row.session_id, row.principals]));
  const direct = new Map();
  for (const item of active) {
    const own = changing.get(item.source_binding_id);
    const affectedPrincipals = losses.get(item.session_id) ?? [];
    const lostPrincipals = item.principal ? affectedPrincipals.filter(identity => identity === item.principal) : affectedPrincipals;
    const causes = new Set((sessionById.get(item.session_id)?.workspaces ?? []).map(workspace => workspace.source_binding_id)
      .filter(id => changing.has(id) && lostPrincipals.some(identity => !changing.get(id).assignees.includes(identity))));
    if (own && (!item.principal || !own.assignees.includes(item.principal))) causes.add(own.source_binding_id);
    if (causes.size) {
      direct.set(item.work_id, { source_binding_id:[...causes].sort()[0],
        source_access_failure:item.principal ? 'principal_removed' : 'authorization_unverifiable' });
    } else if (own && (item.permissions ?? pairById.get(own.source_binding_id).before.permissions)
      .some(permission => !own.permissions.includes(permission))) {
      direct.set(item.work_id, { source_binding_id:own.source_binding_id, source_access_failure:'permissions_removed' });
    }
  }
  return replacementStopClosure(active, direct);
}
function batchReplacementImpact(input, context) {
  validate('SourceGrantBatchReplacementInput', input);
  const candidates = batchReplacementCandidates(input, context);
  const { pairs, impacts } = context;
  const readers = replacementReaders(candidates, pairs, impacts.other_readers);
  const prior = sessionAudiences(impacts.sessions, (identity, id) => (readers.prior[id] ?? []).includes(identity));
  const next = sessionAudiences(impacts.sessions, (identity, id) => (readers.next[id] ?? []).includes(identity));
  const work_stops = batchReplacementStops(candidates, pairs, impacts, prior, next);
  const stopped = new Set(work_stops.map(stop => stop.work_id));
  return {
    sources:candidates.map(({ mode, assignees, ...source }) => source),
    session_access_losses:sessionAccessLosses(prior, next),
    work_stops,
    runs:(impacts.runs ?? []).filter(run => stopped.has(run.work_id) && ['running','quiescing'].includes(run.state)).sort(compareRunIds),
  };
}
function checkBatchReplacementPreview(preview, context) {
  const impact = batchReplacementImpact(context.input, context);
  const expiries = impact.sources.map(source => context.pairs.find(pair =>
    pair.before.source_binding_id === source.source_binding_id).proposed.grant.expires_at).filter(value => value !== null);
  checkPreviewWindow(preview.expires_at, context.now, expiries.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null);
  const { disclosure } = context;
  const session_access_losses = impact.session_access_losses.filter(row => disclosure.session_ids.includes(row.session_id));
  const work_stops = impact.work_stops.filter(row => disclosure.work_ids.includes(row.work_id)).map(row => {
    const { source_binding_id, dependency_work_id, ...safeRow } = row;
    return dependency_work_id && disclosure.work_ids.includes(dependency_work_id) ? { ...safeRow, dependency_work_id } : safeRow;
  });
  const { expires_at, preview_token, ...projection } = preview;
  assert.deepEqual(projection, { sources:impact.sources, visibility:'authorized_only', session_access_losses, work_stops },
    'Batch replacement preview must show only authorized effects of the full selection');
}
function normalizedBatchReplacement(input) {
  return [...input.sources].sort(compareSourceBindingIds).map(({ source_binding_id, source_revision, ...plan }) =>
    ({ source_binding_id, source_revision, ...normalizedReplacementPlan(plan) }));
}
function checkBatchReplacementConfirmation(token, { preview, issued, current }) {
  assert.equal(token, preview.preview_token, 'Confirmation needs the batch grant replacement token');
  assert(Date.parse(current.now) < Date.parse(preview.expires_at), 'Batch grant replacement preview token has expired');
  assert.equal(current.factoryid, issued.factoryid, 'Batch grant replacement token is bound to the factory');
  assert.equal(current.principal, issued.principal, 'Batch grant replacement token is bound to the caller');
  validate('SourceGrantBatchReplacementInput', current.input);
  assert.deepEqual(normalizedBatchReplacement(current.input), normalizedBatchReplacement(issued.input),
    'Confirmation must match every previewed source and grant plan');
  assert.deepEqual(current.disclosure, issued.disclosure, 'Batch grant replacement disclosure authority has changed');
  const impact = batchReplacementImpact(current.input, current);
  assert.deepEqual(impact, batchReplacementImpact(issued.input, issued), 'Confirmation requires the same revisions and full joint replacement impact');
  return impact;
}
function checkBatchReplacementFailures(impact, context, receipt) {
  const { events, failure_events, interruption_events } = context;
  const bySource = new Map(events.map(event => [event.data.source_binding_id, event]));
  const failures = new Map(failure_events.map(event => [event.workid, event]));
  assert.equal(failure_events.length, impact.work_stops.length, 'Batch replacement must stop each affected work item once');
  for (const stop of impact.work_stops) {
    const failure = failures.get(stop.work_id);
    assert(failure, 'Batch replacement must stop every affected work item');
    validate('Event', failure);
    assert.equal(failure.type, 'work.failed');
    assert.equal(failure.commandid, receipt.command_id);
    assert.equal(failure.data.reason, stop.reason);
    const cause = stop.reason === 'source_access_reduced' ? bySource.get(stop.source_binding_id) : failures.get(stop.dependency_work_id);
    assert(cause && failure.causationid === cause.id && BigInt(failure.sequence) > BigInt(cause.sequence),
      'A batch work failure must follow its deterministic cause');
    if (stop.reason === 'source_access_reduced') {
      assert.equal(failure.data.source_binding_id, stop.source_binding_id);
      assert.equal(failure.data.source_access_failure, stop.source_access_failure);
    } else {
      assert.equal(failure.data.dependency_work_id, stop.dependency_work_id);
    }
  }
  const stopsById = new Map(impact.work_stops.map(stop => [stop.work_id, stop]));
  const expected = impact.runs.filter(run => run.state === 'running').map(({ work_id, run_id }) => {
    const stop = stopsById.get(work_id);
    const { reason, source_binding_id, dependency_work_id } = stop;
    const cause = reason === 'source_access_reduced' ? bySource.get(source_binding_id) : failures.get(dependency_work_id);
    return { work_id, run_id, reason, cause:cause.id, binding:source_binding_id ?? dependency_work_id };
  });
  const actual = interruption_events.map(event => {
    validate('Event', event);
    assert.equal(event.type, 'run.interruption_requested');
    assert.equal(event.commandid, receipt.command_id);
    const { reason, source_binding_id, dependency_work_id } = event.data.interruption;
    return { work_id:event.workid, run_id:event.runid, reason, cause:event.causationid, binding:source_binding_id ?? dependency_work_id };
  }).sort(compareRunIds);
  assert.deepEqual(actual, expected, 'Batch replacement must request interruption once for each affected running attempt');
}
function checkBatchReplacement(receipt, context) {
  const { confirmation, pairs, sources_after, bindings_after, events, grants_before, grants_after } = context;
  const impact = checkBatchReplacementConfirmation(confirmation.token, { ...confirmation, current:context });
  const results = impact.sources.map(({ source_binding_id, source_revision, grant_id }) =>
    ({ source_binding_id, revision:String(BigInt(source_revision) + 1n), grant_id }));
  assert.deepEqual(receipt.sources, results, 'One receipt must include every selected source and its new grant and revision');
  assert.deepEqual(grants_after, grants_before, 'Batch replacement must preserve all grant states');
  const selected = normalizedBatchReplacement(context.input);
  assert.equal(events.length, results.length, 'Batch replacement must emit one event for each selected source');
  assert.equal(sources_after.length, results.length, 'Batch replacement must update the entire selection');
  assert.equal(bindings_after.length, results.length, 'Batch replacement must update the entire binding selection');
  for (const [index, result] of results.entries()) {
    const { source_binding_id, grant_id, revision } = result;
    const { before, binding_before } = pairs.find(pair => pair.before.source_binding_id === source_binding_id);
    const { revocation_cause: sourceCause, ...sourceIdentity } = before;
    const { revocation_cause: bindingCause, ...bindingIdentity } = binding_before;
    const { permissions } = impact.sources[index];
    validate('Source', sources_after[index]);
    validate('Binding', bindings_after[index]);
    assert.deepEqual(sources_after[index], { ...sourceIdentity, grant_id, revision, status:'active', permissions },
      'Batch replacement must preserve every selected source identity and update its authority');
    const scopes = selected[index].access_mode === 'preserve' ? binding_before.scopes : permissions;
    assert.deepEqual(bindings_after[index], { ...bindingIdentity, source_grant_id:grant_id, revision, status:'active', scopes });
    const event = events[index];
    validate('Event', event);
    assert.equal(event.type, 'source.grant_replaced');
    assert.equal(event.commandid, receipt.command_id);
    assert.deepEqual(event.data, { ...result, previous_grant_id:before.grant_id, access_mode:selected[index].access_mode, permissions },
      'Batch replacement events must name the exact assignments in source ID order');
  }
  checkBatchReplacementFailures(impact, context, receipt);
  for (const event of [...events, ...context.failure_events, ...context.interruption_events]) {
    assert(BigInt(receipt.sequence) >= BigInt(event.sequence));
  }
}
function compareRunIds(a, b) {
  return (a.work_id > b.work_id) - (a.work_id < b.work_id) || (a.run_id > b.run_id) - (a.run_id < b.run_id);
}
function grantRevocationImpact(context) {
  const { before, bindings, managers, principal, if_match, now } = context;
  validate('SourceGrant', before);
  assert(managers.includes(principal), 'Revocation preview requires grant management authority');
  assert.equal(if_match, '"' + before.revision + '"', 'Revocation preview needs the current grant revision');
  assert(before.status === 'active' && (before.expires_at === null || Date.parse(before.expires_at) > Date.parse(now)),
    'Revocation preview requires an active unexpired grant');
  const linked = activeGrantBindings(bindings, before.grant_id);
  return { grant_id:before.grant_id, grant_revision:before.revision, ...revocationImpact(linked, context) };
}
function revocationImpact(linked, { sessions, readers, runs }) {
  const fences = new Set(linked.map(binding => binding.binding_id));
  const canRead = (identity, bindingId) => (readers[bindingId] ?? []).includes(identity);
  const prior = sessionAudiences(sessions, canRead);
  const next = sessionAudiences(sessions, (identity, bindingId) => !fences.has(bindingId) && canRead(identity, bindingId));
  const losses = sessionAccessLosses(prior, next);
  const sessionById = new Map(sessions.map(({ session }) => [session.session_id, session]));
  const affected = [];
  for (const run of runs) {
    if (!['running', 'quiescing'].includes(run.state)) continue;
    const cause = revokedBindingCause(run, fences, prior, next, sessionById);
    if (cause === undefined) continue;
    const { work_id, run_id, state } = run;
    affected.push({ work_id, run_id, state, action:state === 'running' ? 'request_interruption' : 'continue_quiescing',
      binding_id:cause, outstanding_effect_ids:[...run.outstanding_effect_ids].sort() });
  }
  affected.sort(compareRunIds);
  return { session_access_losses:losses, run_interruptions:affected,
    bindings:linked.map(({ binding_id, revision, remaining_effect_ids }) =>
      ({ binding_id, revision, remaining_effect_ids:[...remaining_effect_ids].sort() })) };
}
function revokedBindingCause(item, fences, prior, next, sessionById) {
  const sources = [item.source_binding_id, ...(item.prerequisite_binding_ids ?? [])];
  if (prior.get(item.session_id)?.includes(item.principal) && !next.get(item.session_id).includes(item.principal)) {
    sources.push(...sessionById.get(item.session_id).workspaces.map(workspace => workspace.source_binding_id));
  }
  return sources.filter(id => fences.has(id)).sort()[0];
}
function disclosedRevocationRows({ session_access_losses, run_interruptions }, disclosure) {
  const lossRows = session_access_losses.filter(row => disclosure.session_ids.includes(row.session_id));
  const runRows = run_interruptions.filter(row => disclosure.runs.some(run => run.work_id === row.work_id && run.run_id === row.run_id))
    .map(({ binding_id, outstanding_effect_ids, ...row }) => row);
  return { session_access_losses:lossRows, run_interruptions:runRows };
}
function checkGrantRevocationPreview(preview, context) {
  const { disclosure, before, now } = context;
  const { bindings, session_access_losses, run_interruptions, ...identity } = grantRevocationImpact(context);
  const { expires_at, preview_token, ...projection } = preview;
  checkPreviewWindow(expires_at, now, before.expires_at);
  assert.deepEqual(projection, { ...identity, visibility:'authorized_only', ...disclosedRevocationRows({ session_access_losses, run_interruptions }, disclosure) },
    'Revocation preview must show only authorized session losses and affected runs');
}
function checkGrantRevocationPreviewConfirmation(token, { preview, issued, current }) {
  assert.equal(token, preview.preview_token, 'Confirmation needs the revocation preview token');
  assert(Date.parse(current.now) < Date.parse(preview.expires_at), 'Revocation preview token has expired');
  assert.equal(current.factoryid, issued.factoryid, 'Revocation preview token is bound to the factory');
  assert.equal(current.principal, issued.principal, 'Revocation preview token is bound to the caller');
  assert.deepEqual(current.disclosure, issued.disclosure, 'Revocation preview disclosure authority has changed');
  assert.deepEqual(grantRevocationImpact(current), grantRevocationImpact(issued),
    'Confirmation requires the same grant and full revocation impact');
}
function isRevocableSource(binding) {
  return binding.kind === 'source' && (binding.status === 'active' || binding.revocation_cause === 'source_grant');
}
function sourceBindingRevocationImpact(context) {
  const { before, managers, principal, if_match, remaining_effect_ids } = context;
  validate('Binding', before);
  assert(managers.includes(principal), 'Source removal needs binding management authority');
  assert.equal(if_match, '"' + before.revision + '"', 'Source removal needs the current binding revision');
  assert(isRevocableSource(before),
    'Only an active or grant-fenced source can be removed');
  const linked = before.status === 'active' ? [{ ...before, remaining_effect_ids }] : [];
  return { binding_id:before.binding_id, binding_revision:before.revision, status:before.status,
    remaining_effect_ids:[...remaining_effect_ids].sort(), ...revocationImpact(linked, context) };
}
function checkSourceBindingRevocationPreview(preview, context) {
  const { binding_id, binding_revision, ...impact } = sourceBindingRevocationImpact(context);
  const { expires_at, preview_token, ...projection } = preview;
  checkPreviewWindow(expires_at, context.now, null);
  assert.deepEqual(projection, { binding_id, binding_revision, visibility:'authorized_only', ...disclosedRevocationRows(impact, context.disclosure) },
    'Source removal preview must show only authorized effects of this binding');
}
function checkSourceBindingRevocationConfirmation(token, { preview, issued, current }) {
  assert.equal(token, preview.preview_token, 'Confirmation needs the source removal preview token');
  assert(Date.parse(current.now) < Date.parse(preview.expires_at), 'Source removal preview token has expired');
  assert.equal(current.factoryid, issued.factoryid, 'Source removal preview token is bound to the factory');
  assert.equal(current.principal, issued.principal, 'Source removal preview token is bound to the caller');
  assert.deepEqual(current.disclosure, issued.disclosure, 'Source removal preview disclosure authority has changed');
  assert.deepEqual(sourceBindingRevocationImpact(current), sourceBindingRevocationImpact(issued),
    'Confirmation requires the same binding and full source removal impact');
}
function checkSourceBindingRevocation(receipt, context) {
  const { before, after, confirmation, event, interruption_events } = context;
  checkSourceBindingRevocationConfirmation(confirmation.token, { ...confirmation, current:context });
  validate('Binding', after);
  validate('Event', event);
  const revision = String(BigInt(before.revision) + 1n);
  assert.deepEqual(after, { ...before, revision, status:'revoked', revocation_cause:'direct' });
  assert.deepEqual(context.sibling_bindings_after, context.sibling_bindings_before, 'Source removal must preserve sibling bindings');
  assert.deepEqual(context.grant_after, context.grant_before, 'Source removal must preserve the shared grant');
  assert.equal(event.type, 'binding.revoked');
  assert.deepEqual(event.data, { binding_id:before.binding_id, revision, revoked_by:context.principal,
    remaining_effect_ids:context.remaining_effect_ids, revocation_cause:'direct' });
  assert.equal(receipt.command_id, event.commandid);
  assert.equal(receipt.resource_id, before.binding_id);
  assert.equal(receipt.status, 'applied');
  if (receipt.revision !== undefined) assert.equal(receipt.revision, revision);
  checkRevocationInterruptions(sourceBindingRevocationImpact(context).run_interruptions, [event], interruption_events);
}
function compareBindingIds(a, b) {
  return (a.binding_id > b.binding_id) - (a.binding_id < b.binding_id);
}
function sourceBindingBatchRevocationImpact(input, { bindings, managed_binding_ids, ...context }) {
  validate('SourceBindingBatchRevocationInput', input);
  const targets = [...input.bindings].sort(compareBindingIds);
  assert.equal(new Set(targets.map(target => target.binding_id)).size, targets.length, 'Batch binding IDs must be distinct');
  const byId = new Map(bindings.map(record => [record.binding.binding_id, record]));
  assert(targets.every(({ binding_id }) => managed_binding_ids.includes(binding_id) && byId.has(binding_id)),
    'Batch removal requires management authority for every selected source');
  const selected = targets.map(({ binding_id }) => byId.get(binding_id));
  for (const { binding } of selected) validate('Binding', binding);
  assert(selected.every(({ binding }, index) => binding.revision === targets[index].revision),
    'Batch removal needs every selected binding revision to be current');
  assert(selected.every(({ binding }) => isRevocableSource(binding)), 'Batch removal selects only active or grant-fenced sources');
  const active = selected.filter(({ binding }) => binding.status === 'active')
    .map(({ binding, remaining_effect_ids }) => ({ ...binding, remaining_effect_ids }));
  return {
    selection:targets,
    selected_state:selected.map(({ binding, remaining_effect_ids }) => ({
      binding_id:binding.binding_id, status:binding.status, remaining_effect_ids:[...remaining_effect_ids].sort(),
    })),
    ...revocationImpact(active, context),
  };
}
function checkSourceBindingBatchRevocationPreview(preview, context) {
  const impact = sourceBindingBatchRevocationImpact(context.input, context);
  const { expires_at, preview_token, ...projection } = preview;
  checkPreviewWindow(expires_at, context.now, null);
  assert.deepEqual(projection, { bindings:impact.selection, visibility:'authorized_only', ...disclosedRevocationRows(impact, context.disclosure) },
    'Batch preview must show only authorized effects of the full selection');
}
function checkSourceBindingBatchRevocationConfirmation(token, { preview, issued, current }) {
  assert.equal(token, preview.preview_token, 'Confirmation needs the batch source removal preview token');
  assert(Date.parse(current.now) < Date.parse(preview.expires_at), 'Batch source removal preview token has expired');
  assert.equal(current.factoryid, issued.factoryid, 'Batch source removal preview token is bound to the factory');
  assert.equal(current.principal, issued.principal, 'Batch source removal preview token is bound to the caller');
  assert.deepEqual(current.disclosure, issued.disclosure, 'Batch source removal preview disclosure authority has changed');
  const impact = sourceBindingBatchRevocationImpact(current.input, current);
  assert.deepEqual(impact, sourceBindingBatchRevocationImpact(issued.input, issued),
    'Confirmation requires the exact selection and full joint removal impact');
  return impact;
}
function checkSourceBindingBatchRevocation(receipt, context) {
  const { confirmation, bindings, bindings_after, events, interruption_events } = context;
  const impact = checkSourceBindingBatchRevocationConfirmation(confirmation.token, { ...confirmation, current:context });
  const next = new Map(impact.selection.map(({ binding_id, revision }) => [binding_id, String(BigInt(revision) + 1n)]));
  assert.deepEqual(receipt.revoked_bindings, [...next].map(([binding_id, revision]) => ({ binding_id, revision })),
    'One receipt must include every selected source and its new revision');
  assert.deepEqual(bindings_after, bindings.map(({ binding }) => next.has(binding.binding_id)
    ? { ...binding, revision:next.get(binding.binding_id), status:'revoked', revocation_cause:'direct' }
    : binding), 'Batch must revoke the whole selection and preserve unselected bindings');
  assert.deepEqual(context.grants_after, context.grants_before, 'Batch removal must preserve source grants');
  for (const binding of bindings_after) validate('Binding', binding);
  assert.deepEqual(events.map(event => event.data.binding_id), [...next.keys()], 'Batch binding events must cover the exact selection in order');
  for (const event of events) {
    validate('Event', event);
    assert.equal(event.type, 'binding.revoked');
    assert.equal(event.commandid, receipt.command_id);
    const { binding_id } = event.data;
    assert.deepEqual(event.data, { binding_id, revision:next.get(binding_id), revoked_by:context.principal,
      remaining_effect_ids:bindings.find(({ binding }) => binding.binding_id === binding_id).remaining_effect_ids, revocation_cause:'direct' });
  }
  checkRevocationInterruptions(impact.run_interruptions, events, interruption_events);
  for (const event of [...events, ...interruption_events]) assert(BigInt(receipt.sequence) >= BigInt(event.sequence));
}
function compareAdditionRefs(a, b) {
  return (a.client_ref > b.client_ref) - (a.client_ref < b.client_ref);
}
function mixedSourceAdditions(input, context) {
  const additions = input.sources.filter(source => source.action === 'add').sort(compareAdditionRefs);
  assert.equal(new Set(additions.map(source => source.client_ref)).size, additions.length, 'Addition client references must be distinct');
  const imports = additions.filter(({ source }) => source.origin.kind === 'upload').map(({ source }) => source.origin.import_id);
  assert.equal(new Set(imports).size, imports.length, 'An import can be used only once in the selection');
  const registered = new Map((context.additions ?? []).map(record => [record.client_ref, record]));
  return additions.map(({ client_ref, source }) => {
    const record = registered.get(client_ref);
    assert(record?.verified_origin, 'Every addition must have verified registration evidence');
    let receipt;
    if (source.origin.kind === 'upload') {
      const imported = context.imports_before?.find(entry => entry.receipt.import_id === source.origin.import_id);
      assert(imported?.status === 'available' && imported.principals.includes(context.principal), 'Source import must be owned, unused and unexpired');
      receipt = imported.receipt;
      validate('SourceImport', receipt);
    }
    const registration = { ...record.registration, principal:context.principal, now:context.now,
      ...(receipt ? { import_receipt:receipt, import_owned:true } : {}) };
    checkSourceRegistration(source, registration);
    if (source.origin.credential_ref) {
      assert(record.approved_credential_refs?.includes(source.origin.credential_ref), 'Addition must use an assigned credential reference');
    }
    const grant = source.origin.grant_id ? registration.grant : null;
    if (grant) validate('SourceGrant', grant);
    const { display_name, source_kind, provider } = source;
    return {
      projection:{ action:'add', client_ref, display_name, source_kind, provider, origin_kind:source.origin.kind,
        ...(grant ? { grant_id:grant.grant_id, grant_revision:grant.revision, permissions:grant.permissions } : {}) },
      scopes:grant ? grant.permissions : record.scopes,
      origin:record.verified_origin,
      ...(receipt ? { import_receipt:receipt } : {}),
      expires_at:grant?.expires_at ?? receipt?.expires_at ?? null,
    };
  });
}
function mixedSourceImpact(input, context) {
  validate('SourceBatchChangeInput', input);
  const selected = input.sources.filter(source => source.action !== 'add').sort(compareSourceBindingIds);
  assert.equal(new Set(selected.map(source => source.source_binding_id)).size, selected.length, 'Mixed source selection must use distinct binding IDs');
  const byId = new Map(context.bindings.map(record => [record.binding.binding_id, record]));
  assert(selected.every(({ source_binding_id }) => {
    const record = byId.get(source_binding_id);
    return record?.managers.includes(context.principal);
  }), 'Mixed source changes require management authority for the entire selection');
  const additions = mixedSourceAdditions(input, context);
  const removalRows = selected.filter(source => source.action === 'remove');
  const removed = removalRows.map(source => {
    const record = byId.get(source.source_binding_id);
    validate('Binding', record.binding);
    assert.equal(source.source_revision, record.binding.revision, 'Mixed changes require all source revisions to be current');
    assert(isRevocableSource(record.binding), 'Mixed changes remove only active or grant-fenced sources');
    return { ...record.binding, remaining_effect_ids:record.remaining_effect_ids };
  });
  const replacementPlans = selected.filter(source => source.action === 'replace_grant').map(({ action, ...plan }) => plan);
  const candidates = batchReplacementCandidates({ sources:replacementPlans }, context);
  for (const candidate of candidates) {
    const pair = context.pairs.find(pair => pair.before.source_binding_id === candidate.source_binding_id);
    assert.deepEqual(pair.binding_before, byId.get(candidate.source_binding_id).binding, 'Replacement must use the binding from the joint view');
  }
  const { impacts, pairs } = context;
  const readers = replacementReaders(candidates, pairs, impacts.other_readers);
  const prior = sessionAudiences(impacts.sessions, (identity, id) => (readers.prior[id] ?? []).includes(identity));
  const replaced = sessionAudiences(impacts.sessions, (identity, id) => (readers.next[id] ?? []).includes(identity));
  const active = removed.filter(binding => binding.status === 'active');
  const fences = new Set(active.map(binding => binding.binding_id));
  const final = sessionAudiences(impacts.sessions, (identity, id) => !fences.has(id) && (readers.next[id] ?? []).includes(identity));
  const work_stops = batchReplacementStops(candidates, pairs, impacts, prior, replaced);
  const stopped = new Set(work_stops.map(stop => stop.work_id));
  const otherWork = impacts.work.filter(item => !stopped.has(item.work_id) && !schema['x-terminal-work-states'].includes(item.state));
  const sessionById = new Map(impacts.sessions.map(({ session }) => [session.session_id, session]));
  const waiting = transitiveWorkIds(otherWork, otherWork
    .filter(item => revokedBindingCause(item, fences, replaced, final, sessionById)).map(item => item.work_id));
  const work_waits = otherWork.filter(item => waiting.has(item.work_id)).map(({ work_id, state }) => ({ work_id, state })).sort(compareRunIds);
  const runs = impacts.runs ?? [];
  const failedRuns = runs.filter(run => stopped.has(run.work_id) && ['running','quiescing'].includes(run.state))
    .map(({ work_id, run_id, state, outstanding_effect_ids }) => ({ work_id, run_id, state, outstanding_effect_ids:[...outstanding_effect_ids].sort(),
      action:state === 'running' ? 'request_interruption' : 'continue_quiescing' })).sort(compareRunIds);
  const removalRuns = revocationImpact(active, { sessions:impacts.sessions, readers:readers.next,
    runs:runs.filter(run => !stopped.has(run.work_id)) }).run_interruptions;
  return {
    sources:[...[...removalRows, ...candidates.map(({ mode, assignees, ...source }) => ({ action:'replace_grant', ...source }))]
      .sort(compareSourceBindingIds), ...additions.map(addition => addition.projection)],
    additions,
    removed_state:removed.map(({ binding_id, status, remaining_effect_ids }) =>
      ({ binding_id, status, remaining_effect_ids:[...remaining_effect_ids].sort() })),
    session_access_losses:sessionAccessLosses(prior, final),
    work_stops, work_waits, failedRuns, removalRuns,
  };
}
function checkMixedSourcePreview(preview, context) {
  const impact = mixedSourceImpact(context.input, context);
  const expiries = impact.sources.filter(source => source.action === 'replace_grant').map(source => context.pairs.find(pair =>
    pair.before.source_binding_id === source.source_binding_id).proposed.grant.expires_at).filter(value => value !== null);
  expiries.push(...impact.additions.map(addition => addition.expires_at).filter(value => value !== null));
  checkPreviewWindow(preview.expires_at, context.now, expiries.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null);
  const { disclosure } = context;
  const { expires_at, preview_token, ...projection } = preview;
  const { session_access_losses, run_interruptions } = disclosedRevocationRows({
    session_access_losses:impact.session_access_losses,run_interruptions:[...impact.failedRuns, ...impact.removalRuns].sort(compareRunIds),
  }, disclosure);
  const work_stops = impact.work_stops.filter(row => disclosure.work_ids.includes(row.work_id)).map(row => {
    const { source_binding_id, dependency_work_id, ...safeRow } = row;
    return dependency_work_id && disclosure.work_ids.includes(dependency_work_id) ? { ...safeRow, dependency_work_id } : safeRow;
  });
  assert.deepEqual(projection, { sources:impact.sources, visibility:'authorized_only', session_access_losses, work_stops,
    work_waits:impact.work_waits.filter(row => disclosure.work_ids.includes(row.work_id)), run_interruptions },
  'Mixed preview must show only authorized effects of the whole selection');
}
function normalizedMixedSources(input) {
  const existing = input.sources.filter(source => source.action !== 'add').sort(compareSourceBindingIds)
    .map(({ action, source_binding_id, source_revision, ...plan }) =>
      ({ action, source_binding_id, source_revision, ...(action === 'replace_grant' ? normalizedReplacementPlan(plan) : {}) }));
  return [...existing, ...input.sources.filter(source => source.action === 'add').sort(compareAdditionRefs)];
}
function checkMixedSourceConfirmation(token, { preview, issued, current }) {
  assert.equal(token, preview.preview_token, 'Confirmation needs the mixed source change token');
  assert(Date.parse(current.now) < Date.parse(preview.expires_at), 'Mixed source preview token has expired');
  assert.equal(current.factoryid, issued.factoryid, 'Mixed source token is bound to the factory');
  assert.equal(current.principal, issued.principal, 'Mixed source token is bound to the caller');
  validate('SourceBatchChangeInput', current.input);
  assert.deepEqual(normalizedMixedSources(current.input), normalizedMixedSources(issued.input), 'Confirmation must match every previewed action and plan');
  assert.deepEqual(current.disclosure, issued.disclosure, 'Mixed source preview disclosure authority has changed');
  const impact = mixedSourceImpact(current.input, current);
  assert.deepEqual(impact, mixedSourceImpact(issued.input, issued), 'Confirmation requires the same revisions and full mixed impact');
  return impact;
}
function checkMixedSourceChanges(receipt, context) {
  const { confirmation, bindings, bindings_after, events, interruption_events, jobs, job_cancel_events } = context;
  const impact = checkMixedSourceConfirmation(confirmation.token, { ...confirmation, current:context });
  const changes = impact.sources.filter(source => source.action !== 'add');
  const existing = changes.map(({ action, source_binding_id, source_revision, grant_id }) => ({
    action, source_binding_id, revision:String(BigInt(source_revision) + 1n), ...(action === 'replace_grant' ? { grant_id } : {}),
  }));
  const ids = new Set(bindings.map(({ binding }) => binding.binding_id));
  const additions = impact.additions.map(({ projection }, index) => {
    const result = receipt.sources[existing.length + index];
    assert(result?.action === 'add' && !ids.has(result.source_binding_id), 'Each addition requires a fresh binding ID');
    ids.add(result.source_binding_id);
    return { action:'add', client_ref:projection.client_ref, source_binding_id:result.source_binding_id, revision:'1',
      ...(projection.grant_id ? { grant_id:projection.grant_id } : {}) };
  });
  const results = [...existing, ...additions];
  assert.deepEqual(receipt.sources, results, 'One receipt must include every selected source change');
  assert.deepEqual(context.grants_after, context.grants_before, 'Mixed changes must preserve grant states');
  const byId = new Map(existing.map(result => [result.source_binding_id, result]));
  const plans = new Map(normalizedMixedSources(context.input).filter(plan => plan.action === 'replace_grant')
    .map(plan => [plan.source_binding_id, plan]));
  const expected = bindings.map(({ binding }) => {
    const result = byId.get(binding.binding_id);
    if (!result) return binding;
    if (result.action === 'remove') return { ...binding, revision:result.revision, status:'revoked', revocation_cause:'direct' };
    const { revocation_cause, ...identity } = binding;
    const { permissions } = impact.sources.find(source => source.source_binding_id === binding.binding_id);
    return { ...identity, source_grant_id:result.grant_id, status:'active', revision:result.revision,
      scopes:plans.get(binding.binding_id).access_mode === 'preserve' ? binding.scopes : permissions };
  });
  const created = context.sources_created ?? [];
  assert.equal(created.length, additions.length, 'Create one source per planned addition');
  for (const [index, result] of additions.entries()) {
    const { projection, scopes, origin } = impact.additions[index];
    const binding = bindings_after.find(binding => binding.binding_id === result.source_binding_id);
    assert(binding, 'All added bindings must be registered in the same commit');
    assert.equal(binding.kind, 'source');
    assert.equal(binding.source_kind, projection.source_kind);
    assert.equal(binding.revision, '1');
    assert.equal(binding.status, 'active');
    assert.equal(binding.source_grant_id, projection.grant_id);
    assert.deepEqual(binding.scopes, scopes);
    const source = created[index];
    validate('Source', source);
    const { default_ref_id, ...registered } = source;
    if (origin.default_ref === null) assert.equal(default_ref_id, null, 'Registration must preserve the previewed absence of a default ref');
    assert.deepEqual(registered, { source_binding_id:result.source_binding_id, revision:'1', display_name:projection.display_name,
      provider:projection.provider, source_kind:projection.source_kind, origin_kind:projection.origin_kind,
      status:'active',
      ...(projection.grant_id ? { grant_id:projection.grant_id, permissions:projection.permissions } : {}) });
    expected.push(binding);
  }
  const consumed = new Set(impact.additions.flatMap(addition => addition.import_receipt ? [addition.import_receipt.import_id] : []));
  assert.deepEqual(context.imports_after ?? [], (context.imports_before ?? []).map(entry =>
    consumed.has(entry.receipt.import_id) ? { ...entry, status:'consumed' } : entry), 'Mixed changes consume exactly the selected imports');
  for (const binding of bindings_after) validate('Binding', binding);
  assert.deepEqual(bindings_after, expected, 'Mixed changes must update the entire selection and preserve unselected bindings');
  assert.equal(events.length, results.length, 'Mixed changes require one event per source');
  for (const [index, result] of results.entries()) {
    const { action, source_binding_id, revision, grant_id } = result;
    const event = events[index];
    validate('Event', event);
    assert.equal(event.commandid, receipt.command_id);
    if (action === 'add') {
      const { status, ...bindingData } = bindings_after.find(binding => binding.binding_id === source_binding_id);
      assert.equal(event.type, 'binding.created');
      assert.deepEqual(event.data, bindingData);
      continue;
    }
    const { binding, remaining_effect_ids } = bindings.find(record => record.binding.binding_id === source_binding_id);
    if (action === 'remove') {
      assert.equal(event.type, 'binding.revoked');
      assert.deepEqual(event.data, { binding_id:source_binding_id, revision, revoked_by:context.principal, remaining_effect_ids, revocation_cause:'direct' });
    } else {
      assert.equal(event.type, 'source.grant_replaced');
      assert.deepEqual(event.data, { source_binding_id, revision, grant_id, previous_grant_id:binding.source_grant_id,
        access_mode:plans.get(source_binding_id).access_mode, permissions:impact.sources[index].permissions });
    }
  }
  const removalRequests = interruption_events.filter(event => event.data.interruption.reason === 'binding_revoked');
  checkRevocationInterruptions(impact.removalRuns, events, removalRequests);
  checkBatchReplacementFailures({ work_stops:impact.work_stops, runs:impact.failedRuns }, {
    ...context, interruption_events:interruption_events.filter(event => event.data.interruption.reason !== 'binding_revoked'),
  }, receipt);
  const attempts = new Map(interruption_events.map(event => [event.runid, event]));
  const expectedJobs = jobs.filter(job => attempts.get(job.run_id)?.workid === job.work_id);
  assert.equal(job_cancel_events.length, expectedJobs.length, 'Mixed changes cancel each affected outstanding job once');
  for (const job of expectedJobs) {
    const matches = job_cancel_events.filter(event => event.data.job_id === job.job_id);
    assert.equal(matches.length, 1, 'Mixed changes must cancel the affected job');
    const [event] = matches;
    const interruption = attempts.get(job.run_id);
    const { reason, source_binding_id, dependency_work_id } = interruption.data.interruption;
    validate('Event', event);
    assert.equal(event.type, 'job.cancel_requested');
    assert.equal(event.commandid, receipt.command_id);
    assert.equal(event.causationid, interruption.causationid);
    assert.equal(event.workid, job.work_id);
    assert.equal(event.runid, job.run_id);
    assert.deepEqual(event.data, { job_id:job.job_id, attempt:job.attempt, head_sha:job.head_sha, reason,
      ...(source_binding_id ? { source_binding_id } : {}), ...(dependency_work_id ? { dependency_work_id } : {}) });
  }
  for (const event of [...events, ...context.failure_events, ...interruption_events, ...job_cancel_events]) {
    assert(BigInt(receipt.sequence) >= BigInt(event.sequence));
  }
}
function checkGrantReconnect(after, { before, current, proposed, input, principal, managers, now, if_match, event, source_before, source_after }) {
  validate('SourceGrantReconnectInput', input);
  validate('SourceGrant', before);
  validate('Source', source_before);
  validate('Source', source_after);
  assert(managers.includes(principal) && proposed.managers.includes(principal), 'Reconnect requires authority on both the grant and proposed connection');
  assert.equal(if_match, '"' + before.revision + '"', 'Reconnect requires the current grant revision');
  assert(before.status === 'active' && (before.expires_at === null || Date.parse(before.expires_at) > Date.parse(now)),
    'Reconnect requires an active unexpired grant');
  assert.equal(input.connection_id, proposed.connection_id);
  for (const field of ['provider', 'source_kind', 'provider_instance', 'repository_id', 'path']) {
    assert.equal(proposed[field], current[field], 'Reconnect must preserve the exact upstream repository and path');
  }
  assert(proposed.verified && before.permissions.every(permission => proposed.permissions.includes(permission)),
    'Replacement connection must verify the grant permissions');
  assert(proposed.authorized_until === null ||
    (before.expires_at !== null && Date.parse(proposed.authorized_until) >= Date.parse(before.expires_at)),
    'Replacement authorization must cover the remaining grant lifetime');
  assert(proposed.credential_expires_at === null || Date.parse(proposed.credential_expires_at) > Date.parse(now),
    'Replacement credential must be usable now');
  assert.deepEqual(source_after, source_before, 'Reconnect must preserve the registered source and its refs');
  if (current.connection_id === proposed.connection_id && before.access.state === 'connected' &&
      before.access.credential_expires_at === proposed.credential_expires_at) {
    assert.deepEqual(after, before, 'Rechecking a connected grant with unchanged access is a no-op');
    assert.equal(event, null);
    return;
  }
  validate('Event', event);
  const revision = String(BigInt(before.revision) + 1n);
  const access = { state:'connected', reason:null, observed_at:now, credential_expires_at:proposed.credential_expires_at };
  assert.deepEqual(after, { ...before, revision, access }, 'Reconnect must preserve the grant identity, permissions and expiry');
  assert.equal(event.type, 'source_grant.reconnected');
  assert.equal(event.time, access.observed_at);
  assert.deepEqual(event.data, { grant_id:before.grant_id, revision, access });
}
function checkGrantAccessChange(after, { before, current_generation, observed_generation, observed_at, next_access, event }) {
  validate('SourceGrant', before);
  if (current_generation !== observed_generation || next_access === null) {
    assert.deepEqual(after, before, 'Stale credentials and unchanged observations cannot change the grant');
    assert.equal(event, null);
    return;
  }
  validate('Event', event);
  assert.equal(before.status, 'active');
  const revision = String(BigInt(before.revision) + 1n);
  const access = { ...next_access, observed_at };
  assert.deepEqual(after, { ...before, revision, access }, 'Access observations must change only the access projection and revision');
  assert.equal(event.type, 'source_grant.access_changed');
  assert.equal(event.time, access.observed_at);
  assert.deepEqual(event.data, { grant_id:before.grant_id, revision, access });
}
function checkSourceImport(receipt, context) {
  const bytes = Buffer.from(context.archive_base64,'base64');
  const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex');
  assert.equal(receipt.archive_hash, digest, 'Source import receipt must bind the uploaded archive bytes');
  assert.equal(context.request_headers['SFaaS-Archive-Hash'], digest, 'Upload hash must match the request bytes');
  assert(bytes.length <= context.max_archive_bytes && context.expanded_bytes <= context.max_expanded_bytes,
    'Source import must meet both size limits');
}
function checkSourceRefChange(event, context) {
  const { source, refs, input, if_match } = context;
  assert.equal(event.type,'source.changed');
  assert.equal(event.data.source_binding_id, source.source_binding_id);
  assert.equal(if_match, '"' + source.revision + '"', 'Ref change must match the current binding revision');
  assert.equal(BigInt(event.data.revision), BigInt(source.revision) + 1n, 'Ref change must advance the binding revision');
  const { operation, ref_id, ref } = event.data;
  const prior = refs.find(entry => entry.ref_id === ref_id);
  if (operation === 'ref_created') {
    assert(!prior && !refs.some(entry => entry.scope === 'factory' && entry.kind === input.kind && entry.name === input.name),
      'Factory ref creation must use a new id and name');
    assert.equal(ref.ref_id, ref_id);
    assert.equal(ref.scope, 'factory');
    assert.equal(ref.kind, input.kind);
    assert.equal(ref.name, input.name);
    if (input.kind === 'branch') assert.equal(ref.head_sha, input.base_sha, 'New branch must start at the requested immutable base');
  } else if (operation === 'ref_deleted') {
    assert(prior?.scope === 'factory' && source.default_ref_id !== ref_id, 'Only nondefault factory refs can be deleted');
  } else {
    assert(prior && source.default_ref_id !== ref_id && ref_id === input.ref_id, 'Default selection must name a different listed ref');
  }
}
function checkSourceRefList(page, { refs, query, visible_ids }) {
  validate('SourceRefListQuery', query);
  const expected = refs.filter(ref => visible_ids.includes(ref.ref_id) &&
    (!query.scope || ref.scope === query.scope) && (!query.kind || ref.kind === query.kind));
  const compare = (left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right));
  expected.sort((a, b) => compare(a.kind, b.kind) || compare(a.name, b.name) || compare(a.ref_id, b.ref_id));
  const limit = query.limit ?? 25;
  assert.deepEqual(page.refs, expected.slice(0, limit), 'Ref list must paginate the authorized filtered refs');
  assert.equal(page.next_cursor === null, expected.length <= limit);
}
function checkWorkspaceSelection(after, context) {
  const { before, source, refs, input, if_match, event } = context;
  validate('SessionWorkspaceSelectionInput', input);
  validate('SessionEvent', event);
  assert.equal(if_match, '"' + (before.workspace_revision ?? '0') + '"', 'Ref selection must match the session workspace revision');
  assert.equal(after.session_id, before.session_id);
  assert.equal(source.source_binding_id, input.source_binding_id);
  const { source_binding_id, path, source_ref_id, base_sha } = input;
  const candidates = refs.filter(ref => source_ref_id ? ref.ref_id === source_ref_id : ref.head_sha === base_sha);
  assert(candidates.length, 'Ref selection must resolve to an authorized retained source revision');
  const index = before.workspaces.findIndex(entry => entry.source_binding_id === source_binding_id && entry.path === path);
  assert(index >= 0, 'Ref selection must target an existing workspace');
  const expected = structuredClone(before.workspaces);
  expected[index] = { source_binding_id, path, ...(source_ref_id ? {source_ref_id} : {}), base_sha: candidates[0].head_sha };
  assert.deepEqual(after.workspaces, expected, 'Ref selection can only update the addressed workspace pin');
  assert.equal(BigInt(after.workspace_revision), BigInt(before.workspace_revision ?? '0') + 1n);
  assert.equal(event.type, 'session.workspace_ref_selected');
  assert.equal(event.session_id, after.session_id);
  assert.equal(event.workspace_revision, after.workspace_revision);
  assert.equal(event.time, after.updated_at);
  assert.deepEqual(event.workspace, expected[index], 'Selection event must retain the exact workspace pin');
}
function checkGroupIntake(input) {
  const { session } = examples.interaction;
  checkInteractionMedia(input.parts);
  const bindings = input.members.map(member => member.work.source_binding_id);
  assert.equal(new Set(bindings).size, bindings.length, 'Grouped members must use distinct source bindings');
  checkDependencyGraph(new Map(input.members.map(member => [member.work.source_binding_id, member.depends_on ?? []])));
  for (const { workspace_path, work } of input.members) {
    const workspace = session.workspaces.find(entry => entry.source_binding_id === work.source_binding_id && entry.path === workspace_path);
    assert(workspace, 'Each member must target an authorized session workspace');
    checkWorkspaceBase(work, workspace);
  }
}
function sortedGroupTargets(targets) {
  return [...targets].sort((a, b) => (a.work_id > b.work_id) - (a.work_id < b.work_id));
}
function checkGroupAcceptance(acceptance, context) {
  const { group, decision, report_json, events, session_event, ready } = context;
  validate('WorkGroup', group);
  validate('WorkGroupAcceptInput', decision);
  assert.equal(group.acceptance, null, 'Group must still be awaiting acceptance');
  const members = new Map(group.members.map(member => [member.work_id, member]));
  assert.equal(members.size, group.members.length, 'Each work item is linked once');
  checkDependencyGraph(new Map(group.members.map(member => [member.work_id, member.depends_on ?? []])));
  const named = new Set(decision.targets.map(target => target.work_id));
  assert.equal(named.size, decision.targets.length, 'Decision must cover exactly the group membership');
  assert.deepEqual(named, new Set(members.keys()), 'Decision must cover exactly the group membership');
  for (const { work_id, run_id, target } of decision.targets) {
    const member = members.get(work_id);
    assert(member.state === 'delivered' && member.delivery?.status === 'open' && member.delivery.run_id === run_id &&
      targetKey(member.delivery.target) === targetKey(target), 'Every target must match its current open delivery');
    const eligibility = ready.find(item => item.work_id === work_id);
    assert(eligibility?.quiescent && eligibility.gates_passed && !eligibility.halted, 'For group acceptance every member must be ready');
    assert(eligibility.allowed_evidence_bindings.includes(decision.integration_evidence.binding_id),
      'The evidence binding must be authorized for each member');
  }
  for (const member of members.values()) checkDependencyPins(member, member.delivery.dependencies, members);
  const report = JSON.parse(report_json);
  validate('WorkGroupIntegrationReport', report);
  assert(report.verdict === 'pass' && report.session_id === group.session_id && report.group_id === group.group_id,
    'Accepting a group requires passing integration evidence for that group');
  assert.deepEqual(sortedGroupTargets(report.targets), sortedGroupTargets(decision.targets),
    'The integration evidence must bind the exact work, run and targets');
  // The example criteria are ASCII strings so JSON.stringify gives their RFC 8785 bytes.
  const criteriaHash = 'sha256:' + createHash('sha256').update(JSON.stringify(group.acceptance_criteria)).digest('hex');
  assert.equal(group.acceptance_criteria_hash, criteriaHash);
  assert.equal(report.acceptance_criteria_hash, criteriaHash, 'Integration report must bind the group criteria');
  assert.equal(acceptance.acceptance_criteria_hash, criteriaHash);
  const hash = 'sha256:' + createHash('sha256').update(report_json).digest('hex');
  assert.equal(hash, decision.integration_evidence.hash, 'Integration report digest must match the verified bytes');
  assert(Date.parse(report.checked_at) <= Date.parse(acceptance.accepted_at), 'Report must precede acceptance');
  assert.deepEqual(acceptance.integration_evidence, decision.integration_evidence);
  assert.equal(acceptance.group_id, group.group_id);
  assert.equal(acceptance.accepted_by, decision.human_context.subject);
  const { members: acceptedMembers, group_acceptance_id, command_id } = acceptance;
  assert.deepEqual(sortedGroupTargets(acceptedMembers.map(({ work_id, run_id, target }) => ({ work_id, run_id, target }))),
    sortedGroupTargets(decision.targets));
  assert.equal(new Set(acceptedMembers.map(member => member.acceptance_id)).size, acceptedMembers.length);
  assert.equal(events.length, acceptedMembers.length * 2, 'In a group each member requires an acceptance and a human touch');
  const pairs = new Map();
  for (let index = 0; index < events.length; index += 2) {
    const accepted = events[index];
    const touch = events[index + 1];
    validate('Event', accepted);
    validate('Event', touch);
    assert.equal(accepted.type, 'work.accepted');
    assert.equal(touch.type, 'human.touch');
    assert(accepted.commandid === command_id && touch.commandid === command_id && accepted.principal === touch.principal,
      'All member acceptances and touches must share the same command and principal');
    assert.equal(accepted.principal, events[0].principal);
    assert.equal(accepted.actor, acceptance.accepted_by);
    assert.equal(touch.actor, acceptance.accepted_by);
    assert.equal(touch.data.human, acceptance.accepted_by);
    assert.equal(touch.data.touch, 'approve');
    assert.equal(touch.data.identity_assurance, 'verified');
    assert.equal(accepted.data.group_acceptance_id, group_acceptance_id);
    assert.equal(touch.data.acceptance_id, accepted.data.acceptance_id);
    assert.equal(touch.data.attestation_ref, decision.human_context.attestation_ref);
    assert.equal(touch.workid, accepted.workid);
    assert.equal(touch.runid, accepted.runid);
    assert.equal(BigInt(touch.sequence), BigInt(accepted.sequence) + 1n);
    assert.equal(BigInt(touch.workrevision), BigInt(accepted.workrevision) + 1n);
    assert(!pairs.has(accepted.workid));
    pairs.set(accepted.workid, accepted);
  }
  for (const member of acceptedMembers) {
    const event = pairs.get(member.work_id);
    assert.equal(member.change_request_url, members.get(member.work_id).delivery.change_request_url, 'Group members must retain the accepted delivery URL');
    assert.equal(member.change_request_kind, members.get(member.work_id).delivery.change_request_kind);
    assert.equal(event?.data.acceptance_id, member.acceptance_id);
    assert.equal(event.runid, member.run_id);
    assert.equal(event.data.run_id, member.run_id);
    assert.deepEqual(event.data.target, member.target);
    assert.equal(event.data.accepted_by, acceptance.accepted_by);
    assert.deepEqual(event.data.gates, ready.find(item => item.work_id === member.work_id).gates,
      'Group acceptance must freeze each member’s verified gate outcomes');
    assert.equal(event.data.accepted_at, acceptance.accepted_at);
    assert(event.data.evidence_refs.includes(acceptance.integration_evidence.ref));
  }
  validate('SessionEvent', session_event);
  assert.equal(session_event.type, 'work_group.accepted');
  assert.equal(session_event.group_id, group.group_id);
  assert.equal(session_event.group_acceptance_id, group_acceptance_id);
}
function checkGroupPrompt(fixture) {
  const { input, created, prompt, intake_events, session_events, accepted } = fixture;
  validate('WorkGroup', created);
  validate('SessionMessage', prompt);
  assert.equal(prompt.group_id, created.group_id);
  assert.equal(prompt.message_id, created.prompt_message_id);
  assert.deepEqual(prompt.parts, input.parts);
  assert.deepEqual(created.acceptance_criteria, input.acceptance_criteria);
  assert.equal(intake_events.length, input.members.length);
  assert.equal(created.members.length, intake_events.length);
  for (const [index, event] of intake_events.entries()) {
    validate('Event', event);
    assert.equal(event.type, 'work.received');
    assert.equal(event.commandid, intake_events[0].commandid);
    const member = created.members[index];
    assert.equal(event.workid, member.work_id);
    assert.equal(event.data.source_binding_id, member.source_binding_id);
    assert.equal(member.state, 'received');
    assert.equal(member.delivery, null);
    assert.equal(input.members[index].work.source_binding_id, member.source_binding_id);
    assert.equal(input.members[index].workspace_path, member.workspace_path);
    const dependencies = (input.members[index].depends_on ?? []).map(bindingId =>
      created.members.find(candidate => candidate.source_binding_id === bindingId)?.work_id);
    assert.deepEqual(member.depends_on ?? [], dependencies);
    assert.deepEqual(event.data.interaction, {
      group_id: created.group_id, session_id: created.session_id, prompt_message_id: prompt.message_id, workspace_path: member.workspace_path,
      ...(dependencies.length ? { depends_on: dependencies } : {}),
    });
  }
  for (const [index, event] of session_events.entries()) {
    validate('SessionEvent', event);
    assert.equal(event.sequence, String(index + 1));
  }
  const { parts, ...summary } = prompt;
  assert.deepEqual(session_events[0].message, summary);
  assert.equal(session_events.filter(event => event.message?.kind === 'prompt').length, 1, 'A group records one shared prompt');
  assert.equal(session_events.at(-1).group_acceptance_id, accepted.acceptance.group_acceptance_id);
}
const fixture = path => path.split('/').reduce((value, key) => value[key], examples);
function changes(value, edits = []) {
  const result = structuredClone(value);
  for (const edit of edits) {
    const parent = edit.path.slice(0, -1).reduce((node, key) => node[key], result);
    if (edit.remove) delete parent[edit.path.at(-1)];
    else parent[edit.path.at(-1)] = structuredClone(edit.value);
  }
  return result;
}
const counterexamples = await readJson('counterexamples.json');
assert.equal(new Set(counterexamples.map(specimen => specimen.name)).size, counterexamples.length);
for (const specimen of counterexamples) {
  const value = changes(fixture(specimen.fixture), specimen.changes);
  const context = specimen.context ? changes(fixture(specimen.context), specimen.context_changes) : undefined;
  const run = () => {
    validate(specimen.schema, value);
    if (specimen.check === 'snapshot') checkSnapshot(value);
    if (specimen.check === 'successor') checkSuccessor(value, context);
    if (specimen.check === 'metric') checkMetric(value, context);
    if (specimen.check === 'merge_accounting') checkMergeAccounting(value, context);
    if (specimen.check === 'descriptor') checkDescriptor(value);
    if (specimen.check === 'dependency_start') checkDependentStart(value, context);
    if (specimen.check === 'dependency_stop') checkDependencyStop(value, context);
    if (specimen.check === 'adapter_delivery') checkAdapterDelivery(value);
    if (specimen.check === 'source_registration') checkSourceRegistration(value, context);
    if (specimen.check === 'grant_publication') checkGrantPublication(value, context);
    if (specimen.check === 'grant_listing') checkGrantListing(value, context);
    if (specimen.check === 'grant_attachment') checkGrantAttachment(value, context);
    if (specimen.check === 'grant_revocation') checkGrantRevocation(value, context);
    if (specimen.check === 'grant_revocation_preview') checkGrantRevocationPreview(value, context);
    if (specimen.check === 'grant_revocation_confirmation') checkGrantRevocationPreviewConfirmation(value, context);
    if (specimen.check === 'source_removal_preview') checkSourceBindingRevocationPreview(value, context);
    if (specimen.check === 'source_removal_confirmation') checkSourceBindingRevocationConfirmation(value, context);
    if (specimen.check === 'source_removal') checkSourceBindingRevocation(value, context);
    if (specimen.check === 'source_batch_removal_preview') checkSourceBindingBatchRevocationPreview(value, context);
    if (specimen.check === 'source_batch_removal_confirmation') checkSourceBindingBatchRevocationConfirmation(value, context);
    if (specimen.check === 'source_batch_removal') checkSourceBindingBatchRevocation(value, context);
    if (specimen.check === 'mixed_source_preview') checkMixedSourcePreview(value, context);
    if (specimen.check === 'mixed_source_confirmation') checkMixedSourceConfirmation(value, context);
    if (specimen.check === 'mixed_source_changes') checkMixedSourceChanges(value, context);
    if (specimen.check === 'grant_replacement') checkSourceGrantReplacement(value, context);
    if (specimen.check === 'grant_preview') checkSourceGrantPreview(value, context);
    if (specimen.check === 'grant_preview_confirmation') checkSourceGrantPreviewConfirmation(value, context);
    if (specimen.check === 'grant_batch_preview') checkBatchReplacementPreview(value, context);
    if (specimen.check === 'grant_batch_confirmation') checkBatchReplacementConfirmation(value, context);
    if (specimen.check === 'grant_batch_replacement') checkBatchReplacement(value, context);
    if (specimen.check === 'grant_reconnect') checkGrantReconnect(value, context);
    if (specimen.check === 'grant_access_change') checkGrantAccessChange(value, context);
    if (specimen.check === 'source_import') checkSourceImport(value, context);
    if (specimen.check === 'source_ref_change') checkSourceRefChange(value, context);
    if (specimen.check === 'source_ref_page') checkSourceRefList(value, context);
    if (specimen.check === 'workspace_selection') checkWorkspaceSelection(value, context);
    if (specimen.check === 'group_intake') checkGroupIntake(value);
    if (specimen.check === 'group_acceptance') checkGroupAcceptance(value, context);
    if (specimen.check === 'interactive_work') checkInteractiveWork(value, context);
    if (specimen.check === 'session_page') checkListPage(value, context, 'session');
    if (specimen.check === 'work_page') checkListPage(value, context, 'work');
    if (specimen.check === 'instruction_application') checkInstructionApplication(value, context);
    if (specimen.check === 'repair') checkRepair(value);
    if (specimen.check === 'repair_http') checkRepairExchange(value, context);
    if (specimen.check === 'waiver') checkWaiver(value, context, specimen.granted_scopes, specimen.gate_verdict, changes(examples.delivered_work.runs.at(-1).policy.rules.classes.U1, specimen.policy_changes));
  };
  if (specimen.valid) assert.doesNotThrow(run, specimen.name);
  else assert.throws(run, specimen.expected_error ? new RegExp(specimen.expected_error) : undefined, specimen.name);
}
checkSessionTranscript(examples.interaction);
checkGroupPrompt(examples.work_group);
assert.notDeepEqual(examples.snapshot.work_items[0].classification, examples.snapshot_other_plan.work_items[0].classification, 'Distinct plans must remain distinguishable after recovery');
for (const [key, name] of Object.entries({original_acceptance: 'Acceptance', waived_gate: 'Event', human_waiver_touch: 'Event', coverage: 'CoverageInput', late_acceptance: 'Acceptance', merge_record: 'MergeRecord', repair_unaccepted_work: 'WorkInput', job_timeout: 'Event', job_runner_error: 'Event', job_cancelled_running: 'Event', unaccepted_metric_report: 'MetricReport'})) validate(name, examples[key]);
for (const event of examples.coverage_events) validate('Event', event);


// Resolve every schema ref in HTTP bodies and headers, including path/query parameters.
let references = 0;
function inspect(value) {
  if (!value || typeof value !== 'object') return;
  if (value.$ref) {
    if (value.$ref.startsWith('#/components/')) {
      assert(value.$ref.slice(2).split('/').reduce((node, key) => node?.[key], api), `Unresolvable OpenAPI ref ${value.$ref}`);
    } else {
      assert(value.$ref.startsWith('schema.json#/$defs/'), `Unexpected external reference ${value.$ref}`);
      assert(ajv.getSchema(new URL(value.$ref, openapiUrl).href), `Unresolvable HTTP ref ${value.$ref}`);
    }
    references++;
  }
  for (const child of Object.values(value)) inspect(child);
}
inspect(api);
const rfc = await readFile(new URL('rfcs/0001-sfaas.md', base), 'utf8');
const listedOperations = [...rfc.matchAll(/^\| (GET|POST|PUT|DELETE) \| (\/[^ ]+) \|/gm)]
  .map(([, method, path]) => method + ' ' + path).sort();
assert.deepEqual(listedOperations, Object.entries(api.paths)
  .flatMap(([path, methods]) => Object.keys(methods).map(method => method.toUpperCase() + ' ' + path)).sort(),
  'RFC endpoint catalogue must match OpenAPI');
const operationIds = new Set();
let operations = 0;
const additionalScopes = {
  createWorkGroup: ['work:write'],
  getWorkGroup: ['work:read'],
  acceptWorkGroup: ['sessions:write', 'work:read'],
  selectSessionWorkspaceRef: ['bindings:read'],
};
const grantPath = path => path.startsWith('/v0/source-grants');
const sourcePath = path => path.startsWith('/v0/sources') || path === '/v0/source-imports' || grantPath(path);
const replacementPreviewPath = '/v0/sources/{source_binding_id}/grant/preview';
const revocationPreviewPath = '/v0/source-grants/{grant_id}/revocation/preview';
const sourceRemovalPreviewPath = '/v0/bindings/{binding_id}/revocation/preview';
const sourceBatchRemovalPath = '/v0/bindings/revocations';
const sourceBatchRemovalPreviewPath = sourceBatchRemovalPath + '/preview';
const grantBatchReplacementPath = '/v0/sources/grant-replacements';
const grantBatchReplacementPreviewPath = grantBatchReplacementPath + '/preview';
const mixedSourcePath = '/v0/sources/changes';
const mixedSourcePreviewPath = mixedSourcePath + '/preview';
const revocationBatchPaths = new Set([sourceBatchRemovalPath, sourceBatchRemovalPreviewPath]);
const accessPreviewPaths = new Set([replacementPreviewPath, revocationPreviewPath, sourceRemovalPreviewPath, sourceBatchRemovalPreviewPath,
  grantBatchReplacementPreviewPath, mixedSourcePreviewPath]);
const privateAccessPath = path => grantPath(path) || path === '/v0/sources/{source_binding_id}/grant' || path === replacementPreviewPath ||
  path === grantBatchReplacementPath || path === grantBatchReplacementPreviewPath || path === mixedSourcePath || path === mixedSourcePreviewPath;
const cursorPaths = new Set(['/v0/events', '/v0/events/stream', '/v0/snapshot', '/v0/work', '/v0/sessions',
  '/v0/sessions/{session_id}/messages', '/v0/sessions/{session_id}/events/stream',
  '/v0/sources', '/v0/sources/{source_binding_id}/refs', '/v0/source-grants']);
const mediaPaths = new Set(['/v0/work', '/v0/sessions/{session_id}/messages', '/v0/sessions/{session_id}/work-groups', '/v0/source-imports']);
for (const [path, methods] of Object.entries(api.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    assert.equal(operation['x-sfaas-profile'], sourcePath(path) ? 'source_management' : path.startsWith('/v0/sessions') ? 'interaction' : undefined);
    assert.equal(operation['x-sfaas-requires-profile'], path.endsWith('/workspaces/ref') ? 'source_management' : undefined);
    assert.equal(operation['x-sfaas-requires-capability'], privateAccessPath(path) ? 'private_access' : undefined);
    assert.equal(operation['x-sfaas-read-only'], accessPreviewPaths.has(path) ? true : undefined);
    assert(!operationIds.has(operation.operationId), `Duplicate operationId ${operation.operationId}`);
    operationIds.add(operation.operationId);
    operations++;
    if (path === '/.well-known/sfaas') { assert.deepEqual(operation.security, []); continue; }
    assert(operation.parameters.some(p => p.name === 'SFaaS-Version' && p.required && p.schema.const === '0.1'));
    assert(operation['x-required-scope'] in api.components.securitySchemes.oauth2.flows.clientCredentials.scopes);
    assert.deepEqual(operation.security[0].oauth2, [operation['x-required-scope'], ...(additionalScopes[operation.operationId] ?? [])]);
    assert.equal(operation.parameters.some(p => p.name === 'Idempotency-Key' && p.required),
      method !== 'get' && !accessPreviewPaths.has(path));
    for (const match of path.matchAll(/\{([^}]+)\}/g)) assert(operation.parameters.some(p => p.name === match[1] && p.in === 'path' && p.required));
    const codes = Object.keys(operation.responses);
    assert.equal(codes.includes('422'), method === 'post' && path === '/v0/work', `${method} ${path}: 422 only for invalid repair subjects`);
    const ifMatch = operation.parameters.some(p => p.name === 'If-Match');
    assert.equal(codes.includes('412') || codes.includes('428'), ifMatch, `${method} ${path}: 412/428 only with If-Match`);
    if (ifMatch) assert(codes.includes('412') && codes.includes('428'));
    assert.equal(codes.includes('410'), method === 'get' && cursorPaths.has(path), `${method} ${path}: 410 only for cursor-based reads`);
    if (method === 'get') assert(!codes.includes('409') && !codes.includes('413'), `${method} ${path}: reads cannot conflict`);
    assert.equal(codes.includes('415'), method === 'post' && mediaPaths.has(path));
    assert.equal(codes.includes('404'), path.includes('{') || sourcePath(path) || revocationBatchPaths.has(path),
      `${method} ${path}: 404 only for addressed resources, binding selections or the optional source API`);
  }
}
const eventTypes = Object.values(schema.$defs).flatMap(definition => definition['x-event-type'] ? [definition['x-event-type']] : []);
const grantRevocation = api.paths['/v0/source-grants/{grant_id}'].delete;
assert(grantRevocation.parameters.some(p => p.name === 'SFaaS-Preview-Token' && p.in === 'header' &&
  p.required && p.schema.$ref === 'schema.json#/$defs/SourceGrantRevocationPreviewToken'));
assert(!api.paths[revocationPreviewPath].post.requestBody, 'Revocation preview has no request body');
const bindingRevocation = api.paths['/v0/bindings/{binding_id}'].delete;
assert(bindingRevocation.parameters.some(p => p.name === 'SFaaS-Preview-Token' && p.in === 'header' &&
  p.required === false && p.schema.$ref === 'schema.json#/$defs/SourceBindingRevocationPreviewToken'));
assert(!api.paths[sourceRemovalPreviewPath].post.requestBody, 'Source removal preview has no request body');
const batchRemoval = api.paths[sourceBatchRemovalPath].post;
assert(batchRemoval.parameters.some(p => p.name === 'SFaaS-Preview-Token' && p.in === 'header' &&
  p.required && p.schema.$ref === 'schema.json#/$defs/SourceBindingBatchRevocationPreviewToken'));
assert.deepEqual(batchRemoval.requestBody, api.paths[sourceBatchRemovalPreviewPath].post.requestBody);
const batchGrantReplacement = api.paths[grantBatchReplacementPath].post;
assert(batchGrantReplacement.parameters.some(p => p.name === 'SFaaS-Preview-Token' && p.in === 'header' &&
  p.required && p.schema.$ref === 'schema.json#/$defs/SourceGrantBatchReplacementPreviewToken'));
assert.deepEqual(batchGrantReplacement.requestBody, api.paths[grantBatchReplacementPreviewPath].post.requestBody);
const mixedSourceChanges = api.paths[mixedSourcePath].post;
assert(mixedSourceChanges.parameters.some(p => p.name === 'SFaaS-Preview-Token' && p.in === 'header' &&
  p.required && p.schema.$ref === 'schema.json#/$defs/SourceBatchChangePreviewToken'));
assert.deepEqual(mixedSourceChanges.requestBody, api.paths[mixedSourcePreviewPath].post.requestBody);
assert.equal(new Set(eventTypes).size, eventTypes.length);
assert(eventTypes.every(type => !type.startsWith('sfaas.')));
assert.deepEqual(schema.$defs.Event.oneOf.slice(0, -1).map(value => value.$ref.split('/').pop()).sort(), Object.entries(schema.$defs).filter(([, value]) => value['x-event-type']).map(([key]) => key).sort());
assert.equal(schema['x-protocol-version'], api.info.version);
for (const file of ['schema.json', 'openapi.json', 'examples.json', 'counterexamples.json', 'lifecycle-traces.json']) {
  const text = await readFile(new URL(file, base), 'utf8');
  for (const match of text.matchAll(/(?:SFaaS-Version": "|sfaasversion": "|x-protocol-version": "|SFaaS Protocol v)(\d+\.\d+)/g)) assert.equal(match[1], api.info.version, `${file}: stale version ${match[1]}`);
}
assert.equal(api.paths['/v0/work/{work_id}/waiver'].post['x-required-scope'], 'waivers:write');
// Work commands are guarded by exact target or resource state; the work ETag advances on every work event.
for (const path of ['/v0/work/{work_id}/cancel', '/v0/work/{work_id}/decision', '/v0/work/{work_id}/waiver', '/v0/escalations/{escalation_id}/answer']) {
  assert(!api.paths[path].post.parameters.some(p => p.name === 'If-Match'), `${path} must not require the churning work ETag`);
}
// Everything a mutation needs as a precondition is readable without a full snapshot.
for (const path of ['/v0/bindings', '/v0/subscriptions']) assert(api.paths[path].get, `${path} needs a list read`);
for (const path of ['/v0/control/halts/{operation_id}', '/v0/deliveries/{delivery_id}', '/v0/acceptances/{acceptance_id}']) assert(api.paths[path]?.get, `${path} needs a read`);

// Full wire fixtures: schema validation always precedes the limited order assertions.
// This is an offline specimen check, not an exported factory/client or event processor.
const transitions = schema['x-work-transitions'];
const terminalWork = new Set(schema['x-terminal-work-states']);
const afterTerminal = new Set(['run.interruption_requested', 'run.interrupted', 'run.failed', 'run.completed', 'run.step_completed',
  'job.completed', 'job.cancel_requested', 'job.result_observed', 'job.execution_changed', 'agent.action', 'usage.reported', 'human.touch',
  'delivery.updated', 'delivery.merged', 'delivery.closed', 'signal.received', 'signal.attributed', 'escape.recorded', 'escape.retracted']);
for (const row of transitions) assert(eventTypes.includes(row.event), `Transition uses unknown event ${row.event}`);
const gateKey = (runId, target, gateId) => JSON.stringify([runId, targetKey(target), gateId]);
function checkCurrentHead(target, deliveries) {
  const delivery = deliveries.get(target.delivery_id);
  assert(delivery?.revision === target.delivery_revision &&
    delivery.revisions.get(delivery.revision).head === target.head_sha, 'Candidate must match the latest known head');
  assert(!delivery.closed, 'Closed delivery cannot be delivered or accepted');
}
function pendingHeadChange(event, state, previousHead, gates, candidate) {
  const { data } = event;
  const invalidations = new Map();
  for (const verdict of gates.values()) {
    if (verdict.target.delivery_id !== data.delivery_id || verdict.target.delivery_revision !== data.previous_revision ||
        verdict.target.head_sha !== previousHead) continue;
    const key = targetKey(verdict.target);
    if (!invalidations.has(key)) invalidations.set(key, new Set());
    invalidations.get(key).add(verdict.gate_id);
  }
  const reopen = state === 'delivered' && candidate?.delivery_id === data.delivery_id;
  if (invalidations.size === 0 && !reopen) return null;
  assert(event.commandid, 'Head update must identify the command for its atomic side effects');
  return { invalidations, reopen, commandId: event.commandid };
}
function checkHeadChange(change, event) {
  if (change.invalidations.size) {
    assert(event.type === 'gate.invalidated' && event.data.reason === 'delivery_changed', 'Head update must invalidate previous gate evidence');
    const key = targetKey(event.data.previous_target);
    assert.deepEqual(new Set(event.data.gate_ids), change.invalidations.get(key), 'Head update must invalidate exactly the previous target verdicts');
    change.invalidations.delete(key);
  } else {
    assert(event.type === 'work.reopened' && event.data.reason === 'delivery_changed', 'Head update must reopen delivered work');
    change.reopen = false;
  }
  assert.equal(event.commandid, change.commandId, 'Head change effects must share a command');
  return change.invalidations.size || change.reopen ? change : null;
}
const provenanceKey = (workId, runId, target) => JSON.stringify([workId, runId, targetKey(target)]);
function checkTrace(events, prerequisites = new Map(), deliveredAuthoring = new Map()) {
  let state = null, revision = 0n, sequence = 0n, active = null, last = null, target = null, mergeFailure = false, closureFailure = null;
  let headChange = null, currentPlan = null;
  const ids = new Set(), jobs = new Map(), steps = new Map(), deliveries = new Map(), acceptances = new Map();
  const evidence = { signals: new Map(), attributions: new Map(), escapes: new Map(), pendingEffects: new Set() };
  const resolveSubject = data => {
    if (data.acceptance_id) {
      const acceptance = acceptances.get(data.acceptance_id);
      if (!acceptance) return;
      const merge = deliveries.get(acceptance.target.delivery_id)?.merge;
      if (merge?.acceptance_id_at_merge === null && revisionKey(merge) === revisionKey(acceptance.target)) {
        return { ...acceptance, measurement_plan: merge.measurement_plan, first_merge_without_acceptance: true };
      }
      return acceptance;
    }
    const merge = deliveries.get(data.unaccepted_delivery.delivery_id)?.merge;
    if (merge?.acceptance_id_at_merge === null && revisionKey(merge) === revisionKey(data.unaccepted_delivery)) return merge;
  };
  const runs = new Map(), gates = new Map(), effects = new Map(), humanGateEvents = [], humanAcceptances = [], touches = [];
  const runStarts = new Map(), headAuthoring = new Map();
  const halts = new Map();
  const sourceAccess = new Map(), sourceInterruptions = new Set();
  const endedGrants = new Map(), bindingFences = new Map(), replacementGrants = new Map();
  const replacementEvents = new Map();
  const fenced = () => [...halts.values()].some(halt => halt.status !== 'resumed');
  const outstandingEffects = () => [
    ...[...jobs].filter(([, job]) => ['running', 'unknown'].includes(job.execution_status)).map(([id]) => id),
    ...[...effects].filter(([, effect]) => !terminalEffects.has(effect.status)).map(([id]) => id),
  ].sort();
  const workId = events[0].workid;
  const workSourceId = events[0].data.source_binding_id;
  const workGroupId = events[0].data.interaction?.group_id;
  const dependencies = events[0].data.interaction?.depends_on ?? [];
  const recordRevision = (data, runId) => {
    const previous = headAuthoring.get(data.head_sha);
    if (previous && data.authoring) assert.deepEqual(data.authoring, previous, 'Unchanged source head must preserve its authoring provenance');
    const authoring = previous ?? data.authoring;
    if (authoring) {
      assert(runs.has(authoring.run_id), 'Authoring provenance must name a recorded producing run');
      assert(authoring.step_ids.every(id => {
        const step = steps.get(id);
        return step?.closed && isAuthoringStep(step) && runStarts.get(step.run_id) <= runStarts.get(authoring.run_id);
      }), 'Source provenance must cite completed authoring steps from the producing run or earlier runs');
      assert([...steps].every(([id, step]) => step.source_head_sha !== data.head_sha || authoring.step_ids.includes(id)),
        'Source provenance must retain every logged author of this head');
      headAuthoring.set(data.head_sha, authoring);
    }
    const plan = runs.get(authoring?.run_id ?? runId)?.classification ?? currentPlan;
    return { head: data.head_sha, observed_at: data.observed_at, authoring, measurement_plan: plan.measurement_plan };
  };
  const authorsFor = (target, runId) => {
    const revision = deliveries.get(target.delivery_id)?.revisions.get(target.delivery_revision);
    assert(revision?.head === target.head_sha && revision.authoring, 'Model review requires verified authoring provenance for the exact source revision');
    const { authoring } = revision;
    const local = authoring.step_ids.map(id => steps.get(id));
    const contributingRuns = new Set([runId, authoring.run_id, ...local.map(step => step.run_id)]);
    const authors = new Set(local);
    for (const id of contributingRuns) {
      for (const pin of runs.get(id).dependencies ?? []) {
        const upstream = prerequisites.get(provenanceKey(pin.work_id, pin.run_id, pin.target));
        assert(upstream?.factory_id === events[0].factoryid && upstream.delivered_at < runStarts.get(id),
          'Reviewer needs verified authoring provenance for the exact pinned dependency');
        for (const step of upstream.authors) authors.add(step);
      }
    }
    for (const step of authors) step.used_as_review_evidence = true;
    return [...authors];
  };
  for (const event of events) {
    const data = event.data;
    assert(!ids.has(event.id), 'Duplicate event id'); ids.add(event.id);
    assert.equal(event.factoryid, events[0].factoryid);
    assert(BigInt(event.sequence) > sequence, 'Factory sequence must increase'); sequence = BigInt(event.sequence);
    if (event.workid !== undefined) {
      assert.equal(event.workid, workId);
      assert.equal(event.unitclass, events[0].unitclass);
      assert.equal(BigInt(event.workrevision), revision + 1n, `${event.type}: work revision must advance by one`);
      revision = BigInt(event.workrevision);
    } else {
      assert(event.type.startsWith('control.') || ['source_grant.access_changed', 'source_grant.reconnected', 'source_grant.revoked',
        'binding.revoked', 'source.grant_replaced'].includes(event.type), 'Unexpected factory-scoped event in a work trace');
    }
    if (headChange) headChange = checkHeadChange(headChange, event);
    const dependencyChange = data.interruption ?? data;
    if (dependencyChange.dependency_work_id) {
      assert(dependencies.includes(dependencyChange.dependency_work_id) && event.causationid,
        'Dependency changes must name a direct prerequisite and its causal event');
    }
    if (dependencyChange.reason === 'source_access_reduced' && event.type !== 'run.interrupted') {
      const replacement = replacementEvents.get(event.causationid);
      assert(replacement?.data.access_mode === 'replace' &&
        replacement.data.source_binding_id === dependencyChange.source_binding_id && replacement.commandid === event.commandid,
      'A source authorization failure must cite its grant replacement command');
    }
    const row = transitions.find(t => t.event === event.type);
    if (closureFailure) {
      assert(event.type === 'work.failed' && data.reason === 'delivery_closed' && event.commandid === closureFailure,
        'Closed delivered candidate must fail the work in the closure command');
      closureFailure = null;
      target = null;
    } else if (event.type === 'work.failed' && data.reason === 'delivery_closed') {
      assert.fail('delivery_closed failure requires closure of the delivered candidate');
    }
    if (mergeFailure) {
      assert(event.type === 'work.failed' && data.reason === 'merged_before_acceptance', 'Unaccepted work must fail with merged_before_acceptance after a non-candidate merge or a merge of grouped work');
      mergeFailure = false;
    } else if (event.type === 'work.failed' && data.reason === 'merged_before_acceptance') {
      assert.fail('merged_before_acceptance requires early source application that prevents acceptance');
    }
    if (row) {
      assert(row.from.includes(state), `${event.type} is not allowed from ${state}`);
      if (event.type === 'work.classified') {
        assert.equal(data.classification.plan_revision, '1', 'Initial plan revision must be 1');
        currentPlan = data.classification;
      }
      if (event.type === 'work.started') assert(!fenced(), 'Work cannot start behind a halt barrier');
      if (['work.delivered', 'work.accepted', 'work.started'].includes(event.type)) assert.equal(active, null, `${event.type} requires a finished attempt`);
      if (event.type === 'work.delivered') {
        assert.equal(last?.outcome, 'completed');
        assert.deepEqual(data.target, target);
        checkCurrentHead(data.target, deliveries);
        assert.equal(data.target.plan_revision, currentPlan.plan_revision, 'Delivery must use the current plan');
        assert.equal(data.target.policy_version, currentPlan.policy_version, 'Delivery must use the current policy');
        if (deliveries.get(data.target.delivery_id)?.revisions.get(data.target.delivery_revision)?.authoring) {
          deliveredAuthoring.set(provenanceKey(workId, last.run_id, data.target), {
            factory_id: event.factoryid, delivered_at: sequence, authors: authorsFor(data.target, last.run_id),
          });
        }
      }
      if (event.type === 'work.accepted') {
        assert.equal(Boolean(data.group_acceptance_id), Boolean(workGroupId),
          'Grouped work requires group acceptance and ungrouped work cannot claim it');
        if (workGroupId) assert(data.accepted_by.startsWith('human:'), 'Group acceptance requires a verified human decision');
        assert.deepEqual(data.target, target);
        checkCurrentHead(data.target, deliveries);
        assert.equal(data.run_id, last.run_id, 'Acceptance must name the completed run');
        const merge = deliveries.get(target.delivery_id)?.merge;
        if (merge) assert.equal(revisionKey(merge), revisionKey(target), 'Merged delivery can only accept its merged revision');
        const { classification } = runs.get(data.run_id);
        assert.deepEqual(classification, currentPlan, 'Acceptance must use the current plan');
        assert.deepEqual(data.measurement_plan, classification.measurement_plan, 'Acceptance must pin its run measurement plan');
        if (data.accepted_by.startsWith('human:')) {
          assert.equal(event.actor, data.accepted_by, 'The human acceptance actor must match accepted_by');
          humanAcceptances.push(event);
        } else {
          assert.equal(classification.acceptance, 'policy', 'Policy acceptance is forbidden by the pinned human plan');
          assert.equal(event.principal, 'system', 'Automatic acceptance is an internal policy decision');
        }
        const acceptedGates = classification.required_gates.map(rule => {
          const gate = gates.get(gateKey(data.run_id, target, rule.gate_id));
          assert(gate?.kind === rule.kind && ['pass', 'waived'].includes(gate.verdict), `Missing valid required gate ${rule.gate_id}`);
          return { gate_id: rule.gate_id, kind: rule.kind, verdict: gate.verdict };
        });
        const gatesById = new Map(acceptedGates.map(gate => [gate.gate_id, gate]));
        assert.deepEqual(data.gates, sortedStrings(gatesById.keys()).map(id => gatesById.get(id)),
          'Acceptance must freeze exactly the required gate outcomes for its run and target');
        acceptances.set(data.acceptance_id, data);
      }
      if (event.type === 'work.reopened' && data.reason === 'delivery_changed') assert([...deliveries.values()].every(d => !d.merge), 'Merged delivery cannot reopen');
      if (event.type === 'work.reopened' && data.reason === 'dependency_changed') {
        assert(![...gates.values()].some(gate => targetKey(gate.target) === targetKey(target)),
          'A dependency change must invalidate all verdicts for the reopened target');
        target = null;
      }
      state = row.to;
      continue;
    }
    if (event.workid && terminalWork.has(state) && !event.type.startsWith('control.')) assert(afterTerminal.has(event.type), `${event.type} after ${state}`);
    switch (event.type) {
      case 'source_grant.access_changed': case 'source_grant.reconnected':
        assert.equal(data.access.observed_at, event.time, 'The access event must record its observation time');
        sourceAccess.set(data.grant_id, event);
        break;
      case 'source_grant.revoked':
        assert(!endedGrants.has(data.grant_id), 'Grant revocation is terminal');
        endedGrants.set(data.grant_id, event);
        break;
      case 'binding.revoked': {
        if (data.revocation_cause === 'source_grant') {
          const grantFence = endedGrants.get(data.source_grant_id);
          assert(grantFence?.data.revoked_binding_ids.includes(data.binding_id) && event.causationid === grantFence.id,
            'Grant-induced revocation must refer to the grant fence');
          assert(!replacementGrants.has(data.binding_id) || replacementGrants.get(data.binding_id).grant_id === data.source_grant_id,
            'An ended grant cannot fence a source already attached to another grant');
          assert(bindingFences.get(data.binding_id)?.revocation_cause !== 'direct',
            'Grant revocation cannot override direct binding revocation');
        }
        bindingFences.set(data.binding_id, data);
        break;
      }
      case 'source.grant_replaced': {
        const fence = bindingFences.get(data.source_binding_id);
        assert(fence?.revocation_cause === 'source_grant' && fence.source_grant_id === data.previous_grant_id,
          'Replacement must apply to the currently fenced source');
        assert(data.grant_id !== data.previous_grant_id && !endedGrants.has(data.grant_id), 'Replacing access requires a live new grant');
        assert.equal(BigInt(data.revision), BigInt(fence.revision) + 1n);
        bindingFences.delete(data.source_binding_id);
        replacementGrants.set(data.source_binding_id, data);
        replacementEvents.set(event.id, event);
        if (data.source_binding_id === workSourceId && !dependencies.length) {
          sourceInterruptions.delete(data.previous_grant_id);
        }
        break;
      }
      case 'control.halt_requested': {
        assert(!halts.has(data.operation_id), 'Halt operations cannot be reused');
        if (data.scope === 'work') assert.equal(data.work_id, workId, 'Halt scope must match the work envelope');
        const pendingCancels = new Set([...jobs].filter(([, job]) => job.status === 'requested' ||
          ['running', 'unknown'].includes(job.execution_status)).map(([id]) => id));
        halts.set(data.operation_id, { status: 'pending', deadline: data.deadline, pendingCancels });
        break;
      }
      case 'control.halt_incomplete': case 'control.halted': {
        const halt = halts.get(data.operation_id);
        assert(halt && ['pending', 'incomplete'].includes(halt.status), 'Halt outcome requires an active halt operation');
        assert.equal(halt.pendingCancels.size, 0, 'Halt must request cancellation of every outstanding job');
        const remaining = outstandingEffects();
        if (event.type === 'control.halt_incomplete') {
          assert.equal(halt.status, 'pending');
          assert(recordedBy({ time: halt.deadline }, event.time), 'Incomplete halt must reach its deadline');
          assert.deepEqual([...data.remaining_effect_ids].sort(), remaining, 'Incomplete halt must list all unresolved scoped effects');
          halt.status = 'incomplete';
        } else {
          assert.equal(remaining.length, 0, 'Halt cannot complete while a runner authorization or tool effect is unresolved');
          assert.equal(active, null, 'Halt cannot complete before the attempt is quiescent');
          halt.status = 'halted';
        }
        break;
      }
      case 'control.resumed': {
        const halt = halts.get(data.halt_operation_id);
        assert.equal(halt?.status, 'halted', 'Resume requires a completed halt');
        halt.status = 'resumed';
        break;
      }
      case 'run.started':
        assert.deepEqual((data.dependencies ?? []).map(pin => pin.work_id).sort(),
          [...dependencies].sort(), 'Each attempt pins every direct prerequisite once');
        assert(!fenced(), 'Run cannot start behind a halt barrier');
        assert(!bindingFences.has(workSourceId), 'A successor requires an authorized source binding');
        if (replacementGrants.has(workSourceId)) {
          const { permissions } = replacementGrants.get(workSourceId);
          assert(!permissions || (events[0].data.source_permissions ?? []).every(permission => permissions.includes(permission)),
            'A successor requires its pinned source permissions');
        }
        assert([...sourceInterruptions].every(id => sourceAccess.get(id)?.data.access.state === 'connected'),
          'A successor requires restored source access');
        assert.equal(state, 'running'); assert.equal(active, null, 'Only one active attempt');
        assert.equal(event.runid, data.run_id);
        assert.equal(data.attempt, (last?.attempt ?? 0) + 1);
        if (!last) assert.equal(data.predecessor, null);
        else assert.deepEqual(data.predecessor, { run_id: last.run_id, outcome: last.outcome, quiescence: 'confirmed', quiesced_at: last.quiesced_at, terminal_event_id: last.terminal_event_id }, 'Predecessor proof must match the actual terminal event');
        assert(!runs.has(event.runid), 'Run IDs cannot be reused');
        checkPinnedPlan(data, event.unitclass);
        assert.deepEqual(data.classification, currentPlan, 'Run must pin the latest recorded work plan');
        runs.set(event.runid, data);
        runStarts.set(event.runid, sequence);
        active = { run_id: event.runid, attempt: data.attempt, status: 'running' };
        break;
      case 'run.interruption_requested':
        assert.equal(event.runid, active?.run_id);
        if (data.interruption.reason === 'source_access_unavailable') {
          const grantId = data.interruption.source_grant_id;
          const change = sourceAccess.get(grantId);
          assert(change?.data.access.state === 'reconnect_required' && event.causationid === change.id,
            'Source interruption must cite the grant access loss');
          sourceInterruptions.add(grantId);
        }
        active.status = 'quiescing';
        active.interruption = data.interruption;
        break;
      case 'run.completed': case 'run.failed': case 'run.interrupted':
        assert.equal(event.runid, active?.run_id, 'Terminal event names active envelope runid');
        assert([...steps.values()].filter(s => s.run_id === event.runid).every(s => s.closed), 'Terminal run has open steps');
        assert([...jobs.values()].filter(j => j.run_id === event.runid).every(j => ['not_started', 'quiescent'].includes(j.execution_status)), 'Terminal run has unresolved execution');
        assert([...effects.values()].filter(effect => effect.run_id === event.runid).every(effect => terminalEffects.has(effect.status)), 'Terminal run has unresolved tool effects');
        if (event.type === 'run.interrupted') {
          assert.equal(active.status, 'quiescing');
          if (active.interruption.dependency_work_id || active.interruption.source_grant_id || active.interruption.source_binding_id) {
            assert.deepEqual(data.interruption, active.interruption);
          }
        }
        if (event.type === 'run.completed') assert.equal(active.status, 'running', 'An interrupted attempt cannot complete with a candidate');
        last = { run_id: event.runid, attempt: active.attempt, outcome: event.type.split('.')[1], quiesced_at: data.quiesced_at, terminal_event_id: event.id };
        if (event.type === 'run.completed') target = data.target;
        active = null; break;
      case 'run.step_started':
        assert(!fenced(), 'Run step cannot start behind a halt barrier');
        assert.equal(event.runid, active?.run_id); assert.equal(active.status, 'running');
        assert(!steps.has(data.step_id));
        if (data.evaluation_gate_id) {
          assert(runs.get(event.runid).classification.required_gates.some(gate => gate.gate_id === data.evaluation_gate_id && gate.kind === 'evaluation'),
            'Evaluation step must name an evaluation gate of the pinned run plan');
          assert(!gates.has(gateKey(event.runid, data.evaluation_target, data.evaluation_gate_id)),
            'New evaluation steps cannot extend a recorded verdict');
        }
        steps.set(data.step_id, { run_id: event.runid, agent_id: data.agent_id, station: data.station,
          evaluation_gate_id: data.evaluation_gate_id, evaluation_target: data.evaluation_target,
          models: new Set(), closed: false }); break;
      case 'usage.reported': {
        const step = steps.get(data.step_id);
        assert(step?.run_id === event.runid, 'Usage must name a step in the same run');
        assert(!step.used_as_review_evidence || step.models.has(data.model), 'Late usage cannot change the models used as reviewer evidence');
        step.models.add(data.model); break;
      }
      case 'run.step_completed': {
        const step = steps.get(data.step_id); assert(step && !step.closed); assert.equal(step.run_id, event.runid);
        if (data.source_head_sha) {
          assert(isAuthoringStep(step), 'Only authoring steps may publish a source output');
          const published = headAuthoring.get(data.source_head_sha);
          assert(!published || published.step_ids.includes(data.step_id), 'Late source output cannot change published authoring provenance');
          step.source_head_sha = data.source_head_sha;
        }
        step.closed = true; break;
      }
      case 'job.requested':
        assert(!fenced(), 'Job cannot be requested behind a halt barrier');
        assert.equal(event.runid, active?.run_id); assert.equal(active.status, 'running'); assert(!jobs.has(data.job_id));
        assert(steps.has(data.step_id) && !steps.get(data.step_id).closed);
        assert.equal(data.head_sha, data.target.head_sha, 'Job execution head must match its evidence target');
        jobs.set(data.job_id, { run_id: event.runid, attempt: data.attempt, target: data.target,
          head_sha: data.head_sha, kind: data.kind, spec_hash: data.spec_hash,
          execution_status: 'not_started', status: 'requested', started: false }); break;
      case 'job.cancel_requested': {
        const job = jobs.get(data.job_id);
        assert(job?.run_id === event.runid && job.attempt === data.attempt && job.head_sha === data.head_sha,
          'Cancellation must name the assigned job, attempt and head');
        if (data.reason === 'halt') {
          const halt = halts.get(data.operation_id);
          assert(halt?.pendingCancels.delete(data.job_id), 'Halt cancellation must name an outstanding job of that operation');
        }
        if (data.reason === 'source_access_unavailable') {
          assert.equal(active?.interruption?.source_grant_id, data.source_grant_id);
          assert.equal(event.causationid, sourceAccess.get(data.source_grant_id)?.id, 'Job cancellation must cite the grant access loss');
        }
        break;
      }
      case 'job.started': case 'job.completed': case 'job.result_observed': case 'job.execution_changed': {
        const job = jobs.get(data.job_id); assert(job); assert.equal(job.run_id, event.runid); assert.equal(job.attempt, data.attempt);
        if (data.head_sha !== undefined) assert.equal(data.head_sha, job.head_sha, 'Runner report must match the requested execution head');
        if (event.type === 'job.started') {
          assert(!fenced(), 'Job cannot receive a start acknowledgement behind a halt barrier');
          assert.equal(active?.run_id, event.runid);
          assert.equal(active.status, 'running');
          assert.equal(job.status, 'requested');
          job.started = true;
          job.status = 'started';
        }
        if (event.type === 'job.completed') {
          const requiredStatus = data.cause === 'cancel_before_start' ? 'requested' : 'started';
          assert.equal(job.status, requiredStatus, 'Job completion cause conflicts with prior start');
          job.status = data.status;
        }
        if (event.type === 'job.result_observed') {
          assert(job.started && !['requested', 'started'].includes(job.status), 'Late result requires an acknowledged and logically completed job');
        }
        if (event.type === 'job.execution_changed') assert.equal(job.execution_status, 'unknown', 'Reconciliation requires unresolved execution');
        job.execution_status = data.execution_status;
        break;
      }
      case 'agent.action': {
        const step = steps.get(data.step_id);
        assert(step?.run_id === event.runid && step.agent_id === data.agent_id, 'Effect must name its agent and step in the same run');
        const previous = effects.get(data.effect_id);
        if (data.phase === 'started') {
          assert(!fenced(), 'Tool effect cannot start behind a halt barrier');
          assert(!previous && !step.closed && active?.run_id === event.runid && active.status === 'running' && !terminalWork.has(state), 'Effect must start once in an open step');
        } else {
          assert(previous && !terminalEffects.has(previous.status), 'Effect phase requires an unresolved start');
          assert(previous.step_id === data.step_id && previous.run_id === event.runid && previous.target_ref === data.target_ref, 'Effect must preserve its owning step and target');
        }
        effects.set(data.effect_id, { effect_id: data.effect_id, status: data.phase, target_ref: data.target_ref,
          run_id: event.runid, step_id: data.step_id });
        break;
      }
      case 'gate.evaluated': {
        const key = gateKey(event.runid, data.target, data.gate_id);
        const run = runs.get(event.runid);
        const planned = run?.classification.required_gates.find(gate => gate.gate_id === data.gate_id);
        if (data.kind === 'human' || data.verdict === 'waived') humanGateEvents.push(event);
        if (data.verdict === 'waived') {
          const policy = run?.policy.rules.classes[event.unitclass]?.required_gates.find(gate => gate.gate_id === data.gate_id);
          assert(planned?.waivable && policy?.waivable, 'Waiver needs plan and policy authority');
          assert.equal(data.waived_verdict, gates.get(key)?.verdict ?? 'pending');
          if (data.waived_verdict === 'fail') assert(planned.waivable_after_failure && policy.waivable_after_failure);
          assert.deepEqual(data.reviewer, gates.get(key)?.reviewer, 'Waiver must preserve any disclosure from the failed verdict');
          assert.deepEqual(data.evaluation_step_ids, gates.get(key)?.evaluation_step_ids, 'Waiver must preserve any steps from the failed evaluation');
        }
        if (data.kind === 'tests' && data.verdict === 'pass') {
          checkTestEvidence(data, event.runid, run, jobs);
        }
        if (data.verdict !== 'waived') {
          const evaluated = data.kind === 'evaluation' ? evaluationSteps(data, event.runid, planned, steps) : undefined;
          if (data.reviewer) checkReviewerIndependence(data, event.runid, planned, steps, authorsFor(data.target, event.runid), evaluated);
        }
        gates.set(key, data);
        break;
      }
      case 'gate.invalidated':
        for (const runId of runs.keys()) {
          for (const id of data.gate_ids) gates.delete(gateKey(runId, data.previous_target, id));
        }
        break;
      case 'human.touch': touches.push(event); break;
      case 'work.plan_updated':
        assert(['classified', 'running', 'blocked', 'reopened'].includes(state));
        assert(active === null || active.status === 'quiescing', 'Replan must drain old attempt');
        assert(BigInt(data.classification.plan_revision) > BigInt(currentPlan.plan_revision), 'Updated work plan revision must increase');
        currentPlan = data.classification;
        target = null;
        break;
      case 'delivery.created':
        assert(!deliveries.has(data.delivery_id));
        deliveries.set(data.delivery_id, { revision: data.delivery_revision,
          revisions: new Map([[data.delivery_revision, recordRevision(data, event.runid)]]), merge: null });
        break;
      case 'delivery.updated': {
        const delivery = deliveries.get(data.delivery_id); assert(delivery && !delivery.merge);
        assert(!delivery.closed, 'Closed delivery cannot be updated');
        assert.equal(data.after_acceptance, state === 'accepted'); assert.equal(data.previous_revision, delivery.revision);
        assert.equal(data.delivery_revision, delivery.revision + 1);
        if (!terminalWork.has(state)) headChange = pendingHeadChange(event, state, delivery.revisions.get(delivery.revision).head, gates, target);
        delivery.revisions.set(data.delivery_revision, recordRevision(data, event.runid));
        delivery.revision = data.delivery_revision;
        break;
      }
      case 'delivery.merged': {
        const delivery = deliveries.get(data.delivery_id); assert(delivery && !delivery.merge);
        assert(!delivery.closed, 'Closed delivery cannot be merged');
        const merged = delivery.revisions.get(data.delivery_revision);
        assert(merged?.head === data.head_sha, 'Merge must match known revision and head');
        if (merged.observed_at) assert(Date.parse(data.observed_at) >= Date.parse(merged.observed_at), 'Merge cannot predate the observed head');
        const successor = delivery.revisions.get(data.delivery_revision + 1);
        if (successor) assert(Date.parse(data.observed_at) < Date.parse(successor.observed_at), 'Historical merge must predate the successor source update');
        const prior = [...acceptances.values()].find(a => revisionKey(a.target) === revisionKey(data) && Date.parse(a.accepted_at) <= Date.parse(data.observed_at));
        assert.equal(data.acceptance_id_at_merge, prior?.acceptance_id ?? null, 'First merge uses observed_at and prior matching acceptance');
        assert.deepEqual(data.measurement_plan, merged.measurement_plan, 'First merge must pin the plan of its exact source revision');
        if (!terminalWork.has(state)) {
          const canAcceptLater = !workGroupId && state === 'delivered' && target && revisionKey(target) === revisionKey(data);
          mergeFailure = !canAcceptLater;
        }
        delivery.merge = data; break;
      }
      case 'delivery.closed': {
        const delivery = deliveries.get(data.delivery_id);
        assert(delivery && !delivery.merge && !delivery.closed, 'Closure requires an open delivery');
        const head = delivery.revisions.get(delivery.revision);
        assert(delivery.revision === data.delivery_revision && head.head === data.head_sha,
          'Closure must name the latest delivery revision and head');
        if (head.observed_at) assert(recordedBy({ time: head.observed_at }, data.observed_at), 'Closure cannot predate its head');
        delivery.closed = true;
        if (state === 'delivered' && target.delivery_id === data.delivery_id) {
          assert(event.commandid, 'Closure of the delivered candidate must identify its command');
          closureFailure = event.commandid;
        }
        break;
      }
      case 'signal.received': case 'signal.attributed': case 'escape.recorded': case 'escape.retracted':
        checkEscapeEvidence(event, evidence, resolveSubject); break;
    }
  }
  assert(!headChange, 'Head update must complete its invalidations and reopen within the command');
  assert(!closureFailure, 'Closed delivered candidate must fail the work in the closure command');
  assert(!mergeFailure, 'Early source application that prevents acceptance must end with merged_before_acceptance');
  assert.equal(evidence.pendingEffects.size, 0, 'Attribution must commit its required escape event');
  for (const verdict of humanGateEvents) {
    const type = verdict.data.verdict === 'waived' ? 'waive' : verdict.data.verdict === 'pass' ? 'approve' : 'reject';
    const matching = touches.filter(touch => verdict.commandid && touch.commandid === verdict.commandid &&
      touch.principal === verdict.principal && touch.data.human === verdict.data.decided_by &&
      !touch.data.acceptance_id && touch.data.touch === type && touch.data.identity_assurance === 'verified');
    assert.equal(matching.length, 1, 'Human gate verdict needs a matching touch on the same command');
  }
  const acceptanceTouches = touches.filter(touch => touch.data.acceptance_id);
  for (const acceptance of humanAcceptances) {
    const matching = acceptanceTouches.filter(touch => touch.data.acceptance_id === acceptance.data.acceptance_id &&
      touch.commandid === acceptance.commandid && touch.principal === acceptance.principal &&
      touch.data.human === acceptance.data.accepted_by &&
      BigInt(touch.workrevision) === BigInt(acceptance.workrevision) + 1n);
    assert.equal(matching.length, 1, 'Human acceptance requires its own verified touch on the same command');
  }
  assert.equal(acceptanceTouches.length, humanAcceptances.length, 'Every acceptance touch must belong to one human acceptance');
  const merges = [...deliveries.values()].flatMap(d => d.merge ? [d.merge] : []);
  const unaccepted = merges.filter(m => m.acceptance_id_at_merge === null);
  return {
    state,
    halt_statuses: Object.fromEntries([...halts].map(([id, halt]) => [id, halt.status])),
    closed_deliveries: [...deliveries].filter(([, delivery]) => delivery.closed).map(([id]) => id),
    jobs: Object.fromEntries([...jobs].map(([id, job]) => [id, { status: job.status, execution_status: job.execution_status }])),
    effects: [...effects.values()],
    delivered_revisions: Object.fromEntries([...deliveries].map(([id, delivery]) => [id,
      { latest: delivery.revision, merged: delivery.merge?.delivery_revision ?? null }])),
    unaccepted_merges: unaccepted.length,
    eligible_acceptances: [...acceptances.values()].filter(a => !unaccepted.some(m => revisionKey(m) === revisionKey(a.target))).length,
    unaccepted_escapes: unaccepted.filter(m => [...evidence.escapes.values()].some(e => {
      const subject = e.unaccepted_delivery ?? acceptances.get(e.acceptance_id)?.target;
      return subject && revisionKey(subject) === revisionKey(m);
    })).length,
  };
}
const lifecycle = await readJson('lifecycle-traces.json');
assert.equal(new Set(lifecycle.traces.map(trace => trace.name)).size, lifecycle.traces.length);
const provenanceByTrace = new Map();
for (const trace of lifecycle.traces) {
  const shapes = () => { for (const event of trace.events) validate('Event', event); };
  if (!trace.valid && trace.invalid_stage === 'schema') {
    assert.throws(shapes, undefined, trace.name);
    continue;
  }
  // An order counterexample must first prove all its messages are valid wire shapes.
  assert.doesNotThrow(shapes, `${trace.name}: event shapes`);
  const run = () => {
    const prerequisites = new Map();
    for (const name of trace.prerequisites ?? []) {
      const evidence = provenanceByTrace.get(name);
      assert(evidence, 'Prerequisite evidence must come from an earlier valid trace');
      for (const [key, value] of evidence) prerequisites.set(key, value);
    }
    const deliveredAuthoring = new Map();
    const result = checkTrace(trace.events, prerequisites, deliveredAuthoring);
    for (const [key, value] of Object.entries(trace.expected ?? {})) assert.deepEqual(result[key], value, key);
    if (trace.valid && deliveredAuthoring.size) provenanceByTrace.set(trace.name, deliveredAuthoring);
  };
  if (trace.valid) assert.doesNotThrow(run, trace.name);
  else {
    assert.equal(trace.invalid_stage, 'order');
    assert.throws(run, trace.expected_error ? new RegExp(trace.expected_error) : undefined, trace.name);
  }
}
const effectReplay = lifecycle.traces.find(trace => trace.name === 'same agent in parallel steps restores precise effect ownership');
assert.deepEqual(effectReplay.events.at(-1), examples.parallel_effect.event);
assert.deepEqual(checkTrace(effectReplay.events).effects, [examples.parallel_effect.snapshot_effect]);
const testEvidenceTrace = lifecycle.traces.find(trace => trace.name === 'test gate accepts both pinned suites for this run and target');
for (const [type, example] of Object.entries({
  'job.requested': examples.test_gate_evidence.requests,
  'job.completed': examples.test_gate_evidence.results,
  'gate.evaluated': [examples.test_gate_evidence.verdict],
})) {
  assert.deepEqual(testEvidenceTrace.events.filter(event => event.type === type), example);
}
const humanAcceptanceTrace = lifecycle.traces.find(trace => trace.name === 'human acceptance carries a separate verified touch for its command');
assert.deepEqual(humanAcceptanceTrace.events.slice(-2), [
  examples.verified_human_acceptance.acceptance_event,
  examples.verified_human_acceptance.acceptance_touch,
]);
const closureTrace = lifecycle.traces.find(trace => trace.name === 'closure without merge ends a delivered candidate in the same command');
assert.deepEqual(closureTrace.events.slice(-2), examples.delivery_closure.events);
const runnerHaltTrace = lifecycle.traces.find(trace => trace.name === 'acknowledged job blocks halt completion until its authorization is reconciled');
assert.deepEqual(runnerHaltTrace.events.slice(-examples.halt_with_acknowledged_job.events.length), examples.halt_with_acknowledged_job.events);
console.log(`SFaaS ${api.info.version}: ${eventTypes.length} event types, ${Object.keys(schema.$defs).length} definitions, ${operations} HTTP operations, ${references} references, ${counterexamples.length} review counterexamples and ${lifecycle.traces.length} full CloudEvent lifecycle traces passed.`);
