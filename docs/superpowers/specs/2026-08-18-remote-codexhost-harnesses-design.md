# Remote Codex Host Harnesses Design

## Summary

Codex Host will support ChatGPT Desktop's native remote projects without creating a second transport. When two machines are linked by ChatGPT Desktop's native remote feature and both have Codex Host installed, a composer owned by one host discovers and uses only the harnesses installed on that host. Harness processes, models, permissions, credentials, configuration, MCP servers, hooks, skills, and working directories remain host-local.

A remote composer whose owning host does not run a compatible Codex Host remains indistinguishable from stock ChatGPT Desktop: no Codex Host picker, warning, placeholder, or fallback to a harness on the viewing machine is shown.

## Goals

- Route Codex Host discovery and harness traffic through the composer owner's native ChatGPT Desktop request manager.
- Isolate availability and session state by native `hostId`.
- Use the remote machine's harness installation, environment, credentials, configuration, permissions, and filesystem.
- Preserve existing local-project behavior.
- Fail closed to stock Desktop UI when a remote Codex Host is absent, unreachable, or protocol-incompatible.
- Validate real interoperability between macOS ARM64 and Linux x64.

## Non-goals

- No Codex Host-owned SSH, HTTP, WebSocket, relay, port forwarding, or authentication protocol.
- No synchronization of harness binaries, configuration, credentials, MCP servers, skills, or project files between machines.
- No fallback from a remote host to a local harness.
- No automatic remote installation or upgrade.
- Windows remote interoperability is outside the first acceptance scope.
- The feature will not expose remote status UI when capability discovery fails; stock UI is the fallback.

## Existing behavior and defects

The renderer currently treats external-harness availability as global and assumes the active request manager belongs to `hostId === "local"`. It mounts Codex Host controls on every recognized composer, even when React state identifies a non-local `permissionsHostId`. Draft prewarm and fork routing explicitly reject non-local host IDs.

The user's installed 0.2.4 package contains a local patch that:

1. Reads `permissionsHostId` from the native permission control's React fiber.
2. Avoids mounting, and removes, local Codex Host controls for non-local composers.
3. Treats a successful adapter application explicitly instead of relying on nullish coalescing.

That patch is the correct fail-closed baseline but does not discover or route to a remote Codex Host.

## Architecture

### Host context

The renderer derives a `ComposerHostContext` from the native permission-mode control and request-manager React state:

- `hostId`: the native Desktop host identifier, including `"local"`.
- `cwd`: the host-owned working directory override when available.
- `requestManager`: the native manager whose bridge has the same `hostId`.

Host identity is not inferred from paths or machine names. A composer is eligible for Codex Host enhancement only after its permission owner and request manager resolve to the same host ID. Ambiguous or incomplete state is ineligible and retains stock UI.

### Native transport reuse

Codex Host custom requests continue to use the request manager's existing `sendRequest` path. Selecting the manager by the composer's host ID delegates transport, authentication, connection lifecycle, and remote delivery to ChatGPT Desktop.

No Codex Host endpoint is opened. For a remote project, custom requests arrive at the Codex Host runtime launched on the remote Desktop machine. That runtime inspects and starts its local harness adapters, so all subprocess environment and filesystem access are naturally remote.

### Capability and protocol discovery

Before mounting controls for a non-local composer, the renderer sends a lightweight Codex Host capability request through that host's request manager. The response contains:

- a versioned Codex Host remote protocol identifier;
- the serving native host ID, echoed for binding validation;
- the existing per-harness inspection results and catalogs needed by the picker;
- supported session capabilities and permission modes.

The first protocol version is intentionally narrow and reuses existing harness inspection schemas where possible. Compatibility requires the same major protocol version and a matching response host ID. Unknown fields remain forward-compatible.

Discovery is keyed by host ID and cached only for a short renderer lifecycle interval. Concurrent requests for the same host are coalesced. Connection changes and failed harness operations invalidate the entry.

### Fail-closed UI lifecycle

Composer controls follow these states:

1. **Unresolved:** native ownership or manager binding is incomplete; show stock UI.
2. **Local:** preserve current local Codex Host behavior.
3. **Remote probing:** keep stock UI visible while capability discovery runs.
4. **Remote compatible:** mount controls populated exclusively from that host's response.
5. **Remote unavailable/incompatible:** keep stock UI and do not show a Codex Host message.

A mounted remote control is removed and native controls restored if the composer changes host, the manager disappears, protocol validation fails, or the DOM is recycled for another conversation.

### Per-host state and routing

All renderer state that influences availability or execution is scoped by host ID:

- harness availability and model catalogs;
- selected external agent and model;
- permission modes and capabilities;
- usage and credits queries;
- draft/prewarm target selection;
- thread ownership and fork targets where supported.

Every custom call is sent through the manager bound to the same host context. The implementation must not accept a first or globally active manager when multiple hosts exist.

The remote `cwd` is passed unchanged over the native channel and interpreted only by the remote runtime. The viewing machine does not normalize, test, or translate it.

### Session behavior

Once a remote harness is selected, thread creation and subsequent message, cancel, approval, usage, and model operations use the remote manager. The remote Host Runtime invokes the existing adapter composition and session machinery. Harness commands and configuration are read from the remote process environment, including remote Claude Code/Pi credentials and settings.

Native Codex remains available through stock Desktop behavior. Codex Host controls never make a local external harness appear in a remote project.

### Local-only features

Features whose native Desktop shape cannot yet be bound safely to a non-local request manager remain disabled for remote external-harness sessions rather than falling back locally. This includes any fork or draft-prewarm path until its target selection is proven host-aware. Disabling such a feature must not hide or corrupt the stock native control.

## Protocol compatibility

- Protocol compatibility is based on a small integer major version, initially `1`.
- A missing method, timeout, malformed response, mismatched host ID, or unsupported major version is treated as “Codex Host absent” for UI purposes.
- No automatic upgrade is attempted.
- Errors may be recorded in diagnostics, but no user-facing warning is added to the composer.
- Local behavior does not require the remote capability handshake.

## Error handling and security

- Native Desktop remains responsible for remote authentication and authorization.
- Codex Host does not persist remote connection tokens or addresses.
- Responses are schema-validated before controls mount.
- Host ID matching prevents a response from one manager from populating another host's composer.
- Timeouts, disconnects, and protocol errors restore stock UI.
- Remote paths are opaque on the viewing machine.
- Existing approval requests continue over the same native channel and are enforced by the runtime that owns the harness process.

## Testing

### Unit and integration tests

- Extract host ID and cwd from representative local and remote React fiber shapes.
- Resolve a request manager by exact host ID and reject ambiguity.
- Preserve existing local manager behavior.
- Keep controls unmounted while remote discovery is pending or fails.
- Mount only the harnesses returned by the remote host.
- Remove controls when a composer moves between hosts or loses its manager.
- Keep availability, selections, catalogs, permissions, usage, and credits isolated between two host IDs.
- Reject malformed, mismatched-host, and incompatible-version responses.
- Route every lifecycle operation through the selected host's mocked manager.
- Pass remote cwd unchanged to adapter session creation.
- Verify absent Codex Host behaves exactly like stock Desktop.
- Cover the user's local patch regressions: non-local composers must never receive local controls, and adapter application success must be explicit.

### Repository checks

Run formatting, lint, type checking, TypeScript tests, Rust checks, renderer build, and package smoke tests. Existing CI remains cross-platform; Windows is allowed to build and test but is not part of remote interoperability acceptance.

### Real acceptance

1. Build macOS ARM64 and Linux x64 packages from the same commit.
2. Install the macOS package on the viewing machine and Linux package on `caijialin.626@10.36.7.15`.
3. Start ChatGPT Desktop/Codex Host on both machines and use their existing native remote link.
4. Verify a Linux-owned project opened on macOS lists only Linux-installed harnesses.
5. Start conversations with Pi and Claude Code; verify process execution, cwd, credentials/config, permissions, streaming, cancellation, and at least one approval occur on Linux.
6. Verify a local macOS project still lists only macOS-installed harnesses.
7. Stop or remove remote Codex Host and verify the remote composer returns to stock UI with no Codex Host selector.
8. Test an incompatible protocol fixture and verify the same stock fallback.

## Packaging and delivery

GitHub Actions must run repository checks and produce installable macOS ARM64 and Linux x64 npm/package artifacts from the feature commit. Packaging changes should be limited to what the existing release machinery requires; the repository already defines both targets. The implementation commit is pushed to the fork feature branch, and Actions artifacts are used for final installation testing where possible.

## Success criteria

The feature is complete when a macOS ARM64 Desktop can use Pi and Claude Code installed on a linked Linux x64 Desktop for a Linux-owned remote project, with all execution state sourced from Linux; local projects remain local; and missing or incompatible remote Codex Host installations leave the remote composer visually and behaviorally stock.