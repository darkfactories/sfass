# SFaaS v0.1 overview

SFaaS is the protocol between a control panel or automation client and a software factory.
The client submits work, follows progress and records decisions. The factory enforces policy,
coordinates agents, verifies results and records what happened in a durable CloudEvents log.
Teams retain their own source hosting, deployment, application runtime and monitoring.

```mermaid
flowchart LR
    client["Control panel or scheduler"] <-->|"Commands, reads, events"| factory["Factory runtime, harness and agents"]
    source["Git, SVN or directory"] -->|"Authorized, pinned input"| factory
    factory <-->|"Inference"| models["Local or managed LLM"]
    factory <-->|"Jobs and results"| runner["Build and test runners"]
    factory -->|"Review delivery and evidence"| client
    client -->|"Apply accepted change"| release["Source and deployment systems"]
    monitoring["Runtime monitoring"] -->|"Authorized signals"| factory
    factory -.->|"Optional MCP queries"| monitoring
```

Teams can host the factory and model inference independently, including running both on
their own infrastructure. The factory can run builds internally or delegate jobs to external
runners. An independent scheduler can use ordinary intake for recurring work. MCP can expose
approved tools and telemetry queries, while authorized observer reports supply runtime signals
and coverage. Those observers, and whoever confirms an escape, sit outside the factory: escapes are
measured against the system of record, not the factory's own report. Reviewer-agent gates disclose
whether they share a model with the agent that wrote the change. [Factory boundaries](../rfcs/0001-sfaas.md#boundaries) · [External systems](../rfcs/0001-sfaas.md#external)

## From sources to sessions

The optional source management profile registers Git sources such as GitHub, GitLab and
Bitbucket, SVN sources, approved local directories and staged ZIP uploads. Each registered
source has a stable **source binding ID**. An approved **grant** defines access to a private
source. The **credential** lets the connector authenticate with the provider. Operators can
inspect connection health, reconnect an expired credential under the same grant, or attach a
new approved grant to a binding whose grant has ended. Replacing a grant preserves the binding
and history. Current permissions govern who can read that history and continue work.
[Source management](../rfcs/0001-sfaas.md#source-management) · [Private access](../rfcs/0001-sfaas.md#private-source-access)

The optional interaction profile adds **sessions**. Each session can span repositories and
folders. Workspace pins resolve a ref to an exact revision, and ref switches affect future
intake. Session access requires authorization for every workspace. Work and session lists use
server-side filtering and cursor pagination. The session list can match any or all selected
sources. Prompts accept text, images and audio. Markdown responses can receive comments. A verified
human can also send an instruction to an exact running attempt.
[Listing](../rfcs/0001-sfaas.md#work-listing) · [Interaction](../rfcs/0001-sfaas.md#interaction)

## From a prompt to an accepted result

1. A **work item** targets one workspace. A **work group** links one prompt to required work
   items in multiple source bindings. Each item has its own budget, checks and run history.
2. A downstream run starts once its prerequisites have eligible, tested deliveries and
   quiescent runs. It pins their exact evidence. If a prerequisite changes, dependent work can
   wait or reopen. A terminal prerequisite failure propagates to downstream work.
3. The factory delivers a reviewable change, such as a pull request, merge request or retained
   artifact. Group acceptance records one verified human decision over all current member targets
   and passing integration evidence. The client or source system applies each accepted delivery
   and reports what happened. Deployment is external.

The event log gives the client progress, tool effects, job outcomes, gate decisions and run
interruptions. A cancellation or halt can fence new effects while existing effects are still
being reconciled. [Events](../rfcs/0001-sfaas.md#events) · [Work groups](../rfcs/0001-sfaas.md#work-groups)

## Change several sources in one confirmation

| Operator action | Effect on identity and access |
| --- | --- |
| Add a source | Creates a fresh binding ID for later authorized use. An uploaded snapshot is consumed at confirmation. |
| Remove a source | Permanently fences the selected binding. Other bindings can keep using a shared grant. |
| Replace a grant | Keeps the binding ID and reevaluates existing audiences and pending work against the new grant and access plan. |

The mixed flow accepts any two or all three action kinds in one selection. Its read-only
preview lists the planned additions and the combined, authorized view of session access losses,
terminal work stops, work that stays waiting, and active run interruptions. The operator
confirms the whole selection with one token. The factory rechecks the affected state and
applies every action atomically. If a bound fact changes, the panel needs a fresh preview for
the entire selection. A freshly added binding is available for future workspaces. Existing
workspaces keep their original binding ID even when both bindings refer to the same repository.
[Mixed changes](../rfcs/0001-sfaas.md#source-mixed-changes-preview) · [Worked examples](examples.md)

The [RFC](../rfcs/0001-sfaas.md) specifies the protocol. [OpenAPI](../openapi.json) describes
the endpoints, [JSON Schema](../schema.json) describes their data and events, and the
[implementation guide](implementation.md) covers queues, recovery and control-panel behavior.
