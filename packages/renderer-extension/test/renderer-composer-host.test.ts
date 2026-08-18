import { describe, expect, it } from "vitest";

import { composerHostContext, findActivePrewarmTargets } from "../src/renderer-composer-host.js";

describe("ComposerHostContext extraction", () => {
  function permissionButtonWithOwner(
    owner: object | null,
    overrides: { codexhost?: boolean } = {},
  ): Element {
    const attributes = new Map<string, string>([
      ["data-composer-navigation-target", "permissions"],
      ["aria-haspopup", "menu"],
    ]);
    if (overrides.codexhost) {
      attributes.set("data-codexhost-permission-mode-control", "composer-1");
    }
    const fiber = {
      memoizedProps: {
        "data-composer-navigation-target": "permissions",
        "aria-haspopup": "menu",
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
      querySelector: () => null,
      closest: () => null,
    };
    Object.defineProperty(element, "__reactFiber$test", { value: fiber });
    return element as unknown as Element;
  }

  it("extracts a local host context with a null cwd", () => {
    const composer = permissionButtonWithOwner({
      memoizedProps: {
        showPermissionsModeDropdown: true,
        permissionsHostId: "local",
        permissionsCwdOverride: null,
      },
      return: null,
    });
    expect(composerHostContext(composer)).toEqual({ hostId: "local" });
  });

  it("extracts a remote host context and cwd verbatim", () => {
    const composer = permissionButtonWithOwner({
      memoizedProps: {
        showPermissionsModeDropdown: true,
        permissionsHostId: "ssh:linux-dev",
        permissionsCwdOverride: "/home/dev/project",
      },
      return: null,
    });
    expect(composerHostContext(composer)).toEqual({
      hostId: "ssh:linux-dev",
      cwd: "/home/dev/project",
    });
  });

  it("returns null when host ID is missing", () => {
    const composer = permissionButtonWithOwner({
      memoizedProps: {
        showPermissionsModeDropdown: true,
        permissionsCwdOverride: "/home/dev/project",
      },
      return: null,
    });
    expect(composerHostContext(composer)).toBeNull();
  });

  it("returns null when cwd is present but not a string", () => {
    const composer = permissionButtonWithOwner({
      memoizedProps: {
        showPermissionsModeDropdown: true,
        permissionsHostId: "ssh:linux-dev",
        permissionsCwdOverride: { path: "/home/dev/project" },
      },
      return: null,
    });
    expect(composerHostContext(composer)).toEqual({ hostId: "ssh:linux-dev" });
  });

  it("returns null when two owners disagree on host identity", () => {
    const composer = permissionButtonWithOwner({
      memoizedProps: {
        showPermissionsModeDropdown: true,
        permissionsHostId: "local",
        permissionsCwdOverride: null,
      },
      return: {
        memoizedProps: {
          showPermissionsModeDropdown: true,
          permissionsHostId: "ssh:linux-dev",
          permissionsCwdOverride: null,
        },
        return: null,
      },
    });
    expect(composerHostContext(composer)).toBeNull();
  });

  it("returns null when there is no permission owner chain", () => {
    const composer = permissionButtonWithOwner(null);
    expect(composerHostContext(composer)).toBeNull();
  });

  it("returns null when multiple native permission controls are present", () => {
    const owner = {
      memoizedProps: {
        showPermissionsModeDropdown: true,
        permissionsHostId: "local",
        permissionsCwdOverride: null,
      },
      return: null,
    };
    const first = permissionButtonWithOwner(owner);
    const second = permissionButtonWithOwner(owner);
    const composer = {
      matches: () => false,
      querySelectorAll: () => [first, second],
    } as unknown as Element;

    expect(composerHostContext(composer)).toBeNull();
  });
});

describe("findActivePrewarmTargets host routing", () => {
  function rootWithFiber(...managers: object[]): ParentNode {
    const editor = {
      parentElement: null,
      querySelectorAll: () => [],
    } as unknown as Element;
    const root = { querySelector: () => editor } as unknown as ParentNode;
    const hooks = managers
      .reverse()
      .reduce<{ memoizedState: unknown; next: unknown } | null>(
        (next, manager) => ({ memoizedState: { requestClient: manager }, next }),
        null,
      );
    Object.defineProperty(editor, "__reactFiber$test", {
      configurable: true,
      value: {
        memoizedState: hooks,
        return: null,
      },
    });
    return root;
  }

  function bridgeForHost(hostId: string, overrides: { duplicate?: boolean } = {}): object {
    return {
      hostId,
      sendRequest: function sendRequest() {
        return undefined;
      },
      prewarmThreadStart: function prewarmThreadStart() {
        return undefined;
      },
      enqueueRequest: function enqueueRequest() {
        return undefined;
      },
      ...(overrides.duplicate ? { duplicate: true } : {}),
    };
  }

  it("discovers bridges for every host when no host ID is given", () => {
    const local = bridgeForHost("local");
    const remote = bridgeForHost("ssh:linux-dev");
    expect(findActivePrewarmTargets(rootWithFiber(local, remote))).toEqual([local, remote]);
  });

  it("filters to an exact host ID", () => {
    const local = bridgeForHost("local");
    const remote = bridgeForHost("ssh:linux-dev");
    expect(findActivePrewarmTargets(rootWithFiber(local, remote), "ssh:linux-dev")).toEqual([
      remote,
    ]);
    expect(findActivePrewarmTargets(rootWithFiber(local, remote), "local")).toEqual([local]);
  });

  it("returns an empty array for an unknown host", () => {
    const local = bridgeForHost("local");
    expect(findActivePrewarmTargets(rootWithFiber(local), "unknown")).toEqual([]);
  });

  it("keeps duplicate bridges for the same host detectable", () => {
    const first = bridgeForHost("local", { duplicate: true });
    const second = bridgeForHost("local", { duplicate: true });
    expect(findActivePrewarmTargets(rootWithFiber(first, second), "local")).toEqual([
      first,
      second,
    ]);
  });
});
