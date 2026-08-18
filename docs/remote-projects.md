# Native remote projects

codexhost can use the native remote-project connection already established by Codex Desktop. It does not add SSH, a relay, port forwarding, or a codexhost network endpoint.

This feature currently targets a macOS ARM64 viewing machine connected to a Linux x64 project-owning machine. Windows remote interoperability is deferred.

## Topology and setup

Both machines must have:

1. a supported Codex Desktop installation;
2. Codex Desktop's native machine linking configured and working; and
3. codexhost installed and used to launch Codex Desktop.

Install codexhost on each machine with the package appropriate for that machine. The macOS machine may use the DMG or npm package. Linux x64 uses the npm package; see the [Linux notes](linux.md). Run `codexhost inspect` on each machine before launching to confirm that its local Desktop installation is recognized.

Install each Harness and its CLI only on the machine where it should execute. For example, a Linux-owned project can use Pi or Claude Code installed on Linux even when its composer is viewed on macOS. Installing those Harnesses only on the viewing Mac does not make them available to the Linux-owned project.

## Host ownership and isolation

Codex Desktop identifies the native host that owns each composer. codexhost selects that exact host's native request manager and sends discovery and session traffic through the existing Desktop connection. It does not infer ownership from a pathname or machine name.

For a remote project, the remote machine owns all Harness execution state:

- Harness installations and CLI binaries;
- Accounts, credentials, environment variables, and Provider configuration;
- Harness configuration, MCP servers, hooks, and skills;
- The project working directory (`cwd`), files, and filesystem permissions;
- Permission Modes, Approval Requests, and other Harness interactions;
- Harness processes, child processes, Native Sessions, model catalogs, and usage state.

The viewing machine renders the Codex Desktop UI and forwards native interactions. Remote paths remain opaque to it. Nothing above is copied, synchronized, normalized, or translated by codexhost. In particular, do not copy credentials from the viewer as a workaround.

There is **no local Harness fallback**. A remote composer never uses a Harness, CLI, credential, configuration, MCP server, hook, skill, working directory, permission policy, or process from the viewing machine.

## Compatibility and UI policy

Remote capability discovery currently uses codexhost remote protocol major version `1`. A response is accepted only when its protocol major is supported, its native host ID exactly matches the requested host, and its Harness inspection payload is valid. Unknown response fields are tolerated for forward compatibility.

While a remote composer exists, capability discovery is revalidated on a bounded five-second cadence. Concurrent refreshes that share the same exact native bridge are coalesced. This refresh only rechecks capability; it never installs or upgrades codexhost, a Harness, or a CLI. Remote installation and upgrades are always explicit operator actions.

If the remote codexhost is absent, stopped, unreachable, malformed, host-mismatched, or protocol-incompatible, the composer stays indistinguishable from stock Codex Desktop:

- no codexhost Agent or Model selector is mounted;
- no placeholder or warning is added to the composer; and
- no request falls back to a local external Harness.

The same silent stock UI is used while discovery is pending. Controls are removed and native controls are restored if ownership changes, the native manager disappears, or a later refresh fails. Native Codex behavior remains available through Codex Desktop.

The handshake does not auto-upgrade either machine. If the two installations are incompatible, install mutually compatible codexhost builds yourself and relaunch both Desktops.

## macOS ARM64 viewer to Linux x64 acceptance

Use macOS and Linux packages produced from the same feature-artifact workflow run.

1. Install the macOS ARM64 package on the viewing Mac and both Linux x64 npm tarballs (the meta and platform packages) on the Linux machine.
2. Install and authenticate Pi and Claude Code on Linux. Keep at least one different Harness absent from Linux or available only on macOS so host isolation is observable.
3. Launch Codex Desktop through codexhost on both machines, then confirm their native Desktop link is online.
4. On macOS, open a project whose native owner is Linux. Confirm the picker lists only ready Linux Harnesses, not macOS-only Harnesses.
5. Start Pi and Claude Code Threads. Verify on Linux that `cwd`, command processes, configuration, credentials, MCP servers, hooks, skills, permissions, streaming, cancellation, and at least one Approval Request all come from Linux.
6. Open a Mac-owned local project and confirm that its Harness list and processes remain Mac-local.
7. Quit the Linux Desktop/codexhost process. The Linux-owned composer on macOS must return to stock UI without a codexhost selector or warning and without using a Mac Harness.
8. Relaunch Linux through codexhost. Compatible controls should return after native reconnection and bounded capability refresh.
9. For maintainer acceptance, repeat with an incompatible protocol fixture and confirm the same silent stock behavior.

## Troubleshooting

Remote discovery failures intentionally produce no composer UI. Diagnose them outside the composer:

1. Confirm the project is genuinely owned by the expected native host and that Codex Desktop's native link works without codexhost-specific assumptions.
2. Run `codexhost inspect` on **both** machines. It reports the local Desktop identity, version, executable, and process IDs; it does not inspect the other machine.
3. Fully quit Codex Desktop on each affected machine and launch it from a terminal with `CODEXHOST_STARTUP_TRACE=1 codexhost` to capture bounded startup diagnostics on stderr.
4. On the owning remote machine, verify the required Harness/CLI is installed, authenticated, configured, and usable in the remote project directory.
5. Confirm both codexhost packages came from compatible builds. A missing method, wrong protocol major, malformed reply, or mismatched host ID deliberately looks like stock UI.
6. Relaunch the remote machine first, wait for the native link to reconnect, and then reopen or revisit the remote composer on the viewer.

Do not treat a missing selector as permission to install or run the remote project's Harness locally. Preserve terminal output and workflow artifact versions when reporting an issue.

## Rollback

Before acceptance, record the installed version on each machine and retain the previous DMG or npm package. To roll back:

1. fully quit Codex Desktop and codexhost on both machines;
2. restore the previous macOS application/package and reinstall the previous exact npm version on Linux;
3. run `codexhost inspect` locally on both machines; and
4. relaunch both through codexhost and verify local projects before reopening the native remote project.

Rollback does not migrate or copy Harness state. Credentials, configuration, MCP, hooks, skills, files, and Native Sessions remain on their owning machine.
