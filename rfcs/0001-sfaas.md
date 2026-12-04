# RFC 0001 · Software Factory as a Service Protocol

**Protocol version** v0.1  
**Status** First public draft for comment  
**Last updated** 2026-12-04

## Abstract

Software Factory as a Service (SFaaS) defines a common interface for sending work to AI software
factories and observing the evidence they produce. A factory combines agents, a harness and a
protocol runtime. It produces reviewable deliveries for an external source system. Clients can
use the same commands and events to operate and audit factories from different providers.

Discuss this draft in [GitHub Issues](https://github.com/darkfactories/sfass/issues).
The [DarkFab overview](https://darkfab.ai/software-factory-as-a-service) introduces SFaaS
alongside the [DarkFab whitepaper](https://darkfab.ai/whitepaper).

## Contents

- [1. Status and Conventions](#scope)
- [2. What SFaaS Is](#definition)
- [3. Boundaries: Inside and Outside](#boundaries)
- [4. Object Model](#model)
- [5. Event Envelope and Delivery](#envelope)
- [6. Event Catalogue](#events)
- [7. Commands and Endpoints](#commands)
  - [7.5 Work, session and message lists](#work-listing)
  - [7.6 Optional interaction profile](#interaction)
    - [7.6.5 Work groups for changes across repositories](#work-groups)
- [8. Discovery and the Factory Descriptor](#discovery)
- [9. Working With External Systems](#external)
- [10. One Client, N Factories](#multi)
- [11. Metrics Derived From Events](#metrics)
- [12. Identity, Credentials and Data](#security)
- [13. Conformance](#conformance)
- [14. Schemas and Contract Examples](#schemas)
- [15. Open Questions](#open-questions)
- [16. Versioning and Comment](#comment)
- [17. References](#sources)

<a name="scope"></a>

## 1. Status and Conventions

This project RFC uses the RFC Editor’s document structure as editorial guidance. [\[19\]](#src-19)

**Status.** Version 0.1 is the project’s first public draft for comment. Core event
names are unprefixed. Endpoint paths are under `/v0/`; authenticated requests MUST send
`SFaaS-Version: 0.1`. Unsupported versions return 406; there is no implicit downgrade. Later
versions will be published alongside this one. A log MUST NOT rewrite old events to a newer
version: migration establishes a new version-specific log identity and retains the old log for
its declared retention period.

**Conventions.** Uppercase MUST, MUST NOT, SHOULD and MAY have the meanings in BCP 14 (RFC 2119
and RFC 8174). [\[1\]](#src-1) Times are RFC 3339. [\[2\]](#src-2) Payloads are UTF-8 JSON.
Objects and enum values are case-sensitive. Request schemas reject unknown fields; vendor
additions belong in the explicit `extensions` object. A client MUST preserve unknown events and
ignore optional fields it does not understand, without treating them as successful core
operations.

**Relationship to the whitepaper.** This specification builds on the [DarkFab
whitepaper](https://darkfab.ai/whitepaper). The Levels of Darkness, and the rule that a level
only counts with two numbers attached — how long a process runs without a human touch, and its
escape rate — come from there. The protocol exists partly so that those two numbers can be
computed by anyone, from events, with explicit observation limits. A log enables independent
calculation; it does not prove that the producer recorded every action or that external
observations are complete.

<a name="definition"></a>

## 2. What SFaaS Is

**Software Factory as a Service (SFaaS)** is an open protocol for a single kind of component: a
**factory** that takes units of intent — tickets, specifications, alerts, migration steps — and
produces code changes with AI agents and delivers them for review in a source system
controlled by the organization.

A factory is the harness, the agents and a runtime that exposes this protocol. It is not a CI
system, not a code host, not a deploy pipeline and not a dashboard. Those exist already, and
every organisation has its own. SFaaS defines the narrow interface that lets a factory plug into
them — and lets a client see exactly what the factory is doing, in a form that is the same for
every factory.

The protocol is deliberately symmetrical with how factories work on the physical floor: machines
are bought from many vendors, but they report to one control system through a standard
interface. SFaaS aims to be that interface for AI software factories.

<a name="boundaries"></a>

## 3. Boundaries: Inside and Outside

The factory is small on purpose. Source code, build and test runners, deploy to test and
production, the application runtime, monitoring and the control plane are outside it. Model
inference is a separate dependency. The factory can run on your own infrastructure with an LLM
on the same machine or on another host you operate. Factory hosting and inference can also be
managed independently. SFaaS standardizes the client–factory boundary and job/result messages;
it interoperates with external version control, CI and production APIs.

| Component | Scope | Role |
| --- | --- | --- |
| Factory runtime | Inside | Exposes the protocol: accepts commands, keeps the event log, enforces policy, holds the halt switch. |
| Harness | Inside | Plans work into steps, schedules agents, retries, runs gates, opens escalations. |
| Agents | Inside | Produce the change: read code, write code and tests, review, fix. |
| Model inference | Separate | Runs on the same machine, on a private inference host, or through a managed model API. Hosting is independent of the factory runtime. |
| Build & test | Optional | Profile "internal": the factory runs builds and tests itself. Profile "external" (default): it requests jobs from runners it does not own. |
| Source of record | Outside | User-owned version control or directories. Factory-managed snapshots and refs provide inputs for work. External clients apply review deliveries. |
| Build & test runners | Outside | CI systems or sandboxes that execute jobs and report results back. |
| Deploy (test & production) | Outside | Pipelines triggered by the user's own process after a change is merged. The factory never deploys. |
| Application runtime | Outside | Where the produced software runs. |
| Monitoring | Outside | Observes production. An MCP integration can expose telemetry queries. Authorized observers report signals and coverage. |
| Client / control plane | Outside | Configures, routes work to and observes one or many factories. It can submit periodic work from a scheduler. |

Three rules follow. A factory *MUST NOT* host the source of record: it works on ephemeral
checkouts and delivers back. A factory *MUST NOT* deploy: its output ends at a change request,
and merging and deploying belong to the user's own process. A factory *MUST* declare its build
profile — internal or external — in its descriptor, and emit the same job events either way. The
factory MUST NOT merge a change request itself; it may report a merge performed by an authorized
external client. Writing to an authorized staging location is allowed. Activating production changes is outside this
protocol.

<a name="model"></a>

## 4. Object Model

Every event and command refers to these objects by id.

| Object | Id | Meaning |
| --- | --- | --- |
| Factory | factory_id | One SFaaS endpoint, described by its descriptor (§8). A client may connect to many. |
| Binding | binding_id | A reference to a source repository, runner, model service, MCP endpoint or other configured system. Scoped credentials stay out of events. |
| Policy | policy_version | Rules set by the client: allowed bindings and tools, required gates, autonomy target and budgets per unit class. |
| Work item | work_id | One unit of intent submitted by the client — a ticket, spec, alert or migration step — with acceptance criteria and a unit class. |
| Run | run_id | One attempt by the harness to complete a work item. A work item may have several runs. |
| Step | step_id | One station inside a run: plan, implement, test, review, fix, deliver. |
| Job | job_id | A build, test, lint or scan executed on a runner — external, or internal under the build profile. |
| Gate | gate_id | A named check that decides whether work may proceed: automated tests, evaluation, reviewer agent, policy rule or human. |
| Escalation | escalation_id | A question from the factory that needs a human answer before work can continue. |
| Delivery | delivery_id | A candidate revision linked to a change request or retained review artifact. |
| Signal | signal_id | Downstream evidence linked to exactly one acceptance or an unaccepted first-merged revision; attribution is separately correctable. |
| Acceptance | acceptance_id | One immutable accepted delivery revision; later evidence cannot erase acceptance or relabel its first merge. |
| Run plan | work_id + plan_revision | A complete next-run classification; each run pins its own immutable copy. |
| Measurement profile | profile_id + profile_version | Immutable signal and human-input requirements, pinned with named observers in a measurement plan. |
| Halt operation | operation_id | A stop barrier and the record of its pending, incomplete, halted or resumed outcome. |

### 4.1 Unit classes

Every work item carries a unit class, so that a dependency bump and a feature are never measured
together. A factory may refine classes but each must map to one of these.

| Work class | Typical work |
| --- | --- |
| U0 · Upkeep | Dependency bumps, lint, formatting, flaky-test quarantine. No behaviour change intended. |
| U1 · Fix | A defect from a ticket, alert or incident. A reproduction must fail before and pass after. |
| U2 · Change | A bounded behaviour change against written acceptance criteria. |
| U3 · Migration step | One step of a framework, language, API or infrastructure migration, with equivalence evidence. |
| U4 · Open-ended | Work without written acceptance criteria. Allowed, but always reported separately. |

### 4.2 Work item lifecycle

States and events are distinct. `running` is a state; `work.started` is the transition into it.
Only the transitions below change lifecycle state. Accepted, rejected, cancelled and failed are
terminal. Accepted is final for execution: later source changes are recorded as evidence and
confirmed escapes are remediated by new repair work (§7.3), never by reopening. A factory MUST
serialize transitions and append their events durably before acknowledging the command. No
accepted work may have running steps, jobs or unaccounted effects.

| From | Event | To | Precondition |
| --- | --- | --- | --- |
| — | work.received | received | Durable intake; command replay never creates another work item. |
| received | work.classified | classified | Freeze class and acceptance criteria; resolve an immutable base revision. |
| received / classified | work.rejected | rejected | Intake only, before any run starts. |
| classified / reopened | work.started | running | Start a new execution cycle; run.started records each attempt. |
| running | work.blocked | blocked | First open blocking escalation; pause its active steps. |
| blocked | work.unblocked | running | All blocking escalations answered; still subject to halt barriers and current policy. |
| running | work.delivered | delivered | Run completed, no live effects; a candidate on a delivery that is not closed awaits acceptance. |
| delivered | work.accepted | accepted | Latest target on a delivery that is not closed, current valid gates and an authorized decision. On a merged delivery, the target is its merged revision. Acceptance is final. |
| delivered | work.reopened | reopened | Delivery, plan, gate rejection or a changed prerequisite invalidates the candidate. |
| received / classified / running / blocked / delivered / reopened | work.cancelled | cancelled | Fence new effects immediately; report outstanding ones until terminal. |
| received / classified / running / blocked / delivered / reopened | work.failed | failed | Execution, budget, policy, an expired blocking escalation, closure of the delivered candidate, or early external application that prevents acceptance ends the work. Lost source authority can also end work. A terminally unsuccessful prerequisite ends dependent work. |

Every event with `workid` MUST carry the frozen/current `unitclass` and the next `workrevision`,
starting at "1". Advance the revision once for each work-scoped event, including gates and
usage. Factory-wide events do not advance work revisions. A retry emits a new `run.started` with
a new run_id and increasing attempt, while work stays running; it MUST NOT emit another
work.started. At most one run per work item is active: both running and quiescing count as
active. Its steps may run in parallel. current_run_id identifies the latest attempt, including a
terminal one, rather than a second active run.

Opening the first blocking escalation emits work.blocked. Answering the last blocker emits
work.unblocked only when no halt barrier applies; otherwise defer that transition until resume.
An expired blocking escalation emits escalation.resolved then work.failed, never an implicit
approval. Nonblocking expiration does not change lifecycle state. Cancellation resolves open
escalations as cancelled and interrupts active runs. Late runner results are retained as
job.result_observed events and MUST NOT resurrect terminal work or satisfy a new run.

### 4.3 Plans and recovery state

work.classified records classification plan revision "1": the frozen unit class, autonomy
target, acceptance mode, required gates, policy_version and measurement_plan. Class and criteria
never change within a work item. A plan is immutable for a run, not for the lifetime of the
work. work.plan_updated publishes a strictly increasing plan_revision and effective cumulative
budget when a later policy or explicit replan changes the next attempt. It does not change
lifecycle state. A new plan MUST include every gate required by its policy; any additional
intake gates are stated explicitly. Old run plans and prior acceptances are not rewritten.

A snapshot MUST carry the complete latest classification, current_run_id and current_target
(explicit null where absent), plus every run's pinned classification, policy and predecessor
proof. Keep gate kind, verdict, evidence, waiver reason and job references. Keep each step's
station, agent and status. Preserve source outputs, evaluation step assignments and recorded model
sets used in retained verdicts. Preserve the current delivery's `authoring` record and include
`authoring_history` for other revisions still used by a review, acceptance or dependency pin.
Retain all live or unknown effects with their run_id, step_id and tool name. Earlier retained effects MAY omit the tool if it cannot be recovered.
Every phase of agent.action carries the same effect_id, runid and step_id for that effect.
Replay uses these identifiers to restore EffectState even when the same agent works on multiple
steps in parallel. Do not infer this state from an expired classified event or the current
global policy. Two different effective gate plans MUST produce different recovery snapshots.

current_target is the exact candidate of the latest attempt. It is required for delivered or
accepted work; earlier deliveries and acceptances remain in their history arrays.
work.plan_updated clears current_target until the new attempt binds a candidate. It is emitted
only in classified, running, blocked or reopened states; delivered work is reopened first. An
explicit replan follows the same interruption barrier as a policy update: any active attempt
must enter quiescing before the new plan is published. Do not leave an old-plan attempt running
after replacing its work-level plan. Invalidate prior verdicts with reason plan_changed. The
run-start transaction MUST pin the complete latest recorded classification from work.classified
or work.plan_updated. Matching a revision number alone is insufficient. Verify the pinned policy
version, class rules, acceptance mode, measurement plan and all required gates. Each required
gate retains its identity, kind and minimum evidence requirements. Recheck the latest policy and
plan and retry if a concurrent update wins. Each work-scoped update advances workrevision,
including an effective budget update, so no work ETag silently changes its represented state.
Because the work revision advances with every work event, it is a read version, not a
precondition for human commands (§7.1).

### 4.4 Revision-bound evidence and acceptance

Every job request, gate verdict and acceptance MUST identify the exact target tuple:
`delivery_id, delivery_revision, head_sha, acceptance_criteria_hash, policy_version,
plan_revision`. In job.requested, the execution head_sha MUST equal target.head_sha. Bind the
runner's acknowledged start and authoritative result to that same immutable source revision. delivery_revision
starts at 1 and increases for every change of head, including a return to an older source revision. A
candidate delivery may exist while work is still running; work.delivered means the run has
finished and the candidate is ready for acceptance. Criteria are immutable after intake;
changing them requires new work. The hash is SHA-256 over the UTF-8 RFC 8785 canonical JSON
acceptance-criteria array.

Before acceptance, a delivery update MUST invalidate all current verdicts for the previous
revision. In one transaction emit delivery.updated, then gate.invalidated with reason
delivery_changed once per affected target tuple, listing its current verdicts. If the changed
delivery is the delivered candidate, emit work.reopened with reason delivery_changed before
committing the transaction. These events MUST share the command's commandid. Omit
gate.invalidated when there are no verdicts. A delivery update observed after acceptance (§9.1)
carries after_acceptance true and records the new revision as evidence without invalidating the
accepted revision's verdicts or reopening the work. Historical acceptance remains immutable.
plan_revision identifies the exact run plan even when a replan changes neither the source revision nor
policy_version; old-plan verdicts and waivers cannot be reused. An acceptance is allowed only
from delivered, against the latest target (on a merged delivery that is its merged revision,
§9.1), with a current pass or valid waiver for every gate in the accepted run's pinned plan.
Both work.delivered and work.accepted MUST match the latest known delivery revision and head and
MUST NOT target a delivery closed without merge. A decision to accept a closed target returns
409. Serialize acceptance with source observations. Check the gate kind, run and complete target
tuple. A missing, failed, invalidated or stale verdict cannot satisfy the gate. A human verdict
and its verified human.touch MUST share the decision's commandid and principal. A tests gate
passes only with exactly one authoritative passed job per digest in required_test_spec_hashes.
Each referenced job must have kind test and match the gate's run, complete target and pinned
spec_hash. Digests identify the exact retained job specification bytes. Failed tests can
identify the jobs that establish the failure. A valid explicit waiver records an exception. A
rejected gate cannot be bypassed with an acceptance decision. approve/reject decisions apply
only to a declared human gate in running or delivered work; accept applies only to delivered
work. Rejection while delivered emits work.reopened with reason gate_rejected; while running it
remains a failed gate for the harness to resolve. Before acceptance, verify that the source head
still matches the candidate. Unavailable source evidence prevents acceptance; external changes
before acceptance reopen delivered work when observed. Acceptance attests the exact revision observed at validation time. Future states of
the external source are independent observations. Persist these checks and work.accepted in one serialized
transaction; check-then-act races are nonconforming.

Freeze `gates` in both `work.accepted` and its `Acceptance` record in that transaction. Include
one entry per required gate of the accepted run's pinned plan with its `gate_id`, `kind` and actual
`verdict` (`pass` or `waived`) for this exact target. Order entries by ascending ASCII gate ID.
Group acceptance freezes the same entries independently for each member. Subsequent policy,
delivery or verdict changes leave this record unchanged.

A `reviewer_agent` pass or fail MUST carry a `reviewer` disclosure with the deciding
`agent_id`, its `agent_config_hash`, the `step_ids` that contributed to the verdict and the
exact set of `models` in those steps' `usage.reported` events. Every cited step MUST be a
completed `review` step of that agent in the same run. Tests, policy and human verdicts omit
this disclosure.

Assign every step contributing to an `evaluation` to its pinned gate and exact target when the
step starts, using `evaluation_gate_id` and `evaluation_target` on a `review` or `test` step.
A pass or fail carries `evaluation_step_ids` with the complete set of finished assigned steps.
The factory MUST restrict the evaluator's inputs to evidence represented by those steps. If any
assigned step used a model, the verdict MUST carry `reviewer`. Report model calls made through tools
or runners under the responsible evaluation step. A model call with unavailable usage evidence
cannot support a model-free verdict. The disclosure's `step_ids` cover all model-using
steps, its `models` are their exact logged model set, and the deciding agent must own one of
those steps. A model-free evaluation omits `reviewer`. Both `reviewer_agent` and `evaluation`
rules can pin a minimum `required_independence`. A pass requires at least that level, including
model evidence when a minimum is set on an evaluation.

Compare reviewer usage with the provenance of the exact source revision. An `implement` or
`fix` step that produced a source revision records `source_head_sha` on `run.step_completed`.
Before a delivery revision can support a model-backed verdict, its source head MUST have an
`authoring` record in `delivery.created` or `delivery.updated`, verified against source history
or the adapter's retained source artifact.
Bind the proof reference and digest to the work, source and exact head. Identify the producing
run and every completed local authoring step whose output contributed, including retained output
from earlier runs. Exclude discarded output. A later review-only run uses the existing record for
the same head. Republishing a known head in the same work item preserves its verified provenance.

Include authoring provenance for the exact prerequisite targets pinned by the producing run,
the contributing authoring runs and the reviewing run, following their pinned dependencies
transitively. A missing source or prerequisite record makes model independence unverifiable and
blocks a model-backed verdict. Finish the contributing steps and persist their model usage before
publishing a verdict. Further usage reports MUST NOT introduce a previously absent model for their
recorded evidence. Use stable identifiers for actual model versions across deployment aliases.

Independence is `same_agent` when any evaluating agent also authored the target, `shared_model`
when review and authoring share a recorded model version, and `separate_model` otherwise.
`separate_model` establishes separation by recorded model version. Provider, model family,
training lineage and organizational independence require separate evidence and remain open in §15.
Escape measurement uses downstream evidence under §11.

```http
POST /v0/work/wrk_4812/decision
SFaaS-Version: 0.1
Idempotency-Key: accept4812_revision1

{
  "decision": "accept",
  "target": {
    "delivery_id": "dlv_4812",
    "delivery_revision": 1,
    "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
    "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
    "policy_version": "pol_3",
    "plan_revision": "2"
  },
  "human_context": {
    "subject": "human:reviewer",
    "authenticated_at": "2026-12-01T09:15:00Z",
    "attestation_ref": "https://client.example.com/audit/decision_1"
  }
}
```

<a name="envelope"></a>

## 5. Event Envelope and Delivery

Every event is a CloudEvents 1.0 event [\[3\]](#src-3) in structured JSON mode, with the SFaaS
extension attributes below.

| Attribute | Presence | Meaning |
| --- | --- | --- |
| specversion | required | CloudEvents version, always 1.0. |
| id | required | Immutable event ID; consumers deduplicate on (source, id). |
| source | required | Stable URI of the logical version-specific factory log; must match descriptor event_source. |
| type | required | Unprefixed core event type or a vendor reverse-DNS extension. |
| time | required | RFC 3339 event time. For metric evidence it is the factory-assigned durable record time; payload times describe source observations. Sequence defines commit order. |
| subject | conditional / optional | Optional main object ID, usually work_id. |
| datacontenttype | required | Media type of data: application/json. |
| sfaasversion | required | SFaaS wire-contract version, always 0.1 in this log. |
| factoryid | required | Globally unique stable logical factory ID, isolated by tenant and log version. |
| sequence | required | Strictly increasing canonical decimal string. Replay cursor; never reset or reused. |
| actor | required | Attributed initiator; a claimed actor does not grant authorization. |
| principal | required | Authenticated sender identity, or system for internal activity. |
| commandid | conditional / optional | Required for effects caused by an external command; links its durable receipt. |
| causationid | conditional / optional | Recommended immediate causal event ID. |
| workid | conditional / optional | Required for work-scoped events; requires unitclass and workrevision. |
| runid | conditional / optional | Required for run-scoped events; always also requires workid. |
| unitclass | conditional / optional | Class carried on every work-scoped event; frozen after classification. |
| workrevision | conditional / optional | Next work projection revision, starting at decimal string 1; advances on each work-scoped event. |
| data | required | Typed event data; see individual event definitions. |

```json
{
  "specversion": "1.0",
  "id": "evt_18342",
  "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
  "type": "gate.evaluated",
  "time": "2026-12-01T09:14:03Z",
  "subject": "wrk_4812",
  "datacontenttype": "application/json",
  "sfaasversion": "0.1",
  "factoryid": "fct_4A8P",
  "sequence": "18342",
  "workid": "wrk_4812",
  "workrevision": "23",
  "runid": "run_2",
  "unitclass": "U1",
  "actor": "agent:reviewer-1",
  "principal": "system",
  "data": {
    "gate_id": "review-agent",
    "target": {
      "delivery_id": "dlv_4812",
      "delivery_revision": 1,
      "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
      "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
      "policy_version": "pol_3",
      "plan_revision": "2"
    },
    "kind": "reviewer_agent",
    "verdict": "pass",
    "evidence_ref": "https://factory.example.com/evidence/ev_93",
    "evidence_hash": "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "decided_by": "agent:reviewer-1",
    "reviewer": {
      "agent_id": "reviewer-1",
      "agent_config_hash": "sha256:5d1c0a3f8e2b47c69a0e1f3d2b4c6a8e0f1d3b5c7a9e1f3d5b7c9a1e3f5d7b9c",
      "step_ids": ["step_review"],
      "models": ["review-model-b"],
      "independence": "separate_model"
    }
  }
}
```

Core event names have no SFaaS prefix: `work.accepted`, `gate.evaluated`, `control.halted`.
Their protocol context is established by the authenticated stream, `source` and `sfaasversion`.
Consumers on a shared event bus MUST validate that context, not route by type alone. `principal`
identifies the authenticated command sender, or system for internal events; `actor` is the
attributed initiator and is never authorization by itself. Events caused by a command MUST share
its `commandid`; derived events SHOULD link their immediate cause with `causationid`. Event JSON
uses application/cloudevents+json; datacontenttype describes the data object, which is
application/json.

### 5.1 Durable order and replay

A factory MUST provide a durable, immutable, at-least-once log for its declared retention
period, and SHOULD retain at least 90 days. Consumers deduplicate on `(source, id)`. Sequence
and workrevision are canonical decimal strings, up to 20 digits, avoiding the CloudEvents signed
32-bit integer limit. Compare them numerically with arbitrary-precision integers or by digit
length then lexical order. The factory MUST allocate a strictly increasing sequence in commit
order, never reuse or reset it, and publish no later sequence before earlier committed events
are replayable. Gaps are allowed; no ordering exists across factories.

`GET /v0/events?after=0&limit=100` starts at the beginning only if that history is retained. A
page contains events in increasing sequence, next_after, high_watermark and has_more.
high_watermark is fixed when that page is read; return at most limit events at or below it.
next_after is the last returned sequence, or the input cursor for an empty page. has_more says
whether more retained events exist at or below that watermark; it does not predict future
events. Cursor values beyond the current watermark return 400. A cursor older than the retained
replay boundary returns 410 cursor_expired, never a silently truncated log.

```json
{
  "events": [
    {
      "specversion": "1.0",
      "id": "evt_18342",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "gate.evaluated",
      "time": "2026-12-01T09:14:03Z",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "18342",
      "workid": "wrk_4812",
      "workrevision": "23",
      "runid": "run_2",
      "unitclass": "U1",
      "actor": "agent:reviewer-1",
      "principal": "system",
      "data": {
        "gate_id": "review-agent",
        "target": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1,
          "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
          "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
          "policy_version": "pol_3",
          "plan_revision": "2"
        },
        "kind": "reviewer_agent",
        "verdict": "pass",
        "evidence_ref": "https://factory.example.com/evidence/ev_93",
        "evidence_hash": "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "decided_by": "agent:reviewer-1",
        "reviewer": {
          "agent_id": "reviewer-1",
          "agent_config_hash": "sha256:5d1c0a3f8e2b47c69a0e1f3d2b4c6a8e0f1d3b5c7a9e1f3d5b7c9a1e3f5d7b9c",
          "step_ids": ["step_review"],
          "models": ["review-model-b"],
          "independence": "separate_model"
        }
      }
    }
  ],
  "next_after": "18342",
  "high_watermark": "18342",
  "has_more": false
}
```

### 5.2 Snapshots and SSE recovery

On first connection or an expired cursor, read `GET /v0/snapshot`. The factory creates an
immutable authorized snapshot and returns snapshot_id, as_of_sequence, expires_at and next_page.
Fetch subsequent pages with that snapshot_id and page token until next_page is null; install all
pages atomically. Every page has the same as_of_sequence and configuration. It includes every
active work item, retained accepted work and every cancelled or failed item that still has
unquiesced effects. It contains the complete plans and current target defined in §4.3,
run/interruption state, job execution_status, gates, escalations, deliveries and accounted
usage. Terminal records with unresolved effects MUST NOT be dropped even when ordinary history
expires. A snapshot MUST remain available for at least 15 minutes; expired tokens return 410
snapshot_expired. Using page without snapshot_id, changing limit mid-snapshot or using a token
from another snapshot returns 400. If authorization for a snapshot changes, return 403
`snapshot_access_changed` on continuation and require a new snapshot.

Start replay strictly after as_of_sequence, then follow live events. The factory MUST retain
that replay boundary until the snapshot expires. A snapshot restores current state; it cannot
recreate missing historic metrics. history_from declares the retained history boundary. Gaps in
an observer's evidence remain unknown.

SSE is optional. `/v0/events/stream?after=` MUST first replay retained events after the cursor
and then follow live commits with no gap between the phases. Each message has id equal to
sequence, `event: message` and one JSON CloudEvent in data. On reconnect, Last-Event-ID takes
precedence over after. A missing cursor returns 400. Send comment heartbeats at least every 30
seconds; they do not advance the cursor. An expired cursor returns 410 before streaming begins;
after streaming begins the factory MUST disconnect rather than silently skip lost history.
Clients reconnect through replay/snapshot.

### 5.3 Signed webhooks

Webhooks are optional and deliver one structured CloudEvent per HTTPS request. This version uses
a fixed HMAC-SHA256 profile with at least 32 random secret bytes, provisioned out of band.
Headers are `SFaaS-Delivery-ID` (unique for each attempt), `SFaaS-Timestamp` (Unix seconds),
`SFaaS-Key-ID`, `SFaaS-Subscription-ID` and `SFaaS-Signature: v1=<lowercase hex digest>`. The
signed bytes are delivery-id, a newline, timestamp, a newline, key-id, a newline,
subscription-id, a newline, then the exact raw request body. The receiver MUST reject a
subscription ID it did not register for that callback, so a delivery cannot be replayed into
another subscription that shares a key. Header values MUST NOT contain newlines. The receiver
MUST check the HMAC in constant time, require a timestamp within 300 seconds, and remember
delivery IDs for at least 600 seconds. Retries use a new delivery ID and timestamp, preserving
the CloudEvent id and data. Authenticate before deduplicating events.

A 2xx response acknowledges durable receipt. Retry network failures and non-2xx responses with
exponential backoff and jitter, from 1 second capped at 1 hour, for at least 24 hours; honor
Retry-After within that cap. 410 immediately suspends a subscription. After exhaustion emit
subscription.suspended and stop pushing; the client recovers through replay and registers a new
subscription. Delivery may arrive out of order: reconcile with the ordered log before advancing
a durable replay cursor. Delete a subscription to stop it; rotate a key by registering its
replacement before deleting the old subscription. Reject private, loopback, link-local and
metadata-service callback addresses, including after DNS resolution; do not follow redirects.

<a name="events"></a>

## 6. Event Catalogue

This catalogue is rendered from the published JSON Schema. A conforming factory MUST emit each
core event when its condition occurs. Fields marked `?` are optional; referenced object
definitions, types, constraints and conditional requirements are in the schema. Conditional
requirements still apply to fields marked optional in this compact table. All listed first-level
namespaces are reserved. Vendor event types MUST use a reverse-DNS name outside those
namespaces, such as `com.example.factory.cache_warmed`. Unknown events MUST NOT change core
lifecycle state or satisfy gates.

### 6.1 Factory

State and capabilities of the isolated factory.

| Type | Emitted when | Data |
| --- | --- | --- |
| factory.status_changed | Operating state changes. | status: online \| paused \| draining \| halted \| offline; reason: string; extensions?: Extensions |
| factory.descriptor_changed | Published capabilities change. | descriptor_version: Id; changed_fields: array; extensions?: Extensions |

### 6.2 Bindings and policy

Configuration changes; never credential values or vault references.

| Type | Emitted when | Data |
| --- | --- | --- |
| binding.created | A scoped binding is registered. | binding_id: Id; kind: source \| runner \| model \| mcp \| other; endpoint: HttpsUri; scopes: array; extensions?: Extensions; revision: Counter; source_kind?: SourceKind; source_grant_id?: Id |
| source_grant.created | A scoped private repository grant becomes available to its assigned principals. | grant_id: Id; revision: Counter; provider: SourceProvider; source_kind: SourceKind; permissions: SourcePermissions; expires_at: Timestamp or null; access: SourceGrantAccess |
| source_grant.access_changed | A grant records a different access state, reason or credential expiry. | grant_id: Id; revision: Counter; access: SourceGrantAccess |
| source_grant.reconnected | An operator verifies and reconnects an active grant. | grant_id: Id; revision: Counter; access: SourceGrantAccess |
| source_grant.revoked | A grant and all of its active bindings are fenced. | grant_id: Id; revision: Counter; reason: SourceGrantRevocationReason; revoked_binding_ids: array |
| source.grant_replaced | A source fenced by its previous grant becomes usable through another approved grant. | source_binding_id: Id; previous_grant_id: Id; grant_id: Id; revision: Counter; access_mode?: SourceGrantReplacementMode; permissions?: SourcePermissions |
| source.changed | A factory-local source ref or default selection changes under a new binding revision. | source_binding_id: Id; revision: Counter; operation: default_ref_selected \| ref_created \| ref_deleted; ref_id: Id; ref?: SourceRef |
| binding.revoked | New use of a binding is forbidden; in-flight effects are enumerated. | binding_id: Id; revoked_by: Actor; remaining_effect_ids: array; extensions?: Extensions; revision: Counter; revocation_cause?: BindingRevocationCause; source_grant_id?: Id |
| binding.access_denied | An external operation is denied. | binding_id: Id; operation: string; status: integer; extensions?: Extensions |
| policy.changed | A new immutable policy is published; its restrictive rules also constrain active work. | policy_version: Id; revision: Counter; changed_by: Actor; summary: string; extensions?: Extensions; policy: Policy |
| subscription.created | An event subscription is registered without exposing its key. | subscription_id: Id; callback_url: HttpsUri; event_types: array; key_id: Id; extensions?: Extensions; revision: Counter |
| subscription.suspended | Delivery retries are exhausted or the receiver returns 410. | subscription_id: Id; reason: string; last_acknowledged_sequence: Counter; extensions?: Extensions; revision: Counter |
| subscription.deleted | A client removes an event subscription. | subscription_id: Id; extensions?: Extensions; revision: Counter |

### 6.3 Work items

Only these events change work lifecycle state; other work-scoped events still advance its
revision.

| Type | Emitted when | Data |
| --- | --- | --- |
| work.received | An idempotent submission is durably recorded. | work_id: Id; external_ref?: Uri; unit_class: UnitClass; acceptance_criteria_hash: Hash; submitted_by: Actor; base_sha: Sha; budget: Budget; received_at: Timestamp; extensions?: Extensions; source_binding_id: Id; repair_of?: RepairSubject; interaction?: SessionContext; source_permissions?: SourcePermissions |
| work.classified | Intake freezes class and criteria and records plan revision 1. Plans may be explicitly superseded for later runs. | classification: Classification; extensions?: Extensions |
| work.rejected | Intake declines work before execution. | reason: underspecified \| out_of_scope \| policy \| capacity \| budget; detail: string; extensions?: Extensions |
| work.started | Execution begins from classified or reopened; never emitted again just for a retry. | run_id: Id; extensions?: Extensions |
| work.blocked | The first blocking escalation suspends running work. | escalation_id: Id; extensions?: Extensions |
| work.unblocked | All blocking escalations have been answered and policy permits continuation. | resolved_escalation_ids: array; extensions?: Extensions |
| work.delivered | A run completes with a candidate delivery, ready for acceptance. | target: EvidenceTarget; extensions?: Extensions |
| work.accepted | All current gates permit acceptance of exactly this revision. Freeze the required gate outcomes. A human acceptance shares its command with a verified human.touch naming the acceptance_id. Automatic acceptance requires the pinned plan to allow it. A delivery closed without merge cannot be accepted. | acceptance_id: Id; target: EvidenceTarget; accepted_by: AcceptanceActor; evidence_refs: array; accepted_at: Timestamp; extensions?: Extensions; measurement_plan: MeasurementPlan; run_id: Id; gates: AcceptedGate[] |
| work.reopened | A changed delivery, policy or prerequisite, or a rejected gate, reopens an execution cycle within its original budget. Confirmed downstream escapes create separately authorized repair work. | reason: delivery_changed \| policy_changed \| gate_rejected \| dependency_changed; dependency_work_id?: Id; extensions?: Extensions |
| work.cancelled | Cancellation wins the serialized state transition; new effects are fenced. | cancelled_by: Actor; reason: string; remaining_effect_ids: array; extensions?: Extensions |
| work.failed | The work cannot continue, including exhausted budgets, expired blocking questions or a terminally unsuccessful prerequisite. | reason: execution \| budget \| policy \| escalation_expired \| merged_before_acceptance \| delivery_closed \| dependency_failed \| source_access_reduced; dependency_work_id?: Id; source_binding_id?: Id; source_access_failure?: SourceAccessFailure; detail: string; runs_attempted: integer; extensions?: Extensions |
| work.plan_updated | The next-run gate plan and cumulative effective budget change; class and criteria stay immutable. | classification: Classification; effective_budget: Budget; reason: policy_changed \| replan; extensions?: Extensions |

### 6.4 Runs and steps

Attempts, waiting and terminal outcomes of the harness.

| Type | Emitted when | Data |
| --- | --- | --- |
| run.started | An attempt begins under an immutable policy snapshot and pins the exact inputs from its prerequisites. | run_id: Id; attempt: integer; harness_version: string; agent_config_hash: Hash; policy_version: Id; base_sha: Sha; extensions?: Extensions; policy: Policy; classification: Classification; predecessor: value; dependencies?: array of WorkGroupTarget |
| run.step_started | A step starts. Steps assigned to an evaluation pin its gate and target. | step_id: Id; station: plan \| implement \| test \| review \| fix \| deliver \| other; agent_id: Id; extensions?: Extensions; evaluation_gate_id?: Id; evaluation_target?: EvidenceTarget |
| run.step_completed | A step ends exactly once. An authoring step reports the source head it produced. | step_id: Id; outcome: success \| failure \| skipped \| cancelled; duration_ms: integer; summary: string; extensions?: Extensions; source_head_sha?: Sha |
| run.completed | The attempt ends with a candidate revision. | target: EvidenceTarget; duration_ms: integer; extensions?: Extensions; quiesced_at: Timestamp |
| run.failed | The attempt ends without a candidate. | reason: string; will_retry: boolean; extensions?: Extensions; quiesced_at: Timestamp |
| run.interrupted | The interrupted attempt is confirmed quiescent: every step is closed and every job/tool effect is terminal. Only now may a successor start. | interruption: Interruption; quiesced_at: Timestamp; extensions?: Extensions |
| run.interruption_requested | Stop scheduling immediately, close start authorization and quiesce every outstanding effect. Every policy update or explicit replan requests interruption of active runs. | interruption: Interruption; extensions?: Extensions |

### 6.5 Agents and usage

Observable effects and non-overlapping usage deltas, never model reasoning.

| Type | Emitted when | Data |
| --- | --- | --- |
| agent.action | A tool effect starts, becomes unresolved, or ends with confirmed terminal evidence. unknown is distinct from a confirmed failed action. Applies to authorized MCP tools and resource reads. | effect_id: Id; agent_id: Id; tool: string; effect: read \| write \| external; target_ref: Uri; phase: started \| completed \| failed \| cancelled \| unknown; risk: low \| medium \| high; extensions?: Extensions; step_id: Id |
| usage.reported | A non-overlapping usage delta is accounted, at least at step end and before acceptance. | usage_id: Id; step_id: Id; model: string; input_tokens: integer; output_tokens: integer; compute_seconds: number; cost?: object; extensions?: Extensions |

### 6.6 Build and test jobs

One immutable source revision and attempt per job; internal and external profiles share the shape.

| Type | Emitted when | Data |
| --- | --- | --- |
| job.requested | An immutable job is scheduled; retry allocates a new job_id. | job_id: Id; attempt: integer; head_sha: Sha; kind: build \| test \| lint \| scan \| other; runner_binding_id: Id; spec_ref: HttpsUri; spec_hash: Hash; target: EvidenceTarget; extensions?: Extensions; step_id: Id |
| job.started | The factory commits one runner authorization bound to the exact job, attempt and head. It counts as an in-flight effect from this event, even before process launch. | job_id: Id; attempt: integer; head_sha: Sha; runner: Actor; extensions?: Extensions; execution_status: value |
| job.completed | A logical result and execution status are recorded. Only a job with an acknowledged start can time out while running or report a runner result. | job_id: Id; attempt: integer; head_sha: Sha; status: passed \| failed \| error \| cancelled; results_url: HttpsUri; results_hash: Hash; summary: string; extensions?: Extensions; execution_status: not_started \| unknown \| quiescent; cause: runner_result \| timeout \| cancel_before_start \| cancel_after_start |
| job.cancel_requested | The runner must discard any unused authorization for the job and stop active execution once cancellation is known. The request itself does not establish quiescence. | job_id: Id; attempt: integer; head_sha: Sha; reason: halt \| cancel \| budget \| policy_changed \| binding_revoked \| replan \| dependency_changed \| dependency_failed \| source_access_unavailable \| source_access_reduced; operation_id?: Id; dependency_work_id?: Id; source_grant_id?: Id; source_binding_id?: Id; extensions?: Extensions |
| job.result_observed | A late result is retained as non-authoritative evidence; it never replaces the terminal result. | job_id: Id; attempt: integer; head_sha: Sha; status: passed \| failed \| error \| cancelled; results_url: HttpsUri; results_hash: Hash; reason: timeout \| cancelled \| obsolete_run; extensions?: Extensions; execution_status: value |
| job.execution_changed | Authoritative runner reconciliation proves execution ended when no terminal result artifact is available. The logical job result is unchanged. | job_id: Id; attempt: integer; execution_status: value; reason: cancel_confirmed \| reconciled; evidence_ref: HttpsUri; evidence_hash: Hash; extensions?: Extensions |

### 6.7 Gates

Evidence and decisions are bound to an immutable target tuple.

| Type | Emitted when | Data |
| --- | --- | --- |
| gate.evaluated | A gate records a verdict for an exact target. | gate_id: Id; target: EvidenceTarget; kind: tests \| evaluation \| reviewer_agent \| policy \| human; verdict: pass \| fail \| waived; evidence_ref: HttpsUri; evidence_hash: Hash; decided_by: Actor; extensions?: Extensions; job_ids?: array; reason?: string; waived_verdict?: pending \| fail; reviewer?: ReviewerDisclosure; evaluation_step_ids?: Id[] |
| gate.invalidated | A delivery, policy or prerequisite change invalidates prior verdicts before another acceptance. | gate_ids: array; previous_target: EvidenceTarget; reason: delivery_changed \| policy_changed \| gate_rejected \| plan_changed \| dependency_changed; extensions?: Extensions |

### 6.8 Escalations and human touches

Verified or explicitly asserted human input after submission, including operators.

| Type | Emitted when | Data |
| --- | --- | --- |
| escalation.opened | The harness asks for human input. | escalation_id: Id; question_ref: HttpsUri; options?: array; blocking: boolean; deadline?: Timestamp; extensions?: Extensions |
| escalation.resolved | An answer, expiration or cancellation closes an escalation exactly once. | escalation_id: Id; resolution: answered \| expired \| cancelled; answer_ref?: HttpsUri; resolved_by: Actor; extensions?: Extensions |
| human.touch | Human input affects work or configuration; asserted external identities stay visibly distinct. | touch: clarify \| review \| approve \| reject \| merge \| edit \| rerun \| configure \| cancel \| halt \| resume \| attribute \| waive; human: string; identity_assurance: verified \| asserted; attestation_ref?: HttpsUri; side: operator \| client; affected_unit_classes: array; extensions?: Extensions; acceptance_id?: Id |

### 6.9 Delivery

Revisioned review deliveries. External application and deployment remain outside the factory.

| Type | Emitted when | Data |
| --- | --- | --- |
| delivery.created | A change request or retained review artifact first exists. | delivery_id: Id; delivery_revision: integer; head_sha: Sha; source_binding_id: Id; branch?: string; base_sha: Sha; change_request_url: HttpsUri; provenance_ref: HttpsUri; extensions?: Extensions; change_request_kind?: ChangeRequestKind; authoring?: AuthoringProvenance |
| delivery.updated | The candidate head changes; prior gates and acceptance cannot be reused. observed_at records when the head changed at the source. Before acceptance, invalidate evidence for the old target and reopen a delivered candidate within the same command transaction. | delivery_id: Id; delivery_revision: integer; head_sha: Sha; previous_revision: integer; reason: string; extensions?: Extensions; after_acceptance: boolean; observed_at: Timestamp; authoring?: AuthoringProvenance |
| delivery.merged | An authorized client reports the first external application of a known revision; acceptance_id_at_merge and the pinned measurement plan fix its cohort classification permanently. The merge may name a retained historical revision if it precedes the source change that replaced it. | delivery_id: Id; delivery_revision: integer; head_sha: Sha; merged_by: Actor; merge_commit: Sha; observed_at: Timestamp; ref: HttpsUri; extensions?: Extensions; acceptance_id_at_merge: value; measurement_plan: MeasurementPlan |
| delivery.closed | Verified closure without merge of the latest revision and head. Closing the work’s delivered candidate emits work.failed with reason delivery_closed in the same command; any existing acceptance is preserved. | delivery_id: Id; delivery_revision: integer; head_sha: Sha; closed_by: Actor; observed_at: Timestamp; ref: HttpsUri; extensions?: Extensions |

### 6.10 Downstream evidence

Signals, attributable escapes and observation coverage are separate facts.

| Type | Emitted when | Data |
| --- | --- | --- |
| signal.received | Downstream evidence is recorded, without assuming it proves an escape. | signal_id: Id; external_id: string; kind: revert \| corrective_change \| incident \| reopen \| deploy_failed; acceptance_id?: Id; observed_at: Timestamp; ref: HttpsUri; summary: string; extensions?: Extensions; unaccepted_delivery?: DeliveryRef |
| signal.attributed | An authorized attribution decision confirms or dismisses a signal; later decisions supersede earlier ones. | signal_id: Id; acceptance_id?: Id; attribution_revision: Counter; verdict: confirmed \| dismissed; reason: string; evidence_refs: array; decided_by: ExternalActor; extensions?: Extensions; unaccepted_delivery?: DeliveryRef |
| escape.recorded | A confirmed external attribution identifies a defective accepted or first-merged revision. The event names the attribution in causationid. | acceptance_id?: Id; signal_id: Id; target: EvidenceTarget; gate_ids: array; observed_at: Timestamp; extensions?: Extensions; unaccepted_delivery?: DeliveryRef |
| escape.retracted | Attribution correction removes a previously confirmed escape from this signal. A report edition removes the prior confirmation when the retraction is in its cutoff. | acceptance_id?: Id; signal_id: Id; reason: string; extensions?: Extensions; unaccepted_delivery?: DeliveryRef |
| observation.reported | An authorized observer reports downstream or human-input coverage; explicit supersession preserves its audit history. | source_binding_id?: Id; from: Timestamp; through: Timestamp; kinds: array; status: complete \| partial \| unknown; evidence_ref: HttpsUri; coverage_type: downstream \| human_input; unit_classes: array; supersedes_observation_id?: Id; profile_id: Id; profile_version: Id; human_inputs: array; observation_id: Id; extensions?: Extensions |

### 6.11 Control

Stopping new effects and accounting for effects already in flight.

| Type | Emitted when | Data |
| --- | --- | --- |
| control.halt_requested | The serialized barrier fences new scoped tool starts and runner start acknowledgements. Previously acknowledged jobs remain in flight until evidence establishes they cannot start or continue. | operation_id: Id; scope: factory \| work; work_id?: Id; requested_by: Actor; deadline: Timestamp; extensions?: Extensions |
| control.halted | All scoped effects are known terminal, including every acknowledged runner authorization. The retained halt barrier remains active. | operation_id: Id; halt_duration_ms: integer; runs_interrupted: integer; extensions?: Extensions |
| control.halt_incomplete | The deadline passes with outstanding or unknown scoped effects, including runner authorizations whose termination is unproved. The barrier stays active. | operation_id: Id; remaining_effect_ids: array; reason: string; extensions?: Extensions |
| control.resumed | One completed halt barrier is explicitly removed; cancelled or failed work stays terminal. | operation_id: Id; halt_operation_id: Id; resumed_by: Actor; extensions?: Extensions |

<a name="commands"></a>

## 7. Commands and Endpoints

Commands are authenticated HTTPS requests. Authenticated responses MUST use Cache-Control:
no-store. The table is rendered from OpenAPI; paths are relative to the discovered base_url
except the origin-root discovery path. Successful commands return a durable receipt with
command_id, resource_id, status and last committed sequence. State changes are also events,
linked by commandid. The response is still required to distinguish a rejected command from an
asynchronous operation.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /.well-known/sfaas | Discover one isolated factory at the HTTPS origin root |
| POST | /v0/bindings | Register a binding |
| GET | /v0/bindings | List bindings with their revisions |
| POST | /v0/bindings/revocations/preview | Preview joint removal of selected source bindings |
| POST | /v0/bindings/revocations | Confirm removal of the full selected source binding set |
| POST | /v0/bindings/{binding_id}/revocation/preview | Preview removal of one source binding |
| DELETE | /v0/bindings/{binding_id} | Revoke a binding and fence its use |
| GET | /v0/sources | List authorized source bindings (source management profile) |
| POST | /v0/sources | Register a remote repository, local folder or imported snapshot (source management profile) |
| GET | /v0/sources/{source_binding_id} | Read a registered source and its default ref (source management profile) |
| GET | /v0/sources/{source_binding_id}/refs | List refs available to the factory (source management profile) |
| POST | /v0/sources/{source_binding_id}/refs | Create a factory branch or local folder snapshot (source management profile) |
| DELETE | /v0/sources/{source_binding_id}/refs/{ref_id} | Remove a factory ref (source management profile) |
| POST | /v0/sources/{source_binding_id}/grant/preview | Preview access losses and stopped work for a grant replacement (source management profile, private access) |
| PUT | /v0/sources/{source_binding_id}/grant | Attach a new grant to an existing fenced source (source management profile, private access) |
| PUT | /v0/sources/{source_binding_id}/default-ref | Select the default for future workspaces (source management profile) |
| GET | /v0/source-grants | List authorized private repository grants (source management profile, private access) |
| POST | /v0/source-grants | Publish an assigned private repository grant (source management profile, private access) |
| GET | /v0/source-grants/{grant_id} | Read a grant and its revision (source management profile, private access) |
| PUT | /v0/source-grants/{grant_id}/connection | Verify and reconnect an active private source grant (source management profile, private access) |
| POST | /v0/sources/changes/preview | Preview joint source additions, removals and grant replacements (source management profile, private access) |
| POST | /v0/sources/changes | Confirm the complete mixed source selection (source management profile, private access) |
| POST | /v0/sources/grant-replacements/preview | Preview joint replacement of selected source grants (source management profile, private access) |
| POST | /v0/sources/grant-replacements | Confirm the full source grant replacement selection (source management profile, private access) |
| POST | /v0/source-grants/{grant_id}/revocation/preview | Preview session access losses and affected runs (source management profile, private access) |
| DELETE | /v0/source-grants/{grant_id} | Revoke a grant and its linked bindings (source management profile, private access) |
| POST | /v0/source-imports | Import a directory archive (source management profile) |
| GET | /v0/policy | Read the current policy |
| PUT | /v0/policy | Publish a policy version |
| POST | /v0/work | Durably receive a work item |
| GET | /v0/work | List authorized work with server-side filtering and pagination |
| GET | /v0/work/{work_id} | Read the current work projection |
| POST | /v0/work/{work_id}/cancel | Cancel work and fence new effects |
| POST | /v0/work/{work_id}/decision | Record a verified human decision |
| POST | /v0/escalations/{escalation_id}/answer | Answer an open escalation |
| POST | /v0/jobs/{job_id}/started | Acknowledge an assigned job |
| POST | /v0/jobs/{job_id}/result | Report an assigned job result |
| POST | /v0/deliveries/{delivery_id}/observation | Report an external merge, closure or head update |
| POST | /v0/signals | Record downstream evidence |
| POST | /v0/signals/{signal_id}/attribution | Confirm, dismiss or correct attribution |
| POST | /v0/observations | Report observation coverage |
| POST | /v0/control/halt | Establish a halt barrier |
| POST | /v0/control/resume | Remove a completed halt barrier |
| GET | /v0/events | Replay the durable event log |
| GET | /v0/events/stream | Replay then follow events over SSE |
| GET | /v0/snapshot | Read immutable recovery snapshot pages |
| GET | /v0/sessions | List authorized sessions (interaction profile) |
| POST | /v0/sessions | Create a session with one or more workspaces (interaction profile) |
| PUT | /v0/sessions/{session_id}/workspaces/ref | Select a revision for future work in one workspace (interaction and source management profiles) |
| GET | /v0/sessions/{session_id}/workspaces/ref | Read workspace pins and their revision (interaction and source management profiles) |
| GET | /v0/sessions/{session_id} | Read one session (interaction profile) |
| POST | /v0/sessions/{session_id}/work-groups | Submit one prompt for multiple repositories (interaction profile) |
| GET | /v0/sessions/{session_id}/work-groups/{group_id} | Read grouped work, deliveries and acceptance (interaction profile) |
| POST | /v0/sessions/{session_id}/work-groups/{group_id}/accept | Accept an exact set of repository deliveries (interaction profile) |
| GET | /v0/sessions/{session_id}/messages | List message summaries (interaction profile) |
| POST | /v0/sessions/{session_id}/messages | Comment or queue an instruction (interaction profile) |
| GET | /v0/sessions/{session_id}/messages/{message_id} | Read a message and its parts (interaction profile) |
| GET | /v0/sessions/{session_id}/events/stream | Replay and follow session updates (interaction profile) |
| POST | /v0/subscriptions | Register a signed webhook subscription |
| GET | /v0/subscriptions | List subscriptions with their revisions |
| DELETE | /v0/subscriptions/{subscription_id} | Remove a webhook subscription |
| GET | /v0/signals/{signal_id} | Read the current signal attribution |
| POST | /v0/work/{work_id}/waiver | Waive a declared waivable gate as a verified human |
| GET | /v0/control/halts/{operation_id} | Read one halt operation and its outstanding effects |
| GET | /v0/deliveries/{delivery_id} | Read one delivery and its latest revision |
| GET | /v0/acceptances/{acceptance_id} | Read one immutable acceptance |

```http
POST /v0/work
SFaaS-Version: 0.1
Idempotency-Key: issue4812_attempt1

{
  "external_ref": "https://tracker.example.com/ISSUE-4812",
  "unit_class": "U1",
  "title": "Checkout fails when the cart has a zero-price item",
  "acceptance_criteria": [
    "A failing test reproduces the bug",
    "The test passes after the fix",
    "No other test regresses"
  ],
  "source_binding_id": "bnd_repo_shop",
  "runner_binding_id": "bnd_ci_main",
  "base_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "budget": {
    "max_duration_seconds": 7200,
    "max_tokens": 100000
  }
}
```

### 7.1 Idempotency, concurrency and errors

Every mutating request, including PUT and DELETE, MUST send Idempotency-Key. Scope keys by
factory, authenticated principal, method and normalized endpoint path, excluding query
parameters (mutation endpoints accept none). Retain keys and original status/body for at least
the descriptor's retention, minimum 24 hours. Compare exact request body bytes, protocol
version, If-Match and SFaaS-Human-Context. For source binding and grant revocation, batch grant replacement and mixed source changes
also compare SFaaS-Preview-Token. For uploads also compare the media type and SFaaS-Archive-Hash; changed content with the same key returns 409
idempotency_conflict. Concurrent requests for the same key return 409 request_in_progress with
Retry-After. Authenticate and authorize every retry. Replay an exact completed request before
rechecking resource preconditions or the already-consumed human attestation's freshness; return
its original result and emit no duplicate events. Never treat another human context as the same
command. Atomically persist key, receipt and command effects, including rejection results.

Reads of work and policy return strong ETags containing their quoted decimal revision. The work
revision advances on every work event, including usage and agent actions, so work commands do
not use If-Match: decisions and waivers are guarded by their exact target tuple and the current
gate plan, escalation answers by the escalation still being open, and cancel by the lifecycle
state. The factory checks those preconditions in the same serialized transaction as the effect.
A human attestation therefore stays valid while unrelated work events arrive. Policy replacement
uses its policy ETag; binding and subscription deletion use the revision returned by GET
/v0/bindings or GET /v0/subscriptions; attribution uses the signal attribution revision,
initially "0", available from GET /v0/signals/{signal_id}. Halt operations, deliveries and
acceptances each have their own read endpoint, so a client never needs a full snapshot to check
a precondition. A factory begins with a revision "0" deny-all policy so its first replacement
also has a precondition. Where If-Match is required, a missing header returns 428 and a mismatch
returns 412 with current_revision. A decision or waiver whose target is no longer the latest
returns 409 stale_target. Cancellation and acceptance are serialized: one wins; a late cancel
against accepted work returns 409.

Invalid shape or cursor returns 400, invalid authentication 401, insufficient scope or resource
assignment 403, absent resource 404, unsupported version 406, state conflict 409, expired
recovery data 410, oversized payload 413, a well-formed but ineligible repair subject 422
invalid_repair_subject (§7.3) and rate limiting 429. Capacity failures return 503. Errors use
application/problem+json with RFC 9457 type, title, status, detail, instance, code and
request_id; applicable recovery errors include recovery_url. Rate limits, capacity and
in-progress requests include Retry-After in seconds. Error bodies MUST NOT expose secrets. A
work item declined by intake instead emits work.rejected; a valid asynchronous submission may
already have returned 201 before that intake decision.

### 7.2 Policy, budgets and quiescence

Policy declares an autonomy target, acceptance mode, required gates and whether each is
waivable, a measurement_plan, allowed bindings/tools and budgets per supported unit class. It is
an upper bound on authority, not a measured level. Missing class configuration denies work. At
intake, effective work limits are the minimum of requested and policy limits. Unsupported
required limits MUST cause rejection. Limits remain cumulative across runs, failures, retries
and candidate reopens of this work item.

max_duration_seconds is wall-clock since receipt, including waits and halts. A long factory-wide
halt can therefore exhaust work budgets; resume never extends them. An operator who needs the
work afterwards submits new, explicitly budgeted work. max_tokens counts input plus output;
max_compute_seconds counts execution time. Before another operation, reserve sufficient
remaining budget or stop conservatively. Usage is non-overlapping deltas keyed by usage_id;
flush before acceptance. Record late usage after cancellation. Unknown consumption prevents new
reservations. Exhaustion fences new effects, requests interruption and emits work.failed with
reason budget; cleanup remains authorized but cannot schedule more product work. Do not silently
grant another budget or waive a gate.

Every policy update, including a permissive one, fences old run start authorizations and
requests interruption of active runs with run.interruption_requested. Set the run and its open
steps to quiescing; stop scheduling and reject /started requests for old jobs with 409. Request
cancellation of outstanding jobs. A start acknowledgement reserves an in-flight effect: until
its runner proves a terminal outcome, assume it may still execute. A timeout is not quiescence.
job execution_status is independent of its reported result status. job.started explicitly sets
execution_status running. job.completed carries both a cause and execution_status. Before an
acknowledged start, end a fenced or expired queued job with cancel_before_start, status
cancelled and execution_status not_started. After an acknowledged start, runner_result confirms
quiescent, timeout records status error and execution_status unknown, and cancel_after_start
records status cancelled and execution_status unknown. Serialize the start acknowledgement and
completion so the event's cause always agrees with the prior state. Unknown execution still
requires terminal evidence or reconciliation before the run can end.

Each required gate's kind and waiver authority are bounded by the pinned policy. A plan may
restrict them, but MUST NOT change waivable false to true, or waivable_after_failure false
(including absent) to true. Validate both flags at classification, replan and run start. A
waiver must satisfy both the run's pinned policy and its plan. A flag on a human gate never
permits waiving its rejection. A plan may require human acceptance under a policy that permits
automatic acceptance. A human-only policy MUST NOT be relaxed to permit automatic acceptance. A
tests gate MUST pin at least one required_test_spec_hashes digest. A plan may add test
specifications but MUST preserve every digest required by the pinned policy for that gate. Other
gate kinds omit this field. A plan may raise a reviewer or evaluation gate's required_independence
but MUST NOT lower or remove the level set by the pinned policy. Only reviewer_agent and evaluation
gates carry this field. JobState preserves each job's kind and spec_hash for verification
after snapshot recovery.

Publish work.plan_updated with the new complete classification and the minimum of all limits
already imposed on this work item and the new policy limits. Never increase a cumulative budget
during replan. Invalidate old gate decisions; reopen delivered work first. Running/quiescing
runs retain their own old immutable classification for cleanup, while the work-level
classification names the next plan. Historical accepted work and its measurement plan remain
unchanged by a policy update.

run.interrupted is emitted only after every step is closed, all its jobs are not_started or
confirmed quiescent, and all tool effects are confirmed terminal. An unknown remote write
remains unknown; do not label it failed merely to unblock a successor. completed and failed are
also quiescent terminal run states. No replacement run or new write may start while any
predecessor effect is unresolved, including after a binding revocation. Resume does not restore
source authority. Replacing a source grant under §9.1.4 does not restore previously issued
authorization. Cancellation and reconciliation use a separate still-authorized control path. Without it, stay quiescing.

A first run has predecessor null and attempt 1. Each later run.started carries the immediate
predecessor's run_id, terminal outcome, terminal event ID, quiescence set to confirmed and
quiesced_at; attempts increase by one across retries and reopens. The factory MUST check that
proof against its own log and current effect state in the serialized run-start transaction. A
claimed proof is not sufficient. Open escalations stay blocking; no new run starts until they
are answered and all halt barriers are removed.

### 7.3 Repairs and explicit gate waivers

A confirmed downstream escape records the defect against its immutable acceptance or a revision
first merged without prior acceptance. It MUST NOT automatically reopen or execute old work: its
wall-clock budget may have expired. The client explicitly submits a new U1 work item with
repair_of, new acceptance criteria and an authorized budget. RepairSubject names exactly one
acceptance_id or unaccepted_delivery (delivery_id plus delivery_revision); neither both nor an
empty subject is valid. The referenced subject must exist in the same factory, be readable by
the submitter and use the same source binding as the repair. An unaccepted_delivery must have a
first-merge record with acceptance_id_at_merge null. Validate the repair link before durable
intake. Malformed input returns 400. A subject outside the caller's read authorization returns
403. A well-formed subject that is unknown or ineligible within the authorized namespace, or
uses a different source binding, returns 422 invalid_repair_subject. These failures create no
work item or work events. A valid repair can subsequently receive ordinary intake decisions.
Later acceptance does not invalidate a link to an unaccepted first merge. The repair receives a
new work_id and received_at, follows current policy and cannot alter the original acceptance,
merge classification, escape history or usage. Each further repair names its own subject. Report
repair throughput separately from new intent, and attribute linked repair cost without double
counting.

Candidate reopens due to delivery changes, policy changes or rejected gates stay within the
original work's remaining budget. If that budget is exhausted, fail the old work; only a newly
authorized work item can execute a repair. In particular, a day-10 incident against a two-hour
accepted task can create a fresh repair without pretending that the original two-hour budget has
been reset.

POST /v0/work/{work_id}/waiver requires the separate waivers:write scope and a WaiverInput with
decision waive, gate_id, exact target, nonempty reason, evidence_ref and verified human_context.
decisions:write and policy authority alone do not permit waiver. The named gate must exist in
the current plan and be explicitly waivable, otherwise return 403. A waiver replaces a pending
verdict. It replaces a fail verdict only when the gate rule sets waivable_after_failure; that
flag is never valid for a human gate, so a human rejection cannot be waived. A pass needs no
waiver and returns 409. Allow a waiver only in running or delivered work, with no pending
interruption or halt barrier. Verify the target as for an approval; a stale target returns 409
stale_target. /decision does not accept a waiver payload.

Record gate.evaluated with verdict waived, waived_verdict (pending or fail), the human
decided_by, reason and evidence digest, together with human.touch of type waive. A pending waiver
MUST omit `reviewer` and `evaluation_step_ids`. A waiver of a failed verdict MUST preserve any
reviewer disclosure and evaluation step list from that verdict verbatim. Snapshots preserve the
same rule for current and invalidated waivers.
A waived tests gate may have no passed job. It MUST NOT be described as a pass. Policy cannot issue a silent
waiver. A new target or plan invalidates the waiver along with other verdicts; no waiver
survives a revision change. Invalidated gate snapshots preserve previous_verdict; a previously
waived tests gate does not invent job results just because it is now invalidated. Snapshot gate
state preserves its run_id, kind, reason and evidence so that a recovering client can
distinguish an exception from an automated success.

### 7.4 Halt and resume

A halt returns 202 with an operation_id as resource_id. Commit control.halt_requested as the
barrier: fence new scoped tool starts and runner start acknowledgements, interrupt active runs,
and emit job.cancel_requested naming the halt operation for each outstanding job. Serialize
/started with the barrier. If the barrier commits first, a new /started request returns 409 and
the runner MUST NOT execute. If job.started commits first, the factory MUST treat that
authorization as an in-flight effect even if the runner has received no response or has not yet
launched the process. The runner may act on the earlier authorization until it learns of
cancellation, and MUST execute that job at most once. An idempotent retry may return the earlier
receipt and grants no additional execution.

On learning of cancellation, a runner MUST permanently discard any unused authorization for that
job, stop any execution already under way and make its terminal state available for reporting or
reconciliation. The factory MUST account for every outstanding runner authorization and tool
effect, including source writes. Acknowledging a cancellation request, losing contact or
reaching a deadline does not by itself establish quiescence. Terminal evidence for an
acknowledged job MUST establish that its process cannot start or continue under that
authorization, even after resume. Report outcomes and usage during the halt. Effect IDs are
job_id for runner jobs and effect_id for tool actions; these namespaces MUST be disjoint. A
work-scoped halt MUST identify work_id in the command, event data and snapshot (and matching
workid in its request event envelope). A factory-scoped halt MUST omit those work identifiers.
Apply the same conditions at every boundary. Emit control.halted once all scoped effects are
known terminal and interrupted runs are quiescent. Record request-to-quiescence
halt_duration_ms. If the requested deadline expires with unresolved effects, emit
control.halt_incomplete listing remaining or unknown effects. The barrier remains active, and a
later control.halted MAY complete the same operation once its effects are reconciled.

Halt is orthogonal to work lifecycle; it is not acceptance, cancellation or rollback. Resume
names one completed halt operation, otherwise returns 409. Overlapping factory/work barriers
remain active until each is explicitly resumed. Resume may schedule a new run for eligible
running or reopened work; it never resurrects rejected, cancelled or failed work, never clears
blockers and never bypasses exhausted budgets. A work.cancelled event can precede remote
quiescence; its remaining effects remain visible in snapshots.

<a name="work-listing"></a>

### 7.5 Work, session and message lists

`GET /v0/work` MUST return a `WorkListPage` of authorized retained work, including terminal
records within retention. It returns compact summaries with title, state, unit class, source
binding and current run ID. A title is null only when it is unavailable for older retained
work. The list includes `history_from`, the earliest boundary from which retained work history
is complete for the caller. The factory MUST apply the supplied filters `source_binding_id`,
`state` and `session_id` cumulatively. A `session_id` filter requires the interaction profile
and session read access. Without the profile it returns 400 `unsupported_session_filter`.
An unreadable or unknown session yields an empty result. Order work by `received_at` descending,
then by `work_id` in ascending ASCII order.

Under the interaction profile, `GET /v0/sessions` supports one `source_binding_id` or
repeated `source_binding_ids` for up to 50 distinct registered binding IDs. Combining the
parameters returns 400. With the repeated parameter, `source_match=any` is the default.
`source_match=all` requires all selected sources. With `workspace_path`, a source matches
only when the same workspace entry has that source and exact path. A path filter requires
a source filter. An unknown or inaccessible source is a nonmatch. Omit inaccessible sessions.
Return each matching session once. Order by `updated_at` descending, then `session_id`
in ascending ASCII order. A session starts with `updated_at` equal to `created_at` and updates
it on each committed session event.
`GET /v0/sessions/{session_id}/messages` lists message summaries in first-creation
sequence order. Later instruction outcomes update the existing summary in place.

For these lists and the source, ref and grant lists in §9.1 the server MUST check authorization and apply filtering and ordering
before taking a page. An initial request accepts `limit` from 1 to 100 with a default of 25.
Return full pages except the last. Set `next_cursor` to null at the end, including an empty
result. A continuation request MUST supply only the opaque `cursor` query parameter.
The token MUST be bound to the authenticated principal, endpoint, resource, filters, limit,
expiry and immutable view. Recheck authorization on every page. If authorization for the
view has changed, return 403 `list_access_changed` and require a fresh listing. A malformed
cursor, a cursor from another principal or operation, or extra query parameters on
continuation returns 400. An expired cursor returns 410 `list_cursor_expired`. Treat a
cursor issued to a different principal as invalid without disclosing its contents.

All pages of the view MUST carry the same `as_of_sequence` and `expires_at`. A view MUST
remain usable for at least 15 minutes while authorization is unchanged. For work, source, ref, grant and
session discovery, `as_of_sequence` is the factory CloudEvents high-water mark at view
creation. Session metadata can change without advancing that log, so different views
with the same number can still have different session data. For message history it is
the session event high-water mark. Inserts and updates after view creation appear in a
fresh view. The client can bootstrap session SSE from the completed message list.
The list operations do not change the snapshot or replay contracts in §5.2.

<a name="interaction"></a>

### 7.6 Optional interaction profile

See the [implementation guide](../docs/implementation.md) for informative guidance on queues
and recovery.

#### 7.6.1 Discovery and authorization

A factory offering the interaction profile MUST advertise `profiles.interaction` with
its accepted image and audio media types and decoded per-attachment limit. It MUST
implement operations marked `x-sfaas-profile: interaction` in OpenAPI when it also advertises
any profile named by `x-sfaas-requires-profile`. Its descriptor
MUST advertise `sessions:read` and `sessions:write`. A factory without the profile can
omit those operations and MUST reject an `interaction` payload on work intake with
409 `interaction_unavailable`. The profile requires both session SSE and factory-wide SSE. The descriptor MUST
include `sse` in `event_delivery`. ACP and AG-UI inform the session, payload and streaming design.
This profile uses the SFaaS HTTP operations in OpenAPI. [\[15\]](#src-15) [\[16\]](#src-16)

A session is a conversation attached to one logical factory and a single access
boundary. Access MUST be limited to session participants with authorization for all
workspace bindings. The factory MUST only attach work whose content may be shared
with the session's permitted audience. Verify access on each operation, including
message fetches and stream reconnections, and terminate an active stream after
applicable access is revoked. Session scopes never extend work, binding, gate or
policy permissions. The same authorization applies to stored media and generated
responses. When replacement changes workspace access, apply §9.1.4 to previously retained content. Session-addressed operations return 404 for an unknown or invisible session or
message.

#### 7.6.2 Workspaces and initial prompts

`POST /v0/sessions` creates a session with a title and 1 to 50 workspace entries.
Each entry names an authorized source binding and a case-sensitive directory relative
to its repository root. Use `.` for the whole repository. Reject absolute paths,
dot or parent segments, backslashes, empty components, source-control metadata directories
and directories whose resolved paths escape their binding. Validate containment in the actual checkout before
access. A source binding may be served by an authorized local repository or adapter. The session can
contain several repositories and several folders of the same repository.
The tuple `(source_binding_id, path)` is unique. Membership is fixed at creation.
An implementation MUST preserve this mapping across reads and reconnects.

With the source management profile, each workspace can independently specify a `source_ref_id`
or an exact `base_sha`. The factory resolves the selected ref to an immutable key, pins it and
returns it with the workspace as `base_sha`. If both fields are omitted, resolve the source's
current default. A missing or unreadable ref, an unauthorized revision or a directory missing
from that revision returns 409 `source_ref_unavailable`. A session may combine repositories,
folders and source providers. Legacy workspaces without a pin keep ordinary work intake
behavior until the client selects a revision for them. A factory without source management
returns 400 `unsupported_source_selection` if the request supplies these selectors.

`PUT /v0/sessions/{session_id}/workspaces/ref` selects a new ref or exact revision for an
existing `(source_binding_id, path)` pair. Require `sessions:write`, `bindings:read` and access
to the source and session. Require `If-Match` with the session's `workspace_revision` from
`GET /v0/sessions/{session_id}/workspaces/ref`. New sessions start with workspace revision `"1"` under the
profile. An older session without selection history uses `"0"` until its first update. In a single
transaction persist the pin, advance `workspace_revision` and append
`session.workspace_ref_selected` with the workspace and new revision to the session stream.
A no-op keeps the revision and emits nothing. The workspace read and selection response return
the current workspace pins and strong ETag. Switching a workspace affects future work only.
Source defaults and ref movement do not move existing workspace pins. This preserves current runs,
run retries and accepted evidence when the control panel switches branches.


An initial prompt that requests execution goes through `POST /v0/work` with the
ordinary unit class, budget and acceptance criteria plus `interaction.session_id`,
`interaction.workspace_path` and `interaction.parts`. The request requires
`work:write` and `sessions:write`. Its existing `source_binding_id` and the selected
path MUST match the same workspace entry. Intake returns 403 when the session is unknown or inaccessible. An authorized
request with a mismatched pair returns 409 `workspace_mismatch`. Normal intake checks, including source access
and the source-bound policy, apply. When the workspace carries a pin, resolve omitted
`base_sha` to that exact key at intake and reject a different explicitly supplied key with
409 `workspace_revision_mismatch`. Serialize intake, including whole group intake, against
workspace selection changes. Retained work continues using its original base after a switch.
Each work item has a single delivery repository
and a single selected workspace. Use a work group (§7.6.5) to apply one prompt to several repositories. Source writes for that work MUST stay within the selected directory of the selected
repository. A session can carry distinct work items across its workspace
entries. Session membership supplies no new binding authority, and work in one
workspace does not automatically inherit context from another.

Parts MUST be text, image or audio. A media part carries its MIME type and RFC 4648
padded base64 bytes. The factory MUST validate canonical base64 and the media format before recording
the prompt. Malformed content returns 400 `invalid_media`, unsupported
media returns 415 `unsupported_media`, and the declared attachment or request size
limit returns 413. The factory MUST use the accepted parts as input, which can include
an authorized audio transcription. It MUST NOT silently drop a part. Remote URLs
are not accepted as media parts. Limit, authenticate and authorize each retrieval.
Content is data under the current policy and MUST NOT grant permission or supply a
trusted decision. [\[17\]](#src-17)

Durable intake MUST record the prompt and the work association atomically.
A rejected precondition creates neither. The `work.received` event and work
read models carry `interaction` with the session ID, workspace path and prompt
message ID. The event MUST NOT include the prompt body. An idempotent retry
returns the original receipt and MUST NOT create another prompt or work item.

#### 7.6.3 Responses, comments and instructions

The factory MAY emit user-facing Markdown responses during an attempt. Before
committing `work.delivered` for interactive work it MUST persist a Markdown
summary for that work and its completed run, and enqueue its session event.
Associate each response with `work_id` and `run_id`. Clients MUST treat Markdown
as untrusted content, render it without active HTML and sanitize output links.
A response informs the user. Gates and formal acceptance continue to use §4.4.
[\[18\]](#src-18)

`POST /v0/sessions/{session_id}/messages` accepts a `comment` or `instruction`.
A comment names a response in that session. The factory derives the comment's
work and run from the response, checks read access, and persists the comment
without scheduling work or affecting decisions. An unknown or invisible response
returns 404. A visible message of the wrong kind returns 409
`invalid_comment_target`. Comments are display-only and MUST NOT be fed into
executing work by this profile.

An instruction is a verified human command to the exact `work_id` and `run_id`.
Instructions use the same text, image and audio parts and media limits as initial
prompts. The caller needs `sessions:write` and `work:write` on that work. Verify
`human_context` under §12.1 at receipt and preserve its verified identity and
command ID for audit. The attestation binds the session, HTTP request, idempotency
key and exact work/run pair. Return 409 `stale_run` if that run is no longer active.
A running or blocked work item may queue an instruction for its current running
attempt while no halt barrier applies. Return 409 when a halt or interruption
fences the run. Merely storing an instruction does not resolve an open escalation.

Return 201 and a message summary with status `queued` once safely stored.
On retry return the original summary. Process queued instructions in their
session creation order within each run. Before an instruction affects execution,
the harness MUST reach a safe checkpoint at which it can recheck the active run,
work state, halt barriers, current authority and remaining budget. Apply only
while work and run are running. Serialize the application with interruption and
terminal run commits. At that checkpoint durably record `applied` and a verified
`human.touch` of type `clarify` with the same instruction command ID, work ID
and run ID, before effects based on the instruction can begin. If the run finishes,
is replaced, or is fenced before application, or policy or budget prevents it,
record `rejected` with the applicable reason. Every queued instruction must reach
a terminal outcome before that run can close. The terminal outcomes are immutable.

An instruction cannot grant additional authority, raise budget, satisfy a gate,
alter policy, replace the pinned plan or change frozen acceptance criteria.
A revised plan follows §4.3. Changed acceptance criteria require a new work item.
An instruction never replays automatically onto a successor run or rolls back
an already started effect.

#### 7.6.4 Session history and live updates

The full message endpoint returns the parts of a single authorized message.
Message lists and SSE carry summaries with identifiers, authors, related work
and run, and instruction status. They MUST NOT carry text, Markdown or media bodies.
Clients fetch the full message by ID when needed. The factory MUST retain the
session and its referenced content for at least the advertised event retention
period measured from the message's last state transition. Access revocation
removes access to the retained data.
Retained messages are immutable apart from the one instruction status transition.

The session stream uses `GET /v0/sessions/{session_id}/events/stream`, with the same
SSE framing, cursor precedence, heartbeat and replay guarantees as §5.2.
Each `data` contains a `SessionEvent`, and its SSE `id` equals the event's
`sequence`. A distinct session sequence starts at 1 and advances for each
committed update. Resume strictly after the session cursor. Use 0 for an empty
history. A missing cursor returns 400 and an expired cursor returns 410
`session_cursor_expired` before streaming starts. A client seeing 410 reads a
fresh message list and resumes from that list's `as_of_sequence`. With source management, it
also refreshes workspace selections after establishing the message-list cursor. Apply a replayed
workspace selection only when its revision is newer than the client's stored revision.
History before the message list's
`history_from` timestamp may be unavailable. The factory MUST preserve replay strictly
after the message list's `as_of_sequence` until that list expires.

Emit one `message.created` per prompt, response, comment or queued instruction.
For a work group the shared prompt is a single message (see §7.6.5).
Emit one `instruction.status_changed` with `applied` or `rejected` for each
instruction that reaches its terminal outcome. Both message events carry the message summary at commit. A group acceptance event
carries the group and acceptance IDs (§7.6.5). A workspace selection event carries the updated
workspace and workspace revision (§7.6.2). A session cursor MUST NOT be used with the factory event
stream. The factory CloudEvents stream remains the source for work progress,
steps, jobs, tool effects, gates and decisions. Correlate them using work and
run IDs. Clients need `events:read` for the factory stream. Token-level output streaming
is outside this profile.

<a name="work-groups"></a>

#### 7.6.5 Work groups for changes across repositories

A work group records a shared objective across repositories in one session and one logical
factory. The group has one prompt and two to fifty required member work items. Each member
keeps one source binding, workspace, budget, run history, delivery and set of gates. A group
adds integration acceptance criteria for the combined result.

##### Group intake and discovery

The client submits `POST /v0/sessions/{session_id}/work-groups` with a title, prompt parts,
group acceptance criteria and an explicit set of member work inputs. Each member names a
workspace path and an ordinary work input with its own acceptance criteria. The client's
scopes MUST include `sessions:write` and `work:write`. Check the authorized session,
the target pair of source binding and workspace path, the ordinary intake preconditions and
the media rules of §7.6.2. The group contains at most one member per source binding.
A repeated binding or workspace mismatch returns 409. All members MUST be visible to
the group audience before any records are created.

The factory MUST record the group, its one prompt and all durable work intake records
in one transaction. If a precondition fails, create none of them. Record group ID, session ID
and prompt message ID in each member's `interaction` metadata. The shared prompt message
names the group via `group_id`. A standalone prompt names its single work via `work_id`.
Emit the ordinary work intake events and one session `message.created` for the shared
prompt. Idempotent retries return the original group response without creating new
work or another prompt. The group membership and integration criteria are immutable.
Changing either requires a new group. The factory can schedule members in parallel under
their existing policy and capacity limits. Retry a member under the ordinary work rules.
A terminally failed, cancelled or rejected member prevents group acceptance and remains
visible in the group. A group adds no execution authority or budget.

`GET /v0/sessions/{session_id}/work-groups/{group_id}` returns the group and current
member projections. Each projection gives the member's work ID, source binding,
workspace and lifecycle state. A delivered or accepted member MUST expose its delivery
with run ID, exact evidence target, source status and review URL. For earlier states the
delivery may be null. The reader needs `sessions:read` and `work:read` on all members.
An unknown or inaccessible group returns 404. `GET /v0/work?group_id=...` can paginate
the member list with the same authorization and stable cursor rules as §7.5. An inaccessible
or unknown group filter returns an empty list. A factory with no interaction profile returns
400 for a group filter.

<a name="work-dependencies"></a>

##### Scheduling dependencies and failure propagation

A member can specify `depends_on` on group intake. Each entry is the source binding ID
of another member in the same group. The factory MUST check the full graph before
admitting any member. Unknown prerequisites, self-dependencies and cycles return
409 `invalid_dependency_graph` with no partial intake. The resolved work IDs are
immutable. Report them in `work.received`, work reads and the group member projection.
Omit `depends_on` for a member with no prerequisites.

A member is ready to start an attempt only when **every direct prerequisite** has an
open, current delivered candidate and a completed, quiescent run. All required gates
for that candidate MUST have a current pass or valid waiver. The prerequisite does
not need to be accepted or externally applied. This distinction allows a dependent
to run before the group's combined acceptance. A member awaiting its first attempt
stays classified. A reopened member stays reopened. A member waiting to retry may
remain running without an active run. Dependency waiting does not open a human
escalation and consumes the existing wall-clock budget.

Serialize the readiness check with publication of `work.started` when needed and
`run.started`. Also enforce the usual budget, halt, policy and predecessor-quiescence
rules. Each run of a dependent MUST pin the exact direct prerequisite work ID, run
ID and `EvidenceTarget` in `run.started.dependencies`. The inputs must come from those
immutable source snapshots or verified retained artifacts bound to them. Record the
same pins in the run snapshot and the group delivery projection. A retry pins the
then-current eligible prerequisites. Membership, pins and source authorization
apply independently.

When a pinned prerequisite changes or loses readiness without becoming terminal,
fence new effects of affected attempts in the same serialized factory update.
Emit `run.interruption_requested` with reason `dependency_changed` for a still-active
affected run that is not already quiescing. Use the same reason for any corresponding
job cancellation. If a dependent is already delivered, invalidate the verdicts for
its stale target using `gate.invalidated` with reason `dependency_changed` and emit
`work.reopened` with the direct `dependency_work_id`. When there are no verdicts,
omit the invalidation event. Apply these rules transitively when an intermediate
delivery loses eligibility. Recheck dependency eligibility before publishing a completed attempt as the current delivery.
An output produced against an obsolete pin remains historical. A replacement attempt waits
for fresh prerequisites, a confirmed quiescent predecessor and resolution of any blocking
escalations under the ordinary work rules. Clear the current target when dependency churn
reopens delivered work. Keep old pins and evidence for audit.

If a prerequisite becomes failed, cancelled or rejected, fail every nonterminal
dependent transitively with `work.failed` reason `dependency_failed`, naming the
direct `dependency_work_id`. If multiple direct prerequisites are already terminally
unsuccessful in the same update, use the lowest work ID in ascending ASCII order.
Fence effects, resolve obsolete escalations, and interrupt affected active runs with
reason `dependency_failed` unless they are already quiescing. Use the same reason on
corresponding job cancellation. Continue effect accounting through confirmed
quiescence. A retryable `run.failed` without terminal work failure does not fail
dependents. Independent members remain eligible under their own policy. A failure
cannot leave a partial group acceptance.

Commit fencing, any interruption and cancellation requests, and resulting work transitions
in the same transaction as the prerequisite state change. Use the originating command ID when
present and link derived events to the upstream event with `causationid`. Confirm quiescence
later under the ordinary effect accounting rules. The terminal `run.interrupted` event
preserves the interruption data and links to the request or the originating event. Process
affected members in prerequisite-before-dependent order, breaking ties by ascending work ID.
Group acceptance MUST recheck all dependency
pins of the delivered member runs against the exact integration target vector. A
correct individual target with stale prerequisite pins cannot pass group acceptance.

##### Combined acceptance and integration evidence

A member's human gate decisions remain available through its ordinary decision endpoint.
Until the group is accepted, the factory MUST NOT accept an individual grouped member
through either a direct accept decision or an automatic policy decision.
A direct accept decision returns 409 `group_acceptance_required`.

A verified human submits `POST /v0/sessions/{session_id}/work-groups/{group_id}/accept`.
The request names exactly one `work_id`, `run_id` and complete `EvidenceTarget` for every
member, together with a reference and digest for a passing integration report. Authenticate
the actor under §12.1. Require `decisions:write`, `sessions:write` and `work:read` on
all members. Bind the human attestation to the idempotency key and the full vector of
targets and integration evidence. Reject duplicates, omitted work and work from outside
the group. Vector order has no meaning.

The `WorkGroupIntegrationReport` MUST name the same session, group and exact target vector.
It MUST include the SHA-256 digest of the RFC 8785 canonical JSON array of group acceptance
criteria, a check timestamp and its verdict. Verify the digest of the report's exact
published bytes and authenticate its provenance using an operator-approved evidence
authority. Its runner binding MUST be authorized for every member by the pinned policy.
The factory MUST verify that the report is available from the configured authority,
was checked no later than acceptance and is a pass over all group criteria for
those exact source revisions. Treat the URL as a bound
evidence reference. A caller-supplied report or a set of independent passing delivery checks
does not establish integration evidence.

Before committing, check every member against §4.4. Every member MUST still be delivered,
quiescent, eligible for acceptance and have an open reviewable delivery whose
verified revision key matches its target. Check all gates and verify that no applicable halt or interruption blocks
acceptance. Compare and serialize factory state with source observations and member
decisions. A changed head or plan, a closed or previously applied delivery, an incomplete member,
or missing or failed integration evidence returns 409. Emit no member or group acceptance
on failure. A source check attests to the observed head at the time of the check. It
provides no lock across external source systems.

Commit the immutable group acceptance and all individual acceptances as one factory
transaction. In the factory log emit each `work.accepted` immediately followed by its
verified `human.touch` of type `approve`, using the same group command ID and human
identity for every pair. Each work event and acceptance read model carries the
`group_acceptance_id`. Include the integration report reference in each member’s
`evidence_refs`. The group record freezes each work and run ID, evidence target,
acceptance ID and review URL. In the same transaction enqueue one session
`work_group.accepted` event carrying the group and acceptance IDs. The client can fetch
the completed group from that event. A retry of the same command returns the original
receipt, and a different attempt to accept a completed group returns 409. Metrics continue
to count individual work acceptances. The group is no additional accepted unit.

##### Applying deliveries outside the factory

Group acceptance records approval of a specific tested result. The source system or
control-plane client owns application, ordering and deployment. Before applying each
delivery, the client SHOULD verify the accepted revision and use a conditional application
operation when the source supports one. [\[20\]](#src-20) Deliveries can be applied
independently. After a partial application, report the actual delivery observations
through §9.1 and surface remaining deliveries as pending. A delayed observation of an earlier merge is accounted
for by its source time under §9.1. The group acceptance stays immutable. SFaaS does
not roll back external writes or represent partial application as a completed release.

<a name="discovery"></a>

## 8. Discovery and the Factory Descriptor

Every factory publishes a descriptor at the well-known URI `/.well-known/sfaas`. [\[5\]](#src-5)
Discovery is at the HTTPS origin root, for example
https://factory.example.com/.well-known/sfaas, never at base_url + /.well-known/sfaas. The
descriptor identifies one security-isolated logical factory and its stable event_source. For
multiple factories on one origin, clients MAY start from explicitly configured descriptor URLs;
the well-known URL is the default entry point. OAuth token endpoints and the exact audience come
from this descriptor. Descriptor URLs and any redirects require an administrator-approved
origin. A self-hosted factory MAY serve discovery and its API on private HTTPS reachable by its
authorized clients. Limits, retention, hosting and inference disclosures, and contract URLs are
mandatory. `data_handling.factory_hosting` and `data_handling.regions` describe the factory
runtime. `data_handling.model_inference` lists each permitted inference placement with its
hosting mode, serving operator and regions, including any fallback that can receive work data.
`self_hosted` means the organization using the factory operates that component on infrastructure
it controls. `managed` means another organization operates it on that customer's behalf. The
factory and model may use different modes. auth.scopes lists factory capabilities independently
of an individual caller's grants. It MUST include the x-required-scope for every available core
operation, including the read scopes. SSE and subscription operations are available according to
event_delivery. A factory MAY also advertise extension scopes. Discovery exposes no tenant
secrets. A factory MUST NOT mix tenants into the same visible log, snapshot or identifier
namespace.

```json
{
  "sfaas_versions": [
    "0.1"
  ],
  "descriptor_version": "desc_4",
  "factory_id": "fct_4A8P",
  "name": "Example Factory",
  "base_url": "https://factory.example.com/sfaas",
  "event_source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
  "unit_classes": [
    "U0",
    "U1",
    "U2"
  ],
  "profiles": {
    "build": "external"
  },
  "source_kinds": [
    "git"
  ],
  "change_request_kinds": [
    "github_pull_request",
    "gitlab_merge_request"
  ],
  "event_delivery": [
    "poll",
    "sse",
    "webhook"
  ],
  "event_retention_days": 90,
  "idempotency_retention_seconds": 86400,
  "snapshot_ttl_seconds": 900,
  "auth": {
    "methods": [
      "oauth2_client_credentials"
    ],
    "issuer": "https://auth.example.com",
    "token_url": "https://auth.example.com/token",
    "audience": "https://factory.example.com/sfaas",
    "scopes": [
      "events:read",
      "work:read",
      "work:write",
      "decisions:write",
      "bindings:write",
      "policy:read",
      "policy:write",
      "jobs:report",
      "deliveries:report",
      "signals:write",
      "signals:attribute",
      "control:write",
      "subscriptions:write",
      "waivers:write",
      "bindings:read",
      "subscriptions:read",
      "signals:read"
    ]
  },
  "limits": {
    "max_parallel_runs": 20,
    "max_request_bytes": 1048576,
    "max_event_bytes": 65536,
    "max_page_size": 1000
  },
  "data_handling": {
    "factory_hosting": "managed",
    "regions": [
      "eu"
    ],
    "model_inference": [
      {
        "hosting": "managed",
        "operator": "example-provider",
        "regions": [
          "eu"
        ]
      }
    ],
    "training_use": false,
    "evaluation_use": false,
    "other_retention_days": 0
  },
  "schema_url": "https://raw.githubusercontent.com/darkfactories/sfass/main/schema.json",
  "openapi_url": "https://raw.githubusercontent.com/darkfactories/sfass/main/openapi.json",
  "measurement_profiles": [
    {
      "profile_id": "software-quality",
      "profile_version": "1",
      "follow_up_days": 30,
      "required_signal_kinds": [
        "revert",
        "corrective_change",
        "incident",
        "reopen",
        "deploy_failed"
      ],
      "required_human_inputs": [
        "clarify",
        "review",
        "approve",
        "reject",
        "merge",
        "edit",
        "rerun",
        "configure",
        "cancel",
        "halt",
        "resume",
        "attribute",
        "waive"
      ]
    }
  ]
}
```

<a name="external"></a>

## 9. Working With External Systems

<a name="source-adapters"></a>

### 9.1 Source

The factory reads and stages source changes through registered source bindings. Resolve
and pin an immutable base at intake. Produce a reviewable delivery, such as a hosted
change request or a retained artifact in an authorized review system. The factory
MUST NOT apply a delivery to the source of record or deploy it. The client reports
external application, closure or candidate updates through
`/v0/deliveries/{delivery_id}/observation`. An update names the latest known revision
key and the new key in `new_head_sha`. The factory assigns the next
`delivery_revision` and uses `observed_at` as its source timestamp. Before acceptance
it invalidates stale gates and reopens delivered work. Later observations preserve
any recorded acceptance.

A descriptor lists `source_kinds` and `change_request_kinds`. A source binding can set
`source_kind` to an advertised kind. The default for an omitted source kind is
`git` and it is valid only when the descriptor advertises Git. Read models and
binding events preserve the effective kind for newly created source bindings.
Built-in source kind identifiers are `git`, `svn` and `folder`. Use a reverse-DNS identifier
for other adapters and document their external source verification. A binding's
HTTPS endpoint can be the source service itself or an approved adapter gateway.

Git uses its immutable commit object IDs in the v0.1 fields `base_sha`,
`head_sha`, `new_head_sha` and `merge_commit`. For a non-Git adapter each of these
fields is the lowercase 64-hex SHA-256 digest of a `SourceRevisionManifest` encoded
as RFC 8785 canonical JSON. The manifest identifies the source kind, stable repository
identity, workspace path, immutable source revision or retained candidate identifier
and the SHA-256 digest of the exact snapshot bytes. The adapter MUST make those bytes
and the matching manifests available to authorized verification and runner paths for
the declared retention period. It MUST never bind a mutable reference to a previously
recorded key. For SVN use the repository UUID, path and pinned operative revision for
a source snapshot. A staged change can use an immutable review artifact that identifies
the materialized candidate bytes. A naked SVN revision number is not a wire revision
key. [\[21\]](#src-21)

A delivery's `change_request_url` points to the external review resource. Factories
declare and record its `change_request_kind` when creating a delivery and preserve
the kind in reads. Existing records may omit it. Examples are `github_pull_request`,
`gitlab_merge_request` and `review_artifact`. A review artifact can be a retained
candidate or patch with an authorized review URL and enough evidence to verify what
will be applied. `branch` is optional metadata when the adapter exposes a staging branch. The adapter verifies changes,
closure and external application of each candidate. The existing `merged` status and
`delivery.merged` event mean verified incorporation into the source of record. For
SVN the adapter verifies the incorporated revision against the exact delivered
candidate and reports the resulting manifest key in `merge_commit`.
[\[22\]](#src-22)

For closure without application, the observation MUST name the latest recorded delivery revision
and key. Verify against the bound source that the review resource closed without application and that
the closure did not predate that head. In one transaction emit delivery.closed and set
DeliveryState.status to closed with merge null. If this is the candidate of work in delivered
state, follow delivery.closed with work.failed, reason delivery_closed, in the same transaction
and with the same commandid. Clear the current target and retain the evidence. If it is not the
delivered candidate, closure leaves the work state unchanged. Live work may use another open
delivery. Closure after acceptance preserves the immutable acceptance. A closed delivery is
final for this protocol: further updates or merges, conflicting observations and closures of
stale revisions return 409. Identical retries emit nothing. Use a new change request and
delivery ID to continue from a closed change request, and new work if the original work is
terminal.

An application observation may name the latest revision or a retained historical revision with
a matching key. The factory MUST verify incorporation of that candidate against the supplied
applied source revision key. The merge cannot precede the source update that introduced the revision. For a
historical revision the observed_at of the merge MUST precede the observed_at of the source
update that superseded it. Verify both against source evidence. Retain the revision heads,
source update times and plan provenance needed for this check while the delivery is retained. An
unknown revision, mismatched head, unverified ordering or conflicting application returns 409.
Repeating the same observation is a no-op. reported_human is asserted for human-touch accounting
and confers no decision authority.

Emit delivery.merged for the matched revision. Its acceptance_id_at_merge is the matching
immutable acceptance whose accepted_at precedes or equals the source observed_at, or null when
none exists. Pin the measurement_plan of the run that produced that revision or, for an
externally changed revision that has no run, the classification plan effective when the revision
was first recorded. Keep the immutable record in DeliveryState.merge and mark the delivery
merged. The top-level revision and head still describe the latest recorded head. A late merge
records evidence for the historical revision without rewinding that head or an existing
acceptance. Reject further updates to that delivery with 409. Ungrouped work stays delivered
and may still be accepted when the source applied its exact current delivered candidate. For
other live work, including any unaccepted group member, emit `work.failed` with reason
`merged_before_acceptance` in the same transaction as `delivery.merged`. Request interruption
of any active attempt and report its effects as for cancellation. Keep an existing terminal state.
A subsequent edit to the applied code starts new work. A repair may name the applied revision as
its `unaccepted_delivery` subject (§7.3). A later acceptance cannot reclassify the first application.
If the application was discovered late, issue an updated report based on its source timestamp and preserve all evidence
(§11). The base revision is resolved once at intake and recorded in work.received. Mutable labels
MUST NOT substitute for immutable source keys. Destroy ephemeral working copies at rejection,
cancellation, failure or acceptance; reopen creates a fresh checkout. Other retention must be
disclosed in the descriptor. Evidence references must remain accessible to authorized clients
for at least the event retention period, with content digests for verification.

<a name="source-management"></a>

#### 9.1.1 Source management profile

`profiles.source_management` lists supported `providers` and `origins` and enables operations
marked `x-sfaas-profile: source_management`. A factory implementing both profiles also provides
workspace selection. An unsupported source management profile returns 404 for its operations.
An unsupported provider, source kind or origin for registration returns 409 `unsupported_source`.
`git`, `github`, `gitlab` and `bitbucket` are Git provider identifiers, including Atlassian
Bitbucket Cloud and Data Center. `svn` identifies a Subversion provider. `filesystem`
identifies directory snapshots with source kind `folder`. Provider identity selects an
adapter. The factory still validates the source and grants through that adapter. [\[23\]](#src-23)

**Register and list sources.** `POST /v0/sources` registers one source and creates one
ordinary source binding in the same transaction. The new source ID is that binding's
`source_binding_id`. Emit `binding.created`. Discovery, policy and session workspaces
continue to use that ID. A remote source may select an assigned private repository grant
(§9.1.2), or specify an operator-approved HTTPS URL with an optional operator-configured
`credential_ref`. A local source specifies an operator-approved
`root_id` and a relative directory path. Resolve the real path within that root before each
access and enforce the binding's access rules. Support local Git or SVN through approved
adapters. A plain directory is frozen as an immutable snapshot. The binding endpoint for a
local source or an upload is an authorized HTTPS adapter endpoint. Keep host paths, private
locators and credentials out of events and source reads. Legacy source bindings appear in
source reads with safe operator metadata, or the binding ID as their display name and the
generic provider of their configured adapter. Revoke a source through the ordinary conditional
binding deletion. Revocation fences further use, including workspace selections and new work.

**Import a directory.** A control panel can package a selected directory as a ZIP and send
its exact bytes to `POST /v0/source-imports` with `Content-Type: application/zip` and
`SFaaS-Archive-Hash: sha256:<lowercase hex digest>`. The descriptor advertises limits for
compressed and expanded bytes. Return 415 for an unsupported media type, 413 for a limit
violation and 400 for a malformed archive or a mismatch in the archive hash. Extract regular
files and directories into an isolated location. Reject escaping or duplicate normalized paths,
links, special files and version control metadata. Treat uploaded files as data. The receipt
contains the archive and snapshot hashes, an opaque import ID and its expiry. Only the
principal who uploaded it or a principal explicitly assigned the import can use that receipt to
register a source. Registration with `origin.kind: upload` consumes the receipt atomically with
binding creation and retains the snapshot. An expired, inaccessible or consumed import returns
409 `source_import_unavailable`. An exact retry returns the original receipt under §7.1.

**List and manage refs.** `GET /v0/sources/{source_binding_id}/refs` lists refs the
factory can resolve. A ref carries an opaque ID, name, kind, scope and exact `head_sha`.
`scope=factory` lists factory-local refs. `scope=upstream` lists refs from the bound source.
A Git adapter can return branches and tags. An SVN adapter can expose configured paths with
their pinned operative revisions. A directory can expose named immutable snapshots. A ref ID
is scoped to a source and is never reused. If `default_ref_id` is set at registration, it identifies
a listed ref. With no source default, a client can select an explicit ref or a retained revision.
The factory uses the adapter's default only where that adapter defines one. When a configured
default ref becomes unavailable, clients must choose an explicit revision or replace the
default. [\[24\]](#src-24)

`POST /v0/sources/{source_binding_id}/refs` can create a factory-local Git branch at an
exact retained `base_sha` or capture a named snapshot of a bound local `folder`. Reject an
existing factory `(kind, name)` with 409 `source_ref_conflict`. A new snapshot captures the
local directory again and has its own immutable key. `DELETE .../refs/{ref_id}` removes a
factory ref from future selection. Reject deletion of an upstream ref or the configured default;
select a replacement default first. Deleting a ref preserves pins already held by sessions, work,
evidence and accepted deliveries within retention. `PUT .../default-ref` selects a listed ref
for future workspace creation. An unknown or ineligible selection returns 409
`source_ref_unavailable`. Unsupported ref mutations return 409 `source_ref_operation_unsupported`.
The source adapter defines acceptable names. These operations only affect factory-side state.

A successful ref creation, deletion or default change increments the binding revision and emits
`source.changed` atomically. Use `If-Match` with the revision from the source read. The
creation receipt returns the new revision alongside the created ref. The default and delete
responses return the resulting source and its `ETag`. A no-op default selection preserves the
revision. `ref_id`
in `source.changed` identifies the affected ref. Ref creation also carries its `ref` projection.
Serialize these mutations with binding revocation. Failed or repeated commands do not duplicate
ref changes. Remote changes can affect subsequent listings and selection, while a previously
pinned revision stays immutable. No operation changes the remote default, writes to the remote
repository or switches a shared checkout.

**Read and authorize.** Source and ref reads require `bindings:read`. Registration, import and
ref mutations require `bindings:write`, plus assignment to the addressed resources. The source
and ref lists use §7.5 stable cursors and apply authorization and filters before pagination.
Order sources by `source_binding_id`. Order refs by `kind`, `name` and then `ref_id`. Use
ascending UTF-8 byte order for these keys. `as_of_sequence` is the factory log high-water mark;
freeze source ref results for the pagination view even if upstream changes without advancing it.

<a name="private-source-access"></a>

#### 9.1.2 Private repository access

A factory advertising `profiles.source_management.private_access: true` implements the
source grant operations marked `x-sfaas-requires-capability: private_access` in OpenAPI.
It advertises `source-grants:read` and `source-grants:write`.
Grant operations return 404 when the capability is absent. Grant-backed registration on a
factory with source management but without this capability returns 409 `private_source_unavailable`.

**Provision at the provider.** A repository owner or provider administrator authorizes a
factory-controlled integration or service identity for one repository. For SVN this can be one
repository path. The factory operator configures and approves an adapter connection scoped to
that resource. Its opaque `connection_id` resolves only in the factory's operator configuration.
Use an approved provider endpoint and store provider secrets in an operator-managed credential
store. Authorization dialogs and credential exchange, when used, belong to the provider and
the operator's connection setup. SFaaS carries references. Tokens, passwords, private keys,
refresh credentials and arbitrary credential URLs are invalid as SFaaS credential inputs.
Keep provider credentials inside the approved adapter. Verify each outbound destination
against the connection before attaching credentials. A redirect or a submodule in another
repository requires its own approved access.

These provider mechanisms are examples. Use the same grant contract for different editions
and operator-approved equivalents.

| Provider | Who provisions access and how | Who revokes provider access |
| --- | --- | --- |
| GitHub | A repository or organization administrator with the required installation authority grants a GitHub App access to the selected repository. The adapter uses repository-scoped installation access tokens. [\[25\]](#src-25) [\[26\]](#src-26) | The authorized GitHub administrator removes the repository from the installation or suspends or uninstalls the installation as appropriate. Revoking one issued token alone does not remove the ability to mint a replacement. |
| GitLab | A project Maintainer or Owner, where supported, provisions a project access token or approves an equivalent project-scoped identity. Source checkout and review API access may require different permissions. [\[27\]](#src-27) | The authorized project administrator revokes the token or removes the identity's project access. |
| Atlassian Bitbucket | A repository administrator provisions a repository access token in Cloud or an appropriately scoped HTTP access token in Data Center. Grant repository and review permissions separately where supported. [\[28\]](#src-28) [\[29\]](#src-29) [\[30\]](#src-30) | The repository or project administrator revokes the corresponding token or removes the provider-side grant. |
| SVN | The server administrator grants a dedicated service identity HTTPS access and limits it with repository or path authorization. [\[31\]](#src-31) | The SVN administrator removes the identity's path or repository permission and disables or rotates the credential as needed. |

**Publish in SFaaS.** A principal with `source-grants:write` and explicit management authority
for the connection calls `POST /v0/source-grants`. Send the `connection_id`, requested permissions,
assigned authenticated factory principals and an optional grant expiry. Verify human context
for a human-initiated command (§12.1). Check that the caller may delegate those permissions
to the named principals. Verify upstream identity and current read access to the exact approved
repository or SVN path. Issue the grant only when its requested permissions are a subset of the
operator-approved permissions available through the connector. `read` is required. `stage`
authorizes staging proposed source changes. `review` authorizes publishing or updating review
deliveries. The work policy and binding restrictions still apply. The effective expiry is at
most the connection's authorization expiry, if declared. Rotating a short-lived provider
credential preserves the grant when its principal, upstream target and approved scope remain the
same. A credential's short lifetime does not by itself set grant expiry.

Return the assigned `grant_id`, scope, safe repository label and effective expiry through
`SourceGrant`. Emit `source_grant.created`. Keep connection IDs, credentials, principal
assignments and private repository locators out of the grant read model and event data.
An inaccessible connection returns 403. An ineligible connection or permission set returns
409 `source_grant_unavailable`. A temporary upstream verification failure returns 503 and
creates no grant.

**Add from the control panel.** A client with `source-grants:read` lists its authorized grants
through `GET /v0/source-grants`. Only principals assigned to use or manage a grant can read it.
An unknown or inaccessible grant read returns 404. The list uses §7.5 stable cursors, filters by
`status` (default `active`) and orders by ascending ASCII `grant_id`. Use the selected grant's
provider and source kind in `POST /v0/sources`, with `origin: {"kind":"remote","grant_id":"…"}`.
The client also needs `bindings:write` and assignment to use the grant. Management access
alone confers no right to bind it. Resolve the repository and optional path from the grant.
A grant-backed origin forbids a URL or `credential_ref`. The binding and source read models
retain the grant link as `source_grant_id` and `grant_id`, respectively. The binding endpoint
is the factory's authorized HTTPS adapter endpoint. Bindings cannot delegate grant-backed source
use to principals outside the grant's assignments. Workers and runners receive only the scoped
authorization needed for admitted work. Before durable registration, verify that the grant is current, the
adapter still has the approved access and the submitted provider and source kind match.
For an unknown, inaccessible, expired or revoked grant, a mismatch or a verified upstream
access loss, return 409 `source_grant_unavailable` without disclosing repository existence.
Return 503 on temporary verification failure and create no binding. An existing raw-URL
registration with `credential_ref` remains available for explicitly operator-assigned legacy
connections under the same authorization and revocation rules for their binding. An origin
without either a grant or a credential reference uses public access only.

**Revoke.** To remove one source from the factory, revoke its binding through
`DELETE /v0/bindings/{binding_id}` using a preview token from §9.1.7. Other bindings
and the grant remain usable by their assigned
principals. A direct revocation sets `revocation_cause: direct` and is terminal for that binding.
The same conditional DELETE can permanently revoke a binding already fenced by its grant.
Advance the binding revision and emit `binding.revoked` with the direct cause. A new command
against a directly revoked binding returns 409. To revoke the factory's grant and every binding using it, a principal with
`source-grants:write` and management authority calls `DELETE /v0/source-grants/{grant_id}`
with the grant revision from `GET /v0/source-grants/{grant_id}` as `If-Match` and a
`SFaaS-Preview-Token` issued under §9.1.6. An unknown or
inaccessible grant returns 404. Missing or stale revisions return 428 or 412 respectively.
A new revoke command against a grant already revoked returns 409 `source_grant_revoked`.
Exact retries use §7.1 and return the original receipt.

Serialize grant revocation with grant-backed registration and with admission of new effects.
In one transaction, permanently fence the grant, advance its revision and emit
`source_grant.revoked`. Revoke all active bindings linked to it in ascending binding ID order,
advance each binding revision and emit `binding.revoked` carrying outstanding effect IDs,
`revocation_cause: source_grant` and the terminated `source_grant_id`. Preserve the cause in the
binding and source read models for as long as the binding is retained. A previously recorded
revocation qualifies as grant-induced only when retained state or its audited causal event
establishes that origin. Treat an unknown cause as ineligible for replacement.
Use the same command ID when present and set `causationid` to the grant revocation event on
each binding revocation. The receipt returns the revoked grant and exactly those binding IDs.
Expiry or verified
provider-side access removal applies the same fence as soon as the factory learns of it, with
reason `expired` or `provider_revoked` and actor `system`. The first committed fence is final.
The factory MUST check grant state and expiry on each new use, including credential issuance,
source content or ref reads, intake and run starts. Re-verify provider access before a new run
uses the source, including when its inputs are cached. If the check is temporarily unavailable,
defer the run until access is verified or its ordinary budget is exhausted. Distinguish verified
access loss from a failed request or an expired short-lived credential that can be refreshed.

Stop issuing or refreshing credentials for revoked use. Invalidate cached authorizations and
block any new effects using the grant, including use of cached source snapshots that depended
on it. Recheck session read authorization across all its workspaces and apply the disclosure
and stream rules of §9.1.4 when access is lost. Fence attempts that rely on the grant for their
own source, a pinned prerequisite input, or access to their session by their admitted
principal. In the revocation transaction, request interruption and any job cancellations with
`binding_revoked` for affected active runs that have not already begun quiescing. If several
revoked bindings cause the same interruption, use the lowest binding ID in ascending ASCII
order as its causal event. Retain unresolved effects through confirmed quiescence under §7.2.
Preserve accepted history and audit metadata subject to its
own authorization. Content and cached artifacts that relied on the revoked grant require another
independent authorization to be served. Neither expiry nor revocation reassigns work to another
credential. Recovery for an active grant is defined in §9.1.3. An operator can attach a new
grant to a source fenced by its grant under §9.1.4. The factory receipt confirms the local fence only. To end upstream access, the provider administrator also removes the grant at
the provider. The control panel presents provider revocation as a separate action.

<a name="source-connection-health"></a>

#### 9.1.3 Source access state and reconnection

`GET /v0/source-grants/{grant_id}` and `GET /v0/source-grants` include `access` on
each `SourceGrant`. The control panel joins `Source.grant_id` to this projection. A source
with a directly revoked binding displays as removed even when other bindings can use the grant.
A source fenced by its grant can display that the grant ended and offer replacement under §9.1.4.
`SourceGrant.status` remains the lifecycle state. A grant with impaired access stays in
the `status=active` list so the control panel can offer recovery. Reads are subject to §9.1.2
authorization. A source whose grant metadata the caller cannot read can be displayed with
access details unavailable.

| `access.state` | Meaning | `access.reason` |
| --- | --- | --- |
| `connected` | The approved connection verified access. | `null` |
| `reconnect_required` | The current credential cannot be used and automatic renewal could not restore access. An operator can verify a replacement. | `credential_expired`, `credential_rejected` or `permissions_insufficient` |
| `verification_unavailable` | The factory could not check access because the provider or adapter was temporarily unavailable. | `provider_unavailable` |
| `revoked` | The grant is terminally revoked under §9.1.2. | `factory_revoked`, `provider_revoked` or `expired` |

`access.observed_at` records when the current projection was established.
`access.credential_expires_at` is the known expiration of the current credential that an
operator may need to replace, or `null` when the date is unknown, the credential is renewed
automatically, or the grant is revoked. `SourceGrant.expires_at` is the independent grant
authorization deadline. The factory persists the transition when it learns that access has
changed. Before reporting `connected` or authorizing new use, process any known expiration
of an operator-managed credential. The view and its grant revision are read atomically.
Cursor pages retain the pinned listing view under §7.5. Fetch the individual grant for the
latest state before a conditional action.

A successful automatic renewal under the same approved connection preserves the grant and its
linked bindings. Start with automatic renewal where the provider supports it. A short-lived
GitHub App installation token can be reissued while the installation still authorizes the
repository. Project or repository tokens can require operator rotation and connector updates.
SVN credentials are replaced through the configured service identity and adapter.
[\[26\]](#src-26) [\[32\]](#src-32) [\[33\]](#src-33)

When automatic verification establishes a different access state, reason or exposed credential
expiry, increment the grant revision and emit `source_grant.access_changed` with the new
projection. A successful recheck can return a degraded grant to `connected`. A routine check
or automatic refresh with identical published values preserves the revision and the observation
time. A terminal fence uses `source_grant.revoked` and projects `revoked` with the event's time
and reason. A single credential rejection, including HTTP 401 or 403, is insufficient proof of
provider authorization removal. Use the revocation path only for confirmed loss of the
underlying permission or the grant's authorization deadline. Treat a rejected token or missing
credential permissions as recoverable when the underlying permission is still available or
its removal is unconfirmed. Keep provider diagnostics, credentials and connection handles out
of read models and these events.

**Reconnect or rotate.** The factory operator first provisions or refreshes the credential
through the approved provider and connector workflow. To switch to a new approved connection or
recheck the existing one, use `PUT /v0/source-grants/{grant_id}/connection` with its opaque
`connection_id`. The caller needs `source-grants:write`, management authority on the grant and
assignment to the proposed connection. Use `If-Match` from the grant read and the usual
idempotency and human-context rules (§7.1 and §12.1). Send the established connection handle
only. A planned rotation can be submitted while the grant is connected.

Verify the proposed connection against the same approved provider instance, stable repository
identity and exact repository path. Verify all permissions already assigned on the grant and
ensure the connection's authorization covers the grant's remaining lifetime. An explicitly
approved change of service identity can satisfy these checks. Reconnection preserves the
grant ID, assigned principals, permissions and authorization expiry, and all existing binding
IDs, refs, workspace pins and work history. Serialize the update with grant revocation and
credential use. Check `If-Match`, active grant status, authorization deadlines and the verified
connection generation again at commit. A result from a superseded credential or connection
generation cannot overwrite the access state or authorize a new effect.

A successful replacement or explicit recovery advances the grant revision, emits
`source_grant.reconnected` and returns the connected projection with its new ETag. A successful
recheck of the same installed connection with unchanged published access values is a no-op.
An absent or stale `If-Match` returns 428 or 412. An absent or inaccessible grant returns 404,
and a caller without the required management authority returns 403. An incompatible proposed
connection or a revoked or expired grant returns 409 `source_grant_reconnect_ineligible`.
Temporary verification failure returns 503. A failed candidate leaves the installed connection
and its access state unchanged. A terminally revoked grant cannot be reactivated through this
operation. Exact retries replay the original result under §7.1.

**Effects and retries.** Before admitting new grant-backed use, require verified authorization
and a usable credential, even for cached inputs. If access cannot be verified,
defer eligible admitted work under its existing wall-clock budget. A registration requiring
access returns the errors in §9.1.2. When credential loss establishes `reconnect_required`,
fence new effects and invalidate unused authorizations for affected active attempts in the same
transaction as the access transition. Request interruption and any job cancellations with
reason `source_access_unavailable` and the `source_grant_id`. This applies to the work's own
source and to prerequisite inputs that use the grant. Link requests to the access change using
`causationid`. Already authorized effects continue to count until confirmed terminal under
§7.2. A temporary verification outage fences new grant use while verification is unavailable.
It does not itself require interruption of an already authorized attempt.

Reconnection or automatic recovery makes waiting work eligible under its ordinary policy,
budget, dependency, halt and predecessor-quiescence checks. A quiescing attempt completes
interruption before a new attempt starts. Preserve delivered candidates and existing evidence.
The ordinary exact source and gate checks still apply to acceptance and new dependent runs.
A grant outage alone does not change a candidate's revision or supersede an acceptance.

<a name="source-grant-replacement"></a>

#### 9.1.4 Replace an ended grant on an existing source

After a grant's expiry or revocation, use §9.1.2 to obtain provider approval and publish a
new factory grant. A retained source with `status: revoked` and
`revocation_cause: source_grant` is eligible for replacement. The control panel can offer
**Replace access** on that source and let the operator select an assigned active grant.
A source whose binding was directly revoked stays revoked. The old grant remains terminal.

Use `PUT /v0/sources/{source_binding_id}/grant` with the proposed `grant_id` and `If-Match`
from `GET /v0/sources/{source_binding_id}`. Require `bindings:write`, management authority
for the addressed source and assignment to use the proposed grant. Apply the idempotency and
human-context rules in §7.1 and §12.1. Verify all of the following before committing:

- The current binding was fenced by revocation of its currently linked grant. The referenced
  grant is still revoked.
- The proposed grant is different, active, unexpired and verified usable at its provider.
- The proposed grant covers the exact same provider instance, stable repository identity and
  repository path. Verify these against the factory's durable source identity, including an SVN
  path when applicable. A display name, branch name or matching URL alone is insufficient.
Serialize replacement with direct binding revocation, grant revocation and admission of new
source effects. Recheck the binding revision, grant eligibility and verified connection
version at commit. In one transaction set the existing binding to `active`, clear the revocation
cause, replace its grant link and advance its binding revision. Emit `source.grant_replaced`
with that binding ID, previous and new grant IDs, the new revision, selected access mode and
effective permissions. A historical event that omits both access fields represents preserve mode.
Keep principal assignments out of the event. Return the updated
`Source` and its ETag. Other bindings and both grants keep their existing state. The API
preserves the source binding ID, retained refs and default selection, session membership,
workspace pins, work records, deliveries, evidence and acceptance history.

A missing or stale precondition returns 428 or 412. An absent or inaccessible source returns
404. A caller without management authority for the source returns 403. An ineligible binding
or proposed grant, including an unassigned grant, returns 409
`source_grant_replacement_ineligible` without revealing private grant or repository details.
A temporary provider verification failure returns 503. Rejected requests leave the binding and
both grants unchanged. Exact retries replay the original result. A new command against an
already replaced binding returns 409 until it is fenced by a subsequent grant revocation.

The new grant authorizes only new effects. Previously issued execution and source credentials
remain fenced under the old authorization, even though the source binding ID is unchanged.
Bind newly issued authorizations to the current grant and ignore late provider-access results
from the previous grant when evaluating the replacement.
Use the old context only to account for and reconcile already-authorized effects under §7.2.
**Choose the effective access.** `access_mode` defaults to `preserve`. This mode keeps the
existing source assignments and permissions. If the proposed grant lacks any of them, return
409 `source_grant_replacement_ineligible`. To accept narrower permissions or change the source
users, send `access_mode: replace`, a nonempty `assignee_principals` list and the
`preview_token` returned by §9.1.5. Check that the
caller may make those assignments on the binding and that every proposed principal is assigned
to the new grant. The list becomes the effective source assignment. The new source permissions
are the intersection of its previous effective permissions and the new grant's permissions.
Project that set in `Source.permissions` and the managed binding's source scopes.
All effective grants include `read`. Replacement does not alter policy rules or extend the
binding's capabilities. Grant assignment and source assignment are distinct. A principal that
can manage the binding still needs ordinary authorization to read or use its contents.

**Authorize history.** Replacement retains session and work records, with their original
read audiences. To read an existing session, a principal must already be authorized for that
session and retain `read` on every workspace binding. Apply this to discovery, titles, lists,
messages, uploads, work linked to the session, and live and replayed events. For work outside
a session, require the existing work read authorization and current read access to its source.
Evidence, delivery artifacts and cached bytes also require their ordinary individual access
checks. A newly assigned source user can start new authorized sessions and work. Source
assignment alone gives no access to earlier sessions, work or data. A removed principal loses
content access at commit, including to a session that also contains sources they can still read.

Enforce these checks on direct reads, session and work lists, snapshots, factory event replay,
streams, webhook delivery and artifact access. Skip unauthorized records before pagination or
serialization, terminate streams that lost access, and drop undelivered webhook events for the
removed audience. Return 404 for an inaccessible session or record where its read endpoint
hides resource existence. Reject existing list views whose access changed with
403 `list_access_changed` and invalidate affected snapshot continuations with
403 `snapshot_access_changed`. Prior delivery of data to an authorized client is outside this
revocation. Keep audit history available to principals with independently authorized audit access.

**Evaluate waiting and active work.** In preserve mode, prior work remains subject to ordinary
scheduling and authorization checks. Apply the access-reduction failure rules in replace mode.
For grant-backed work, the caller can request a subset
of its current source permissions with `WorkInput.source_permissions`. Omission pins the
currently effective source permissions. Reject this field on a source without a managed grant
with 400, and reject capabilities the caller cannot use with 403. The factory checks every
source effect against the pinned capabilities as well as current authorization and policy.
Record `source_permissions` in `work.received` and recover it with the original authenticated
`source_principal` from the receipt envelope in `WorkStateSnapshot`. Apply the same rules
for each group member. For older retained work without these fields, use the durable intake
principal and permissions from intake if available. Otherwise require the source's full
pre-replacement permission set as a conservative fallback. If the principal or fallback
cannot be established, use the unverifiable failure below.

In the replacement transaction, evaluate every affected nonterminal work item against its
original principal and pinned permissions. This includes work on the source and work in a
multi-source session whose original principal loses access to that session. An item remains
eligible if its principal retains the applicable source and session access and all its pinned
permissions still apply. It can start or retry under ordinary budget, policy, dependency,
halt and predecessor-quiescence checks. The new grant is used only for new effects.

If the original authorization no longer suffices, fence the work and emit `work.failed`
with reason `source_access_reduced`, the affected `source_binding_id` and
`source_access_failure` of `principal_removed`, `permissions_removed` or
`authorization_unverifiable`. Prefer `principal_removed` when both changes are proven.
Interrupt any affected active attempt that is still running and request job cancellation
with the same reason and binding ID. Preserve accounting for outstanding effects through
quiescence and resolve obsolete escalations. Link derived events to `source.grant_replaced`
with `causationid` and the same command ID. Apply the dependency failure rules in §7.6.5.
Keep prior candidates, evidence and terminal history. A new assignee can submit new work
with their own authorization. The factory does not transfer a prior submission to them.

<a name="source-grant-replacement-preview"></a>

#### 9.1.5 Preview a source grant replacement

The control panel can call `POST /v0/sources/{source_binding_id}/grant/preview` with
`If-Match` from the source read and the proposed `grant_id`, `access_mode` and
`assignee_principals` as applicable. Require the same scope, source management authority and
grant assignment as replacement. Apply the same eligibility checks and errors. The preview
is a read-only POST. It requires no idempotency key or human attestation and emits no events.
Perform eligibility verification without writing authorization, source or work state.
A preview does not reserve the state used to compute its result.

Compute the full impact from one consistent view using §9.1.4 and the dependency rules
in §7.6.5. Compare the proposed session audience with the audience that could read under
the previous binding's assignments and permissions. Disregard the ended grant's fence for
that baseline comparison only. Apply current session membership and authorization for every
other workspace in both views. This identifies participants who would lose the ability to
regain access when the source is restored. The previous grant remains unusable.

Return the effective source permissions, `source_revision`, `grant_revision`, an opaque
`preview_token`, `expires_at`, and only the impact details the caller is entitled to inspect.
`session_access_losses` lists session IDs with the principals who would lose access to each
session. Omit a session unless the caller has explicit authorization to inspect its audience
metadata across all workspace bindings. This can be an independently assigned audit or
access-management authorization that applies during an access fence. `work_stops` lists work
IDs, current states and failure reasons for nonterminal work that would fail directly or
through a dependency. Include a dependency's work ID only when the caller can inspect it.
Each work row needs authorization to inspect that work's status metadata, including any
applicable session limits. A `bindings:write` grant alone supplies no such read authority.
Return neither protected titles, prompts, artifacts or evidence nor counts of hidden rows.
Order rows by ascending ASCII session or work ID and each principal list by ascending ASCII
principal. The response has `visibility: authorized_only`. The control panel presents this
limit to the operator even when both lists are empty.

A token is bound to the replacement operation, logical factory, authenticated principal, source binding and
revision, replacement grant and revision, normalized proposal and complete impact including
undisclosed rows. Normalize omitted `access_mode` to `preserve` and treat assignee order as
irrelevant. Bind the caller's disclosure authorization as well. The token must not reveal
any hidden data. Expire it within five minutes and no later than the new grant's authorization
expiry. Issuing more than one preview creates no source or work effects.

For `PUT /v0/sources/{source_binding_id}/grant`, `access_mode: replace` requires
`preview_token`. Absence returns 400 `source_grant_preview_required`. A preserve request can
also include a token. After checking ordinary resource authorization and `If-Match`, recheck
the caller, proposal, authorization and full impact for a supplied token under the same
serialized preconditions as replacement. If the grant, plan,
relevant state, disclosure authorization or predicted outcomes have changed, or the token
is expired, mismatched or invalid, return 409 `source_grant_preview_stale` and make no
changes. A stale `If-Match` still returns 412. A temporary provider verification failure
returns 503. A fresh preview can reflect the new state.
After a successful check, apply the replacement and its derived work transitions together.
An exact retry of a completed mutation replays its original receipt under §7.1.

<a name="source-grant-revocation-preview"></a>

#### 9.1.6 Preview a source grant revocation

Use `POST /v0/source-grants/{grant_id}/revocation/preview` with `If-Match` from the
current grant read. This read-only request has no body. Require `source-grants:write` and
management authority for the grant, as for manual revocation. An unknown or inaccessible
grant returns 404. Missing or stale preconditions return 428 or 412. A revoked or effectively
expired grant returns 409 `source_grant_revoked`. Compute the outcome from factory state
without contacting the provider. The preview emits no events, makes no grant, binding or
work changes, and reserves no state. It requires no idempotency key or human attestation.

From one consistent view, identify the active bindings linked to the grant and evaluate
revocation of those bindings. Compare each affected session's present audience with the
audience that could read it after the fence. Apply membership and read authorization for
every workspace in both views. List only participants who currently have access and would lose
it. Determine which runs would be interrupted by §9.1.2, including runs on another binding
when an input or the admitted principal's session access relies on the grant. Include each
affected attempt once. Terminal attempts are outside the preview. An affected run already
quiescing continues to quiesce under its existing interruption.

Return the grant ID and revision, the token and expiry, `session_access_losses`, and
`run_interruptions`. An interruption row gives the work and run IDs, the current state,
and `request_interruption` for a running attempt or `continue_quiescing` for one already
quiescing. A request to interrupt does not prove that the run or its effects have stopped.
A pure revocation fences otherwise eligible waiting work while authorization is unavailable.
Ordinary budget and work rules still apply. The preview does not report a terminal failure
for waiting work merely because the grant would end.

Use the disclosure rules of §9.1.5 for session audience metadata. Include a run row only
when the caller may inspect the work and run status under their current authorization,
including any session access limits. Explicit audit or access-management authorization can
permit that metadata during an access fence. Return `visibility: authorized_only` and
omit hidden IDs, content and counts. Keep this disclosure limit visible in the control panel
even for empty results. Sort sessions and their principal lists by ascending ASCII ID. Sort
runs by work ID and then run ID in ascending ASCII order.

Bind the opaque token to the manual revocation operation, factory, principal, grant and
revision, the complete impact and the caller's disclosure authorization. Include the affected
binding IDs and revisions, all session losses and all affected run states and outstanding
effects, including information excluded from the response. A token must not reveal hidden data.
Its lifetime is at most five minutes and ends no later than the grant's authorization expiry.
A replacement preview token cannot confirm a revocation.

To confirm, send the token as `SFaaS-Preview-Token` on `DELETE /v0/source-grants/{grant_id}`
along with the same grant revision in `If-Match`. Missing a token returns 400
`source_grant_revocation_preview_required`. After normal authorization and concurrency checks,
revalidate the token and recompute the full effect in the same serialized transaction as the
revocation. An expired or invalid token, a change to disclosure authorization, or a change to
the full effect returns 409 `source_grant_revocation_preview_stale` without applying the
command. A stale `If-Match` still returns 412. The client can obtain a fresh preview and ask
the operator to confirm it. An exact completed retry returns the original receipt under §7.1.
Automatic expiry and verified provider-side access removal continue to fence immediately
under §9.1.2, without a preview.

<a name="source-binding-revocation-preview"></a>

#### 9.1.7 Preview removal of one source

Use `POST /v0/bindings/{binding_id}/revocation/preview` to preview a permanent, direct
revocation of a binding of kind `source`. It is available for core source bindings, including
those registered without the source management profile. Send `If-Match` with the binding
revision from `GET /v0/bindings` or the ETag from the source read when available. Require
`bindings:write` and management authority over the addressed binding. An unknown or inaccessible
binding returns 404. Missing or stale revisions return 428 or 412. A non-source binding or
one already directly revoked returns 409 `binding_revocation_ineligible`.

This is a read-only POST with no body, idempotency key or human attestation. Compute the
impact from consistent factory state. The preview emits no events and changes or reserves no
state. It requires no provider calls. Consider the fence of this binding only. The shared grant,
other bindings and their own authorizations retain their current state, even when they refer to
the same repository. A different binding does not substitute for a workspace or pinned input.

Use the audience, interruption, disclosure and sort rules of §9.1.6 with this single binding
as the target. Include session participants who would lose read access across their workspaces.
Include runs on the target binding and runs on other bindings when a pinned input or the
admitted principal's access to the session relies on the target. Other runs can continue.
When the source is already fenced by its grant, confirming direct removal makes that fence
permanent. The preview shows no additional session losses or run interruptions for that case.

Return the binding ID and revision, `preview_token`, `expires_at`, `visibility: authorized_only`,
`session_access_losses` and `run_interruptions`. Keep the same session and active run row
shapes as §9.1.6. Bind the token to the single-source removal operation, factory, principal,
binding and revision, its full impact including undisclosed rows and outstanding effects,
and the caller's disclosure authorization. Expire the token within five minutes.

Confirm with `DELETE /v0/bindings/{binding_id}`, using the binding revision in `If-Match` and
the token in `SFaaS-Preview-Token`. A source DELETE without a token returns 400
`binding_revocation_preview_required`. Omit the token for other binding kinds and apply their
ordinary conditional revocation rules. Only a token from this operation can confirm removal.
After normal authorization and concurrency checks, recheck the full impact and token in the
same serialized transaction as the removal. A changed impact or disclosure authorization,
or an expired, mismatched or invalid token, returns 409 `binding_revocation_preview_stale`
without applying the command. A stale `If-Match` still returns 412. Exact completed retries
return their original receipt under §7.1.

Invalidate authorizations scoped to the removed binding. Advance that binding's revision
and emit `binding.revoked` with `revocation_cause: direct`. In the same transaction fence the
affected work, request interruption of the affected running attempts, and cancel their
outstanding jobs with `binding_revoked` and the binding event as cause. Keep attempts already
quiescing under their existing interruption. Account for unresolved effects until quiescent.
Queued work that requires the removed binding cannot start under its old authorization.
The ordinary budget rules and history authorization continue to apply. The factory leaves
shared provider credentials and the grant available to their other authorized bindings.

<a name="source-binding-batch-revocation-preview"></a>

#### 9.1.8 Preview and confirm removal of several sources

Use `POST /v0/bindings/revocations/preview` with a `bindings` array containing 2 to 50
entries. Each entry contains `binding_id` and its current `revision` from `GET /v0/bindings`
or the source read when available. A binding ID MUST appear only once, including when
entries name different revisions. The selection is an unordered set. Return 400 for an
invalid or duplicate selection. This is a read-only POST with no idempotency key or human
attestation. It emits no events, makes no changes and reserves no state.

Require `bindings:write` and management authority over every selected binding for both the
preview and confirmation. If any selected binding is unknown or inaccessible, return 404
without reporting which one. Each entry must be an active source binding or a source already
fenced by its grant, as in §9.1.7. On preview, an ineligible binding returns 409
`binding_revocation_ineligible`. If any selected revision is stale, return 409
`binding_revocation_selection_stale`. The per-binding revisions in the request are the
concurrency preconditions for the whole selection.

Compute the joint effect from one consistent view. Compare the current session audience
with the audience after fencing all selected active bindings together. Report each affected
session once and each principal once per session, including for sessions using several
selected sources. Evaluate active runs under §§9.1.6–9.1.7 against the union of the newly fenced
bindings and report each affected work and run pair once. An already-quiescing attempt keeps
its existing interruption. A grant-fenced binding that becomes permanently revoked adds no
new session loss or run interruption. Apply the same disclosure and sorting rules as §9.1.6
and return the selected binding IDs and revisions in ascending ASCII ID order. Keep the
control panel's authorized-only disclosure notice visible even if both impact lists are empty.

Return an opaque `preview_token` valid for at most five minutes. Bind it to the batch removal
operation, factory, authenticated principal, exact set of selected IDs and revisions, full joint
impact and disclosure authorization. Include undisclosed session and run effects and unresolved
effects on the selected bindings in that comparison. Tokens for direct removal of one source,
source grant replacement or source grant revocation cannot confirm this operation.

Confirm with `POST /v0/bindings/revocations`, the same selection in the body and the token
in `SFaaS-Preview-Token`. Use `Idempotency-Key` and the ordinary human-context rules.
A missing token returns 400 `binding_batch_revocation_preview_required`. After normal
request and resource authorization, recheck all revisions, eligibility, the token, disclosure
and the joint impact in the same serialized factory transaction as removal. If the selection,
a revision, authorization to inspect the impact or the effect changed, or if the token is
invalid or expired, return 409 `binding_batch_revocation_preview_stale`. A failed request
removes no binding and initiates no interruption. A new preview can reflect the current state.
An exact completed retry returns the original receipt under §7.1.

When confirmation succeeds, directly revoke the complete selection and invalidate its
binding-scoped authorizations in one transaction. Advance every selected binding revision
and emit all `binding.revoked` events in ascending ASCII binding ID order with one command
ID. Request interruption once per affected running attempt and cancellation once per
outstanding job of that attempt.
If several newly revoked bindings cause the same interruption or cancellation, use the
lowest applicable binding ID in ascending ASCII order as its causal event. Apply the ordinary
quiescence, budget and retained history rules of §9.1.7. The operation leaves all source grants
and unselected bindings in place. A run on an unselected binding may still be affected through
its session or its pinned inputs. Return one `SourceBindingBatchRevocationReceipt` with the
command ID, last committed sequence and all revoked binding IDs and their new revisions in
ascending ASCII ID order.

<a name="source-grant-batch-replacement-preview"></a>

#### 9.1.9 Preview and confirm replacement of several source grants

Use `POST /v0/sources/grant-replacements/preview` to evaluate 2 to 50 source replacements
as one operation. Each entry in `sources` names a `source_binding_id`, its current
`source_revision` from the source read, the proposed `grant_id` and the access plan from
§9.1.4. A source must appear exactly once, including when its proposed grant or revision
differs between entries. Return 400 for malformed or duplicate selections. The selection is
unordered. Omitted `access_mode` means `preserve`. Assignee order is irrelevant.

Require the source management profile with private access, `bindings:write`, management
authority over every selected source and assignment to use its proposed grant. Apply the
source identity, grant eligibility and assignment checks of §9.1.4 independently to each pair.
A grant can serve several selected sources if it meets those checks for every one. If any
resource is inaccessible, use the ordinary authorization errors, with no partial result or
private details. For preview, a stale source revision returns 409
`source_grant_batch_selection_stale`. Other ineligible pairs use 409
`source_grant_replacement_ineligible`. Temporary verification failures return 503. The
preview is read-only. It requires no human attestation or idempotency key and changes no
state, reserves no state and emits no events.

Calculate the full joint effect using one consistent view. As in §9.1.5, ignore the ended grant
fences for the selected sources when computing the prior audience. Apply each selected source's
prior assignments and permissions in that baseline and all proposed assignments and permissions
in the resulting view. Keep the existing authorization rules for every unselected workspace in
both views. List each affected session and each principal losing access once. Existing audiences
and history remain subject to §9.1.4. Assignments from different sources cannot be combined
to give a user capabilities they lack on the source that requires them.

Evaluate nonterminal work once against the combined result. Apply the §9.1.4 checks on
work's own source in replace mode. For work in a shared session, evaluate loss of the original
principal's session access against the joint audience, even when its own source is unselected or
in preserve mode. Use the existing authorization-unverifiable rule for work whose intake
principal cannot be established and whose session would lose access for any participant.
Consider this an impact of the bindings causing those session losses. An affected work item
with a direct authorization failure receives `source_access_reduced` once. If several bindings
qualify, prefer a proven `principal_removed` over `permissions_removed` and use the lowest
applicable binding ID in ascending ASCII order for the selected reason. Use that binding ID
and its `source.grant_replaced` event as the direct cause. For remaining work that would stop
through dependencies, apply §7.6.5 to the union of direct failures and report each resulting
failure once. Prior history remains intact. Eligible work still obeys budget, dependency,
policy, halt and predecessor-quiescence checks.

Return the selected sources with current source and proposed grant revisions and resulting
permissions in ascending ASCII source binding ID order. Return `session_access_losses`,
`work_stops`, `visibility: authorized_only`, an opaque `preview_token` and `expires_at`.
Use the sorting and disclosure rules of §9.1.5. Hidden rows and hidden prerequisite IDs remain
subject to those rules. Keep the disclosure notice visible even if both impact lists are empty.
Bind the token to the batch replacement operation, factory, authenticated principal, normalized
source and grant assignments, current revisions of all selected sources and proposed grants,
full joint impact including hidden rows, and disclosure authorization. Include the affected work
states and outstanding effects that the command would fence in that comparison. Expire the
token within five minutes and no later than the earliest selected grant's authorization expiry.

Confirm with `POST /v0/sources/grant-replacements`, the same plans in the body and one
`SFaaS-Preview-Token` from the batch preview. Use `Idempotency-Key` and the ordinary human-context
rules. A missing token returns 400 `source_grant_batch_preview_required`. After normal
request and resource authorization, recheck every source, grant, plan, token and the full joint
impact in the same serialized factory transaction as replacement. If any revision, plan,
relevant authorization or effect changed, or if the token is invalid or expired, return 409
`source_grant_batch_preview_stale`. Tokens for single-source replacement or for revocation
cannot confirm the batch. A failed request makes no access, work or run changes. Obtain a fresh
preview when the previous one is stale. An exact completed retry returns the original receipt
under §7.1.

On success, apply all replacements in one transaction. Advance every selected binding
revision and emit `source.grant_replaced` in ascending ASCII binding ID order under one
command ID. Record the direct and dependency work transitions, effect fences and any new
interruption or cancellation requests in that transaction. Apply §7.6.5 ordering to affected
work and request interruption at most once per running attempt. Continue accounting for
already-authorized effects under the original context. Return one
`SourceGrantBatchReplacementReceipt` with the command ID, last committed sequence, and all
updated source IDs, new binding revisions and new grant IDs in ascending ASCII source ID
order. The previous grants remain terminal and the proposed grants retain their own state.

<a name="source-mixed-changes-preview"></a>

#### 9.1.10 Preview and confirm mixed source changes

Use `POST /v0/sources/changes/preview` to evaluate one unordered `sources` selection of
2 to 50 actions covering at least two of these action kinds.

- `add` takes a client-chosen `client_ref` and a `source` using the ordinary `SourceInput`
  from §9.1.1. The reference correlates this entry with its result within the plan.
- `remove` takes `source_binding_id` and its current `source_revision` for permanent
  direct removal under §9.1.7.
- `replace_grant` takes `source_binding_id`, `source_revision`, `grant_id` and the access
  plan from §9.1.4. Omitted `access_mode` means `preserve`.

Existing binding IDs and addition references must each be unique in their respective
sets. An upload import can appear only once. Return 400 for malformed or duplicate
selections. The order of the selection and of any assignees is irrelevant.

Require the source management profile with private access, `bindings:write` and management
authority over every selected source. Require assignment to use each proposed grant and
apply its exact source identity, scope and eligibility checks. Apply the same origin,
authorization and registration checks to each addition as `POST /v0/sources`, including
approved local roots, remote endpoints, grant assignments and active upload imports.
Check authorization over the whole selection before disclosing impact. Apply the ordinary
resource authorization and eligibility errors in §§9.1.7–9.1.9 without partial details. A stale source revision at preview
returns 409 `source_batch_change_selection_stale`. Temporary provider verification failures
return 503. The preview is read-only. It requires no human attestation or idempotency key
and changes no state, reserves no state and emits no events. Preview assigns no binding
ID and consumes no import. An addition cannot stand in for an existing workspace or
pinned input, even when it points to the same repository or uses the same grant. Existing
sessions, history and work retain their authorized associations. A newly registered source
is available for subsequent authorized session or work creation.

Compute the joint effect from one consistent view. For the comparison baseline, disregard
the ended grant fences of sources selected for replacement only, using their previous access.
Keep the current state of sources selected for removal and of unselected sources in that
baseline. In the resulting view, apply all replacements and all removals together. Report each
session once and each principal losing access once per session. A replaced source can regain
access while a session using that source still loses access because another workspace was
removed. Retained history remains subject to ordinary read authorization.

Apply the failure rules of §9.1.9 to access reductions caused by the replacement plans,
evaluating those plans together against the baseline with removal targets still in their
current state. This isolates replacement-induced failures from the authorization fences of
permanent removals. Apply §7.6.5 to their dependency failures. For other nonterminal work,
apply the removal rules of §§9.1.7–9.1.8 to its own source, pinned inputs and original
principal's shared session access. Report work that must wait because of removal as
`work_waits`. Include work waiting for a prerequisite that is blocked by removal under
§7.6.5. Waiting work retains the ordinary budget and authorization rules. A work item that would
fail under the replacement or dependency rules appears only in `work_stops`. Removing a
binding already fenced by its grant introduces no additional removal effects.

Report each affected active run once. A running attempt that belongs to work that would fail
uses the failure's cause for interruption. Other running attempts affected by a removal use
`binding_revoked` and the lowest applicable newly revoked binding ID in ascending ASCII
order. Already-quiescing attempts keep their original interruption. Preview rows expose the
current state and the action, which can be a new interruption request or continued quiescence.

Return existing source actions and revisions in ascending ASCII binding ID order, followed
by additions in ascending ASCII `client_ref` order. Include the grant revision and effective
permissions for a grant-backed addition or replacement. For an addition report its client
reference, display name, provider, source kind and origin kind. Omit origin locators,
credential references and import IDs. Also return
`session_access_losses`, `work_stops`, `work_waits`, `run_interruptions`,
`visibility: authorized_only`, an opaque `preview_token` and `expires_at`. Apply the
same sorting and metadata authorization rules as §§9.1.5–9.1.6. Work waits need work status
metadata authorization. Report no hidden counts, and redact hidden prerequisite IDs.
Bind the token to the mixed operation, factory, principal, normalized action selection,
all selected source and proposed grant revisions, disclosure authorization and full effect
including hidden rows, current run states and outstanding effects. For each addition also
bind the verified origin identity, snapshot or initial default ref state if applicable, and
any import's identity, digest and consumability. Revalidate the same registration facts at
confirmation. Expire the token within five minutes and no later than the earliest applicable
grant or import expiry.

Confirm with `POST /v0/sources/changes`, the same plans in the body and one
`SFaaS-Preview-Token` from this preview. Use `Idempotency-Key` and ordinary human context.
A missing token returns 400 `source_batch_change_preview_required`. After normal request
and resource authorization, recheck every precondition and the full effect in the same
serialized transaction as application. A changed action, origin, revision, authorization or
effect, or an invalid or expired token, returns 409 `source_batch_change_preview_stale`.
A consumed or otherwise unavailable import
also makes a previously valid preview stale.
Tokens from the individual, removal-only, replacement-only or grant revocation flows
cannot confirm a mixed operation. A failed request makes no access, work or run changes.
An exact completed retry returns the original receipt under §7.1.

On success, apply the entire selection in one transaction. Advance every selected binding
revision. In ascending ASCII binding ID order emit `binding.revoked` with the direct cause
for removals and `source.grant_replaced` for replacements. Register additions and emit
`binding.created` in ASCII `client_ref` order, assigning fresh source binding IDs at
revision `"1"`. Consume any uploads in that same transaction. Use one command ID for all
of these events. Record work failures, effect fences and new interruption and cancellation
requests in that transaction. Use the causal rules above and the dependency order of §7.6.5. Issue at most one
interruption per affected running attempt and one cancellation per affected outstanding job.
Preserve unselected bindings, grant states and retained history. Continue accounting for old
effects until quiescent. Return one `SourceBatchChangeReceipt` with the command ID, last
committed sequence and one result per selected action in the same order as the preview.
Include each resulting source binding ID and revision, the grant ID where applicable, and
for additions the `client_ref` that identifies the new binding. A failed operation creates
no bindings and consumes no imports.

### 9.2 Build and test runners

Under the external profile, the factory emits `job.requested` and waits for `job.completed`. A
runner — or an explicitly authorized relay on its behalf — acknowledges start through the job's
`/started` endpoint and posts its final result to `/v0/jobs/{job_id}/result`. The factory *MUST
NOT* treat a job as passed on timeout. Under the internal profile, the factory runs the job
itself and emits the same events with runner `system` as runner identity and the reserved
runner_binding_id `internal`, so a client sees no difference in shape. A job_id is assigned to
one runner binding, head_sha, specification digest and attempt. The runner MUST execute
job.requested.head_sha, which equals the target's head_sha. Both /started and /result MUST
report that revision key and the assigned attempt. Return 409 on a mismatch without recording a start
or an authoritative result. Retry creates a new job_id. Duplicate identical reports produce no
duplicate event; conflicting reports for a normally completed job return 409. A runner result
without a start acknowledgement returns 409. Factory outcomes must follow the cause and state
rules in §7.2. Late terminal reports from a previously acknowledged runner after timeout,
cancellation or run interruption emit job.result_observed, return a receipt and cannot replace
the authoritative result or pass a gate. They may reconcile an unknown external effect for halt
accounting: job.result_observed explicitly sets execution_status quiescent while preserving the
original logical outcome. When a still-authorized control path confirms cancellation or
independently reconciles termination after a logical timeout/cancellation outcome, emit
job.execution_changed with execution_status quiescent, reason cancel_confirmed or reconciled and
a digested evidence reference. It also preserves the logical outcome. A cancellation request
alone changes no execution state. Each state change must be logged before appearing in a
snapshot, so replay reconstructs JobState without inferring quiescence from status error.
Duplicate late reports emit nothing further. Source/runner tokens MUST NOT authorize factory
control.

### 9.3 Deploy, runtime and monitoring

An observer assigned in the subject's pinned MeasurementPlan reports a downstream signal through
`/v0/signals`. Each signal names exactly one subject, an immutable `acceptance_id` or an
`unaccepted_delivery` identifying the revision first merged without acceptance. Deduplicate
`external_id` per authenticated observer. Verify `ref`, `external_id`, `kind` and `observed_at`
against the original record in an operator-approved source, deployment, issue or monitoring system.
A reporter can read its own signals with `signals:read`. The factory can query monitoring and
suggest links to deliveries as context (§9.5).

Downstream observers and the principals permitted to attribute signals MUST be clients or humans
outside the factory. Client policy sets `attribution_principals` in the MeasurementPlan. Bind a
signal to the applicable plan at receipt. If a first merge without acceptance is already known,
use its plan even when the signal names a later acceptance. A first merge observed after signal
receipt leaves the signal's pinned authority intact. Require membership in that pinned list,
resource assignment and `signals:attribute` before accepting a decision. A client decision's
`decided_by` equals its authenticated principal. For a
human decision through a client, require both identities in the pinned list and verify the human
decision through the trusted gateway under §12.1. In either case emit `signal.attributed` with the actual authenticated `principal`
and with `actor` equal to `decided_by`. A confirmation MUST cite the original `signal.received`
`ref` in `evidence_refs` and verify that the evidence links the defect to the exact accepted or
first-merged revision. Authorization failures return 403. Evidence that fails verification
returns 409 `unverified_signal_evidence`.

Advance `attribution_revision` with every decision, including corrections. A new confirmation or
a reconfirmation after dismissal emits `escape.recorded` with the signal's original `observed_at`
and the exact evidence target. Dismissing an active confirmation emits `escape.retracted` for the
same signal and subject. Write the attribution and its required escape event atomically. The
escape event follows that attribution in sequence, shares its `commandid` and durable record time,
and names the attribution event in `causationid`. Repeating a confirmation while it is active
emits no additional escape event. Acceptance remains immutable. Remediation uses explicitly authorized repair
work (§7.3). Multiple signals for the same accepted revision count once. Unrelated later work
and already terminal items are not reopened. Coverage is reported separately through
/v0/observations; a failed deployment alone is evidence, not proof of a code defect.

### 9.4 Model inference

The harness selects an inference deployment under operator configuration and policy. A
deployment can run in-process, through an operator-configured integration on the same host, on a
private GPU server, or behind a managed API. Register separately accessed network inference
services with a `model` binding. The factory MUST use only inference placements disclosed in the
descriptor and authorized for the work, including any fallback. Local and managed inference use
the same work, run and gate contracts and the same model usage and budget accounting. The model
serving API and hardware configuration are implementation choices.

### 9.5 MCP tools and observability

A factory MAY act as a Model Context Protocol host and use an MCP client to read resources and
invoke tools on an approved MCP server. [\[6\]](#src-6) A factory that registers HTTPS MCP
endpoints through `mcp` bindings MUST advertise `profiles.mcp: true`. If this flag is absent or
false, registering an MCP binding returns `409 mcp_unavailable`. An operator can also configure
a local MCP adapter, for example over stdio, under the same policy and effect rules. SFaaS
clients continue to submit work over HTTP and follow the CloudEvents log. MCP support is
optional for conformance.

For example, an OpenTelemetry Collector exports traces, metrics and logs to a monitoring
backend. [\[9\]](#src-9) An MCP server can expose read-only queries over that backend, such as
fetching errors from a release window. The factory MUST authorize the binding or local adapter
and specific tools or resource reads in policy before invocation. Record effects as
`agent.action` and apply the normal budget, cancellation and halt rules. Acknowledging an MCP
cancellation request leaves the effect unresolved until terminal evidence is available. Keep raw
telemetry behind access-controlled references. If the results are to count as downstream
evidence or observation coverage, an authorized observer must report them through `/v0/signals`
or `/v0/observations`, as appropriate. The pinned observer and attribution rules still apply.

### 9.6 Scheduled work

An external scheduler or control-plane client with `work:write` can submit a new work item to
`POST /v0/work` on a schedule or alert. Use one `Idempotency-Key` per occurrence and reuse it
for retries within the factory's retention window. Each occurrence that submits work goes
through normal intake, policy and budgeting. For example, a daily schedule can submit work to
investigate a recurring error, and an agent can use MCP to query the relevant traces during that
run. A periodic collection job that only polls telemetry can publish signals or coverage through
an authorized observer without creating work. The scheduler owns timing and overlap policy. An
asynchronous MCP Task tracks one request, while a schedule decides when to submit the next work
item. [\[14\]](#src-14)

<a name="multi"></a>

## 10. One Client, N Factories

The protocol is designed so that a single client can run many factories side by side — from
different vendors, or several instances of one. To make that possible:

- Each logical factory MUST have a globally unique, stable factoryid and event_source. A client
  keys objects by (factoryid, id), and deduplicates events by (source, id). Endpoint moves MUST
  preserve identity; replacement logs MUST receive a new identity.
- Each factory has its own `sequence`. A client keeps one replay cursor per factory and merges
  streams by `time` for display.
- Routing is the client's job. The descriptor tells it which factories accept which unit
  classes; the protocol never routes work between factories.
- Policy is set per factory. A client that wants one policy everywhere pushes the same policy to
  each.
- Metrics are compared only with matching class definitions, observation windows, coverage and
  work-size distributions. Unit class alone does not make workloads equivalent.

<a name="metrics"></a>

## 11. Metrics Derived From Events

A client calculates these metrics from a complete event interval plus declared observation
coverage. This provides reproducible calculations, not proof of truthful or complete factory
reporting. Publish the source factory, frozen unit class, cohort dates, sample size, observation
cutoff, coverage and missing data. Filtered, expired or discontinuous logs MUST be marked
incomplete.

| Metric | Computed from | Why it matters |
| --- | --- | --- |
| Unattended duration | Contiguous, explicitly bounded intervals with active work and no applicable human.touch; gaps in event or human-input coverage make the interval unknown | Report active duration, wall duration, observation bounds and interruptions separately |
| 30-day escape rate | Distinct eligible accepted revisions with a confirmed escape observed within 30 days ÷ eligible accepted revisions in the fully observed mature cohort; first merges without prior acceptance are disclosed separately forever | Pin the full measurement plan; report counts, dates, coverage and pending attributions |
| Human touches per unit | Distinct touch events attributed to each acceptance cycle; report unallocated factory-wide touches separately | Include operator input and manual external edits; never hide failed or cancelled work |
| Auto-acceptance share | Distinct acceptances granted by policy ÷ all distinct acceptances in the cohort | Describes acceptance mode; does not prove a Level of Darkness |
| Lead time | First work.received → first work.accepted; reopened-cycle times reported separately | Avoid counting a reopened item as a new initial delivery |
| Throughput | Distinct work items first accepted per period and frozen unit class; accepted revisions reported separately | Separate linked repairs from new intent; preserve the original acceptance denominator |
| Usage per accepted unit | Non-overlapping usage_id deltas across all runs, including failures and reopens; divide by distinct accepted work items in the stated work cohort | Report unsuccessful work and costs by currency; missing usage is unknown |
| Halt time | Matching halt_requested → halted by operation_id; incomplete outcomes and outstanding effects reported separately | Only a fully quiescent scope contributes a successful halt duration |

The descriptor publishes immutable MeasurementProfile definitions. The per-class client policy
selects a MeasurementPlan with one profile, the exact `downstream_observers` and `human_observers`
responsible for evidence, and the `attribution_principals` who may confirm or dismiss signals.
Classification, each run, each acceptance and the first-merge record pin the applicable plan.
The acceptance's measurement_plan MUST equal that of its accepted run; its target identifies
that run's plan_revision. The default profile software-quality / 1 requires all five core
downstream signal kinds and every human touch type listed in the schema, with 30-day follow-up.
Factories MUST publish and support it; custom profiles use another identity or version. The same
profile ID/version MUST always have identical content. Policy changes leave previously recorded
measurement plans and attribution assignments unchanged.

For the 30-day rate, exclude revisions whose first merge has acceptance_id_at_merge null,
including revisions later accepted. Then choose acceptances in [cohort_start, cohort_end), with
cohort_end at least 30 days before the observation cutoff. Deduplicate by (factoryid,
delivery_id, delivery_revision), and use its first acceptance as the start of follow-up. Count a
revision at most once if any non-retracted confirmed signal was observed in [accepted_at,
accepted_at + 30 days). Separate mature but partially observed revisions, immature revisions and
pending attributions; do not quietly remove them from a headline rate. With zero mature, fully
observed revisions the rate is unknown. Use observation_cutoff as the inclusive upper bound for
evidence available to this edition of the report. Coverage, acceptance, merge, signal,
attribution and retraction events used for the calculation carry a factory-assigned durable
record time in the envelope time. Payload timestamps such as observed_at, accepted_at and
merged_at place evidence in source time. An event recorded after the cutoff cannot change this
edition, even if its payload refers to time inside the cohort. To include a later report,
attribution, retraction or merge, issue a restatement with a later cutoff and preserve the
source observation timestamp. Select the work.accepted and delivery.merged events recorded by
the cutoff before deriving either cohort. A late merge cannot reclassify an acceptance in an
earlier edition. A receipt, acceptance record or merge record by itself cannot establish when it
entered the log. In factory sequence order, check each `escape.recorded` and `escape.retracted`
against its original `signal.received` and the matching external `signal.attributed` under §9.3.
Use only evidence recorded by the cutoff. A complete report requires the supporting events,
including any escape event required by an attribution. The latest confirmation still active for
each signal contributes to the count for its revision. A retraction removes that signal without
removing the revision from its cohort. A later reconfirmation can restore it in a subsequent
edition. Every report declares source_binding_ids and publishes unaccepted_merge_refs,
unaccepted_merged_count and unaccepted_merged_escaped_count. The count equals the number of
distinct listed revisions first merged in [cohort_start, cohort_end) with acceptance_id_at_merge
null, using the merge's pinned measurement plan and the same class and repository scope. The
report's measurement_plan MUST match the pinned plan of every accepted revision and every first
merge without acceptance in the report. Match the exact profile definition, both observer lists
and the attribution roster by membership. List order is immaterial. If the class, repositories and cohort dates
include multiple plans, publish separate reports scoped to each pinned plan, with their own
counts and coverage. State the plan partition when presenting all results for that scope. For
their escaped count, follow each revision in [merged_at, merged_at + 30 days), with the same
maturity and coverage requirements. Disclose immature and uncovered unaccepted merges alongside
the report; a zero confirmed count under incomplete observation cannot claim zero defects.
For an accepted revision, `escape.recorded.gate_ids` MUST equal the gate IDs in the referenced
acceptance's ordered `gates` record, including passes and waivers. Use an empty list for a first
merge without acceptance, including when a later acceptance is already known. If that first merge
is observed after the escape was recorded, keep the original event and omit the revision from
acceptance gate breakdowns in subsequent report editions. A breakdown SHOULD distinguish passes
from waivers and show reviewer or evaluation model separation using the bound verdict. A model
separation label describes the checked model versions and their recorded provenance.
Normalize every escape subject to its delivery revision, including signals originally naming a
later acceptance_id, and count each revision once. Late acceptance and delayed merge observation
cannot move it into the primary accepted cohort or erase its disclosed escape. Retractions
correct evidence, never first-merge classification.

Coverage reports declare profile_id/profile_version, coverage_type (downstream or human_input),
affected unit_classes, interval, observed kinds or human_inputs, and source binding where
applicable; from MUST precede through and neither bound may be in the future beyond five minutes
of clock tolerance. A correction supplies supersedes_observation_id and must come from the same
authorized observer for exactly the same profile ID/version, coverage_type, source_binding_id
(including absence), unit_classes, kinds, human_inputs and interval bounds. Only status and
evidence may change. The referenced report must already exist and be unsuperseded; reject
missing references, cycles, branches and changes of observer or scope. Further corrections
reference the latest unsuperseded report. Only coverage from a principal assigned in the
cohort's pinned MeasurementPlan counts. A complete escape-rate report MUST cover the full
half-open interval [cohort_start, cohort_end + follow_up_days) for every listed source binding,
designated downstream observer and required signal kind. The interval applies independently to
each binding, including periods with no accepted work. Use the same rule for unaccepted merge
disclosures. Resolve coverage corrections using only events recorded by the cutoff before
checking intervals. Each designated human observer must cover every required human input during
the claimed unattended interval. Coverage from one observer does not stand in for another's gap.
Reports must match the pinned profile ID/version. Ignore observations from unassigned
principals. A profile conflict, missing assigned report or uncovered kind prevents a complete
claim. Overlapping partial/unknown reports dominate complete claims until an explicitly
corrected observation report supersedes that report. Union adjacent or overlapping complete
intervals separately for each assigned observer, repository, class and required kind; any
remaining partial/unknown overlap within the required window prevents a complete claim. Reports
outside that window do not affect it. Human-input coverage must include external edits, merges
and factory operators. Factory-wide touches break every affected class interval; idle time is
not unattended production. Report both active processing time and the containing wall-clock
interval, with start/end bounds. Count asserted human touches conservatively; their uncertainty
cannot improve an autonomy score. Present duration based solely on factory operator evidence as
**operator-attested** and identify the observation scope. External corroboration remains open in
§15. A human-input report has kinds empty and an explicit
human_inputs list; a downstream report has human_inputs empty. For comparable 30-day escape
reports use the MetricReport shape, including measurement_plan, source_binding_ids and
observation bounds. A zero denominator or incomplete coverage forces escape_rate null and status
unknown. Pending attributions prevent a final label. A covered subset may be published only as a
separately labeled subcohort; do not describe its rate as the rate for the entire cohort.
Compare identical profile definitions across factories; observer identities may differ but their
coverage must satisfy the same requirements.

Keep three things separate: the policy's requested autonomy_target, observed human involvement,
and an evidenced claim under the [Levels of Darkness](https://darkfab.ai/whitepaper#levels). L2
includes real-time supervision and approval, which auto-acceptance statistics alone cannot
establish. L3 has human exception handling. L4 is a bounded unattended shift with people
reviewing results afterwards. L5 has automated verification and ongoing operation with people
setting goals and constraints. A finite event sample cannot prove indefinite operation. Always
attach unattended duration, escape rate and their observation limits; the protocol does not
automatically award a level.

<a name="security"></a>

## 12. Identity, Credentials and Data

Clients authenticate to a factory with OAuth 2.0 client credentials [\[7\]](#src-7) or mutual
TLS, as declared in the descriptor. Factories authenticate to external systems only with the
credentials supplied in bindings; those *SHOULD* be short-lived and narrowly scoped, and *MUST*
support revocation of factory access by deleting the binding. For a grant-backed source,
§9.1.2 defines grant provisioning and revocation across all linked bindings. Provider authority
is managed at the provider. A factory *MUST NOT* place credentials, secrets or source contents
in events.

### 12.1 Authorization and human identity

The OpenAPI x-required-scope applies equally to OAuth and mTLS identities. Scopes are
factory-specific; every request additionally checks resource ownership and assignments. A runner
with jobs:report may report only jobs assigned to its binding. Separate work:write,
decisions:write, waivers:write, policy:write, bindings:write, signals:attribute and
control:write; none implies another. Reads use their own scopes (events:read, work:read,
policy:read, bindings:read, subscriptions:read and signals:read); a write scope does not imply
the matching read scope, and signals:read returns only signals the principal submitted or is
assigned to attribute. A relay needs an explicit assignment and the same result constraints.
Verify issuer, audience, expiration and certificate mapping before any mutation.

Human-initiated mutations that lack a body human_context MUST supply the same JSON object in the
SFaaS-Human-Context header; specifying both locations returns 400. Gate/acceptance decisions,
waivers and escalation answers require the context in their body. This lets configuration
changes, cancellation and halt commands report actual human involvement without changing their
business payload. Automated commands omit it. Clients MUST NOT choose accepted_by, decided_by or
the authenticated principal. The factory derives those identities from verified credentials. A
human decision additionally requires human_context from an explicitly trusted identity gateway:
verify the attestation against its audit record, subject and freshness (no more than five
minutes old), and bind it to the factory, Idempotency-Key, method/path and the exact target
(including plan_revision) in the gateway's audit record. The attestation must be single-use per
idempotent command. A client-credentials token or an arbitrary human: string does not prove
human involvement. Reject unverifiable decision attestations with 403. A plan with acceptance
human requires a separate explicit accept decision from a verified human. In the same
transaction emit work.accepted with the human as actor and accepted_by, followed by one verified
human.touch of type approve whose acceptance_id identifies that acceptance. Both events MUST
share the decision's commandid and principal. A gate approval has no acceptance_id and cannot
substitute for this decision. A plan with acceptance policy also permits an automatic decision
under the pinned rule. In that case the principal is system, accepted_by identifies the policy
rule, and there is no acceptance touch.

Every actual human intervention after submission MUST emit human.touch, including operator
actions, manual external edits and merges. Include workid/workrevision/unitclass when
attributable; otherwise enumerate all affected_unit_classes. Operator identities and
gateway-verified humans have verified assurance; external observer assertions use asserted and
MUST NOT authorize a decision. Inputs that may contain code or secrets use access-controlled
question/answer/evidence references, not event bodies. Sanitize summaries, URLs and tool
targets; bindings reference a preconfigured credential store and MUST NOT cause arbitrary
credential-URL fetches.

### 12.2 Provenance and telemetry

Each delivery *SHOULD* carry provenance — which run, agent configuration and gate decisions
produced it — in a form compatible with SLSA provenance. [\[8\]](#src-8) The descriptor *MUST*
disclose factory and inference placement separately and state whether any user data is used for
training or evaluation. An accepted_by rule is an audit reference; organizational accountability
stays with the operator. SLSA-compatible provenance SHOULD identify the source base/head, run,
policy, agent configuration and exact gate evidence, but SFaaS conformance alone is not a SLSA
certification.

SFaaS events describe business-level progress. They are not a replacement for telemetry; a
factory may also export traces and metrics, for example with OpenTelemetry, [\[9\]](#src-9) and
should link them from event data where useful.

<a name="conformance"></a>

## 13. Conformance

A factory conforms to SFaaS v0.1 if it:

- publishes a valid descriptor at `/.well-known/sfaas`;
- implements the core OpenAPI operations, except SSE and subscription operations when their push
  mechanism is not declared. It implements the operations of every advertised profile, including
  interaction (§7.6) and source management (§9.1.1), subject to capability and profile dependencies in OpenAPI;
- emits every event in §6 under the stated conditions, with the CloudEvents envelope in §5
  (subscription events only when it declares webhook delivery);
- emits `human.touch` for every execution-affecting human input, including its own operators';
- makes events available by replay for the declared retention period;
- stays inside the boundaries in §3: no source of record, no deploy.

Conformance is self-declared in v0.1. The supplied validator checks document shapes, references,
examples and positive/negative fixtures. It checks test evidence against pinned job
specifications, invalidation and reopening before acceptance, discovery scopes, repair subjects
and HTTP errors, delayed historical merges, closure without merge, tool effect ownership, runner
revision binding and halt ordering, plan and acceptance authority, and pinned observation coverage
as of the cutoff. It also checks authoring provenance across attempts and pinned dependencies,
frozen gate outcomes, attribution authority and model-graded evaluations. It checks dependency
cycles, retry pins, source registration, ref selections, multi-source session pagination, grant
assignment, credential recovery, grant replacement, grant revocation, source removal, batch grant
replacement and mixed source change previews. Every lifecycle trace contains full CloudEvents and is schema-validated before
order assertions against the published transition table. Traces use envelope runid and the
actual RunPredecessor proof, distinguish runner timeout from quiescence, and permit downstream
signals, attributions and escape corrections after acceptance. They check the declared work
specimen and any supplied prerequisite traces. Source evidence authenticity, authorization,
race handling and actual remote quiescence still
require behavioral testing by implementers. This release intentionally contains no reference
factory or client.

<a name="schemas"></a>

## 14. Schemas and Contract Examples

The normative [JSON Schema (2020-12)](../schema.json) defines every core event, command,
descriptor and response. The [OpenAPI 3.1 contract](../openapi.json) binds them to HTTP.
[Validated fixtures](../examples.json) accompany the [worked examples](../docs/examples.md). [Review
counterexamples](../counterexamples.json) supply named positive and negative fixtures, and
[lifecycle traces](../lifecycle-traces.json) supply valid and invalid full CloudEvent
sequences. Each example is an independent scenario; repeated IDs do not imply one shared event
history. The illustrated decision follows work.delivered at revision "24", after the gate event
shown at revision "23". Event and endpoint tables are rendered from those contracts. Shape
constraints come from the schema; cross-object and temporal invariants come from this text. Both
are required for conformance; a disagreement is a specification defect, not permission to choose
the weaker rule.

Example acceptance: tests pass for revision 1 / commit A. A new commit B produces revision 2 and
gate.invalidated. An approval for revision 1 fails with 409 stale_target. Usage and agent events
arriving meanwhile do not invalidate it. After a new run evaluates revision 2, fresh evidence
for that target permits acceptance. Retrying that acceptance with its original Idempotency-Key
returns the original receipt.

Example recovery: install all pages of snapshot S at sequence "200", replay strictly after
"200", and reconnect SSE with Last-Event-ID "215". A repeated event "215" is deduplicated; a 410
triggers a new snapshot and marks any missing historic metric interval unknown. Example halt: a
runner acknowledgement wins, the barrier fences new acknowledgements, cancellation is requested
and halt_incomplete lists the unresolved job. Reconciliation establishes quiescence and the
factory emits control.halted. No resume is accepted while that operation is incomplete.

<a name="open-questions"></a>

## 15. Open Questions

**Behavioral conformance.** Independent implementations and a future shared test suite should
exercise duplicate commands, stale approvals, late results, overlapping halts and expired
cursors. This release supplies schemas, fixtures and lifecycle trace vectors, without a
reference implementation.

**Event signing.** The webhook MAC authenticates delivery to a shared-secret holder.
Transferable signatures over individual events, including archival key discovery, remain open.

**Work item size.** A U2 change can be an afternoon or a month. Size bands or
acceptance-criteria counts are candidates.

**Context portability.** What a factory learns about a codebase is valuable. Whether and how it
can be exported when a client moves work to another factory is open.

**Corroborating unattended duration.** v0.1 permits operator-attested human-input coverage.
Whether a comparable unattended-duration claim should require an external observer and how to
represent that attestation in a machine-readable report remain open.

**Model provenance beyond version identifiers.** `separate_model` compares recorded model
versions. Whether provider, model family or training lineage should have separate disclosure
requirements, and what evidence would verify those claims, remain open.

**Beyond code.** The same shape — intent in, accepted output out, a complete event log — could
describe other virtual dark factories. This version is limited to software.

<a name="comment"></a>

## 16. Versioning and Comment

This is a draft. Factory builders, client builders and teams running agents in production are
invited to comment and to implement against it. Send comments to
[support@darkfab.ai](mailto:support@darkfab.ai?subject=SFaaS%20protocol%20v0.1) with "SFaaS" in
the subject. Breaking changes require an explicit draft version and changelog entry. Extensions
cannot redefine core types, gates or states.

| Version | Date | Changes |
| --- | --- | --- |
| v0.1 | 2026-12-01 | First public draft: CloudEvents catalogue, HTTP commands, recovery, lifecycle, halts, revision-bound evidence, human decisions, repair work and pinned observers. Factory hosting and inference are disclosed separately. MCP integrations and externally scheduled work use the existing lifecycle. Includes schemas and contract fixtures. |
| v0.1 | 2026-12-02 | Adds paginated work discovery, multi-workspace sessions, grouped acceptance and dependency pins in the optional interaction profile. Defines source adapter revision keys, review artifacts and the optional source management profile. |
| v0.1 | 2026-12-04 | Binds reviewer and model-graded evaluation disclosures to verified source provenance across runs and dependencies. Freezes gate outcomes at acceptance, pins external attribution authorities and checks downstream evidence against the system of record. |

<a name="sources"></a>

## 17. References

### 17.1 Normative references

<a name="src-1"></a>

[1] IETF, [RFC 2119: Key words for use in RFCs to Indicate Requirement
Levels](https://www.rfc-editor.org/rfc/rfc2119).

<a name="src-2"></a>

[2] IETF, [RFC 3339: Date and Time on the Internet:
Timestamps](https://www.rfc-editor.org/rfc/rfc3339).

<a name="src-3"></a>

[3] CNCF, [CloudEvents](https://cloudevents.io/) — specification for describing event data in a
common way.

<a name="src-4"></a>

[4] WHATWG, [HTML Living Standard — Server-sent
events](https://html.spec.whatwg.org/multipage/server-sent-events.html).

<a name="src-5"></a>

[5] IETF, [RFC 8615: Well-Known Uniform Resource
Identifiers](https://www.rfc-editor.org/rfc/rfc8615).

<a name="src-7"></a>

[7] IETF, [RFC 6749: The OAuth 2.0 Authorization
Framework](https://www.rfc-editor.org/rfc/rfc6749).

[10] IETF, [RFC 8174: Ambiguity of Uppercase vs Lowercase in RFC 2119 Key
Words](https://www.rfc-editor.org/rfc/rfc8174).

[11] IETF, [RFC 9457: Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457).

[12] IETF, [RFC 8785: JSON Canonicalization Scheme](https://www.rfc-editor.org/rfc/rfc8785).

[13] [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12) and [OpenAPI
3.1.1](https://spec.openapis.org/oas/v3.1.1.html).

<a name="src-17"></a>

[17] IETF, [RFC 4648: Base-N Encodings](https://www.rfc-editor.org/rfc/rfc4648).

<a name="src-18"></a>

[18] IETF, [RFC 7763: The text/markdown Media Type](https://www.rfc-editor.org/rfc/rfc7763).

### 17.2 Informative references

<a name="src-6"></a>

[6] [Model Context Protocol
architecture](https://modelcontextprotocol.io/docs/learn/architecture).

<a name="src-8"></a>

[8] [SLSA](https://slsa.dev/) — Supply-chain Levels for Software Artifacts.

<a name="src-9"></a>

[9] [OpenTelemetry Collector](https://opentelemetry.io/docs/collector/).

<a name="src-14"></a>

[14] [MCP Tasks extension](https://modelcontextprotocol.io/extensions/tasks/overview).

<a name="src-15"></a>

[15] Agent Client Protocol, [Session List](https://agentclientprotocol.com/protocol/v1/session-list), [Content](https://agentclientprotocol.com/protocol/v1/content) and [Prompt Lifecycle](https://agentclientprotocol.com/protocol/v2/prompt-lifecycle).

<a name="src-16"></a>

[16] Agent–User Interaction Protocol, [AG-UI 1.0 schema](https://docs.ag-ui.com/spec/1.0/schema) and [HTTP/SSE binding](https://docs.ag-ui.com/spec/1.0/basic/transports/http-sse).

<a name="src-19"></a>

[19] RFC Editor, [RFC Style Guide](https://www.rfc-editor.org/rfc/rfc7322).

<a name="src-20"></a>

[20] GitHub, [Merge a pull request with an expected head SHA](https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request).

<a name="src-21"></a>

[21] Apache Subversion, [Repository revisions and immutable trees](https://subversion.apache.org/faq).

<a name="src-22"></a>

[22] GitLab, [Merge Requests API](https://docs.gitlab.com/api/merge_requests/).

<a name="src-23"></a>

[23] Atlassian Bitbucket, [Refs API for branches and tags](https://developer.atlassian.com/cloud/bitbucket/rest/api-group-refs/).

<a name="src-24"></a>

[24] Git, [Reference and revision discovery](https://git-scm.com/docs/git-ls-remote).

<a name="src-25"></a>

[25] GitHub, [Reviewing and modifying installed GitHub Apps](https://docs.github.com/en/apps/using-github-apps/reviewing-and-modifying-installed-github-apps).

<a name="src-26"></a>

[26] GitHub, [Generating an installation access token](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app).

<a name="src-27"></a>

[27] GitLab, [Project access tokens](https://docs.gitlab.com/user/project/settings/project_access_tokens/).

<a name="src-28"></a>

[28] Atlassian Bitbucket Cloud, [Repository token permissions](https://support.atlassian.com/bitbucket-cloud/docs/repository-access-token-permissions/).

<a name="src-29"></a>

[29] Atlassian Bitbucket Cloud, [Revoking repository access tokens](https://support.atlassian.com/bitbucket-cloud/docs/revoke-a-repository-access-token/).

<a name="src-30"></a>

[30] Atlassian Bitbucket Data Center, [HTTP access tokens](https://confluence.atlassian.com/bitbucketserver/personal-access-tokens-939515499.html).

<a name="src-31"></a>

[31] Subversion, [Path-based authorization](https://svnbook.red-bean.com/en/1.8/svn.serverconfig.pathbasedauthz.html).

<a name="src-32"></a>

[32] GitLab, [Project access token rotation](https://docs.gitlab.com/api/project_access_tokens/#rotate-a-project-access-token).

<a name="src-33"></a>

[33] Atlassian Bitbucket Cloud, [Rotating a repository access token](https://support.atlassian.com/bitbucket-cloud/docs/rotate-an-access-token-for-a-repository/).
