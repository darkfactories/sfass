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
validate('Event', { ...examples.event, data: { ...examples.event.data, kind: 'tests', job_ids: ['job_1'] } });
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
    if (required.kind === 'tests') {
      assert(required.required_test_spec_hashes.every(hash => gate.required_test_spec_hashes.includes(hash)),
        'Run plan dropped a required test specification');
    }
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
function applyEscapeEvent(active, event) {
  const { data } = event;
  if (event.type === 'escape.recorded') {
    assert(!active.has(data.signal_id), 'An active signal cannot be confirmed again without retraction');
    active.set(data.signal_id, data);
  } else {
    const previous = active.get(data.signal_id);
    assert(previous && escapeSubjectKey(previous) === escapeSubjectKey(data), 'Escape retraction must match the active signal and subject');
    active.delete(data.signal_id);
  }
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
  });
  const reportPlan = normalizePlan(report.measurement_plan);
  for (const subject of [...cohort, ...eligible]) {
    assert.deepEqual(normalizePlan(subject.measurement_plan), reportPlan, 'Report must match the pinned measurement plan of every cohort revision');
  }
  checkMetric(report, context.observations);
  assert.equal(report.denominator, eligible.length, 'Accepted cohort must reflect acceptances and first merges recorded by cutoff');
  const activeEscapes = new Map();
  const escapeEvents = present(context.escapes, ['escape.recorded', 'escape.retracted']);
  escapeEvents.sort((a, b) => {
    const difference = BigInt(a.sequence) - BigInt(b.sequence);
    return difference < 0n ? -1 : difference > 0n ? 1 : 0;
  });
  for (const event of escapeEvents) applyEscapeEvent(activeEscapes, event);
  const confirmed = [...activeEscapes.values()].map(data => ({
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
    if (path.startsWith('/v0/subscriptions') && !descriptor.event_delivery.includes('webhook')) continue;
    for (const operation of Object.values(methods)) {
      const required = operation['x-required-scope'];
      if (required) assert(scopes.has(required), `Descriptor missing scope ${required} for ${path}`);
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
    if (specimen.check === 'repair') checkRepair(value);
    if (specimen.check === 'repair_http') checkRepairExchange(value, context);
    if (specimen.check === 'waiver') checkWaiver(value, context, specimen.granted_scopes, specimen.gate_verdict, changes(examples.delivered_work.runs.at(-1).policy.rules.classes.U1, specimen.policy_changes));
  };
  if (specimen.valid) assert.doesNotThrow(run, specimen.name);
  else assert.throws(run, specimen.expected_error ? new RegExp(specimen.expected_error) : undefined, specimen.name);
}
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
const operationIds = new Set();
let operations = 0;
for (const [path, methods] of Object.entries(api.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    assert(!operationIds.has(operation.operationId), `Duplicate operationId ${operation.operationId}`);
    operationIds.add(operation.operationId);
    operations++;
    if (path === '/.well-known/sfaas') { assert.deepEqual(operation.security, []); continue; }
    assert(operation.parameters.some(p => p.name === 'SFaaS-Version' && p.required && p.schema.const === '0.1'));
    assert(operation['x-required-scope'] in api.components.securitySchemes.oauth2.flows.clientCredentials.scopes);
    assert.deepEqual(operation.security[0].oauth2, [operation['x-required-scope']]);
    if (method !== 'get') assert(operation.parameters.some(p => p.name === 'Idempotency-Key' && p.required));
    for (const match of path.matchAll(/\{([^}]+)\}/g)) assert(operation.parameters.some(p => p.name === match[1] && p.in === 'path' && p.required));
    const codes = Object.keys(operation.responses);
    assert.equal(codes.includes('422'), method === 'post' && path === '/v0/work', `${method} ${path}: 422 only for invalid repair subjects`);
    const ifMatch = operation.parameters.some(p => p.name === 'If-Match');
    assert.equal(codes.includes('412') || codes.includes('428'), ifMatch, `${method} ${path}: 412/428 only with If-Match`);
    if (ifMatch) assert(codes.includes('412') && codes.includes('428'));
    assert.equal(codes.includes('410'), ['/v0/events', '/v0/events/stream', '/v0/snapshot'].includes(path), `${method} ${path}: 410 only for replay recovery`);
    if (method === 'get') assert(!codes.includes('409') && !codes.includes('413'), `${method} ${path}: reads cannot conflict`);
    assert.equal(codes.includes('404'), path.includes('{'), `${method} ${path}: 404 only for addressed resources`);
  }
}
const eventTypes = Object.values(schema.$defs).flatMap(definition => definition['x-event-type'] ? [definition['x-event-type']] : []);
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
function checkTrace(events) {
  let state = null, revision = 0n, sequence = 0n, active = null, last = null, target = null, mergeFailure = false, closureFailure = null;
  let headChange = null, currentPlan = null;
  const ids = new Set(), jobs = new Map(), steps = new Map(), deliveries = new Map(), acceptances = new Map(), escapes = new Map();
  const runs = new Map(), gates = new Map(), effects = new Map(), humanGateEvents = [], humanAcceptances = [], touches = [];
  const halts = new Map();
  const fenced = () => [...halts.values()].some(halt => halt.status !== 'resumed');
  const outstandingEffects = () => [
    ...[...jobs].filter(([, job]) => ['running', 'unknown'].includes(job.execution_status)).map(([id]) => id),
    ...[...effects].filter(([, effect]) => !terminalEffects.has(effect.status)).map(([id]) => id),
  ].sort();
  const workId = events[0].workid;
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
      assert(event.type.startsWith('control.'), 'Only control events may be factory-scoped in these traces');
    }
    if (headChange) headChange = checkHeadChange(headChange, event);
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
      assert(event.type === 'work.failed' && data.reason === 'merged_before_acceptance', 'Unaccepted work must fail with merged_before_acceptance after a non-candidate merge');
      mergeFailure = false;
    } else if (event.type === 'work.failed' && data.reason === 'merged_before_acceptance') {
      assert.fail('merged_before_acceptance requires a merge of a revision that is not the delivered candidate');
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
      }
      if (event.type === 'work.accepted') {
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
        for (const rule of classification.required_gates) {
          const gate = gates.get(gateKey(data.run_id, target, rule.gate_id));
          assert(gate?.kind === rule.kind && ['pass', 'waived'].includes(gate.verdict), `Missing valid required gate ${rule.gate_id}`);
        }
        acceptances.set(data.acceptance_id, data);
      }
      if (event.type === 'work.reopened' && data.reason === 'delivery_changed') assert([...deliveries.values()].every(d => !d.merge), 'Merged delivery cannot reopen');
      state = row.to;
      continue;
    }
    if (terminalWork.has(state) && !event.type.startsWith('control.')) assert(afterTerminal.has(event.type), `${event.type} after ${state}`);
    switch (event.type) {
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
        assert(!fenced(), 'Run cannot start behind a halt barrier');
        assert.equal(state, 'running'); assert.equal(active, null, 'Only one active attempt');
        assert.equal(event.runid, data.run_id);
        assert.equal(data.attempt, (last?.attempt ?? 0) + 1);
        if (!last) assert.equal(data.predecessor, null);
        else assert.deepEqual(data.predecessor, { run_id: last.run_id, outcome: last.outcome, quiescence: 'confirmed', quiesced_at: last.quiesced_at, terminal_event_id: last.terminal_event_id }, 'Predecessor proof must match the actual terminal event');
        assert(!runs.has(event.runid), 'Run IDs cannot be reused');
        checkPinnedPlan(data, event.unitclass);
        assert.deepEqual(data.classification, currentPlan, 'Run must pin the latest recorded work plan');
        runs.set(event.runid, data);
        active = { run_id: event.runid, attempt: data.attempt, status: 'running' };
        break;
      case 'run.interruption_requested':
        assert.equal(event.runid, active?.run_id); active.status = 'quiescing'; break;
      case 'run.completed': case 'run.failed': case 'run.interrupted':
        assert.equal(event.runid, active?.run_id, 'Terminal event names active envelope runid');
        assert([...steps.values()].filter(s => s.run_id === event.runid).every(s => s.closed), 'Terminal run has open steps');
        assert([...jobs.values()].filter(j => j.run_id === event.runid).every(j => ['not_started', 'quiescent'].includes(j.execution_status)), 'Terminal run has unresolved execution');
        assert([...effects.values()].filter(effect => effect.run_id === event.runid).every(effect => terminalEffects.has(effect.status)), 'Terminal run has unresolved tool effects');
        if (event.type === 'run.interrupted') assert.equal(active.status, 'quiescing');
        last = { run_id: event.runid, attempt: active.attempt, outcome: event.type.split('.')[1], quiesced_at: data.quiesced_at, terminal_event_id: event.id };
        if (event.type === 'run.completed') target = data.target;
        active = null; break;
      case 'run.step_started':
        assert(!fenced(), 'Run step cannot start behind a halt barrier');
        assert.equal(event.runid, active?.run_id); assert.equal(active.status, 'running');
        assert(!steps.has(data.step_id));
        steps.set(data.step_id, { run_id: event.runid, agent_id: data.agent_id, closed: false }); break;
      case 'run.step_completed': {
        const step = steps.get(data.step_id); assert(step && !step.closed); assert.equal(step.run_id, event.runid); step.closed = true; break;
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
        }
        if (data.kind === 'tests' && data.verdict === 'pass') {
          checkTestEvidence(data, event.runid, run, jobs);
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
        deliveries.set(data.delivery_id, { revision: data.delivery_revision, revisions: new Map([[data.delivery_revision, { head: data.head_sha }]]), merge: null });
        break;
      case 'delivery.updated': {
        const delivery = deliveries.get(data.delivery_id); assert(delivery && !delivery.merge);
        assert(!delivery.closed, 'Closed delivery cannot be updated');
        assert.equal(data.after_acceptance, state === 'accepted'); assert.equal(data.previous_revision, delivery.revision);
        assert.equal(data.delivery_revision, delivery.revision + 1);
        if (!terminalWork.has(state)) headChange = pendingHeadChange(event, state, delivery.revisions.get(delivery.revision).head, gates, target);
        delivery.revisions.set(data.delivery_revision, { head: data.head_sha, observed_at: data.observed_at });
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
        // Unaccepted live work can continue only if the merged revision is its delivered candidate.
        if (!terminalWork.has(state)) mergeFailure = !(state === 'delivered' && target && revisionKey(target) === revisionKey(data));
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
      case 'escape.recorded': case 'escape.retracted': applyEscapeEvent(escapes, event); break;
    }
  }
  assert(!headChange, 'Head update must complete its invalidations and reopen within the command');
  assert(!closureFailure, 'Closed delivered candidate must fail the work in the closure command');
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
    unaccepted_escapes: unaccepted.filter(m => [...escapes.values()].some(e => {
      const subject = e.unaccepted_delivery ?? acceptances.get(e.acceptance_id)?.target;
      return subject && revisionKey(subject) === revisionKey(m);
    })).length,
  };
}
const lifecycle = await readJson('lifecycle-traces.json');
assert.equal(new Set(lifecycle.traces.map(trace => trace.name)).size, lifecycle.traces.length);
for (const trace of lifecycle.traces) {
  const shapes = () => { for (const event of trace.events) validate('Event', event); };
  if (!trace.valid && trace.invalid_stage === 'schema') {
    assert.throws(shapes, undefined, trace.name);
    continue;
  }
  // An order counterexample must first prove all its messages are valid wire shapes.
  assert.doesNotThrow(shapes, `${trace.name}: event shapes`);
  const run = () => {
    const result = checkTrace(trace.events);
    for (const [key, value] of Object.entries(trace.expected ?? {})) assert.deepEqual(result[key], value, key);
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
