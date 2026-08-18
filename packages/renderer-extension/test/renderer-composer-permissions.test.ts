import { describe, expect, it, vi } from "vitest";

import {
  createRemoteComposerLifecycle,
  isNativePermissionModeControlCandidate,
  type ComposerHostContext,
} from "../src/renderer-composer-dom.js";
import {
  rendererDraftPrewarmPolicyForHost,
  type RendererDraftPrewarmPolicy,
} from "../src/versioned-renderer-adapter.js";

function nativePermissionButton(
  options: {
    target?: string;
    includeOwner?: boolean;
    codexhost?: boolean;
    hasMenu?: boolean;
  } = {},
): Element {
  const target = options.target ?? "permissions";
  const attributes = new Map<string, string>([
    ["data-composer-navigation-target", target],
    ["aria-haspopup", options.hasMenu === false ? "dialog" : "menu"],
  ]);
  if (options.codexhost) attributes.set("data-codexhost-permission-mode-control", "composer-1");
  const owner =
    options.includeOwner === false
      ? null
      : {
          memoizedProps: {
            showPermissionsModeDropdown: true,
            permissionsHostId: "local",
            permissionsCwdOverride: null,
          },
          return: null,
        };
  const fiber = {
    memoizedProps: {
      "data-composer-navigation-target": target,
      "aria-haspopup": options.hasMenu === false ? "dialog" : "menu",
    },
    return: owner,
  };
  const element = {
    hasAttribute(name: string) {
      return attributes.has(name);
    },
    matches(selector: string) {
      return (
        selector.includes('button[aria-haspopup="menu"]') &&
        attributes.get("aria-haspopup") === "menu" &&
        attributes.get("data-composer-navigation-target") === "permissions"
      );
    },
  };
  Object.defineProperty(element, "__reactFiber$test", { value: fiber });
  return element as unknown as Element;
}

describe("versioned native Permission Mode control ownership", () => {
  it("accepts the reviewed semantic trigger and Composer ownership chain", () => {
    expect(isNativePermissionModeControlCandidate(nativePermissionButton())).toBe(true);
  });

  it("does not identify by visible label or a partial DOM match", () => {
    expect(
      isNativePermissionModeControlCandidate(nativePermissionButton({ includeOwner: false })),
    ).toBe(false);
    expect(
      isNativePermissionModeControlCandidate(nativePermissionButton({ target: "model" })),
    ).toBe(false);
    expect(isNativePermissionModeControlCandidate(nativePermissionButton({ hasMenu: false }))).toBe(
      false,
    );
  });

  it("never recaptures the codexhost replacement control", () => {
    expect(
      isNativePermissionModeControlCandidate(nativePermissionButton({ codexhost: true })),
    ).toBe(false);
  });
});

describe("remote Composer mounting lifecycle", () => {
  it("keeps stock UI while probing and mounts only ready remote Harnesses", async () => {
    const composer = {} as Element;
    const inspection = Promise.withResolvers<{
      harnesses: Record<string, { status: string }>;
    }>();
    const mount = vi.fn();
    const unmount = vi.fn();
    const binding = {};
    const context: ComposerHostContext = { hostId: "ssh:linux", cwd: "/srv/opaque" };
    const lifecycle = createRemoteComposerLifecycle({
      context: () => context,
      eligible: () => true,
      binding: () => ({ identity: binding, inspect: () => inspection.promise }),
      mount,
      unmount,
    });

    expect(lifecycle.reconcile(composer)).toBe(true);
    expect(mount).not.toHaveBeenCalled();
    expect(unmount).not.toHaveBeenCalled();

    inspection.resolve({
      harnesses: {
        pi: { status: "ready" },
        "claude-code": { status: "unavailable" },
        grok: { status: "error" },
      },
    });
    await inspection.promise;
    await Promise.resolve();

    expect(mount).toHaveBeenCalledWith(
      composer,
      expect.objectContaining({
        context: { hostId: "ssh:linux", cwd: "/srv/opaque" },
        identity: binding,
        readyHarnessIds: ["pi"],
      }),
    );
    lifecycle.dispose();
  });

  it.each(["missing method", "request failure", "protocol mismatch", "host mismatch"])(
    "preserves stock UI for %s",
    async () => {
      const composer = {} as Element;
      const mount = vi.fn();
      const unmount = vi.fn();
      const lifecycle = createRemoteComposerLifecycle({
        context: () => ({ hostId: "ssh:linux" }),
        eligible: () => true,
        binding: () => ({ identity: {}, inspect: async () => null }),
        mount,
        unmount,
      });

      expect(lifecycle.reconcile(composer)).toBe(true);
      await Promise.resolve();
      await Promise.resolve();

      expect(mount).not.toHaveBeenCalled();
      expect(unmount).not.toHaveBeenCalled();
      lifecycle.dispose();
    },
  );

  it("contains a synchronous remote inspection failure and keeps stock UI", () => {
    const composer = {} as Element;
    const mount = vi.fn();
    const unmount = vi.fn();
    const lifecycle = createRemoteComposerLifecycle({
      context: () => ({ hostId: "ssh:linux" }),
      eligible: () => true,
      binding: () => ({
        identity: {},
        inspect: () => {
          throw new Error("bridge disconnected");
        },
      }),
      mount,
      unmount,
    });

    expect(() => lifecycle.reconcile(composer)).not.toThrow();
    expect(mount).not.toHaveBeenCalled();
    expect(unmount).not.toHaveBeenCalled();
    lifecycle.dispose();
  });

  it("removes a mounted remote control when its host or cwd changes", async () => {
    const composer = {} as Element;
    const binding = {};
    let context: ComposerHostContext | null = { hostId: "ssh:first", cwd: "/srv/first" };
    const mount = vi.fn();
    const unmount = vi.fn();
    const lifecycle = createRemoteComposerLifecycle({
      context: () => context,
      eligible: () => true,
      binding: () => ({
        identity: binding,
        inspect: async () => ({ harnesses: { pi: { status: "ready" } } }),
      }),
      mount,
      unmount,
    });

    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();
    expect(mount).toHaveBeenCalledOnce();

    context = { hostId: "ssh:second", cwd: "/srv/second" };
    lifecycle.reconcile(composer);
    expect(unmount).toHaveBeenCalledWith(composer);
    lifecycle.dispose();
  });

  it("does not mount a stale promise into a recycled local or remote Composer", async () => {
    const composer = {} as Element;
    const stale = Promise.withResolvers<{ harnesses: Record<string, { status: string }> }>();
    const current = Promise.withResolvers<{ harnesses: Record<string, { status: string }> }>();
    const firstBinding = {};
    const secondBinding = {};
    let context: ComposerHostContext | null = { hostId: "ssh:first", cwd: "/srv/first" };
    let identity = firstBinding;
    let inspect = () => stale.promise;
    const mount = vi.fn();
    const lifecycle = createRemoteComposerLifecycle({
      context: () => context,
      eligible: () => true,
      binding: () => ({ identity, inspect }),
      mount,
      unmount: vi.fn(),
    });

    lifecycle.reconcile(composer);
    context = { hostId: "local" };
    lifecycle.reconcile(composer);
    stale.resolve({ harnesses: { pi: { status: "ready" } } });
    await stale.promise;
    await Promise.resolve();
    expect(mount).not.toHaveBeenCalled();

    context = { hostId: "ssh:second", cwd: "/srv/second" };
    identity = secondBinding;
    inspect = () => current.promise;
    lifecycle.reconcile(composer);
    current.resolve({ harnesses: { "claude-code": { status: "ready" } } });
    await current.promise;
    await Promise.resolve();
    expect(mount).toHaveBeenCalledOnce();
    expect(mount).toHaveBeenCalledWith(
      composer,
      expect.objectContaining({
        context: { hostId: "ssh:second", cwd: "/srv/second" },
        identity: secondBinding,
        readyHarnessIds: ["claude-code"],
      }),
    );
    lifecycle.dispose();
  });

  it("keeps stock UI across local-to-remote and remote-host policy transitions", async () => {
    const composer = {} as Element;
    const identity = {};
    let context: ComposerHostContext = { hostId: "local" };
    const policyForHost = (hostId: string): RendererDraftPrewarmPolicy => ({
      state: "ready",
      hostId,
      select: vi.fn(),
      clear: vi.fn(),
    });
    const policyTarget: { __codexhostDraftPrewarmPolicyV1?: RendererDraftPrewarmPolicy } = {
      __codexhostDraftPrewarmPolicyV1: policyForHost("local"),
    };
    const inspect = vi.fn(async () => ({ harnesses: { pi: { status: "ready" } } }));
    const mount = vi.fn();
    const unmount = vi.fn();
    const lifecycle = createRemoteComposerLifecycle({
      context: () => context,
      eligible: () => true,
      ready: (candidate) => rendererDraftPrewarmPolicyForHost(policyTarget, candidate) !== null,
      binding: () => ({ identity, inspect }),
      mount,
      unmount,
    });

    expect(lifecycle.reconcile(composer)).toBe(false);
    context = { hostId: "ssh:first" };
    expect(lifecycle.reconcile(composer)).toBe(true);
    await Promise.resolve();
    expect(inspect).not.toHaveBeenCalled();
    expect(mount).not.toHaveBeenCalled();

    policyTarget.__codexhostDraftPrewarmPolicyV1 = policyForHost("ssh:first");
    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();
    expect(mount).toHaveBeenCalledOnce();

    delete policyTarget.__codexhostDraftPrewarmPolicyV1;
    lifecycle.reconcile(composer);
    expect(unmount).toHaveBeenCalledWith(composer);
    expect(inspect).toHaveBeenCalledOnce();

    policyTarget.__codexhostDraftPrewarmPolicyV1 = policyForHost("ssh:first");
    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();
    expect(mount).toHaveBeenCalledTimes(2);

    context = { hostId: "ssh:second" };
    lifecycle.reconcile(composer);
    expect(unmount).toHaveBeenCalledWith(composer);
    expect(inspect).toHaveBeenCalledTimes(2);

    policyTarget.__codexhostDraftPrewarmPolicyV1 = policyForHost("ssh:second");
    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();
    expect(mount).toHaveBeenCalledTimes(3);
    expect(mount).toHaveBeenLastCalledWith(
      composer,
      expect.objectContaining({ context: { hostId: "ssh:second" } }),
    );
    lifecycle.dispose();
  });

  it("ignores a stale operation failure after a newer binding mounts", async () => {
    const composer = {} as Element;
    const firstIdentity = {};
    const secondIdentity = {};
    let identity = firstIdentity;
    const mount = vi.fn();
    const unmount = vi.fn();
    const lifecycle = createRemoteComposerLifecycle({
      context: () => ({ hostId: "ssh:linux" }),
      eligible: () => true,
      binding: () => ({
        identity,
        inspect: async () => ({ harnesses: { pi: { status: "ready" } } }),
      }),
      mount,
      unmount,
    });

    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();
    const firstGeneration = mount.mock.calls[0]?.[1].generation as number;

    identity = secondIdentity;
    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();
    const secondGeneration = mount.mock.calls[1]?.[1].generation as number;

    expect(lifecycle.invalidateBinding(composer, firstIdentity, firstGeneration)).toBe(false);
    expect(unmount).toHaveBeenCalledTimes(1);
    expect(lifecycle.invalidateBinding(composer, secondIdentity, secondGeneration)).toBe(true);
    expect(unmount).toHaveBeenCalledTimes(2);
    lifecycle.dispose();
  });

  it("removes mounted controls when a stable bridge becomes unavailable", async () => {
    const composer = {} as Element;
    const identity = {};
    let now = 0;
    const inspect = vi
      .fn<() => Promise<{ harnesses: Record<string, { status: string }> } | null>>()
      .mockResolvedValueOnce({ harnesses: { pi: { status: "ready" } } })
      .mockResolvedValueOnce(null);
    const mount = vi.fn();
    const unmount = vi.fn();
    const lifecycle = createRemoteComposerLifecycle({
      context: () => ({ hostId: "ssh:linux" }),
      eligible: () => true,
      binding: () => ({ identity, inspect }),
      mount,
      unmount,
      refreshIntervalMs: 1_000,
      now: () => now,
    });

    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();
    expect(mount).toHaveBeenCalledOnce();

    now = 1_000;
    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();

    expect(inspect).toHaveBeenCalledTimes(2);
    expect(inspect).toHaveBeenNthCalledWith(1, false);
    expect(inspect).toHaveBeenNthCalledWith(2, true);
    expect(unmount).toHaveBeenCalledWith(composer);
    lifecycle.dispose();
  });

  it("replaces mounted controls when the stable bridge ready set changes", async () => {
    const composer = {} as Element;
    const identity = {};
    let now = 0;
    const inspect = vi
      .fn<() => Promise<{ harnesses: Record<string, { status: string }> } | null>>()
      .mockResolvedValueOnce({ harnesses: { pi: { status: "ready" } } })
      .mockResolvedValueOnce({ harnesses: { "claude-code": { status: "ready" } } });
    const mount = vi.fn();
    const unmount = vi.fn();
    const lifecycle = createRemoteComposerLifecycle({
      context: () => ({ hostId: "ssh:linux" }),
      eligible: () => true,
      binding: () => ({ identity, inspect }),
      mount,
      unmount,
      refreshIntervalMs: 1_000,
      now: () => now,
    });

    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();

    now = 1_000;
    lifecycle.reconcile(composer);
    await Promise.resolve();
    await Promise.resolve();

    expect(unmount).toHaveBeenCalledOnce();
    expect(inspect).toHaveBeenNthCalledWith(2, true);
    expect(mount).toHaveBeenCalledTimes(2);
    expect(mount).toHaveBeenLastCalledWith(
      composer,
      expect.objectContaining({ readyHarnessIds: ["claude-code"] }),
    );
    lifecycle.dispose();
  });
});
