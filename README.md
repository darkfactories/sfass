# Software Factory as a Service

SFaaS is an open protocol for AI software factories. A client submits work, configures policy,
and follows the factory’s decisions and results through a durable CloudEvents log. Teams keep
their own source hosting, runners, deployment, runtime and monitoring systems.

![SFaaS architecture showing the client, factory runtime, harness and agents, with Git, runners, model inference, deployment and monitoring connected around them.](sfaas-diagram.svg)

The factory and its model inference can be self-hosted or managed independently. Factories can
query observability backends through MCP. Schedulers submit recurring work through the SFaaS API.

[Read RFC 0001 · SFaaS v0.1](RFC-0001.md), the first public draft.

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
