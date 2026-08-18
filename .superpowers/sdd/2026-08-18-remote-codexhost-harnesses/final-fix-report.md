# Final Fix Round Report

## Scope

Implemented verified final-review findings 1, 3, and 4 only. Finding 2's separately adjudicated transport/host-echo architecture was not changed.

## Changes

- Replaced the installation-time single draft/prewarm policy with an exact-host registry. Multiple local/remote policies coexist, installing a replacement disposes only the old policy for that host, and host lookup fails closed when absent.
- Updated request-manager discovery to enumerate exact composer host bindings, reject conflicting same-host managers, and install missing or bridge-replaced exact-host policies without using a mutable cross-host fallback. The registry's `matches(hostId, bridge)` compares native bridge object identity, so reconnecting the same host replaces only its stale policy.
- Changed remote five-second revalidation to remount whenever a validated inspection changes, even when ready harness IDs remain identical, while retaining context, bridge, and lifecycle generation checks.
- Added a typed transport/request failure boundary around native manager requests. The classifier preserves the established structured JSON-RPC application rejection shape `{ code: integer, message: string, data?: JSON }` as an ordinary operation error. Other rejection shapes are treated as delivery/connection/bridge failures because the native request manager provides no structured remote error marker for them; mounted remote ownership/model/thinking/permission operations then invalidate only the matching composer binding and restore stock UI.
- Added identity-and-generation-scoped lifecycle invalidation so stale failures cannot remove a newer mount.

## Regression Coverage

- Simultaneous exact-host draft/prewarm policy routing, discovery identity matching, and per-host bridge replacement while another host remains intact.
- Local/remote policy transitions and stale binding invalidation.
- Same-ready-ID remote catalog refresh remount.
- Ownership, model, thinking, and permission genuine-disconnect classification plus structured JSON-RPC application-error preservation.
- Existing exact-host discovery, coalescing, bridge isolation, and stale-result tests remain passing.

## Verification

- Focused Vitest: 5 files, 102 tests passed.
- TypeScript typecheck: passed.
- Renderer build: passed.
- ESLint on touched TypeScript files: passed.
- Prettier check on touched TypeScript files: passed.
- `git diff --check`: passed.

## Concerns

- No second transport, nonce, or unsupported runtime host identity was added.
- Real two-machine ChatGPT Desktop acceptance remains outside this code-only fix round.
