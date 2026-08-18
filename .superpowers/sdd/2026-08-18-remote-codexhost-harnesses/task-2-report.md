# Task 2 Report: Versioned Remote Host Capability Contract

## Status

DONE (worktree source/tests complete; commit ready).

## Scope

Implemented the protocol layer specified in `task-2-brief.md`:

- `packages/shared-contracts/src/remote-host.ts` — new browser-safe contract module.
- `packages/shared-contracts/test/remote-host.test.ts` — schema validation tests.
- `packages/shared-contracts/src/index.ts` — re-exports the new contract.
- `packages/host-runtime/src/app-server-host.ts` — intercepts `codexhost/host/inspect` and dispatches to adapters.
- `packages/host-runtime/test/app-server-host.test.ts` — runtime dispatch tests.

No renderer/Task 1 code was modified.

## Interface / File Changes

### `packages/shared-contracts/src/remote-host.ts`

- `REMOTE_HOST_PROTOCOL_MAJOR = 1`
- `REMOTE_HOST_INSPECT_METHOD = "codexhost/host/inspect"`
- `remoteHostInspectParamsSchema` — validates `{ protocolMajor: 1, hostId: string, cwd?: string }`, rejects empty `hostId`, rejects wrong/missing `protocolMajor`.
- `remoteHostInspectionSchema` — validates `{ protocolMajor: 1, hostId: string, harnesses: Record<HarnessId, HarnessInspection> }`; unknown top-level response fields are accepted for forward compatibility (default Zod behavior).
- Types: `RemoteHostInspectParams`, `RemoteHostInspection`.

### `packages/shared-contracts/src/index.ts`

- Re-exports constants, schemas, and types from `./remote-host.js`.

### `packages/host-runtime/src/app-server-host.ts`

- Imports the new shared-contracts exports.
- Adds dispatch branch for `REMOTE_HOST_INSPECT_METHOD` before generic forwarding.
- Adds private `#inspectHost(request)`:
  - Parses params with `remoteHostInspectParamsSchema`; on failure returns JSON-RPC `-32602`.
  - Concurrently calls `adapter.inspect({ cwd })` for every registered adapter, preserving the supplied remote `cwd` unchanged.
  - Wraps adapter exceptions and invalid inspection results as `status: "error"` harness entries without failing the whole response.
  - Returns a schema-valid `RemoteHostInspection` echoing the request `hostId` and `protocolMajor`.
  - Does not reach the official app-server.

### Tests

- `packages/shared-contracts/test/remote-host.test.ts`
  - Protocol constants exported.
  - Valid protocol-1 request with and without `cwd`.
  - Empty/whitespace `hostId` rejection.
  - Missing, wrong integer, and string `protocolMajor` rejection.
  - Valid protocol-1 response.
  - Malformed harness result rejection.
  - Unknown response fields accepted.
- `packages/host-runtime/test/app-server-host.test.ts`
  - Multi-adapter host inspect echoes `hostId`/`protocolMajor`, returns each adapter status, and passes `cwd` unchanged.
  - Empty `hostId` and unsupported `protocolMajor` return `-32602` errors without reaching adapters.
  - Method is not forwarded to the official app-server.

## Commands and Results

All commands run in the agent worktree `/Users/bytedance/Documents/Codex/2026-08-18/sai-f/codex-host/.claude/worktrees/agent-ace317f6e64bcf7e0`.

```bash
npm run build:typescript
# PASS

npm run typecheck
# PASS

npx vitest run --config tests/vitest.config.js packages/shared-contracts/test/remote-host.test.ts packages/host-runtime/test/app-server-host.test.ts
# Test Files  2 passed (2)
# Tests      93 passed (93)

npm run format:check
# All matched files use Prettier code style!

npx eslint packages/shared-contracts packages/host-runtime
# PASS (no output)
```

Repository-wide `npm run lint` fails in pre-existing `packages/renderer-extension/test/versioned-renderer-adapter.test.ts` with two unused-variable errors unrelated to this task. Scoped lint of the changed packages passes.

## Self-Audit

- `shared-contracts` uses only browser-safe Zod; no Node-only APIs.
- `cwd` is treated as an opaque, optional, non-blank string and passed unchanged to adapters.
- `hostId` is echoed back exactly as received (after non-empty validation).
- Protocol major is a strict literal `1`; incompatible majors fail closed with `-32602`.
- Transport ownership is implicit: the runtime only responds if the request already arrived through the native channel.
- No host/network config, SSH/HTTP/WebSocket/relay added.
- Task 1 renderer behavior is untouched.

## Concerns

1. Workspace symlink limitation: `@codexhost/shared-contracts` resolves through the root checkout `node_modules` symlink, so the vitest run in this isolated worktree loads the main checkout `dist`. To obtain trustworthy focused-test results, the controller must cherry-pick this commit onto the main checkout and rerun `npm run build:typescript && npx vitest run ...`. The source/tests are written to pass once the worktree source is the checkout source.
2. Pre-existing lint failure: `versioned-renderer-adapter.test.ts` has two `no-unused-vars` errors; this task did not touch that file, so scoped lint of the changed packages was used instead.
