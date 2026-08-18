# Remote Codex Host Harnesses Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a ChatGPT Desktop composer use only the Codex Host harnesses installed on its native owning host, including a linked remote Desktop host, while falling back invisibly to stock UI when remote support is absent or incompatible.

**Architecture:** Derive the composer's native `hostId` and cwd from its permission control, resolve the React request bridge with the same `hostId`, and send versioned Codex Host capability and harness calls through that bridge. Keep renderer discovery, availability, selection, and lifecycle state host-scoped; a remote composer mounts Codex Host controls only after a schema-valid compatible response from its own host.

**Tech Stack:** TypeScript 6, Zod 4, Vitest 4, React Fiber/DOM introspection, esbuild, Node.js 24, Rust 1.97 packaging.

**Spec:** `docs/superpowers/specs/2026-08-18-remote-codexhost-harnesses-design.md`

## Global Constraints

- Reuse ChatGPT Desktop's native request-manager transport; add no SSH, HTTP, WebSocket, relay, port, token, or address storage.
- A remote project may use only the owning remote host's harnesses, models, permissions, configuration, credentials, MCP, hooks, skills, cwd, and processes.
- Missing, unreachable, malformed, host-mismatched, or protocol-incompatible remote Codex Host must leave stock UI with no Codex Host warning or selector.
- Never fall back from a remote composer to a local external harness.
- Preserve existing local-project behavior.
- Protocol major version starts at `1`; compatibility requires exact major equality and exact response/request host ID equality.
- Remote paths are opaque strings on the viewing machine and are passed unchanged.
- Required real acceptance is macOS ARM64 viewing a Linux x64 remote project; Windows remote interoperability is out of scope.
- Follow TDD, run focused tests after every change, and commit each independently testable task.

## File Structure

- `packages/renderer-extension/src/renderer-composer-host.ts` — focused React-fiber extraction of composer `hostId` and cwd.
- `packages/renderer-extension/src/versioned-renderer-adapter.ts` — discover all supported native request bridges and select by exact host ID rather than hard-coded `local`.
- `packages/shared-contracts/src/remote-host.ts` — versioned remote-capability request/response schemas and exported TypeScript types.
- `packages/shared-contracts/src/index.ts` — export remote-host contracts.
- `packages/host-runtime/src/app-server-host.ts` — answer capability requests using adapters installed in the serving runtime.
- `packages/renderer-extension/src/renderer-model-client.ts` — create a client for an explicitly selected bridge and perform remote capability discovery.
- `packages/renderer-extension/src/renderer-composer-dom.ts` — mount/remove controls according to composer host context; incorporate the installed-package regression patch.
- `packages/renderer-extension/src/renderer-binding-probe.ts` — scope harness catalogs, availability, selection, usage, and operations to one bound host context.
- `packages/renderer-extension/src/renderer-fork-control.ts` — resolve a fork target's host ID and route only when a matching manager is bound; otherwise retain stock behavior.
- `packages/desktop-control/src/renderer-draft-prewarm-policy.ts` and `renderer-draft-prewarm-runtime.ts` — remove the local-only assumption only after selecting the exact target host.
- Existing adjacent `test/*.test.ts` files — unit and integration regression coverage.
- `.github/workflows/feature-packages.yml` — manually build and upload macOS ARM64 and Linux x64 feature artifacts without publishing.
- `docs/remote-projects.md` and `docs/remote-projects.zh-CN.md` — installation, compatibility, and fallback behavior.

---

### Task 1: Composer Host Context and Exact Request-Bridge Selection

**Files:**
- Create: `packages/renderer-extension/src/renderer-composer-host.ts`
- Create: `packages/renderer-extension/test/renderer-composer-host.test.ts`
- Modify: `packages/renderer-extension/src/renderer-composer-dom.ts`
- Modify: `packages/renderer-extension/test/renderer-composer-permissions.test.ts`
- Modify: `packages/renderer-extension/src/versioned-renderer-adapter.ts`
- Modify: `packages/renderer-extension/test/versioned-renderer-adapter.test.ts`

**Interfaces:**
- Produces: `ComposerHostContext = { hostId: string; cwd?: string }`.
- Produces: `composerHostContext(composer: HTMLElement): ComposerHostContext | null`.
- Produces: `PrewarmTarget.hostId: string` for every accepted bridge.
- Produces: `findActivePrewarmTargets(root: ParentNode, hostId?: string): PrewarmTarget[]`, where an optional host ID filters by exact equality and ambiguity remains an error at the caller.
- Consumes: native permission props `permissionsHostId` and `permissionsCwdOverride` without normalizing cwd.

- [ ] **Step 1: Write failing composer-context tests**

Add fixtures whose permission button React owner props contain local and remote host IDs, a remote Linux cwd, missing host ID, non-string cwd, and two conflicting owners. Assert exact extraction for valid fixtures and `null` for missing/ambiguous fixtures.

- [ ] **Step 2: Run the focused test and verify failure**

Run: `npx vitest run --config tests/vitest.config.js packages/renderer-extension/test/renderer-composer-host.test.ts`

Expected: FAIL because `renderer-composer-host.ts` and `composerHostContext` do not exist.

- [ ] **Step 3: Implement minimal host-context extraction**

Walk only the permission control's React owner chain, reuse the same structural ownership checks as `isNativePermissionModeControlCandidate`, cap traversal depth, require one stable string `permissionsHostId`, and return `permissionsCwdOverride` only when it is a string. Do not inspect paths or map host names.

- [ ] **Step 4: Write failing exact-manager tests**

Extend `versioned-renderer-adapter.test.ts` with simultaneous bridges for `local` and a remote host such as `ssh:linux-dev`. Assert the unfiltered discovery returns both, exact filtering returns only the requested bridge, unknown host returns none, and duplicate bridges for one host remain detectable as ambiguous.

- [ ] **Step 5: Run manager tests and verify failure**

Run: `npx vitest run --config tests/vitest.config.js packages/renderer-extension/test/versioned-renderer-adapter.test.ts`

Expected: FAIL because the current signature accepts only bridges whose `hostId === "local"`.

- [ ] **Step 6: Implement host-neutral discovery**

Change `matchesCurrentPrewarmSignature` to require a non-empty string `bridge.hostId` plus the existing request methods. Preserve current signature validation and return each bridge's exact host ID. Add exact host filtering without selecting the first global manager.

- [ ] **Step 7: Port the installed-package UI safety regression**

Use `composerHostContext` in composer DOM reconciliation. Until later capability work exists, mount existing controls only for `hostId === "local"`; remove mounted controls and restore native controls when the host becomes non-local. Change adapter application success to `state.agent === "codex" || adapterApplied === true`.

- [ ] **Step 8: Run focused regression tests**

Run:
`npx vitest run --config tests/vitest.config.js packages/renderer-extension/test/renderer-composer-host.test.ts packages/renderer-extension/test/renderer-composer-permissions.test.ts packages/renderer-extension/test/versioned-renderer-adapter.test.ts packages/renderer-extension/test/renderer-binding-probe.test.ts`

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add packages/renderer-extension/src/renderer-composer-host.ts packages/renderer-extension/src/renderer-composer-dom.ts packages/renderer-extension/src/versioned-renderer-adapter.ts packages/renderer-extension/test/renderer-composer-host.test.ts packages/renderer-extension/test/renderer-composer-permissions.test.ts packages/renderer-extension/test/versioned-renderer-adapter.test.ts
git commit -m "fix(renderer): bind controls to the owning host"
```

### Task 2: Versioned Remote Host Capability Contract

**Files:**
- Create: `packages/shared-contracts/src/remote-host.ts`
- Create: `packages/shared-contracts/test/remote-host.test.ts`
- Modify: `packages/shared-contracts/src/index.ts`
- Modify: `packages/host-runtime/src/app-server-host.ts`
- Modify: `packages/host-runtime/test/app-server-host.test.ts`

**Interfaces:**
- Produces: `REMOTE_HOST_PROTOCOL_MAJOR = 1`.
- Produces: `REMOTE_HOST_INSPECT_METHOD = "codexhost/host/inspect"`.
- Produces: `RemoteHostInspectParams = { protocolMajor: 1; hostId: string; cwd?: string }`.
- Produces: `RemoteHostInspection = { protocolMajor: 1; hostId: string; harnesses: Record<HarnessId, HarnessInspection> }`.
- Consumes: existing `HarnessInspection` and adapter `inspect({ cwd })`.

- [ ] **Step 1: Write failing schema tests**

Cover valid protocol-1 request/response, optional opaque cwd, empty host rejection, wrong protocol rejection, malformed harness result rejection, and preservation of unknown response fields for forward compatibility where existing Zod conventions allow it.

- [ ] **Step 2: Run schema tests and verify failure**

Run: `npx vitest run --config tests/vitest.config.js packages/shared-contracts/test/remote-host.test.ts`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement and export the contract**

Define strict request validation, response validation using existing harness IDs/inspection schemas, literal protocol major `1`, and the method constant. Keep transport details out of shared contracts.

- [ ] **Step 4: Write failing runtime dispatch tests**

In `app-server-host.test.ts`, send `codexhost/host/inspect` with a remote host ID and cwd. Assert every configured adapter is inspected using the unchanged cwd, the response echoes the host ID and protocol, and adapter results come from that runtime. Add malformed and unsupported-protocol cases that produce JSON-RPC errors without reaching adapters.

- [ ] **Step 5: Run runtime tests and verify failure**

Run: `npx vitest run --config tests/vitest.config.js packages/host-runtime/test/app-server-host.test.ts`

Expected: FAIL because the method is forwarded to stock Codex instead of intercepted.

- [ ] **Step 6: Implement runtime capability dispatch**

Intercept the method before generic forwarding, parse params, inspect adapters concurrently with the supplied cwd, and return a schema-valid inspection. Do not add host/network configuration to the runtime; receiving the request through the native channel is the proof of transport ownership.

- [ ] **Step 7: Run focused and type tests**

Run:
`npx vitest run --config tests/vitest.config.js packages/shared-contracts/test/remote-host.test.ts packages/host-runtime/test/app-server-host.test.ts`

Then: `npm run typecheck`

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/shared-contracts/src/remote-host.ts packages/shared-contracts/src/index.ts packages/shared-contracts/test/remote-host.test.ts packages/host-runtime/src/app-server-host.ts packages/host-runtime/test/app-server-host.test.ts
git commit -m "feat(protocol): inspect harnesses on a native host"
```

### Task 3: Host-Bound Renderer Client and Fail-Closed Discovery

**Files:**
- Modify: `packages/renderer-extension/src/renderer-model-client.ts`
- Modify: `packages/renderer-extension/test/renderer-model-client.test.ts`
- Modify: `packages/renderer-extension/src/renderer-binding-probe.ts`
- Modify: `packages/renderer-extension/test/renderer-binding-probe.test.ts`

**Interfaces:**
- Consumes: one exact `PrewarmTarget` selected by host ID.
- Produces: `createRendererModelClient(candidates, expectedHostId)` that returns `null` unless exactly one candidate has the same host ID and a callable `sendRequest`.
- Produces: `inspectHost(params: RemoteHostInspectParams): Promise<RemoteHostInspection>`.
- Produces: host-keyed discovery cache with pending/compatible/unavailable states and in-flight request coalescing.

- [ ] **Step 1: Write failing client-binding tests**

Provide local and remote candidate managers with spies. Assert a client bound to the remote ID sends only through the remote manager, no/duplicate matches return `null`, response host mismatch is rejected, malformed/incompatible responses reject, and cwd is transmitted unchanged.

- [ ] **Step 2: Run client tests and verify failure**

Run: `npx vitest run --config tests/vitest.config.js packages/renderer-extension/test/renderer-model-client.test.ts`

Expected: FAIL because the current client takes the first callable candidate and has no host inspection.

- [ ] **Step 3: Implement exact binding and inspection**

Select exactly one manager by host ID, use the shared request/response schemas, and never retry through another manager. Preserve existing local client calls through the selected manager.

- [ ] **Step 4: Write failing probe/cache tests**

Cover two host IDs with different harness results, coalesced simultaneous inspection for one host, no cross-host catalog/availability leakage, invalidation after request failure, and remote failure producing no mounted-capability signal.

- [ ] **Step 5: Run probe tests and verify failure**

Run: `npx vitest run --config tests/vitest.config.js packages/renderer-extension/test/renderer-binding-probe.test.ts`

Expected: FAIL because availability and catalogs are globally keyed by agent.

- [ ] **Step 6: Implement host-scoped discovery state**

Bind each probe instance to a `ComposerHostContext` and model client. Store availability/catalog/selection state inside that binding, not module-global maps. Keep local inspection behavior unchanged; require compatible host inspection before exposing external agents for non-local bindings.

- [ ] **Step 7: Run focused tests**

Run:
`npx vitest run --config tests/vitest.config.js packages/renderer-extension/test/renderer-model-client.test.ts packages/renderer-extension/test/renderer-binding-probe.test.ts`

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/renderer-extension/src/renderer-model-client.ts packages/renderer-extension/src/renderer-binding-probe.ts packages/renderer-extension/test/renderer-model-client.test.ts packages/renderer-extension/test/renderer-binding-probe.test.ts
git commit -m "feat(renderer): discover harnesses per native host"
```

### Task 4: Remote Composer Mounting and Lifecycle Routing

**Files:**
- Modify: `packages/renderer-extension/src/renderer-composer-dom.ts`
- Modify: `packages/renderer-extension/test/renderer-composer-permissions.test.ts`
- Modify: `packages/renderer-extension/test/renderer-binding-probe.test.ts`
- Modify: `packages/renderer-extension/src/renderer-fork-control.ts`
- Modify: `packages/renderer-extension/test/renderer-fork-control.test.ts`
- Modify: `packages/desktop-control/src/renderer-draft-prewarm-policy.ts`
- Modify: `packages/desktop-control/src/renderer-draft-prewarm-runtime.ts`
- Modify: `packages/desktop-control/test/renderer-draft-prewarm-policy.test.ts`

**Interfaces:**
- Consumes: `ComposerHostContext`, exact host-bound model client, compatible remote inspection.
- Produces: asynchronous composer reconciliation that leaves native controls visible while probing, mounts remote controls only after compatibility, and restores stock UI on invalidation.
- Produces: fork/prewarm routing that accepts an explicit matching host ID or declines without touching stock controls.

- [ ] **Step 1: Write failing remote mounting lifecycle tests**

Cover pending inspection (stock UI), compatible response (remote-only picker), absent method (stock UI), protocol mismatch (stock UI), host mismatch (stock UI), host change after mount (remove and restore), and composer DOM recycling between local and remote hosts.

- [ ] **Step 2: Run composer tests and verify failure**

Run: `npx vitest run --config tests/vitest.config.js packages/renderer-extension/test/renderer-composer-permissions.test.ts packages/renderer-extension/test/renderer-binding-probe.test.ts`

Expected: FAIL because non-local controls are always suppressed and no asynchronous capability mount exists.

- [ ] **Step 3: Implement fail-closed remote mounting**

Resolve context on every reconciliation, bind the exact manager, keep native controls untouched during inspection, mount with only returned ready harnesses after compatibility, and tag mounted state with host ID plus generation so stale promises cannot mount recycled composers.

- [ ] **Step 4: Write failing host-aware fork/prewarm tests**

Create local and remote mock bridges. Assert operations route only through the bridge whose host ID matches the target; no/duplicate bridge declines cleanly; remote cwd/model parameters remain unchanged; and the prior generic `hostId !== "local"` error is replaced by exact-host ambiguity checks.

- [ ] **Step 5: Run fork/prewarm tests and verify failure**

Run: `npx vitest run --config tests/vitest.config.js packages/renderer-extension/test/renderer-fork-control.test.ts packages/desktop-control/test/renderer-draft-prewarm-policy.test.ts`

Expected: FAIL because both features currently hard-code `local`.

- [ ] **Step 6: Implement exact-host lifecycle routing**

Carry target host ID from the DOM/fiber target, select its bridge exactly, and invoke existing request methods unchanged. If the native shape is unsupported, return no target and preserve the stock feature rather than using a local bridge.

- [ ] **Step 7: Run renderer and desktop-control suites**

Run:
`npx vitest run --config tests/vitest.config.js packages/renderer-extension/test packages/desktop-control/test`

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/renderer-extension/src/renderer-composer-dom.ts packages/renderer-extension/src/renderer-fork-control.ts packages/renderer-extension/test packages/desktop-control/src/renderer-draft-prewarm-policy.ts packages/desktop-control/src/renderer-draft-prewarm-runtime.ts packages/desktop-control/test/renderer-draft-prewarm-policy.test.ts
git commit -m "feat(renderer): route remote harness sessions by host"
```

### Task 5: Documentation and Feature Artifact Workflow

**Files:**
- Create: `docs/remote-projects.md`
- Create: `docs/remote-projects.zh-CN.md`
- Create: `.github/workflows/feature-packages.yml`
- Modify: `README.md`
- Modify: `docs/README.zh-CN.md`

**Interfaces:**
- Produces: a `workflow_dispatch` and feature-branch workflow that runs checks, packages `macos-arm64` and `linux-x64`, and uploads npm/install artifacts without publishing.
- Documents: both machines need ChatGPT Desktop native linking and Codex Host installation; remote host owns all harness state; silent stock fallback and protocol compatibility.

- [ ] **Step 1: Add the packaging workflow**

Use `actions/checkout@v4`, `.node-version`, npm `11.8.0`, Rust `1.97.1`, and the existing release scripts. Matrix only `macos-arm64`/`aarch64-apple-darwin` on `macos-14` and `linux-x64`/`x86_64-unknown-linux-gnu` on `ubuntu-latest`. Run `npm ci`, `npm run check`, then existing package/smoke commands with a non-publishing test version derived from the run number; upload `.tgz` and macOS installer outputs for seven days.

- [ ] **Step 2: Add bilingual remote-project docs**

Document topology, installation on both machines, host isolation, no fallback, compatible-version behavior, troubleshooting via diagnostics without adding composer UI, and the macOS/Linux acceptance procedure.

- [ ] **Step 3: Link docs from both READMEs**

Add one concise remote-project link in each language without changing unrelated introduction copy.

- [ ] **Step 4: Validate workflow and docs formatting**

Run: `npm run format:check`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/feature-packages.yml README.md docs/README.zh-CN.md docs/remote-projects.md docs/remote-projects.zh-CN.md
git commit -m "ci: package remote host feature artifacts"
```

### Task 6: Full Verification, Push, Actions, and Two-Machine Acceptance

**Files:**
- Modify only if failures reveal a product defect; each fix requires a regression test and separate commit.

**Interfaces:**
- Consumes: all preceding feature interfaces.
- Produces: green local checks, fork branch, green GitHub Actions artifacts, and recorded macOS ARM64 ↔ Linux x64 acceptance evidence.

- [ ] **Step 1: Use the repository-required toolchain**

Activate Node `24.13.1`, install npm `11.8.0`, and run `npm ci`. Confirm `node --version` and `npm --version` exactly match `package.json`.

- [ ] **Step 2: Run full static and test verification**

Run: `npm run check`

Expected: format, lint, typecheck, TypeScript/Vitest, Rust fmt/clippy/tests all PASS.

- [ ] **Step 3: Build release surfaces locally**

Run: `npm run build && npm run release:npm:pack -- --target macos-arm64 --version 0.2.4-remote.test`

Expected: renderer, host runtime, desktop controller, Rust binaries, and macOS npm package build successfully.

- [ ] **Step 4: Review the complete diff**

Run: `git diff upstream/main...HEAD --check`, inspect `git diff --stat upstream/main...HEAD`, and use the repository review skill. Fix only verified issues with tests.

- [ ] **Step 5: Push the feature branch**

Run: `git push -u origin feat/remote-codexhost-harnesses`.

- [ ] **Step 6: Trigger and watch feature packaging**

Run: `gh workflow run feature-packages.yml --ref feat/remote-codexhost-harnesses` and `gh run watch <run-id> --exit-status`.

Expected: check and both package matrix jobs PASS.

- [ ] **Step 7: Download artifacts**

Run: `gh run download <run-id> --dir build/actions/<run-id>` and verify non-empty macOS ARM64 and Linux x64 package archives.

- [ ] **Step 8: Install Linux artifact over SSH**

Copy the Linux `.tgz` to `caijialin.626@10.36.7.15`, install it with that user's Node/npm environment, verify `codexhost --version`, and launch the remote Desktop through its existing native setup. Do not copy local credentials or config.

- [ ] **Step 9: Install macOS artifact locally**

Stop the currently running Codex Host cleanly, preserve the installed 0.2.4 package path for rollback, install the Actions-built macOS artifact, verify its version/commit, and relaunch ChatGPT Desktop through `codexhost`.

- [ ] **Step 10: Execute real acceptance**

Open a Linux-owned project on macOS. Verify the picker contains only Linux-installed harnesses; start Pi and Claude Code conversations; verify Linux cwd/process/config/credentials, streaming, cancellation, permissions, and one approval. Verify a local macOS project remains local. Stop remote Codex Host and confirm the remote composer is stock with no selector. Restore it and confirm controls return. Exercise an incompatible protocol fixture and confirm the same stock fallback.

- [ ] **Step 11: Record final evidence and status**

Report commit IDs, GitHub Actions URL, artifact names/hashes, installed versions, test commands, and acceptance results. Keep any unresolved real-environment limitation explicit; do not claim completion if the native remote probe cannot be demonstrated.
