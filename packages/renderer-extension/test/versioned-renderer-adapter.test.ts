import {
  harnessModelRefSchema,
  harnessPermissionModeIdSchema,
  harnessThinkingOptionIdSchema,
} from "@codexhost/shared-contracts";
import { describe, expect, it, vi } from "vitest";

import {
  CLAUDE_CODE_TRANSPORT_MODEL_ID,
  DEEPSEEK_HARNESS_TRANSPORT_MODEL_ID,
  GROK_TRANSPORT_MODEL_ID,
  PI_TRANSPORT_MODEL_ID,
  claudeTransportModelId,
  decodeClaudeTransportModelId,
  draftPrewarmPolicyMatchesHost,
  findActivePrewarmTargets,
  findComposerModelTarget,
  isClaudeTransportModelId,
  isDraftPrewarmPolicyReady,
  isMainProcessTitlePolicyReady,
  modelSelectionForAgent,
  rendererDraftPrewarmPolicyForHost,
  piTransportModelId,
  threadIdFromComposerModelTarget,
} from "../src/index.js";
import { transitionRendererAdapterStatus } from "../src/versioned-renderer-adapter.js";

function composerWithFiber(fiber: object): Element {
  const composer = { matches: () => true, parentElement: null } as unknown as Element;
  Object.defineProperty(composer, "__reactFiber$test", {
    configurable: true,
    value: fiber,
  });
  return composer;
}

function requestBridge(hostId: string): {
  hostId: string;
  sendRequest: (...args: unknown[]) => unknown;
  prewarmThreadStart: (...args: unknown[]) => unknown;
  enqueueRequest: (...args: unknown[]) => unknown;
} {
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
  };
}

function rootWithBridges(...bridges: object[]): ParentNode {
  const editor = {
    parentElement: null,
    querySelectorAll: () => [],
  } as unknown as Element;
  const root = { querySelector: () => editor } as unknown as ParentNode;
  const hooks = bridges
    .reverse()
    .reduce<{ memoizedState: unknown; next: unknown } | null>(
      (next, bridge) => ({ memoizedState: { requestClient: bridge }, next }),
      null,
    );
  Object.defineProperty(editor, "__reactFiber$test", {
    configurable: true,
    value: { memoizedState: hooks, return: null },
  });
  return root;
}

describe("current Codex Renderer Agent adapter", () => {
  it("publishes only semantic Adapter status transitions", () => {
    const status = {
      state: "installing" as const,
      reason: "installing" as const,
      modelUpdates: 0,
      hook: null,
    };
    const publish = vi.fn();
    const ready = {
      state: "ready" as const,
      reason: "ready" as const,
      hook: "request-bridge" as const,
    };

    expect(transitionRendererAdapterStatus(status, ready, publish)).toBe(true);
    expect(transitionRendererAdapterStatus(status, ready, publish)).toBe(false);
    expect(status).toEqual({ ...ready, modelUpdates: 0 });
    expect(publish).toHaveBeenCalledOnce();
  });

  it("accepts draft routing only for the exact native host", () => {
    const policy = {
      state: "ready" as const,
      hostId: "ssh:linux",
      select: vi.fn(),
      clear: vi.fn(),
    };

    expect(draftPrewarmPolicyMatchesHost(policy, { hostId: "ssh:linux" })).toBe(true);
    expect(draftPrewarmPolicyMatchesHost(policy, { hostId: "local" })).toBe(false);
    expect(
      draftPrewarmPolicyMatchesHost(
        { state: "ready", select: vi.fn(), clear: vi.fn() },
        { hostId: "ssh:linux" },
      ),
    ).toBe(false);
  });

  it("reads the current draft policy instead of retaining a previous host policy", () => {
    const first = {
      state: "ready" as const,
      hostId: "ssh:first",
      select: vi.fn(),
      clear: vi.fn(),
    };
    const second = {
      state: "ready" as const,
      hostId: "ssh:second",
      select: vi.fn(),
      clear: vi.fn(),
    };
    const target = { __codexhostDraftPrewarmPolicyV1: first };

    expect(rendererDraftPrewarmPolicyForHost(target, { hostId: "ssh:first" })).toBe(first);
    target.__codexhostDraftPrewarmPolicyV1 = second;
    expect(rendererDraftPrewarmPolicyForHost(target, { hostId: "ssh:first" })).toBeNull();
    expect(rendererDraftPrewarmPolicyForHost(target, { hostId: "ssh:second" })).toBe(second);
  });

  it("rejects a legacy request manager whose effective bridge lacks a host ID", () => {
    const editor = {
      parentElement: null,
      querySelectorAll: () => [],
    } as unknown as Element;
    const root = { querySelector: () => editor } as unknown as ParentNode;
    const manager = {
      requestClient: {
        prewarmThreadStart: function prewarmThreadStart() {
          return "prewarm-thread-start-for-host";
        },
      },
      sendRequest: function sendRequest() {
        return "send-cli-request-for-host";
      },
    };
    Object.defineProperty(editor, "__reactFiber$test", {
      configurable: true,
      value: { memoizedState: { memoizedState: manager, next: null }, return: null },
    });

    expect(findActivePrewarmTargets(root)).toEqual([]);
  });

  it("finds a current request bridge after codexhost wraps its methods", () => {
    const requestClient = requestBridge("local");
    const editor = {
      parentElement: null,
      querySelectorAll: () => [],
    } as unknown as Element;
    const root = { querySelector: () => editor } as unknown as ParentNode;
    const manager = {
      requestClient,
      sendRequest: async () => requestClient.sendRequest("method", {}),
    };
    Object.defineProperty(editor, "__reactFiber$test", {
      configurable: true,
      value: { memoizedState: { memoizedState: manager, next: null }, return: null },
    });

    expect(findActivePrewarmTargets(root)).toEqual([requestClient]);
  });

  it("discovers bridges for all hosts without selecting a global manager", () => {
    const local = requestBridge("local");
    const remote = requestBridge("ssh:linux-dev");
    expect(findActivePrewarmTargets(rootWithBridges(local, remote))).toEqual([local, remote]);
  });

  it("filters request bridges by exact host ID", () => {
    const local = requestBridge("local");
    const remote = requestBridge("ssh:linux-dev");
    expect(findActivePrewarmTargets(rootWithBridges(local, remote), "ssh:linux-dev")).toEqual([
      remote,
    ]);
    expect(findActivePrewarmTargets(rootWithBridges(local, remote), "local")).toEqual([local]);
    expect(findActivePrewarmTargets(rootWithBridges(local, remote), "missing")).toEqual([]);
  });

  it("keeps duplicate bridges for the same host detectable", () => {
    const first = requestBridge("local");
    const second = requestBridge("local");
    expect(findActivePrewarmTargets(rootWithBridges(first, second), "local")).toEqual([
      first,
      second,
    ]);
  });

  it("finds the current seven-slot new Thread draft identity", () => {
    const wrapper = { isManuallyChanged: false, modelSettings: null, serviceTier: null };
    const draftAtom = { get: vi.fn(() => wrapper) };
    const composer = composerWithFiber({
      updateQueue: {
        memoCache: {
          data: [
            [
              {},
              { resolve: vi.fn(), scope: {}, kind: "value", read: vi.fn() },
              "client-new-thread:opaque",
              draftAtom,
              undefined,
              draftAtom,
              draftAtom,
            ],
          ],
        },
      },
      return: null,
    });

    expect(findComposerModelTarget(composer)).toEqual(["default", "client-new-thread:opaque"]);
  });

  it("uses the current Composer conversation identity", () => {
    const composer = composerWithFiber({
      memoizedProps: { conversationId: "thread-1" },
      return: null,
    });

    expect(findComposerModelTarget(composer)).toEqual(["conversation", "thread-1"]);
  });

  it("fails closed for ambiguous current identities", () => {
    const wrapper = { isManuallyChanged: false, modelSettings: null };
    const draftAtom = { get: vi.fn(() => wrapper) };
    const composer = composerWithFiber({
      updateQueue: {
        memoCache: {
          data: [
            [{}, {}, "client-new-thread:first", draftAtom, undefined, draftAtom, draftAtom],
            [{}, {}, "client-new-thread:second", draftAtom, undefined, draftAtom, draftAtom],
          ],
        },
      },
      return: null,
    });
    const conflictingConversation = composerWithFiber({
      memoizedProps: { conversationId: "thread-1" },
      return: { memoizedProps: { conversationId: "thread-2" }, return: null },
    });

    expect(findComposerModelTarget(composer)).toBeNull();
    expect(findComposerModelTarget(conflictingConversation)).toBeNull();
  });

  it("requires both current-version policy readiness markers", () => {
    expect(isMainProcessTitlePolicyReady({ state: "ready" })).toBe(true);
    expect(isMainProcessTitlePolicyReady({ state: "installing" })).toBe(false);
    expect(isDraftPrewarmPolicyReady({ state: "ready", select: vi.fn(), clear: vi.fn() })).toBe(
      true,
    );
    expect(isDraftPrewarmPolicyReady({ state: "ready", clear: vi.fn() })).toBe(false);
  });

  it("creates base transport selections and clears routing for Codex", () => {
    expect(modelSelectionForAgent(null, null, "pi")?.model).toBe(PI_TRANSPORT_MODEL_ID);
    expect(modelSelectionForAgent(null, null, "claude-code")?.model).toBe(
      CLAUDE_CODE_TRANSPORT_MODEL_ID,
    );
    expect(modelSelectionForAgent(null, null, "deepseek-harness")?.model).toBe(
      DEEPSEEK_HARNESS_TRANSPORT_MODEL_ID,
    );
    expect(modelSelectionForAgent(null, null, "grok")?.model).toBe(GROK_TRANSPORT_MODEL_ID);
    expect(modelSelectionForAgent(null, null, "codex")).toBeNull();
  });

  it("encodes selected Pi Model and Thinking in the transport carrier", () => {
    const model = harnessModelRefSchema.parse({ id: "pi-model-v1.synthetic" });
    const thinkingOptionId = harnessThinkingOptionIdSchema.parse("xhigh");

    expect(piTransportModelId(model, thinkingOptionId)).toBe(
      `${PI_TRANSPORT_MODEL_ID}@${model.id}@${thinkingOptionId}`,
    );
    expect(modelSelectionForAgent(null, null, "pi", model, thinkingOptionId)?.model).toBe(
      `${PI_TRANSPORT_MODEL_ID}@${model.id}@${thinkingOptionId}`,
    );
  });

  it("encodes Claude Model, Permission Mode, and Thinking in the transport carrier", () => {
    const model = harnessModelRefSchema.parse({ id: "claude-model-v1.c29ubmV0" });
    const thinkingOptionId = harnessThinkingOptionIdSchema.parse("xhigh");
    const permissionModeId = harnessPermissionModeIdSchema.parse("acceptEdits");
    const carrier = claudeTransportModelId(model, permissionModeId, thinkingOptionId);

    expect(isClaudeTransportModelId(carrier)).toBe(true);
    expect(decodeClaudeTransportModelId(carrier)).toEqual({
      model,
      thinkingOptionId,
      permissionModeId,
    });
    expect(
      modelSelectionForAgent(null, null, "claude-code", model, thinkingOptionId, permissionModeId)
        ?.model,
    ).toBe(carrier);
  });

  it("extracts only a validated conversation Thread identity", () => {
    expect(threadIdFromComposerModelTarget(["conversation", "thread-1"])).toBe("thread-1");
    expect(threadIdFromComposerModelTarget(["default", "thread-1"])).toBeNull();
    expect(threadIdFromComposerModelTarget(["conversation", ""])).toBeNull();
  });
});
