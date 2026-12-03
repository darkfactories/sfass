# Software Factory as a Service

SFaaS is an open protocol for AI software factories. A client submits work, configures policy,
and follows the factory’s decisions and results through a durable CloudEvents log. Teams keep
their own source hosting, runners, deployment, runtime and monitoring systems.

![SFaaS architecture showing the client, factory runtime, harness and agents, with version control, runners, model inference, deployment and monitoring connected around them.](sfaas-diagram.svg)

The factory and its model inference can be self-hosted or managed independently. Factories can
query observability backends through MCP. Schedulers submit recurring work through the SFaaS API.

[Read the SFaaS overview](docs/overview.md) or go to the first public draft,
[RFC 0001 · SFaaS v0.1](rfcs/0001-sfaas.md).

| v0.1 artifact | Contents |
| --- | --- |
| [JSON Schema](schema.json) | Events, commands and read models |
| [OpenAPI](openapi.json) | HTTP operations and response contracts |
| [Examples](examples.json) | Example messages, reports and snapshots |
| [Counterexamples](counterexamples.json) | Positive and negative contract fixtures |
| [Lifecycle traces](lifecycle-traces.json) | Complete CloudEvent sequences for replay and ordering checks |

The example factory descriptors use the raw GitHub URLs for
[JSON Schema](https://raw.githubusercontent.com/darkfactories/sfass/main/schema.json)
and [OpenAPI](https://raw.githubusercontent.com/darkfactories/sfass/main/openapi.json).
OpenAPI resolves `schema.json` relative to its own location.

## Repository layout

- [rfcs/](rfcs/) contains the normative RFC.
- [docs/](docs/) contains [worked examples](docs/examples.md) and an [implementation guide](docs/implementation.md).
- The root JSON contracts retain their published paths.
- [scripts/](scripts/) contains the fixture validator.

The optional interaction profile adds multimodal prompts, Markdown responses,
comments and instructions for an exact running attempt. Work and session lists
support server-side pagination, and a session can cover multiple repositories
and folders. A single prompt can create a [work group](rfcs/0001-sfaas.md#work-groups)
with dependencies between members and one combined acceptance covering the exact tested source revisions.
Source adapters can deliver GitHub pull requests, GitLab merge requests or review artifacts for systems such as SVN.

The optional [source management profile](rfcs/0001-sfaas.md#source-management) lets a
control panel register hosted repositories and local directories, import folder snapshots,
list and manage factory refs and pin a version for each session workspace.
[Private repository grants](rfcs/0001-sfaas.md#private-source-access) let operators assign and
revoke approved access while the control panel works with opaque grant IDs.
[Connection state and reconnection](rfcs/0001-sfaas.md#source-connection-health) let the panel
show credential issues and restore access to an existing repository.
[Grant replacement](rfcs/0001-sfaas.md#source-grant-replacement) reconnects an existing source
after its grant ends, preserving sessions and their history.
[Replacement preview](rfcs/0001-sfaas.md#source-grant-replacement-preview) shows authorized
session access losses and work that would stop.
[Revocation preview](rfcs/0001-sfaas.md#source-grant-revocation-preview) shows authorized
session access losses and runs affected by a manual grant revocation.
[Single-source removal preview](rfcs/0001-sfaas.md#source-binding-revocation-preview)
shows the impact of removing one binding while its shared grant remains available.
[Batch source removal](rfcs/0001-sfaas.md#source-binding-batch-revocation-preview) previews
the joint impact and confirms the whole selection in one transaction.
[Batch grant replacement](rfcs/0001-sfaas.md#source-grant-batch-replacement-preview)
previews joint access losses and stopped work before changing the selected grants together.
[Mixed source changes](rfcs/0001-sfaas.md#source-mixed-changes-preview) preview additions,
removals and grant replacements together and confirm them in one transaction.

## Validate the contracts

```sh
npm ci
npm test
```

The validator checks the JSON Schema, OpenAPI references, examples, counterexamples
and lifecycle traces against the files in this repository.

Use [GitHub Issues](https://github.com/darkfactories/sfass/issues) to comment on the draft.
For an interoperability issue, include the RFC section or operation and the sequence of messages
that leads implementations to differ.
