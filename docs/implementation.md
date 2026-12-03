# SFaaS factory implementation guide

These patterns are informative. The [RFC](../rfcs/0001-sfaas.md) and machine
contracts define interoperable behavior. A factory can implement the patterns
inside its own runtime and harness using its existing storage and scheduling stack.

## Persist before queueing execution

Validate authorization and input, apply the idempotency key and commit the
accepted command, work records and events before acknowledging it. If work runs
through a separate queue, use a durable outbox in the same transaction. An outbox
dispatcher can retry publishing after a restart. Put stable IDs such as the work
or group ID on the queue and load the authorized prompt and media from storage
when needed.

Treat queue delivery as repeatable. A worker that claims a work item checks its
current lifecycle state, policy, budget and halt barriers before it creates a
run or begins any effect. Serialize claims for the same work item. A lease
expiring can tell the scheduler to investigate. Confirm actual terminal state
before a successor run starts when external effects may still be active.

For a work group, persist the dependency graph with the shared prompt and member
records. Queue eligible members after that transaction. Use delivered, reopened and
terminal events to wake the scheduler. A scheduler can index the graph by
prerequisite work ID to find waiting members. Independent members can run
concurrently within factory and source limits. Recheck readiness when starting
each attempt, even if a previous scheduler already queued the member. Verify the
exact prerequisite snapshot or retained artifact before handing it to the runner.
When a prerequisite changes, use the stored pins to identify affected attempts
and wait for their outstanding effects to finish before retrying. Reserve time
for an integration check over the final vector of candidate revisions.

## Prepare review deliveries with source adapters

For Git, an isolated worktree or short-lived branch per attempt can keep concurrent
work separate. The hosting adapter can open a GitHub pull request or GitLab merge
request and record the exact commit used for evidence. For SVN, a factory can use
an isolated working copy at the pinned operative revision and publish a review
artifact with the candidate snapshot and manifest. An adapter can return a
verified retained artifact to a dependent runner, including when its workspace
uses a different version control system. The adapter exposes the revision keys
and review URL defined in [RFC §9.1](../rfcs/0001-sfaas.md#source-adapters). The factory
chooses its internal working-copy, branch and review tooling.

## Provision sources and pin session inputs

Give each registered source one stable binding ID. A local directory can use an
operator-managed root. An uploaded directory can become a verified immutable
snapshot after archive validation. Keep credentials and host paths in the adapter
configuration. Use the same binding IDs in repository pickers, session creation and
session filters.

For private repositories, let the server-side control panel list grants assigned to the
authenticated principal. If the panel shares a service principal, enforce each viewer's
repository assignment at the panel before showing its label or sending an attach command.
Keep provider credentials in the connector and scope each connector to its approved
repository or SVN path. Show the factory grant state and the provider-side revocation action
in the connection details. [RFC §9.1.2](../rfcs/0001-sfaas.md#private-source-access)

For connection health, join source rows to their grant IDs and show the recorded access state.
When an operator replaces a credential, fetch the current grant and submit the approved
connection handle with its ETag. Keep the existing source in the repository picker. Let a
successor run wait for restored access and proof that the previous attempt has stopped.
[RFC §9.1.3](../rfcs/0001-sfaas.md#source-connection-health)

When a grant ends, keep its source in the repository picker and show its revocation cause.
Offer replacement for a source fenced by its grant. Fetch the source ETag before attaching
the new grant. Continue using the same source ID in session and work links.
[RFC §9.1.4](../rfcs/0001-sfaas.md#source-grant-replacement)

When replacing access with a narrower grant, have the operator explicitly confirm the new
source assignees and preview the permitted impact details before confirming. Carry the returned
token and the source ETag into the confirmed request. If the preview is stale, show a fresh
result before letting the operator confirm again. Keep the original history audience and check current read access when
serving it. Use the original work principal and pinned capabilities to decide which queued
work can resume. Apply the access change and queue decisions together.
[RFC §9.1.5](../rfcs/0001-sfaas.md#source-grant-replacement-preview)

For a manual grant revocation, show the permitted session losses and distinguish runs
that will receive an interruption request from those already quiescing. Confirm with the
grant ETag and the revocation preview token. Use run events to show when affected runs
and their effects have stopped. [RFC §9.1.6](../rfcs/0001-sfaas.md#source-grant-revocation-preview)

For one-source removal, use the binding revision and the single-source preview token.
Keep the other sources that share the grant available. Show interruptions on those sources
only when their run relied on the removed input or lost access to a shared session.
[RFC §9.1.7](../rfcs/0001-sfaas.md#source-binding-revocation-preview)

For a batch, send the complete selection and the current revision of each binding. Present
the joint impact and confirm with one batch token. Keep the selection together if a fresh
preview is needed. Use the single receipt to update the selected bindings, then use run
events to track their interruptions. [RFC §9.1.8](../rfcs/0001-sfaas.md#source-binding-batch-revocation-preview)

For batch grant replacement, present the joint preview from the factory. A shared
session's audience depends on all proposed assignments, including sources using preserve
mode. Confirm the whole source and grant selection with one token. A stale token requires
a fresh preview of the entire selection. [RFC §9.1.9](../rfcs/0001-sfaas.md#source-grant-batch-replacement-preview)

For a mixed selection, stage directory uploads before preview and assign each addition a
unique `client_ref` within the selection. Show the planned additions alongside the session
losses, terminal work stops, work that stays waiting, and active run interruptions. Confirm
the complete selection with its mixed preview token. Use the `client_ref` in the receipt to
identify each new binding. A fresh preview checks all additions again and recomputes the
joint impact.
[RFC §9.1.10](../rfcs/0001-sfaas.md#source-mixed-changes-preview)

Show factory-local branches and upstream refs with their scope and current revision.
When the operator selects a branch for one session workspace, persist its resolved
revision. Create isolated checkouts from the pins on each accepted work item.
This keeps sessions on different revisions of the same repository and lets active
runs finish against their original inputs when someone switches branches.

## Keep a durable mailbox for instructions

Use an ordered mailbox keyed by work ID and run ID. Verify the human attestation
at intake and return the queued status only after persisting the instruction,
its identity and its command ID. Consume messages in order at safe checkpoints.
Recheck the target run, authorization, halt barriers and budget before recording
application and its human touch. Complete or reject pending instructions when
the run stops. A comment belongs in the conversation store and does not enqueue
executable work.

System controls such as halt and cancellation should fence new effects
immediately in authoritative state. They should not wait behind queued prompts.
Notify workers to stop or reconcile existing effects and keep their state
visible until the factory knows the outcome.

## Separate work progress and rollout progress

Publish durable CloudEvents for execution and use the session stream for
conversation metadata. Rebuild projections from stored state and replay after
their cursors on reconnect. Keep queue lag, attempt age and unresolved effects
visible to operators. Log identifiers and safe summaries so diagnostics can be
correlated without copying prompt bodies, credentials or uploaded media into the
event stream.

For a work group, validate the entire acceptance vector, store the accepted
snapshot and publish the member and group events together. The client tracks
external application through delivery observations. Before applying each delivery,
compare the live candidate with the accepted revision and use the source's
conditional apply operation when available. Surface remaining deliveries as
pending so the operator can see which changes still need to reach their source systems.
