# SFaaS worked examples

These examples illustrate independent scenarios in [RFC 0001](../rfcs/0001-sfaas.md). The machine-readable specimens are in [examples.json](../examples.json).

## Interaction profile

### Create a session with multiple repositories and folders

```http
POST /v0/sessions
SFaaS-Version: 0.1
Idempotency-Key: create_checkout_session_1
Content-Type: application/json

{
  "title": "Checkout reliability",
  "workspaces": [
    {
      "source_binding_id": "bnd_repo_shop",
      "path": "apps/web"
    },
    {
      "source_binding_id": "bnd_repo_shop",
      "path": "packages/cart"
    },
    {
      "source_binding_id": "bnd_repo_payments",
      "path": "."
    }
  ]
}
```

The factory returns session `sess_checkout`. The two shop folders are separate workspace entries. The payments binding selects its whole repository.

### List sessions and work

```http
GET /v0/sessions?source_binding_id=bnd_repo_shop&workspace_path=apps%2Fweb&limit=1
SFaaS-Version: 0.1
```

```json
{
  "as_of_sequence": "24",
  "expires_at": "2026-12-02T09:40:00Z",
  "next_cursor": "cursor_checkout_1",
  "sessions": [
    {
      "session_id": "sess_cart",
      "title": "Cart maintenance",
      "workspaces": [
        {
          "source_binding_id": "bnd_repo_shop",
          "path": "apps/web"
        },
        {
          "source_binding_id": "bnd_repo_shop",
          "path": "packages/cart"
        }
      ],
      "created_at": "2026-12-02T09:03:00Z",
      "updated_at": "2026-12-02T09:18:00Z"
    }
  ]
}
```

```http
GET /v0/sessions?cursor=cursor_checkout_1
SFaaS-Version: 0.1
```

```json
{
  "as_of_sequence": "24",
  "expires_at": "2026-12-02T09:40:00Z",
  "next_cursor": null,
  "sessions": [
    {
      "session_id": "sess_checkout",
      "title": "Checkout reliability",
      "workspaces": [
        {
          "source_binding_id": "bnd_repo_shop",
          "path": "apps/web"
        },
        {
          "source_binding_id": "bnd_repo_shop",
          "path": "packages/cart"
        },
        {
          "source_binding_id": "bnd_repo_payments",
          "path": "."
        }
      ],
      "created_at": "2026-12-02T09:00:00Z",
      "updated_at": "2026-12-02T09:18:00Z"
    }
  ]
}
```

The same principal can list work by repository, state or session. Authentication headers are omitted in these examples.

```http
GET /v0/work?source_binding_id=bnd_repo_shop&session_id=sess_checkout&state=delivered
SFaaS-Version: 0.1
```

### Start work with an image or audio

```http
POST /v0/work
SFaaS-Version: 0.1
Idempotency-Key: checkout_image_prompt_1
Content-Type: application/json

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
  },
  "interaction": {
    "session_id": "sess_checkout",
    "workspace_path": "apps/web",
    "parts": [
      {
        "type": "text",
        "text": "Investigate the empty checkout total visible in this screenshot."
      },
      {
        "type": "image",
        "media_type": "image/png",
        "data": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQI12NIKen+DwAFBgJj1o/RmgAAAABJRU5ErkJggg=="
      }
    ]
  }
}
```

```http
POST /v0/work
SFaaS-Version: 0.1
Idempotency-Key: payments_audio_prompt_1
Content-Type: application/json

{
  "external_ref": "https://tracker.example.com/ISSUE-4813",
  "unit_class": "U1",
  "title": "Investigate the payment adapter",
  "acceptance_criteria": [
    "A failing test reproduces the bug",
    "The test passes after the fix",
    "No other test regresses"
  ],
  "source_binding_id": "bnd_repo_payments",
  "runner_binding_id": "bnd_ci_main",
  "base_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "budget": {
    "max_duration_seconds": 7200,
    "max_tokens": 100000
  },
  "interaction": {
    "session_id": "sess_checkout",
    "workspace_path": ".",
    "parts": [
      {
        "type": "text",
        "text": "Use the audio context to investigate the payment adapter. This test fixture uses a short silent WAV."
      },
      {
        "type": "audio",
        "media_type": "audio/wav",
        "data": "UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA"
      }
    ]
  }
}
```

The two requests attach separate work items to the same conversation. Each retains its selected source binding and workspace.

### Instruct an active run

```http
POST /v0/sessions/sess_checkout/messages
SFaaS-Version: 0.1
Idempotency-Key: checkout_instruction_1
Content-Type: application/json

{
  "kind": "instruction",
  "work_id": "wrk_checkout",
  "run_id": "run_checkout_1",
  "parts": [
    {
      "type": "text",
      "text": "Also check that discount codes still work."
    }
  ],
  "human_context": {
    "subject": "human:reviewer",
    "authenticated_at": "2026-12-02T09:06:00Z",
    "attestation_ref": "https://client.example.com/audit/decision_1"
  }
}
```

The immediate response records a queued instruction.

```json
{
  "message_id": "msg_instruction",
  "kind": "instruction",
  "work_id": "wrk_checkout",
  "run_id": "run_checkout_1",
  "status": "queued",
  "actor": "human:reviewer",
  "created_at": "2026-12-02T09:06:00Z"
}
```

Once the run reaches a safe checkpoint, the session stream reports the application. The factory audit log records the verified human touch on the same command.

```text
id: 3
event: message
data: {"sequence":"3","type":"instruction.status_changed","message":{"message_id":"msg_instruction","kind":"instruction","work_id":"wrk_checkout","run_id":"run_checkout_1","status":"applied","actor":"human:reviewer","created_at":"2026-12-02T09:06:00Z"}}
```

### Read the Markdown response and leave a comment

```http
GET /v0/sessions/sess_checkout/messages/msg_result
SFaaS-Version: 0.1
```

```json
{
  "message_id": "msg_result",
  "kind": "response",
  "work_id": "wrk_checkout",
  "run_id": "run_checkout_1",
  "actor": "agent:implementer",
  "created_at": "2026-12-02T09:12:00Z",
  "parts": [
    {
      "type": "markdown",
      "text": "## Ready for review\n\n- Fixed the checkout total.\n- The regression test and discount-code checks passed."
    }
  ]
}
```

```http
POST /v0/sessions/sess_checkout/messages
SFaaS-Version: 0.1
Idempotency-Key: checkout_result_comment_1
Content-Type: application/json

{
  "kind": "comment",
  "reply_to_message_id": "msg_result",
  "text": "Thanks. The testing summary is clear."
}
```

## One prompt across repositories

The checkout session includes workspace `apps/web` in the shop repository and the payments repository at `.`. Submit one prompt and two work inputs. The shop member depends on the payments source binding. The factory persists the prompt once and resolves the dependency to the payments work ID.

```http
POST /v0/sessions/sess_checkout/work-groups
SFaaS-Version: 0.1
Idempotency-Key: create_checkout_group_1
Content-Type: application/json

{
  "title": "Fix totals across checkout and payments",
  "parts": [
    {
      "type": "text",
      "text": "Fix the checkout total when the payments adapter retries a request."
    }
  ],
  "members": [
    {
      "workspace_path": "apps/web",
      "depends_on": ["bnd_repo_payments"],
      "work": {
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
    },
    {
      "workspace_path": ".",
      "work": {
        "external_ref": "https://tracker.example.com/ISSUE-4813",
        "unit_class": "U1",
        "title": "Investigate the payment adapter",
        "acceptance_criteria": [
          "A failing test reproduces the bug",
          "The test passes after the fix",
          "No other test regresses"
        ],
        "source_binding_id": "bnd_repo_payments",
        "runner_binding_id": "bnd_ci_main",
        "base_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "budget": {
          "max_duration_seconds": 7200,
          "max_tokens": 100000
        }
      }
    }
  ],
  "acceptance_criteria": [
    "A checkout using the updated UI and payments adapter retains its total through payment."
  ]
}
```

The frontend starts when the payments run has finished and delivered its current candidate with all required gates satisfied. The frontend consumes that candidate while it is still open for review. Its `run.started` data includes these exact inputs.

```json
{
  "dependencies": [
    {
      "work_id": "wrk_group_payments",
      "run_id": "run_group_payments_1",
      "target": {
        "delivery_id": "dlv_group_payments",
        "delivery_revision": 1,
        "head_sha": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
        "policy_version": "pol_3",
        "plan_revision": "2"
      }
    }
  ]
}
```

If payments replaces its candidate, the factory interrupts active frontend work or reopens its delivered result. The next frontend run waits for a new eligible input and confirmed quiescence. If payments fails terminally before the frontend starts, the frontend emits `work.failed` with these data.

```json
{
  "reason": "dependency_failed",
  "detail": "The payments changes failed before producing an eligible delivery.",
  "runs_attempted": 0,
  "dependency_work_id": "wrk_group_payments"
}
```

Read the group as deliveries become available.

```http
GET /v0/sessions/sess_checkout/work-groups/grp_checkout
SFaaS-Version: 0.1
```

| Work ID | Workspace | Review delivery |
| --- | --- | --- |
| `wrk_group_web` | `apps/web` | [GitHub pull request](https://source.example.com/shop/pull/41) |
| `wrk_group_payments` | `.` | [GitLab merge request](https://gitlab.example.com/teams/payments/-/merge_requests/42) |

The bound integration runner publishes a passing report over the two candidates and the group criteria. The reviewer sends the exact targets and the report reference. The authorization header is omitted here.

```http
POST /v0/sessions/sess_checkout/work-groups/grp_checkout/accept
SFaaS-Version: 0.1
Idempotency-Key: accept_checkout_group_1
Content-Type: application/json

{
  "targets": [
    {
      "work_id": "wrk_group_web",
      "run_id": "run_group_web_1",
      "target": {
        "delivery_id": "dlv_group_web",
        "delivery_revision": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
        "policy_version": "pol_3",
        "plan_revision": "2"
      }
    },
    {
      "work_id": "wrk_group_payments",
      "run_id": "run_group_payments_1",
      "target": {
        "delivery_id": "dlv_group_payments",
        "delivery_revision": 1,
        "head_sha": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
        "policy_version": "pol_3",
        "plan_revision": "2"
      }
    }
  ],
  "integration_evidence": {
    "binding_id": "bnd_ci_integration",
    "ref": "https://ci.example.com/evidence/checkout-group.json",
    "hash": "sha256:44e773849929da7db448ae8ef4eb33f55e67c08fe7ad1f0ec73494f59ed3e2ab"
  },
  "human_context": {
    "subject": "human:reviewer",
    "authenticated_at": "2026-12-02T10:21:00Z",
    "attestation_ref": "https://client.example.com/audit/decision_1"
  }
}
```

The response is one group acceptance linked to the two ordinary acceptances. The session stream announces it.

```text
id: 4
event: message
data: {"type":"work_group.accepted","sequence":"4","group_id":"grp_checkout","group_acceptance_id":"gacc_checkout"}
```

If a candidate revision or prerequisite pin changes before the decision, the factory rejects the entire decision. Obtain evidence for the new target set before retrying with a new command. The source systems apply the approved deliveries independently.

### Stage a candidate from SVN

The SVN adapter pins the base to the repository UUID, path and operative revision. For a staged candidate it retains the exact snapshot and publishes a review artifact. Its manifest records the candidate identifier and the digest of the snapshot bytes.

```json
{
  "source_kind": "svn",
  "repository_id": "972a477e-e74f-468f-aa03-ff45463856aa",
  "workspace_path": "trunk/payments",
  "revision": "review-payments-7",
  "snapshot_hash": "sha256:08e29d6fad3d4baef844593da9a12babd69ebf5522b1fa6d0424d0e3fc1f41a1"
}
```

The SHA-256 digest of these manifest data in canonical JSON is `9648bae8cefafb113b9b4647417f90ee18c5d1b2542bd18fdafb60d915d8986c`. The adapter uses it as `delivery.created.data.head_sha` with `change_request_kind: "review_artifact"`. The same dependency and group acceptance rules apply if a Git frontend uses this SVN candidate.

## Register and use sources from a control panel

A factory advertising `profiles.source_management` can register GitHub, GitLab, Atlassian Bitbucket, generic Git and SVN repositories through providers it supports. It can also register an approved factory directory or import a folder snapshot. The examples below omit authentication, human context and idempotency headers.

### Register a repository or directory

```http
POST /v0/sources
SFaaS-Version: 0.1
Content-Type: application/json

{
  "display_name": "Payments",
  "source_kind": "git",
  "provider": "gitlab",
  "origin": {
    "kind": "remote",
    "url": "https://gitlab.example.com/teams/payments.git",
    "credential_ref": "urn:vault:source-payments"
  }
}
```

A local registration uses an approved root ID and a relative path. For example, use the following body on the same endpoint.

```json
{
  "display_name": "Local assets",
  "source_kind": "folder",
  "provider": "filesystem",
  "origin": {
    "kind": "local",
    "root_id": "root_workspace",
    "path": "projects/assets"
  }
}
```

For upload, package the selected directory as a ZIP and POST the bytes to `/v0/source-imports` with `Content-Type: application/zip` and `SFaaS-Archive-Hash`. Then register the returned import ID with `origin: {"kind":"upload","import_id":"imp_design_assets"}`, `source_kind: "folder"` and `provider: "filesystem"`.

### Add a private repository from a grant

The provider administrator grants access to the repository or SVN path. The factory operator
puts the credential in the approved connector and publishes an assignment using its opaque
connection ID. The example uses a GitHub App connection. The same SFaaS request applies to
an approved GitLab, Bitbucket or SVN connection. For human-initiated writes supply verified
human context. Authentication and idempotency headers are omitted here.

```http
POST /v0/source-grants
SFaaS-Version: 0.1
Content-Type: application/json

{
  "connection_id": "conn_shop",
  "permissions": [
    "read",
    "stage",
    "review"
  ],
  "assignee_principals": [
    "client:checkout_panel"
  ],
  "expires_at": "2026-12-30T12:00:00Z"
}
```

The control panel lists its assigned repositories with `GET /v0/source-grants?status=active`.
Selecting a grant sends the following request. The factory resolves and verifies the approved
repository using the connection kept by the operator.

```http
POST /v0/sources
SFaaS-Version: 0.1
Content-Type: application/json

{
  "display_name": "Private github source",
  "source_kind": "git",
  "provider": "github",
  "origin": {
    "kind": "remote",
    "grant_id": "grt_checkout"
  }
}
```

### Preview removal of one source on a shared grant

Read the current binding revision from `GET /v0/bindings`. This example removes the east
binding. The west binding uses the same grant and remains available.

```http
POST /v0/bindings/bnd_worktree_east/revocation/preview
SFaaS-Version: 0.1
If-Match: "5"
```

The preview includes a run on the west binding that uses an input from the east binding.
Independent west runs and sessions that use only west stay outside the impact.

```json
{
  "binding_id": "bnd_worktree_east",
  "binding_revision": "5",
  "expires_at": "2026-12-02T09:38:00Z",
  "preview_token": "prv_remove_east_20261202_0933",
  "visibility": "authorized_only",
  "session_access_losses": [
    {
      "session_id": "sess_checkout",
      "principals": [
        "client:checkout_panel",
        "client:review_panel"
      ]
    }
  ],
  "run_interruptions": [
    {
      "work_id": "wrk_checkout",
      "run_id": "run_checkout",
      "state": "running",
      "action": "request_interruption"
    },
    {
      "work_id": "wrk_east_service",
      "run_id": "run_east_service",
      "state": "running",
      "action": "request_interruption"
    },
    {
      "work_id": "wrk_quiescing",
      "run_id": "run_quiescing",
      "state": "quiescing",
      "action": "continue_quiescing"
    },
    {
      "work_id": "wrk_session",
      "run_id": "run_session",
      "state": "running",
      "action": "request_interruption"
    }
  ]
}
```

Confirm with the same binding revision and the single-source token. Use the ordinary
idempotency and human-context headers for this mutation.

```http
DELETE /v0/bindings/bnd_worktree_east
SFaaS-Version: 0.1
If-Match: "5"
SFaaS-Preview-Token: prv_remove_east_20261202_0933
```

If the token expires or the impact changes, fetch a new preview after
409 `binding_revocation_preview_stale`. The successful command fences the east binding
and requests interruption of affected runs. The shared grant and west binding remain active.
[RFC §9.1.7](../rfcs/0001-sfaas.md#source-binding-revocation-preview)

### Remove several selected sources with one confirmation

Select the sources and read each binding revision. In this example the east and west
bindings share a grant with an unselected archive binding.

```http
POST /v0/bindings/revocations/preview
SFaaS-Version: 0.1
Content-Type: application/json

{
  "bindings": [
    {
      "binding_id": "bnd_worktree_west",
      "revision": "2"
    },
    {
      "binding_id": "bnd_worktree_east",
      "revision": "5"
    }
  ]
}
```

The joint preview lists authorized session losses and run interruptions. The session that uses
east and west appears once. The checkout run also appears once, although both bindings affect it.

```json
{
  "bindings": [
    {
      "binding_id": "bnd_worktree_east",
      "revision": "5"
    },
    {
      "binding_id": "bnd_worktree_west",
      "revision": "2"
    }
  ],
  "expires_at": "2026-12-02T09:38:00Z",
  "preview_token": "prv_remove_east_and_west_20261202_0933",
  "visibility": "authorized_only",
  "session_access_losses": [
    {
      "session_id": "sess_all_selected",
      "principals": [
        "client:checkout_panel",
        "client:ci_control"
      ]
    },
    {
      "session_id": "sess_checkout",
      "principals": [
        "client:checkout_panel",
        "client:review_panel"
      ]
    },
    {
      "session_id": "sess_sibling_only",
      "principals": [
        "client:checkout_panel",
        "client:ci_control"
      ]
    }
  ],
  "run_interruptions": [
    {
      "work_id": "wrk_checkout",
      "run_id": "run_checkout",
      "state": "running",
      "action": "request_interruption"
    },
    {
      "work_id": "wrk_dependency",
      "run_id": "run_dependency",
      "state": "running",
      "action": "request_interruption"
    },
    {
      "work_id": "wrk_east_service",
      "run_id": "run_east_service",
      "state": "running",
      "action": "request_interruption"
    },
    {
      "work_id": "wrk_joint_session",
      "run_id": "run_joint_session",
      "state": "running",
      "action": "request_interruption"
    },
    {
      "work_id": "wrk_quiescing",
      "run_id": "run_quiescing",
      "state": "quiescing",
      "action": "continue_quiescing"
    },
    {
      "work_id": "wrk_session",
      "run_id": "run_session",
      "state": "running",
      "action": "request_interruption"
    },
    {
      "work_id": "wrk_sibling_only",
      "run_id": "run_sibling_only",
      "state": "running",
      "action": "request_interruption"
    }
  ]
}
```

Confirm the complete selection with one token and one idempotency key. Supply the normal
human context for an operator's command.

```http
POST /v0/bindings/revocations
SFaaS-Version: 0.1
Content-Type: application/json
Idempotency-Key: remove_east_west_20261202
SFaaS-Preview-Token: prv_remove_east_and_west_20261202_0933

{
  "bindings": [
    {
      "binding_id": "bnd_worktree_west",
      "revision": "2"
    },
    {
      "binding_id": "bnd_worktree_east",
      "revision": "5"
    }
  ]
}
```

The receipt covers both removals. The archive binding and the grant remain available.
If one selected revision or the joint impact changes, fetch a fresh preview and confirm again.

```json
{
  "command_id": "cmd_remove_source_selection",
  "status": "applied",
  "sequence": "112",
  "revoked_bindings": [
    {
      "binding_id": "bnd_worktree_east",
      "revision": "6"
    },
    {
      "binding_id": "bnd_worktree_west",
      "revision": "3"
    }
  ]
}
```

[RFC §9.1.8](../rfcs/0001-sfaas.md#source-binding-batch-revocation-preview)

### Preview and confirm a grant revocation

To fence every source using the grant, read `GET /v0/source-grants/grt_checkout` for its ETag.
Ask the factory to preview revocation at that revision.

```http
POST /v0/source-grants/grt_checkout/revocation/preview
SFaaS-Version: 0.1
If-Match: "1"
```

The preview lists session access losses and affected runs the caller can inspect. The
quiescing run continues under its existing interruption.

```json
{
  "grant_id": "grt_checkout",
  "grant_revision": "1",
  "expires_at": "2026-12-02T09:38:00Z",
  "preview_token": "prv_revoke_checkout_20261202_0933",
  "visibility": "authorized_only",
  "session_access_losses": [
    {
      "session_id": "sess_checkout",
      "principals": [
        "client:checkout_panel",
        "client:review_panel"
      ]
    }
  ],
  "run_interruptions": [
    {
      "work_id": "wrk_checkout",
      "run_id": "run_checkout",
      "state": "running",
      "action": "request_interruption"
    },
    {
      "work_id": "wrk_dependency",
      "run_id": "run_dependency",
      "state": "running",
      "action": "request_interruption"
    },
    {
      "work_id": "wrk_quiescing",
      "run_id": "run_quiescing",
      "state": "quiescing",
      "action": "continue_quiescing"
    },
    {
      "work_id": "wrk_session",
      "run_id": "run_session",
      "state": "running",
      "action": "request_interruption"
    }
  ]
}
```

After the operator confirms, send the same grant revision and the preview token. Use the
ordinary idempotency and human-context headers for this mutation.

```http
DELETE /v0/source-grants/grt_checkout
SFaaS-Version: 0.1
If-Match: "1"
SFaaS-Preview-Token: prv_revoke_checkout_20261202_0933
```

If the token expires or the impact changes, fetch a new preview after
409 `source_grant_revocation_preview_stale`. The successful receipt lists affected bindings.
The factory continues to reconcile effects that were already in flight. To remove upstream
access too, the provider administrator removes the provider-side grant or credential.
[RFC §9.1.6](../rfcs/0001-sfaas.md#source-grant-revocation-preview)

### Check access and reconnect the same repository

Read the current grant and use its ID to show access next to the bound source. This example
shows the access fields after an operator-managed token expires. The grant remains active.

```http
GET /v0/source-grants/grt_checkout
SFaaS-Version: 0.1
```

```json
{
  "status": "active",
  "expires_at": "2026-12-20T12:00:00Z",
  "access": {
    "state": "reconnect_required",
    "reason": "credential_expired",
    "observed_at": "2026-12-03T08:00:00Z",
    "credential_expires_at": "2026-12-03T08:00:00Z"
  }
}
```

After an operator updates the credential in the connector, submit its approved connection
handle. Use the ETag from the grant read. This command uses the same authorization,
human-context and idempotency headers as the previous example.

```http
PUT /v0/source-grants/grt_checkout/connection
SFaaS-Version: 0.1
If-Match: "2"
Content-Type: application/json

{
  "connection_id": "conn_checkout_v2"
}
```

The returned grant has `access.state: "connected"` and ETag `"3"`. Its source
keeps the existing binding ID, refs and workspace pins. Any interrupted attempt must finish
quiescing before a new attempt can start. [RFC §9.1.3](../rfcs/0001-sfaas.md#source-connection-health)

### Replace an expired or revoked grant on the existing source

After the provider administrator approves access again, publish a new grant under the normal
approval flow. Read the existing source for its ETag and revocation cause. The control panel
can offer replacement when the source reports `revocation_cause: "source_grant"`.

```http
GET /v0/sources/bnd_repo_shop_private
SFaaS-Version: 0.1
```

```http
PUT /v0/sources/bnd_repo_shop_private/grant
SFaaS-Version: 0.1
If-Match: "2"
Content-Type: application/json

{
  "grant_id": "grt_checkout_replacement"
}
```

The response returns the same source ID with the new grant and ETag `"3"`.
Existing sessions refer to that source ID and keep their workspace pins. Existing work history
retains its original evidence and authorization. A directly removed source stays revoked.
[RFC §9.1.4](../rfcs/0001-sfaas.md#source-grant-replacement)

### Preview a replacement with fewer permissions or different users

Use the source ETag as above. Submit the proposed grant and assignees to the preview endpoint.
The new grant in this example allows only `read`.

```http
POST /v0/sources/bnd_repo_shop_private/grant/preview
SFaaS-Version: 0.1
If-Match: "2"
Content-Type: application/json

{
  "grant_id": "grt_checkout_replacement",
  "access_mode": "replace",
  "assignee_principals": [
    "client:checkout_panel",
    "client:other_panel",
    "client:review_panel"
  ]
}
```

The preview returns the visible impact and an expiring confirmation token. One work item
would stop because a prerequisite fails. The caller can inspect that work item while the
prerequisite ID remains private.

```json
{
  "source_binding_id": "bnd_repo_shop_private",
  "source_revision": "2",
  "grant_id": "grt_checkout_replacement",
  "grant_revision": "1",
  "permissions": [
    "read"
  ],
  "expires_at": "2026-12-20T12:20:00Z",
  "preview_token": "prv_checkout_20261220_1215",
  "visibility": "authorized_only",
  "session_access_losses": [
    {
      "session_id": "sess_checkout",
      "principals": [
        "client:ci_control"
      ]
    }
  ],
  "work_stops": [
    {
      "work_id": "wrk_dependent_review",
      "state": "classified",
      "reason": "dependency_failed"
    },
    {
      "work_id": "wrk_removed_waiting",
      "state": "classified",
      "reason": "source_access_reduced",
      "source_access_failure": "principal_removed"
    },
    {
      "work_id": "wrk_review_waiting",
      "state": "classified",
      "reason": "source_access_reduced",
      "source_access_failure": "permissions_removed"
    }
  ]
}
```

After the operator confirms the displayed impact, submit the same proposal and its token.
Use the normal idempotency and human-context headers for this mutation.

```http
PUT /v0/sources/bnd_repo_shop_private/grant
SFaaS-Version: 0.1
If-Match: "2"
Content-Type: application/json

{
  "grant_id": "grt_checkout_replacement",
  "access_mode": "replace",
  "assignee_principals": [
    "client:checkout_panel",
    "client:other_panel",
    "client:review_panel"
  ],
  "preview_token": "prv_checkout_20261220_1215"
}
```

If the token expires or the impact changes, the factory returns 409 `source_grant_preview_stale`.
Fetch a fresh preview and ask the operator to confirm it. A work item pinned to `read` remains
eligible if its original principal retains access. The old session remains visible to its original
participant who can still read both checkout and payments. [RFC §9.1.5](../rfcs/0001-sfaas.md#source-grant-replacement-preview)

### Reconnect several selected sources with one confirmation

Read each selected source revision and choose an approved replacement grant for each source.
The checkout session in this example uses both selected sources. Its old audience could
read both before the original grants ended. The preview evaluates both replacement plans
together, including work on the reports source in that shared session.

```http
POST /v0/sources/grant-replacements/preview
SFaaS-Version: 0.1
Content-Type: application/json

{
  "sources": [
    {
      "source_binding_id": "bnd_batch_web",
      "source_revision": "2",
      "grant_id": "grt_replacement_web",
      "access_mode": "replace",
      "assignee_principals": [
        "client:checkout_panel",
        "client:ci_control"
      ]
    },
    {
      "source_binding_id": "bnd_batch_api",
      "source_revision": "5",
      "grant_id": "grt_replacement_api",
      "access_mode": "replace",
      "assignee_principals": [
        "client:checkout_panel",
        "client:release_review"
      ]
    }
  ]
}
```

The preview lists effects that the caller may inspect. It reports the shared session once,
including a principal removed from both sources, and lists work that would stop after losing
session access, a permission or a prerequisite.

```json
{
  "sources": [
    {
      "source_binding_id": "bnd_batch_api",
      "source_revision": "5",
      "grant_id": "grt_replacement_api",
      "grant_revision": "1",
      "permissions": [
        "read"
      ]
    },
    {
      "source_binding_id": "bnd_batch_web",
      "source_revision": "2",
      "grant_id": "grt_replacement_web",
      "grant_revision": "1",
      "permissions": [
        "read",
        "review"
      ]
    }
  ],
  "expires_at": "2026-12-20T12:20:00Z",
  "preview_token": "prv_batch_replace_api_web_20261220",
  "visibility": "authorized_only",
  "session_access_losses": [
    {
      "session_id": "sess_joint_reconnect",
      "principals": [
        "client:ci_control",
        "client:legacy_ops",
        "client:release_review"
      ]
    }
  ],
  "work_stops": [
    {
      "work_id": "wrk_dependent",
      "state": "classified",
      "reason": "dependency_failed",
      "dependency_work_id": "wrk_permissions"
    },
    {
      "work_id": "wrk_external_session",
      "state": "classified",
      "reason": "source_access_reduced",
      "source_access_failure": "principal_removed"
    },
    {
      "work_id": "wrk_permissions",
      "state": "delivered",
      "reason": "source_access_reduced",
      "source_access_failure": "permissions_removed"
    },
    {
      "work_id": "wrk_removed_joint",
      "state": "running",
      "reason": "source_access_reduced",
      "source_access_failure": "principal_removed"
    }
  ]
}
```

Confirm the same source and grant plans using one token and idempotency key. Supply normal
human context for an operator's command.

```http
POST /v0/sources/grant-replacements
SFaaS-Version: 0.1
Content-Type: application/json
Idempotency-Key: replace_api_web_20261220
SFaaS-Preview-Token: prv_batch_replace_api_web_20261220

{
  "sources": [
    {
      "source_binding_id": "bnd_batch_web",
      "source_revision": "2",
      "grant_id": "grt_replacement_web",
      "access_mode": "replace",
      "assignee_principals": [
        "client:checkout_panel",
        "client:ci_control"
      ]
    },
    {
      "source_binding_id": "bnd_batch_api",
      "source_revision": "5",
      "grant_id": "grt_replacement_api",
      "access_mode": "replace",
      "assignee_principals": [
        "client:checkout_panel",
        "client:release_review"
      ]
    }
  ]
}
```

The receipt covers both sources. Their binding IDs and session history remain stable. If
one revision, assignment or the joint effect changes, fetch a fresh preview for the whole
selection and confirm it before applying changes.

```json
{
  "command_id": "cmd_replace_batch_access",
  "status": "applied",
  "sequence": "113",
  "sources": [
    {
      "source_binding_id": "bnd_batch_api",
      "revision": "6",
      "grant_id": "grt_replacement_api"
    },
    {
      "source_binding_id": "bnd_batch_web",
      "revision": "3",
      "grant_id": "grt_replacement_web"
    }
  ]
}
```

[RFC §9.1.9](../rfcs/0001-sfaas.md#source-grant-batch-replacement-preview)

### Add, remove and reconnect sources with one confirmation

The checkout session uses API, web and reports. Replace the ended API and web grants,
retire the reports binding, and register two sources for future work in one selection.
Stage the directory ZIP first with `POST /v0/source-imports` and use the returned import ID.
The other addition uses a private grant the operator is already authorized to assign.

```http
POST /v0/sources/changes/preview
SFaaS-Version: 0.1
Content-Type: application/json

{
  "sources": [
    {
      "action": "add",
      "client_ref": "reports_new",
      "source": {
        "display_name": "Reports for new work",
        "provider": "github",
        "source_kind": "git",
        "origin": {
          "kind": "remote",
          "grant_id": "grt_reports_shared"
        }
      }
    },
    {
      "action": "replace_grant",
      "source_binding_id": "bnd_batch_web",
      "source_revision": "2",
      "grant_id": "grt_replacement_web",
      "access_mode": "replace",
      "assignee_principals": [
        "client:checkout_panel",
        "client:ci_control"
      ]
    },
    {
      "action": "remove",
      "source_binding_id": "bnd_batch_reports",
      "source_revision": "4"
    },
    {
      "action": "replace_grant",
      "source_binding_id": "bnd_batch_api",
      "source_revision": "5",
      "grant_id": "grt_replacement_api",
      "access_mode": "replace",
      "assignee_principals": [
        "client:checkout_panel",
        "client:release_review"
      ]
    },
    {
      "action": "add",
      "client_ref": "archive_snapshot",
      "source": {
        "display_name": "Imported archive",
        "source_kind": "folder",
        "provider": "filesystem",
        "origin": {
          "kind": "upload",
          "import_id": "imp_design_assets"
        }
      }
    }
  ]
}
```

The additions appear under their `client_ref` values. At preview time, the factory
leaves the ZIP import available and returns the permitted effect on existing sessions,
work and runs. The checkout operator loses access to the shared session because its
reports workspace still points to the binding being removed. Registering the same
repository again leaves that workspace and its pinned inputs attached to the old binding.

```json
{
  "sources": [
    {
      "action": "replace_grant",
      "source_binding_id": "bnd_batch_api",
      "source_revision": "5",
      "grant_id": "grt_replacement_api",
      "grant_revision": "1",
      "permissions": [
        "read"
      ]
    },
    {
      "action": "remove",
      "source_binding_id": "bnd_batch_reports",
      "source_revision": "4"
    },
    {
      "action": "replace_grant",
      "source_binding_id": "bnd_batch_web",
      "source_revision": "2",
      "grant_id": "grt_replacement_web",
      "grant_revision": "1",
      "permissions": [
        "read",
        "review"
      ]
    },
    {
      "action": "add",
      "client_ref": "archive_snapshot",
      "display_name": "Imported archive",
      "provider": "filesystem",
      "source_kind": "folder",
      "origin_kind": "upload"
    },
    {
      "action": "add",
      "client_ref": "reports_new",
      "display_name": "Reports for new work",
      "provider": "github",
      "source_kind": "git",
      "origin_kind": "remote",
      "grant_id": "grt_reports_shared",
      "grant_revision": "1",
      "permissions": [
        "read"
      ]
    }
  ],
  "expires_at": "2026-12-20T12:19:00Z",
  "preview_token": "prv_mixed_with_new_sources",
  "visibility": "authorized_only",
  "session_access_losses": [
    {
      "session_id": "sess_archive_and_reports",
      "principals": [
        "client:checkout_panel"
      ]
    },
    {
      "session_id": "sess_joint_reconnect",
      "principals": [
        "client:checkout_panel",
        "client:ci_control",
        "client:legacy_ops",
        "client:release_review"
      ]
    },
    {
      "session_id": "sess_reports_only",
      "principals": [
        "client:checkout_panel"
      ]
    }
  ],
  "work_stops": [
    {
      "work_id": "wrk_dependent",
      "state": "classified",
      "reason": "dependency_failed",
      "dependency_work_id": "wrk_permissions"
    },
    {
      "work_id": "wrk_external_session",
      "state": "classified",
      "reason": "source_access_reduced",
      "source_access_failure": "principal_removed"
    },
    {
      "work_id": "wrk_permissions",
      "state": "delivered",
      "reason": "source_access_reduced",
      "source_access_failure": "permissions_removed"
    },
    {
      "work_id": "wrk_removed_joint",
      "state": "running",
      "reason": "source_access_reduced",
      "source_access_failure": "principal_removed"
    }
  ],
  "work_waits": [
    {
      "work_id": "wrk_kept_read",
      "state": "classified"
    },
    {
      "work_id": "wrk_reports_only",
      "state": "running"
    },
    {
      "work_id": "wrk_reports_waiting",
      "state": "classified"
    },
    {
      "work_id": "wrk_waiting_prerequisite",
      "state": "classified"
    }
  ],
  "run_interruptions": [
    {
      "work_id": "wrk_removed_joint",
      "run_id": "run_joint_old",
      "state": "quiescing",
      "action": "continue_quiescing"
    },
    {
      "work_id": "wrk_reports_only",
      "run_id": "run_reports_only",
      "state": "running",
      "action": "request_interruption"
    }
  ]
}
```

Confirm by sending the same JSON body with these headers. The human context comes from
the trusted identity gateway. If the import expires or another bound fact changes, request
a fresh preview for the entire selection.

```http
POST /v0/sources/changes
SFaaS-Version: 0.1
Content-Type: application/json
Idempotency-Key: change-checkout-sources-001
SFaaS-Preview-Token: prv_mixed_with_new_sources
SFaaS-Human-Context: {"subject":"human:checkout_operator","authenticated_at":"2026-12-20T12:16:00Z","attestation_ref":"https://auth.example.com/attestations/checkout-sources-001"}
```

One receipt records all five changes. The two additions receive fresh binding IDs
that the panel can match using `client_ref`. The same transaction consumes the ZIP
receipt. Run events track when the interrupted attempts and their effects stop.

```json
{
  "command_id": "cmd_mixed_source_changes",
  "status": "applied",
  "sequence": "118",
  "sources": [
    {
      "action": "replace_grant",
      "source_binding_id": "bnd_batch_api",
      "revision": "6",
      "grant_id": "grt_replacement_api"
    },
    {
      "action": "remove",
      "source_binding_id": "bnd_batch_reports",
      "revision": "5"
    },
    {
      "action": "replace_grant",
      "source_binding_id": "bnd_batch_web",
      "revision": "3",
      "grant_id": "grt_replacement_web"
    },
    {
      "action": "add",
      "client_ref": "archive_snapshot",
      "source_binding_id": "bnd_imported_archive",
      "revision": "1"
    },
    {
      "action": "add",
      "client_ref": "reports_new",
      "source_binding_id": "bnd_reports_fresh",
      "revision": "1",
      "grant_id": "grt_reports_shared"
    }
  ]
}
```

[RFC §9.1.10](../rfcs/0001-sfaas.md#source-mixed-changes-preview) · [JSON fixture](../examples.json)

### Find and manage factory branches

```http
GET /v0/sources?limit=25
SFaaS-Version: 0.1
```

```http
GET /v0/sources/bnd_repo_shop/refs?scope=factory&kind=branch&limit=25
SFaaS-Version: 0.1
```

Read `GET /v0/sources/bnd_repo_shop` for the revision before a mutation. Create a branch with `POST /v0/sources/bnd_repo_shop/refs` and a branch name and exact `base_sha`. Set the factory default with `PUT /v0/sources/bnd_repo_shop/default-ref` and a `ref_id`. Remove a nondefault factory branch with `DELETE /v0/sources/bnd_repo_shop/refs/{ref_id}`. Each mutation uses the source revision via `If-Match`.

### Choose refs for multiple repositories in one session

```http
POST /v0/sessions
SFaaS-Version: 0.1
Content-Type: application/json

{
  "title": "Checkout reliability",
  "workspaces": [
    {
      "source_binding_id": "bnd_repo_shop",
      "path": "apps/web",
      "source_ref_id": "ref_shop_main"
    },
    {
      "source_binding_id": "bnd_repo_shop",
      "path": "packages/cart",
      "source_ref_id": "ref_shop_main"
    },
    {
      "source_binding_id": "bnd_repo_payments",
      "path": ".",
      "source_ref_id": "ref_payments_main"
    }
  ]
}
```

To switch branches for future work in one workspace, first read `GET /v0/sessions/sess_checkout/workspaces/ref` for its ETag. The factory resolves the new ref to a pinned revision and publishes a session event. Earlier work keeps its original base.

```http
PUT /v0/sessions/sess_checkout/workspaces/ref
SFaaS-Version: 0.1
If-Match: "1"
Content-Type: application/json

{
  "source_binding_id": "bnd_repo_shop",
  "path": "apps/web",
  "source_ref_id": "ref_shop_feature"
}
```

A control panel can select sessions containing either repository with `source_match=any` or both with `source_match=all`. Apply the filter on the initial request. Use only `cursor` on continuation.

```http
GET /v0/sessions?source_binding_ids=bnd_repo_shop&source_binding_ids=bnd_repo_payments&source_match=all&limit=25
SFaaS-Version: 0.1
```

## Additional contract examples

<details>
<summary>Complete recovery snapshot with a non-default gate plan</summary>

```json
{
  "snapshot_id": "snap_3",
  "as_of_sequence": "18342",
  "expires_at": "2026-12-01T09:30:00Z",
  "history_from": "2026-09-01T00:00:00Z",
  "factory_status": "online",
  "policy": {
    "policy_version": "pol_3",
    "revision": "3",
    "effective_at": "2026-12-01T08:00:00Z",
    "rules": {
      "classes": {
        "U1": {
          "autonomy_target": "L3",
          "acceptance": "policy",
          "required_gates": [
            {
              "gate_id": "review-agent",
              "kind": "reviewer_agent",
              "waivable": true
            }
          ],
          "allowed_binding_ids": [
            "bnd_repo_shop",
            "bnd_ci_main"
          ],
          "allowed_tools": [
            "git",
            "test"
          ],
          "budget": {
            "max_duration_seconds": 7200,
            "max_tokens": 100000
          },
          "measurement_plan": {
            "profile": {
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
            },
            "downstream_observers": [
              "client:monitoring"
            ],
            "human_observers": [
              "client:ui",
              "operator:audit"
            ],
            "attribution_principals": [
              "client:quality"
            ]
          }
        }
      }
    }
  },
  "bindings": [],
  "halts": [],
  "subscriptions": [],
  "work_items": [
    {
      "work_id": "wrk_snapshot",
      "revision": "2",
      "state": "classified",
      "unit_class": "U1",
      "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
      "base_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "source_binding_id": "bnd_repo_shop",
      "budget": {
        "max_duration_seconds": 7200,
        "max_tokens": 100000
      },
      "usage": {
        "input_tokens": 0,
        "output_tokens": 0,
        "compute_seconds": 0
      },
      "received_at": "2026-12-01T09:00:00Z",
      "runs": [],
      "jobs": [],
      "gates": [],
      "escalations": [],
      "deliveries": [],
      "acceptances": [],
      "effects": [],
      "signals": [],
      "classification": {
        "plan_revision": "1",
        "unit_class": "U1",
        "autonomy_target": "L3",
        "acceptance": "policy",
        "required_gates": [
          {
            "gate_id": "review-agent",
            "kind": "reviewer_agent",
            "waivable": true
          },
          {
            "gate_id": "security-review",
            "kind": "human",
            "waivable": false
          }
        ],
        "policy_version": "pol_3",
        "measurement_plan": {
          "profile": {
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
          },
          "downstream_observers": [
            "client:monitoring"
          ],
          "human_observers": [
            "client:ui",
            "operator:audit"
          ],
          "attribution_principals": [
            "client:quality"
          ]
        }
      },
      "current_run_id": null,
      "current_target": null,
      "external_ref": "https://tracker.example.com/ISSUE-4812",
      "submitted_by": "client:ui",
      "repair_of": null
    }
  ],
  "next_page": null
}
```

</details>

<details>
<summary>Replacement run with confirmed predecessor quiescence</summary>

```json
{
  "specversion": "1.0",
  "id": "evt_run_2",
  "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
  "type": "run.started",
  "time": "2026-12-01T09:14:03Z",
  "subject": "wrk_4812",
  "datacontenttype": "application/json",
  "sfaasversion": "0.1",
  "factoryid": "fct_4A8P",
  "sequence": "18343",
  "workid": "wrk_4812",
  "workrevision": "25",
  "runid": "run_2",
  "unitclass": "U1",
  "actor": "agent:reviewer-1",
  "principal": "system",
  "data": {
    "run_id": "run_2",
    "attempt": 2,
    "harness_version": "harness-1",
    "agent_config_hash": "sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
    "policy_version": "pol_3",
    "base_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "policy": {
      "policy_version": "pol_3",
      "revision": "3",
      "effective_at": "2026-12-01T08:00:00Z",
      "rules": {
        "classes": {
          "U1": {
            "autonomy_target": "L3",
            "acceptance": "policy",
            "required_gates": [
              {
                "gate_id": "review-agent",
                "kind": "reviewer_agent",
                "waivable": true
              }
            ],
            "allowed_binding_ids": [
              "bnd_repo_shop",
              "bnd_ci_main"
            ],
            "allowed_tools": [
              "git",
              "test"
            ],
            "budget": {
              "max_duration_seconds": 7200,
              "max_tokens": 100000
            },
            "measurement_plan": {
              "profile": {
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
              },
              "downstream_observers": [
                "client:monitoring"
              ],
              "human_observers": [
                "client:ui",
                "operator:audit"
              ],
              "attribution_principals": [
                "client:quality"
              ]
            }
          }
        }
      }
    },
    "classification": {
      "plan_revision": "2",
      "unit_class": "U1",
      "autonomy_target": "L3",
      "acceptance": "policy",
      "required_gates": [
        {
          "gate_id": "review-agent",
          "kind": "reviewer_agent",
          "waivable": true
        },
        {
          "gate_id": "security-review",
          "kind": "human",
          "waivable": false
        }
      ],
      "policy_version": "pol_3",
      "measurement_plan": {
        "profile": {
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
        },
        "downstream_observers": [
          "client:monitoring"
        ],
        "human_observers": [
          "client:ui",
          "operator:audit"
        ],
        "attribution_principals": [
          "client:quality"
        ]
      }
    },
    "predecessor": {
      "run_id": "run_1",
      "outcome": "interrupted",
      "quiescence": "confirmed",
      "quiesced_at": "2026-12-01T09:10:00Z",
      "terminal_event_id": "evt_interrupted_1"
    }
  }
}
```

</details>

<details>
<summary>Separately budgeted repair work</summary>

```http
POST /v0/work
SFaaS-Version: 0.1
Idempotency-Key: repair4812_day10

{
  "external_ref": "https://tracker.example.com/ISSUE-4812-repair",
  "unit_class": "U1",
  "title": "Repair the accepted checkout change after an observed regression",
  "acceptance_criteria": [
    "A failing test reproduces the bug",
    "The test passes after the fix",
    "No other test regresses"
  ],
  "source_binding_id": "bnd_repo_shop",
  "runner_binding_id": "bnd_ci_main",
  "base_sha": "cccccccccccccccccccccccccccccccccccccccc",
  "budget": {
    "max_duration_seconds": 7200,
    "max_tokens": 100000
  },
  "repair_of": {
    "acceptance_id": "acc_4812_1"
  }
}
```

</details>

<details>
<summary>Repair linked to a revision merged before acceptance</summary>

```http
POST /v0/work
SFaaS-Version: 0.1
Idempotency-Key: repair4812_unaccepted

{
  "external_ref": "https://tracker.example.com/ISSUE-4812-repair",
  "unit_class": "U1",
  "title": "Repair a revision merged before acceptance",
  "acceptance_criteria": [
    "A failing test reproduces the bug",
    "The test passes after the fix",
    "No other test regresses"
  ],
  "source_binding_id": "bnd_repo_shop",
  "runner_binding_id": "bnd_ci_main",
  "base_sha": "cccccccccccccccccccccccccccccccccccccccc",
  "budget": {
    "max_duration_seconds": 7200,
    "max_tokens": 100000
  },
  "repair_of": {
    "unaccepted_delivery": {
      "delivery_id": "dlv_4812",
      "delivery_revision": 1
    }
  }
}
```

</details>

<details>
<summary>First merge, later acceptance and preserved escape disclosure</summary>

The pinned observer reports the incident from monitoring. The external quality client can
attribute it because its identity is in the first merge’s pinned measurement plan. The escape
cites the attribution through `causationid` and keeps the signal time. Its `gate_ids` remain
empty because the revision was first merged without acceptance.

```json
{
  "merges": [
    {
      "specversion": "1.0",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "workid": "wrk_4812",
      "unitclass": "U1",
      "actor": "client:source",
      "principal": "client:source",
      "id": "evt_merge_4812",
      "type": "delivery.merged",
      "time": "2026-10-01T10:00:00Z",
      "sequence": "18390",
      "workrevision": "28",
      "commandid": "cmd_merge_4812",
      "data": {
        "delivery_id": "dlv_4812",
        "delivery_revision": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "merge_commit": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
        "acceptance_id_at_merge": null,
        "measurement_plan": {
          "profile": {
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
          },
          "downstream_observers": [
            "client:monitoring"
          ],
          "human_observers": [
            "client:ui",
            "operator:audit"
          ],
          "attribution_principals": [
            "client:quality"
          ]
        },
        "observed_at": "2026-10-01T10:00:00Z",
        "ref": "https://source.example.com/pull/4812",
        "merged_by": "human:maintainer"
      }
    }
  ],
  "acceptances": [
    {
      "specversion": "1.0",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "workid": "wrk_4812",
      "unitclass": "U1",
      "actor": "human:reviewer",
      "principal": "client:ui",
      "id": "evt_accept_4812",
      "type": "work.accepted",
      "time": "2026-10-01T12:00:00Z",
      "sequence": "18401",
      "workrevision": "31",
      "commandid": "cmd_accept_4812",
      "data": {
        "acceptance_id": "acc_4812_1",
        "target": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1,
          "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
          "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
          "policy_version": "pol_3",
          "plan_revision": "2"
        },
        "accepted_at": "2026-10-01T12:00:00Z",
        "accepted_by": "human:reviewer",
        "evidence_refs": [
          "https://factory.example.com/evidence/ev_93"
        ],
        "measurement_plan": {
          "profile": {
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
          },
          "downstream_observers": [
            "client:monitoring"
          ],
          "human_observers": [
            "client:ui",
            "operator:audit"
          ],
          "attribution_principals": [
            "client:quality"
          ]
        },
        "run_id": "run_2",
        "gates": [
          {
            "gate_id": "review-agent",
            "kind": "reviewer_agent",
            "verdict": "pass"
          }
        ]
      }
    }
  ],
  "signals": [
    {
      "specversion": "1.0",
      "id": "evt_signal_received",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "signal.received",
      "time": "2026-10-01T11:00:00Z",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "18398",
      "workid": "wrk_4812",
      "workrevision": "28",
      "unitclass": "U1",
      "actor": "client:monitoring",
      "principal": "client:monitoring",
      "commandid": "cmd_signal_received",
      "data": {
        "unaccepted_delivery": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1
        },
        "signal_id": "sig_unaccepted",
        "external_id": "incident_1",
        "kind": "incident",
        "observed_at": "2026-10-01T11:00:00Z",
        "ref": "https://monitor.example.com/incidents/1",
        "summary": "The incident system recorded an application regression."
      }
    },
    {
      "specversion": "1.0",
      "id": "evt_signal_decision_1",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "signal.attributed",
      "time": "2026-10-01T11:00:00Z",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "18399",
      "workid": "wrk_4812",
      "workrevision": "29",
      "unitclass": "U1",
      "actor": "client:quality",
      "principal": "client:quality",
      "commandid": "cmd_signal_decision_1",
      "data": {
        "unaccepted_delivery": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1
        },
        "signal_id": "sig_unaccepted",
        "attribution_revision": "1",
        "verdict": "confirmed",
        "reason": "The incident record links the regression to the revision.",
        "evidence_refs": [
          "https://monitor.example.com/incidents/1"
        ],
        "decided_by": "client:quality"
      }
    }
  ],
  "escapes": [
    {
      "specversion": "1.0",
      "id": "evt_unaccepted_escape",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "escape.recorded",
      "time": "2026-10-01T11:00:00Z",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "18400",
      "workid": "wrk_4812",
      "workrevision": "30",
      "runid": "run_2",
      "unitclass": "U1",
      "actor": "client:quality",
      "principal": "system",
      "data": {
        "signal_id": "sig_unaccepted",
        "target": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1,
          "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
          "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
          "policy_version": "pol_3",
          "plan_revision": "2"
        },
        "gate_ids": [],
        "observed_at": "2026-10-01T11:00:00Z",
        "unaccepted_delivery": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1
        }
      },
      "commandid": "cmd_signal_decision_1",
      "causationid": "evt_signal_decision_1"
    }
  ],
  "report": {
    "factory_id": "fct_4A8P",
    "unit_class": "U1",
    "measurement_plan": {
      "profile": {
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
      },
      "downstream_observers": [
        "client:monitoring"
      ],
      "human_observers": [
        "client:ui",
        "operator:audit"
      ],
      "attribution_principals": [
        "client:quality"
      ]
    },
    "cohort_start": "2026-10-01T00:00:00Z",
    "cohort_end": "2026-10-02T00:00:00Z",
    "observation_cutoff": "2026-12-01T10:00:00Z",
    "coverage": "complete",
    "mature_count": 0,
    "immature_count": 0,
    "pending_attributions": 0,
    "denominator": 0,
    "escaped_count": 0,
    "escape_rate": null,
    "unaccepted_merged_count": 1,
    "unaccepted_merged_escaped_count": 1,
    "status": "unknown",
    "source_binding_ids": [
      "bnd_repo_shop"
    ],
    "unaccepted_merge_refs": [
      {
        "delivery_id": "dlv_4812",
        "delivery_revision": 1
      }
    ]
  }
}
```

</details>

<details>
<summary>Timed out runner versus a completed runner error</summary>

```json
{
  "timeout": {
    "specversion": "1.0",
    "id": "evt_job_timeout",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "job.completed",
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
      "job_id": "job_1",
      "attempt": 1,
      "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
      "status": "error",
      "results_url": "https://runner.example.com/results/job_1",
      "results_hash": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "summary": "Timed out; remote execution remains unresolved",
      "cause": "timeout",
      "execution_status": "unknown"
    }
  },
  "runner_error": {
    "specversion": "1.0",
    "id": "evt_job_error",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "job.completed",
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
      "job_id": "job_1",
      "attempt": 1,
      "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
      "status": "error",
      "results_url": "https://runner.example.com/results/job_1",
      "results_hash": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "summary": "Job ended with an error",
      "cause": "runner_result",
      "execution_status": "quiescent"
    }
  }
}
```

</details>

<details>
<summary>Coverage gap and an explicit correction by the same observer</summary>

Each report edition uses corrections recorded by its observation cutoff.

```json
[
  {
    "specversion": "1.0",
    "id": "obs_gap",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "observation.reported",
    "time": "2026-12-01T09:14:07Z",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "sequence": "18346",
    "actor": "client:monitoring",
    "principal": "client:monitoring",
    "data": {
      "coverage_type": "downstream",
      "profile_id": "software-quality",
      "profile_version": "1",
      "unit_classes": [
        "U1"
      ],
      "source_binding_id": "bnd_repo_shop",
      "from": "2026-10-01T00:00:00Z",
      "through": "2026-11-02T00:00:00Z",
      "kinds": [
        "revert",
        "corrective_change",
        "incident",
        "reopen",
        "deploy_failed"
      ],
      "human_inputs": [],
      "status": "unknown",
      "evidence_ref": "https://observer.example.com/audit/coverage_3",
      "observation_id": "obs_gap"
    },
    "commandid": "cmd_obs_gap"
  },
  {
    "specversion": "1.0",
    "id": "obs_corrected",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "observation.reported",
    "time": "2026-12-01T09:14:08Z",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "sequence": "18347",
    "actor": "client:monitoring",
    "principal": "client:monitoring",
    "data": {
      "coverage_type": "downstream",
      "profile_id": "software-quality",
      "profile_version": "1",
      "unit_classes": [
        "U1"
      ],
      "source_binding_id": "bnd_repo_shop",
      "from": "2026-10-01T00:00:00Z",
      "through": "2026-11-02T00:00:00Z",
      "kinds": [
        "revert",
        "corrective_change",
        "incident",
        "reopen",
        "deploy_failed"
      ],
      "human_inputs": [],
      "status": "complete",
      "evidence_ref": "https://observer.example.com/audit/coverage_3",
      "observation_id": "obs_corrected",
      "supersedes_observation_id": "obs_gap"
    },
    "commandid": "cmd_obs_corrected"
  }
]
```

</details>

<details>
<summary>An older merge arrives after a newer head update</summary>

```json
{
  "update_event": {
    "specversion": "1.0",
    "id": "evt_11",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "delivery.updated",
    "time": "2026-10-01T10:00:11Z",
    "subject": "wrk_trace",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "sequence": "11",
    "actor": "client:ui",
    "principal": "client:ui",
    "workid": "wrk_trace",
    "workrevision": "11",
    "unitclass": "U2",
    "data": {
      "delivery_id": "dlv_trace",
      "delivery_revision": 2,
      "head_sha": "dddddddddddddddddddddddddddddddddddddddd",
      "previous_revision": 1,
      "reason": "External edit",
      "after_acceptance": true,
      "observed_at": "2026-10-01T10:00:11Z"
    },
    "commandid": "cmd_11"
  },
  "merge_event": {
    "specversion": "1.0",
    "id": "evt_12",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "delivery.merged",
    "time": "2026-10-01T10:00:12Z",
    "subject": "wrk_trace",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "sequence": "12",
    "actor": "client:ui",
    "principal": "client:ui",
    "workid": "wrk_trace",
    "workrevision": "12",
    "unitclass": "U2",
    "data": {
      "delivery_id": "dlv_trace",
      "delivery_revision": 1,
      "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
      "merged_by": "human:maintainer",
      "merge_commit": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      "observed_at": "2026-10-01T10:00:07Z",
      "ref": "https://source.example.com/merge/1",
      "acceptance_id_at_merge": null,
      "measurement_plan": {
        "profile": {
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
        },
        "downstream_observers": [
          "client:monitoring"
        ],
        "human_observers": [
          "client:ui",
          "operator:audit"
        ],
        "attribution_principals": [
          "client:quality"
        ]
      }
    },
    "commandid": "cmd_12"
  },
  "delivery_state": {
    "delivery_id": "dlv_trace",
    "delivery_revision": 2,
    "head_sha": "dddddddddddddddddddddddddddddddddddddddd",
    "source_binding_id": "bnd_repo_shop",
    "base_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "change_request_url": "https://source.example.com/pull/1",
    "status": "merged",
    "merge": {
      "delivery_id": "dlv_trace",
      "delivery_revision": 1,
      "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
      "merge_commit": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      "acceptance_id_at_merge": null,
      "measurement_plan": {
        "profile": {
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
        },
        "downstream_observers": [
          "client:monitoring"
        ],
        "human_observers": [
          "client:ui",
          "operator:audit"
        ],
        "attribution_principals": [
          "client:quality"
        ]
      },
      "merged_at": "2026-10-01T10:00:07Z"
    }
  }
}
```

</details>

<details>
<summary>A tool effect keeps its step across replay and snapshot</summary>

```json
{
  "event": {
    "specversion": "1.0",
    "id": "evt_effect_unknown",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "agent.action",
    "time": "2026-10-01T10:00:09Z",
    "subject": "wrk_trace",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "sequence": "9",
    "actor": "system",
    "principal": "system",
    "workid": "wrk_trace",
    "workrevision": "9",
    "unitclass": "U2",
    "data": {
      "effect_id": "effect_1",
      "step_id": "step_parallel",
      "agent_id": "agent_test",
      "tool": "source.write",
      "effect": "external",
      "target_ref": "https://source.example.com/repo/branch",
      "phase": "unknown",
      "risk": "medium"
    },
    "runid": "run_1"
  },
  "snapshot_effect": {
    "effect_id": "effect_1",
    "status": "unknown",
    "target_ref": "https://source.example.com/repo/branch",
    "run_id": "run_1",
    "step_id": "step_parallel"
  }
}
```

</details>

<details>
<summary>Invalid repair subject receives HTTP 422 before intake</summary>

```json
{
  "method": "POST",
  "path": "/v0/work",
  "request_headers": {
    "SFaaS-Version": "0.1",
    "Idempotency-Key": "repair4812_invalid_revision",
    "Content-Type": "application/json"
  },
  "request": {
    "external_ref": "https://tracker.example.com/ISSUE-4812-repair",
    "unit_class": "U1",
    "title": "Repair a revision merged before acceptance",
    "acceptance_criteria": [
      "A failing test reproduces the bug",
      "The test passes after the fix",
      "No other test regresses"
    ],
    "source_binding_id": "bnd_repo_shop",
    "runner_binding_id": "bnd_ci_main",
    "base_sha": "cccccccccccccccccccccccccccccccccccccccc",
    "budget": {
      "max_duration_seconds": 7200,
      "max_tokens": 100000
    },
    "repair_of": {
      "unaccepted_delivery": {
        "delivery_id": "dlv_4812",
        "delivery_revision": 2
      }
    }
  },
  "response": {
    "status": 422,
    "content_type": "application/problem+json",
    "body": {
      "type": "https://factory.example.com/problems/invalid_repair_subject",
      "title": "Invalid repair subject",
      "status": 422,
      "detail": "The referenced revision has no unaccepted first merge.",
      "instance": "https://factory.example.com/requests/req_repair_1",
      "code": "invalid_repair_subject",
      "request_id": "req_repair_1"
    }
  }
}
```

</details>

<details>
<summary>Verified human gate waiver</summary>

```http
POST /v0/work/wrk_4812/waiver
SFaaS-Version: 0.1
Idempotency-Key: waive4812_revision1

{
  "decision": "waive",
  "gate_id": "review-agent",
  "target": {
    "delivery_id": "dlv_4812",
    "delivery_revision": 1,
    "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
    "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
    "policy_version": "pol_3",
    "plan_revision": "2"
  },
  "reason": "A verified maintainer supplies equivalent independent review evidence for this revision.",
  "evidence_ref": "https://client.example.com/audit/equivalent-review-1",
  "human_context": {
    "subject": "human:reviewer",
    "authenticated_at": "2026-12-01T09:15:00Z",
    "attestation_ref": "https://client.example.com/audit/decision_1"
  }
}
```

The resulting verdict identifies a waiver of a pending gate. The factory records the verified
human decision and its `human.touch` without a `reviewer` field. A waiver after failure instead
preserves any disclosure from the failed verdict. This excerpt shows the distinction.

```json
{
  "gate_id": "review-agent",
  "kind": "reviewer_agent",
  "verdict": "waived",
  "waived_verdict": "pending",
  "decided_by": "human:reviewer"
}
```

</details>

<details>
<summary>Reviewer independence from logged model usage</summary>

The delivery record binds the exact source head to the authoring step. An attempt that reviews
the same head reuses this evidence, including authors of its pinned dependencies. In this example,
the logged review model version differs from the authoring model version. The evaluated change can
pass a gate requiring `separate_model`. A model-graded evaluation also lists every assigned step
in `evaluation_step_ids` and discloses its model-using steps. See the [complete traces](../lifecycle-traces.json).

```json
{
  "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
  "authoring": {
    "run_id": "run_1",
    "step_ids": [
      "step_implement"
    ],
    "evidence_ref": "https://source.example.com/provenance/source-revision-1",
    "evidence_hash": "sha256:5555555555555555555555555555555555555555555555555555555555555555"
  },
  "usage": [
    {
      "step_id": "step_implement",
      "model": "author-model-a"
    },
    {
      "step_id": "step_review",
      "model": "review-model-b"
    }
  ],
  "reviewer": {
    "agent_id": "reviewer-1",
    "agent_config_hash": "sha256:5d1c0a3f8e2b47c69a0e1f3d2b4c6a8e0f1d3b5c7a9e1f3d5b7c9a1e3f5d7b9c",
    "models": [
      "review-model-b"
    ],
    "independence": "separate_model",
    "step_ids": [
      "step_review"
    ]
  },
  "evaluation": {
    "gate_id": "review-agent",
    "target": {
      "delivery_id": "dlv_trace",
      "delivery_revision": 1,
      "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
      "acceptance_criteria_hash": "sha256:7fa5adf495772a30e17ac1ae9d156c3b034c5aa15ac8ef514de8a7277cde774b",
      "policy_version": "pol_3",
      "plan_revision": "1"
    },
    "kind": "evaluation",
    "verdict": "pass",
    "evidence_ref": "https://factory.example.com/evidence/review",
    "evidence_hash": "sha256:5d1c0a3f8e2b47c69a0e1f3d2b4c6a8e0f1d3b5c7a9e1f3d5b7c9a1e3f5d7b9c",
    "decided_by": "agent:reviewer-1",
    "reviewer": {
      "agent_id": "reviewer-1",
      "agent_config_hash": "sha256:5d1c0a3f8e2b47c69a0e1f3d2b4c6a8e0f1d3b5c7a9e1f3d5b7c9a1e3f5d7b9c",
      "models": [
        "review-model-b"
      ],
      "independence": "separate_model",
      "step_ids": [
        "step_review"
      ]
    },
    "evaluation_step_ids": [
      "step_review"
    ]
  }
}
```

</details>

<details>
<summary>Two pinned test suites satisfy a test gate</summary>

```json
{
  "rule": {
    "gate_id": "required-tests",
    "kind": "tests",
    "waivable": false,
    "required_test_spec_hashes": [
      "sha256:959fe8a1c308b7312bdce063c32551198f463d9da6219525afe878bc46ddf61e",
      "sha256:0e7dbe229292935b0d29716d9fe851ebb6cbb359b8f3e98af33e7440673423cf"
    ]
  },
  "requests": [
    {
      "specversion": "1.0",
      "id": "evt_test_one_1",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "job.requested",
      "time": "2026-10-01T10:00:07Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "7",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "7",
      "unitclass": "U2",
      "data": {
        "job_id": "job_trace",
        "attempt": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "kind": "test",
        "runner_binding_id": "bnd_ci_main",
        "spec_ref": "https://factory.example.com/specs/test",
        "spec_hash": "sha256:959fe8a1c308b7312bdce063c32551198f463d9da6219525afe878bc46ddf61e",
        "target": {
          "delivery_id": "dlv_trace",
          "delivery_revision": 1,
          "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
          "acceptance_criteria_hash": "sha256:7fa5adf495772a30e17ac1ae9d156c3b034c5aa15ac8ef514de8a7277cde774b",
          "policy_version": "pol_3",
          "plan_revision": "1"
        },
        "step_id": "step_test"
      },
      "runid": "run_1"
    },
    {
      "specversion": "1.0",
      "id": "evt_test_two_0",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "job.requested",
      "time": "2026-10-01T10:00:10Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "10",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "10",
      "unitclass": "U2",
      "data": {
        "job_id": "job_trace_two",
        "attempt": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "kind": "test",
        "runner_binding_id": "bnd_ci_main",
        "spec_ref": "https://runner.example.com/specs/test-two",
        "spec_hash": "sha256:0e7dbe229292935b0d29716d9fe851ebb6cbb359b8f3e98af33e7440673423cf",
        "target": {
          "delivery_id": "dlv_trace",
          "delivery_revision": 1,
          "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
          "acceptance_criteria_hash": "sha256:7fa5adf495772a30e17ac1ae9d156c3b034c5aa15ac8ef514de8a7277cde774b",
          "policy_version": "pol_3",
          "plan_revision": "1"
        },
        "step_id": "step_test"
      },
      "runid": "run_1"
    }
  ],
  "verdict": {
    "specversion": "1.0",
    "id": "evt_8",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "gate.evaluated",
    "time": "2026-10-01T10:00:16Z",
    "subject": "wrk_trace",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "sequence": "16",
    "actor": "system",
    "principal": "system",
    "workid": "wrk_trace",
    "workrevision": "16",
    "unitclass": "U2",
    "data": {
      "gate_id": "required-tests",
      "target": {
        "delivery_id": "dlv_trace",
        "delivery_revision": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "acceptance_criteria_hash": "sha256:7fa5adf495772a30e17ac1ae9d156c3b034c5aa15ac8ef514de8a7277cde774b",
        "policy_version": "pol_3",
        "plan_revision": "1"
      },
      "kind": "tests",
      "verdict": "pass",
      "evidence_ref": "https://factory.example.com/evidence/review",
      "evidence_hash": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "decided_by": "system",
      "job_ids": [
        "job_trace",
        "job_trace_two"
      ]
    },
    "runid": "run_1"
  },
  "results": [
    {
      "specversion": "1.0",
      "id": "evt_test_one_3",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "job.completed",
      "time": "2026-10-01T10:00:09Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "9",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "9",
      "unitclass": "U2",
      "data": {
        "job_id": "job_trace",
        "attempt": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "status": "passed",
        "results_url": "https://runner.example.com/results/1",
        "results_hash": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "summary": "Required test suite passed",
        "cause": "runner_result",
        "execution_status": "quiescent"
      },
      "runid": "run_1"
    },
    {
      "specversion": "1.0",
      "id": "evt_test_two_2",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "job.completed",
      "time": "2026-10-01T10:00:12Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "12",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "12",
      "unitclass": "U2",
      "data": {
        "job_id": "job_trace_two",
        "attempt": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "status": "passed",
        "results_url": "https://runner.example.com/results/1",
        "results_hash": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "summary": "Required test suite passed",
        "cause": "runner_result",
        "execution_status": "quiescent"
      },
      "runid": "run_1"
    }
  ],
  "job_spec_json": [
    "{\"suite\":\"unit\"}",
    "{\"suite\":\"integration\"}"
  ]
}
```

</details>

<details>
<summary>Human acceptance has its own verified decision event</summary>

```json
{
  "acceptance_event": {
    "specversion": "1.0",
    "id": "evt_10",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "work.accepted",
    "time": "2026-10-01T10:00:10Z",
    "subject": "wrk_trace",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "sequence": "10",
    "actor": "human:maintainer",
    "principal": "client:ui",
    "workid": "wrk_trace",
    "workrevision": "10",
    "unitclass": "U2",
    "data": {
      "acceptance_id": "acc_trace",
      "target": {
        "delivery_id": "dlv_trace",
        "delivery_revision": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "acceptance_criteria_hash": "sha256:7fa5adf495772a30e17ac1ae9d156c3b034c5aa15ac8ef514de8a7277cde774b",
        "policy_version": "pol_3",
        "plan_revision": "1"
      },
      "accepted_by": "human:maintainer",
      "evidence_refs": [
        "https://factory.example.com/evidence/review"
      ],
      "accepted_at": "2026-10-01T10:00:10Z",
      "measurement_plan": {
        "profile": {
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
        },
        "downstream_observers": [
          "client:monitoring"
        ],
        "human_observers": [
          "client:ui",
          "operator:audit"
        ],
        "attribution_principals": [
          "client:quality"
        ]
      },
      "run_id": "run_1",
      "gates": [
        {
          "gate_id": "human-review",
          "kind": "human",
          "verdict": "pass"
        }
      ]
    },
    "commandid": "cmd_accept_trace"
  },
  "acceptance_touch": {
    "specversion": "1.0",
    "id": "evt_accept_touch",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "human.touch",
    "time": "2026-10-01T10:00:10Z",
    "subject": "wrk_trace",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "sequence": "11",
    "actor": "human:maintainer",
    "principal": "client:ui",
    "workid": "wrk_trace",
    "workrevision": "11",
    "unitclass": "U2",
    "data": {
      "touch": "approve",
      "human": "human:maintainer",
      "identity_assurance": "verified",
      "attestation_ref": "https://client.example.com/audit/acceptance-1",
      "side": "client",
      "affected_unit_classes": [
        "U2"
      ],
      "acceptance_id": "acc_trace"
    },
    "commandid": "cmd_accept_trace"
  }
}
```

</details>

<details>
<summary>Closure without merge fails the delivered candidate</summary>

```json
{
  "observation": {
    "delivery_revision": 1,
    "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
    "status": "closed",
    "observed_at": "2026-10-01T10:00:11Z",
    "ref": "https://source.example.com/pull/1"
  },
  "events": [
    {
      "specversion": "1.0",
      "id": "evt_closure",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "delivery.closed",
      "time": "2026-10-01T10:00:12Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "10",
      "actor": "human:maintainer",
      "principal": "client:ui",
      "workid": "wrk_trace",
      "workrevision": "10",
      "unitclass": "U2",
      "data": {
        "delivery_id": "dlv_trace",
        "delivery_revision": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "observed_at": "2026-10-01T10:00:11Z",
        "closed_by": "human:maintainer",
        "ref": "https://source.example.com/pull/1"
      },
      "commandid": "cmd_closure"
    },
    {
      "specversion": "1.0",
      "id": "evt_closure_failure",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "work.failed",
      "time": "2026-10-01T10:00:12Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "11",
      "actor": "human:maintainer",
      "principal": "client:ui",
      "workid": "wrk_trace",
      "workrevision": "11",
      "unitclass": "U2",
      "data": {
        "reason": "delivery_closed",
        "detail": "The delivered change request closed without merging.",
        "runs_attempted": 1
      },
      "commandid": "cmd_closure"
    }
  ],
  "delivery_state": {
    "delivery_id": "dlv_trace",
    "delivery_revision": 1,
    "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
    "source_binding_id": "bnd_repo_shop",
    "base_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "change_request_url": "https://source.example.com/pull/1",
    "status": "closed",
    "merge": null
  }
}
```

</details>

<details>
<summary>Halt accounts for an earlier runner acknowledgement</summary>

```json
{
  "events": [
    {
      "specversion": "1.0",
      "id": "evt_8",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "job.started",
      "time": "2026-10-01T10:00:08Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "8",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "8",
      "unitclass": "U2",
      "data": {
        "job_id": "job_trace",
        "attempt": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "runner": "runner:ci",
        "execution_status": "running"
      },
      "runid": "run_1"
    },
    {
      "specversion": "1.0",
      "id": "evt_halt_requested",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "control.halt_requested",
      "time": "2026-10-01T10:00:09Z",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "actor": "operator:dispatch",
      "principal": "operator:dispatch",
      "commandid": "cmd_halt_trace",
      "data": {
        "operation_id": "halt_trace",
        "scope": "work",
        "work_id": "wrk_trace",
        "requested_by": "operator:dispatch",
        "deadline": "2026-10-01T10:00:13Z"
      },
      "workid": "wrk_trace",
      "unitclass": "U2",
      "sequence": "9",
      "workrevision": "9"
    },
    {
      "specversion": "1.0",
      "id": "evt_10",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "run.interruption_requested",
      "time": "2026-10-01T10:00:10Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "10",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "10",
      "unitclass": "U2",
      "data": {
        "interruption": {
          "interruption_id": "interrupt_halt",
          "reason": "halt",
          "requested_at": "2026-10-01T10:00:09Z",
          "operation_id": "halt_trace"
        }
      },
      "runid": "run_1",
      "commandid": "cmd_halt_trace"
    },
    {
      "specversion": "1.0",
      "id": "evt_cancel_job_halt",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "job.cancel_requested",
      "time": "2026-10-01T10:00:10Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "11",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "11",
      "unitclass": "U2",
      "data": {
        "job_id": "job_trace",
        "attempt": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "reason": "halt",
        "operation_id": "halt_trace"
      },
      "runid": "run_1",
      "commandid": "cmd_halt_trace"
    },
    {
      "specversion": "1.0",
      "id": "evt_11",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "job.completed",
      "time": "2026-10-01T10:00:12Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "12",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "12",
      "unitclass": "U2",
      "data": {
        "job_id": "job_trace",
        "attempt": 1,
        "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
        "status": "cancelled",
        "results_url": "https://runner.example.com/results/1",
        "results_hash": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "summary": "Start acknowledged, cancellation requested, execution unresolved",
        "cause": "cancel_after_start",
        "execution_status": "unknown"
      },
      "runid": "run_1"
    },
    {
      "specversion": "1.0",
      "id": "evt_halt_incomplete",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "control.halt_incomplete",
      "time": "2026-10-01T10:00:13Z",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "actor": "operator:dispatch",
      "principal": "operator:dispatch",
      "commandid": "cmd_halt_trace",
      "data": {
        "operation_id": "halt_trace",
        "remaining_effect_ids": [
          "job_trace"
        ],
        "reason": "Runner authorization remains unresolved"
      },
      "sequence": "13"
    },
    {
      "specversion": "1.0",
      "id": "evt_10_next",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "job.execution_changed",
      "time": "2026-10-01T10:00:14Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "14",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "13",
      "unitclass": "U2",
      "data": {
        "job_id": "job_trace",
        "attempt": 1,
        "execution_status": "quiescent",
        "reason": "cancel_confirmed",
        "evidence_ref": "https://runner.example.com/state/1",
        "evidence_hash": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      },
      "runid": "run_1"
    },
    {
      "specversion": "1.0",
      "id": "evt_13",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "run.step_completed",
      "time": "2026-10-01T10:00:15Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "15",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "14",
      "unitclass": "U2",
      "data": {
        "step_id": "step_test",
        "outcome": "cancelled",
        "duration_ms": 1000,
        "summary": "Runner finished"
      },
      "runid": "run_1"
    },
    {
      "specversion": "1.0",
      "id": "evt_14",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "run.interrupted",
      "time": "2026-10-01T10:00:16Z",
      "subject": "wrk_trace",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "16",
      "actor": "system",
      "principal": "system",
      "workid": "wrk_trace",
      "workrevision": "15",
      "unitclass": "U2",
      "data": {
        "interruption": {
          "interruption_id": "interrupt_halt",
          "reason": "halt",
          "requested_at": "2026-10-01T10:00:09Z",
          "operation_id": "halt_trace"
        },
        "quiesced_at": "2026-10-01T10:00:16Z"
      },
      "runid": "run_1"
    },
    {
      "specversion": "1.0",
      "id": "evt_halted",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "control.halted",
      "time": "2026-10-01T10:00:17Z",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "actor": "operator:dispatch",
      "principal": "operator:dispatch",
      "commandid": "cmd_halt_trace",
      "data": {
        "operation_id": "halt_trace",
        "halt_duration_ms": 8000,
        "runs_interrupted": 1
      },
      "sequence": "17"
    }
  ]
}
```

</details>

<details>
<summary>Self-hosted factory with customer-operated inference</summary>

```json
{
  "sfaas_versions": [
    "0.1"
  ],
  "descriptor_version": "desc_4",
  "factory_id": "fct_local",
  "name": "Local engineering factory",
  "base_url": "https://factory.example.net/sfaas",
  "event_source": "urn:uuid:db5c72c7-d27e-4e16-b9f2-4c12acfd12bb",
  "unit_classes": [
    "U0",
    "U1",
    "U2"
  ],
  "profiles": {
    "build": "external",
    "mcp": true
  },
  "source_kinds": [
    "git"
  ],
  "change_request_kinds": [
    "github_pull_request",
    "gitlab_merge_request"
  ],
  "event_delivery": [
    "poll"
  ],
  "event_retention_days": 90,
  "idempotency_retention_seconds": 86400,
  "snapshot_ttl_seconds": 900,
  "auth": {
    "methods": [
      "oauth2_client_credentials"
    ],
    "issuer": "https://auth.example.net",
    "token_url": "https://auth.example.net/token",
    "audience": "https://factory.example.net/sfaas",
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
      "waivers:write",
      "bindings:read",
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
    "factory_hosting": "self_hosted",
    "regions": [
      "eu"
    ],
    "model_inference": [
      {
        "hosting": "self_hosted",
        "operator": "customer",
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

</details>

<details>
<summary>MCP binding for read-only telemetry queries</summary>

```json
{
  "binding_input": {
    "kind": "mcp",
    "endpoint": "https://observability.example.com/mcp",
    "scopes": [
      "traces:read"
    ],
    "credential_ref": "urn:example:vault:observability-mcp-read"
  },
  "binding": {
    "binding_id": "bnd_observability",
    "revision": "1",
    "kind": "mcp",
    "endpoint": "https://observability.example.com/mcp",
    "scopes": [
      "traces:read"
    ],
    "status": "active"
  },
  "binding_created": {
    "specversion": "1.0",
    "id": "evt_bind_observability",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "type": "binding.created",
    "time": "2026-12-01T09:14:04Z",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "sequence": "18343",
    "actor": "operator:configuration",
    "principal": "operator:configuration",
    "data": {
      "binding_id": "bnd_observability",
      "kind": "mcp",
      "endpoint": "https://observability.example.com/mcp",
      "scopes": [
        "traces:read"
      ],
      "revision": "1"
    },
    "commandid": "cmd_bind_observability"
  }
}
```

</details>

<details>
<summary>The scheduler submits one occurrence as normal work</summary>

```http
POST /v0/work
SFaaS-Version: 0.1
Idempotency-Key: daily_release_errors_2026_12_01

{
  "external_ref": "urn:example:schedule:daily-release-errors:2026-12-01T06:00:00Z",
  "unit_class": "U1",
  "title": "Investigate the recurring checkout error",
  "acceptance_criteria": [
    "Reproduce the reported checkout error before the change and show that the same reproduction passes after it."
  ],
  "source_binding_id": "bnd_repo_shop",
  "runner_binding_id": "bnd_ci_main",
  "budget": {
    "max_duration_seconds": 3600
  }
}
```

</details>

<details>
<summary>A late merge changes only the restated report</summary>

```json
{
  "late_merge": {
    "specversion": "1.0",
    "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
    "subject": "wrk_4812",
    "datacontenttype": "application/json",
    "sfaasversion": "0.1",
    "factoryid": "fct_4A8P",
    "workid": "wrk_4812",
    "unitclass": "U1",
    "actor": "client:source",
    "principal": "client:source",
    "id": "evt_merge_4812",
    "type": "delivery.merged",
    "time": "2026-12-01T10:00:01Z",
    "sequence": "18403",
    "workrevision": "33",
    "commandid": "cmd_merge_4812",
    "data": {
      "delivery_id": "dlv_4812",
      "delivery_revision": 1,
      "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
      "merge_commit": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      "acceptance_id_at_merge": null,
      "measurement_plan": {
        "profile": {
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
        },
        "downstream_observers": [
          "client:monitoring"
        ],
        "human_observers": [
          "client:ui",
          "operator:audit"
        ],
        "attribution_principals": [
          "client:quality"
        ]
      },
      "observed_at": "2026-10-01T10:00:00Z",
      "ref": "https://source.example.com/pull/4812",
      "merged_by": "human:maintainer"
    }
  },
  "original_report": {
    "factory_id": "fct_4A8P",
    "unit_class": "U1",
    "measurement_plan": {
      "profile": {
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
      },
      "downstream_observers": [
        "client:monitoring"
      ],
      "human_observers": [
        "client:ui",
        "operator:audit"
      ],
      "attribution_principals": [
        "client:quality"
      ]
    },
    "cohort_start": "2026-10-01T00:00:00Z",
    "cohort_end": "2026-10-02T00:00:00Z",
    "observation_cutoff": "2026-12-01T10:00:00Z",
    "coverage": "complete",
    "mature_count": 1,
    "immature_count": 0,
    "pending_attributions": 0,
    "denominator": 1,
    "escaped_count": 1,
    "escape_rate": 1,
    "unaccepted_merged_count": 0,
    "unaccepted_merged_escaped_count": 0,
    "status": "final",
    "source_binding_ids": [
      "bnd_repo_shop"
    ],
    "unaccepted_merge_refs": []
  },
  "restated_report": {
    "factory_id": "fct_4A8P",
    "unit_class": "U1",
    "measurement_plan": {
      "profile": {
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
      },
      "downstream_observers": [
        "client:monitoring"
      ],
      "human_observers": [
        "client:ui",
        "operator:audit"
      ],
      "attribution_principals": [
        "client:quality"
      ]
    },
    "cohort_start": "2026-10-01T00:00:00Z",
    "cohort_end": "2026-10-02T00:00:00Z",
    "observation_cutoff": "2026-12-01T10:00:01Z",
    "coverage": "complete",
    "mature_count": 0,
    "immature_count": 0,
    "pending_attributions": 0,
    "denominator": 0,
    "escaped_count": 0,
    "escape_rate": null,
    "unaccepted_merged_count": 1,
    "unaccepted_merged_escaped_count": 1,
    "status": "unknown",
    "source_binding_ids": [
      "bnd_repo_shop"
    ],
    "unaccepted_merge_refs": [
      {
        "delivery_id": "dlv_4812",
        "delivery_revision": 1
      }
    ]
  }
}
```

</details>

<details>
<summary>An escape retraction updates the count at the report cutoff</summary>

The pinned external quality client corrects its confirmation. The dismissal and the retraction
share one command and record time. A report edition includes both events at the cutoff and keeps
the first-merge disclosure.

```json
{
  "signal_events": [
    {
      "specversion": "1.0",
      "id": "evt_signal_received",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "signal.received",
      "time": "2026-10-01T11:00:00Z",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "18398",
      "workid": "wrk_4812",
      "workrevision": "28",
      "unitclass": "U1",
      "actor": "client:monitoring",
      "principal": "client:monitoring",
      "commandid": "cmd_signal_received",
      "data": {
        "unaccepted_delivery": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1
        },
        "signal_id": "sig_unaccepted",
        "external_id": "incident_1",
        "kind": "incident",
        "observed_at": "2026-10-01T11:00:00Z",
        "ref": "https://monitor.example.com/incidents/1",
        "summary": "The incident system recorded an application regression."
      }
    },
    {
      "specversion": "1.0",
      "id": "evt_signal_decision_1",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "signal.attributed",
      "time": "2026-10-01T11:00:00Z",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "18399",
      "workid": "wrk_4812",
      "workrevision": "29",
      "unitclass": "U1",
      "actor": "client:quality",
      "principal": "client:quality",
      "commandid": "cmd_signal_decision_1",
      "data": {
        "unaccepted_delivery": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1
        },
        "signal_id": "sig_unaccepted",
        "attribution_revision": "1",
        "verdict": "confirmed",
        "reason": "The incident record links the regression to the revision.",
        "evidence_refs": [
          "https://monitor.example.com/incidents/1"
        ],
        "decided_by": "client:quality"
      }
    },
    {
      "specversion": "1.0",
      "id": "evt_signal_decision_2",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "signal.attributed",
      "time": "2026-10-03T00:00:00Z",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "18403",
      "workid": "wrk_4812",
      "workrevision": "32",
      "unitclass": "U1",
      "actor": "client:quality",
      "principal": "client:quality",
      "commandid": "cmd_signal_decision_2",
      "data": {
        "unaccepted_delivery": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1
        },
        "signal_id": "sig_unaccepted",
        "attribution_revision": "2",
        "verdict": "dismissed",
        "reason": "The incident record was corrected.",
        "evidence_refs": [
          "https://monitor.example.com/incidents/1"
        ],
        "decided_by": "client:quality"
      }
    }
  ],
  "escape_events": [
    {
      "specversion": "1.0",
      "id": "evt_unaccepted_escape",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "escape.recorded",
      "time": "2026-10-01T11:00:00Z",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "18400",
      "workid": "wrk_4812",
      "workrevision": "30",
      "runid": "run_2",
      "unitclass": "U1",
      "actor": "client:quality",
      "principal": "system",
      "data": {
        "signal_id": "sig_unaccepted",
        "target": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1,
          "head_sha": "cccccccccccccccccccccccccccccccccccccccc",
          "acceptance_criteria_hash": "sha256:fad2054fd1b81888575865aee3d49bc6622492dd3b3d46d55e9d0b8914a97dd6",
          "policy_version": "pol_3",
          "plan_revision": "2"
        },
        "gate_ids": [],
        "observed_at": "2026-10-01T11:00:00Z",
        "unaccepted_delivery": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1
        }
      },
      "commandid": "cmd_signal_decision_1",
      "causationid": "evt_signal_decision_1"
    },
    {
      "specversion": "1.0",
      "id": "evt_unaccepted_retracted",
      "source": "urn:uuid:6d9248ea-f7e7-49ca-8f66-87beaa754104",
      "type": "escape.retracted",
      "time": "2026-10-03T00:00:00Z",
      "subject": "wrk_4812",
      "datacontenttype": "application/json",
      "sfaasversion": "0.1",
      "factoryid": "fct_4A8P",
      "sequence": "18404",
      "workid": "wrk_4812",
      "workrevision": "33",
      "runid": "run_2",
      "unitclass": "U1",
      "actor": "client:quality",
      "principal": "system",
      "data": {
        "signal_id": "sig_unaccepted",
        "unaccepted_delivery": {
          "delivery_id": "dlv_4812",
          "delivery_revision": 1
        },
        "reason": "Corrected attribution found an unrelated incident"
      },
      "commandid": "cmd_signal_decision_2",
      "causationid": "evt_signal_decision_2"
    }
  ],
  "report": {
    "factory_id": "fct_4A8P",
    "unit_class": "U1",
    "measurement_plan": {
      "profile": {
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
      },
      "downstream_observers": [
        "client:monitoring"
      ],
      "human_observers": [
        "client:ui",
        "operator:audit"
      ],
      "attribution_principals": [
        "client:quality"
      ]
    },
    "cohort_start": "2026-10-01T00:00:00Z",
    "cohort_end": "2026-10-02T00:00:00Z",
    "observation_cutoff": "2026-12-01T10:00:00Z",
    "coverage": "complete",
    "mature_count": 0,
    "immature_count": 0,
    "pending_attributions": 0,
    "denominator": 0,
    "escaped_count": 0,
    "escape_rate": null,
    "unaccepted_merged_count": 1,
    "unaccepted_merged_escaped_count": 0,
    "status": "unknown",
    "source_binding_ids": [
      "bnd_repo_shop"
    ],
    "unaccepted_merge_refs": [
      {
        "delivery_id": "dlv_4812",
        "delivery_revision": 1
      }
    ]
  }
}
```

</details>

<details>
<summary>Metric report with a pinned observation plan</summary>

```json
{
  "factory_id": "fct_4A8P",
  "unit_class": "U1",
  "measurement_plan": {
    "profile": {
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
    },
    "downstream_observers": [
      "client:monitoring"
    ],
    "human_observers": [
      "client:ui",
      "operator:audit"
    ],
    "attribution_principals": [
      "client:quality"
    ]
  },
  "cohort_start": "2026-10-01T00:00:00Z",
  "cohort_end": "2026-10-02T00:00:00Z",
  "observation_cutoff": "2026-12-01T10:00:00Z",
  "coverage": "complete",
  "mature_count": 2,
  "immature_count": 0,
  "pending_attributions": 0,
  "denominator": 2,
  "escaped_count": 1,
  "escape_rate": 0.5,
  "unaccepted_merged_count": 0,
  "unaccepted_merged_escaped_count": 0,
  "status": "final",
  "source_binding_ids": [
    "bnd_repo_shop"
  ],
  "unaccepted_merge_refs": []
}
```

</details>
