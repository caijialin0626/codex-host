import {
  harnessModelCatalogSchema,
  harnessModelRefSchema,
  harnessPermissionModeCatalogSchema,
  harnessPermissionModeIdSchema,
  harnessThinkingOptionIdSchema,
  REMOTE_HOST_PROTOCOL_MAJOR,
  remoteHostInspectionSchema,
  type RemoteHostInspection,
} from "@codexhost/shared-contracts";
import { describe, expect, it, vi } from "vitest";

import {
  applyComposerModelWrite,
  createRendererHostDiscoveryCache,
  draftPermissionMode,
  draftThinkingOptionForModel,
  isLateConversationTarget,
  isComposerModelWriteAllowed,
  isOwnershipSubmissionBlocked,
  lateConversationTargetResolution,
  restoredThreadOwnership,
  rendererUsageRefreshDelay,
  rendererClientForSidebarHost,
  shouldRetryExternalThreadUsage,
  shouldTransferComposerState,
  isLocalComposerHostContext,
} from "../src/renderer-binding-probe.js";
import {
  createRemoteComposerLifecycle,
  editorForElement,
  isComposerInputIntent,
  isComposerSubmissionKey,
  isComposerSubmitButton,
  creditsPlacementAnchor,
  isNativeContextUsageControlCandidate,
  nativeContextUsageControlForComposer,
  reconcileComposerNativeControls,
  type ComposerAgentControl,
} from "../src/renderer-composer-dom.js";
import {
  formatRendererCacheHitRate,
  formatRendererCost,
  formatRendererTokenCount,
  rendererUsageTriggerMaxWidth,
} from "../src/renderer-usage-control.js";
import type { RendererModelClient } from "../src/renderer-model-client.js";

describe("Renderer Composer DOM behavior", () => {
  it("selects a sidebar ownership client only from one exact host binding", () => {
    const local = {} as RendererModelClient;
    const remote = {} as RendererModelClient;
    const bindings = [
      { hostId: "local", client: local, bridgeIdentity: {} },
      { hostId: "ssh:linux", client: remote, bridgeIdentity: {} },
    ];

    expect(rendererClientForSidebarHost(bindings, "local")).toBe(local);
    expect(rendererClientForSidebarHost(bindings, "ssh:linux")).toBe(remote);
    expect(rendererClientForSidebarHost(bindings, "ssh:missing")).toBeNull();
  });

  it("deduplicates sidebar client wrappers backed by one exact native bridge", () => {
    const firstWrapper = {} as RendererModelClient;
    const secondWrapper = {} as RendererModelClient;
    const bridgeIdentity = {};

    expect(
      rendererClientForSidebarHost(
        [
          { hostId: "ssh:linux", client: firstWrapper, bridgeIdentity },
          { hostId: "ssh:linux", client: secondWrapper, bridgeIdentity },
        ],
        "ssh:linux",
      ),
    ).toBe(firstWrapper);
  });

  it("declines sidebar ownership when one host has distinct native bridges", () => {
    const firstWrapper = {} as RendererModelClient;
    const secondWrapper = {} as RendererModelClient;

    expect(
      rendererClientForSidebarHost(
        [
          { hostId: "ssh:linux", client: firstWrapper, bridgeIdentity: {} },
          { hostId: "ssh:linux", client: secondWrapper, bridgeIdentity: {} },
        ],
        "ssh:linux",
      ),
    ).toBeNull();
  });

  it("fails closed unless the composer has an unambiguous local host context", () => {
    expect(isLocalComposerHostContext(null)).toBe(false);
    expect(isLocalComposerHostContext({ hostId: "ssh:linux-dev" })).toBe(false);
    expect(isLocalComposerHostContext({ hostId: "local" })).toBe(true);
  });

  it("retries external Usage after an early empty inspection", () => {
    expect(shouldRetryExternalThreadUsage("pi", null)).toBe(true);
    expect(shouldRetryExternalThreadUsage("claude-code", null)).toBe(true);
    expect(shouldRetryExternalThreadUsage("codex", null)).toBe(false);
    expect(shouldRetryExternalThreadUsage("pi", { totalCostUsd: 0.168 })).toBe(false);
    expect(shouldRetryExternalThreadUsage("grok", { totalCostUsd: 0.168 })).toBe(true);
    expect(
      shouldRetryExternalThreadUsage(
        "grok",
        { totalCostUsd: 0.168 },
        {
          usedPercent: 33,
          periodType: "weekly",
        },
      ),
    ).toBe(false);
    expect(rendererUsageRefreshDelay(0)).toBe(250);
    expect(rendererUsageRefreshDelay(1)).toBe(500);
    expect(rendererUsageRefreshDelay(99)).toBe(8000);
  });

  it("re-hides a replaced native Model control for an external Agent", () => {
    class FakeElement {
      readonly attributes = new Map<string, string>();
      className = "";
      hidden = false;
      readonly style: Record<string, string> = {};

      click(): void {}
      contains(): boolean {
        return false;
      }
      getAttribute(name: string): string | null {
        return this.attributes.get(name) ?? null;
      }
      hasAttribute(name: string): boolean {
        return this.attributes.has(name);
      }
      matches(selector: string): boolean {
        return selector === 'button[aria-haspopup="menu"]';
      }
      closest(): null {
        return null;
      }
      removeAttribute(name: string): void {
        this.attributes.delete(name);
      }
      setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
      }
    }
    vi.stubGlobal("HTMLElement", FakeElement);
    vi.stubGlobal("document", { activeElement: null });
    const previous = new FakeElement();
    previous.hidden = true;
    previous.setAttribute("aria-hidden", "true");
    const replacement = new FakeElement();
    replacement.className = "native-model";
    replacement.setAttribute("aria-haspopup", "menu");
    replacement.setAttribute("data-codex-intelligence-trigger", "true");
    replacement.setAttribute("data-composer-navigation-target", "reasoning");
    const composer = {
      querySelectorAll: (selector: string) =>
        selector === 'button[aria-haspopup="menu"]' ? [replacement] : [],
    } as unknown as Element;
    const trigger = new FakeElement();
    const control = {
      composer,
      modelPicker: { trigger, root: { parentElement: {} } },
      nativeModelControl: { element: previous, hidden: false, ariaHidden: null },
      nativePermissionModeControl: null,
      credits: {
        anchor: null,
        place: vi.fn(),
        syncNativeModelClassName: vi.fn(),
        root: { remove: vi.fn() },
      },
      usage: {
        anchor: null,
        place: vi.fn(),
        syncNativeModelClassName: vi.fn(),
        dispose: vi.fn(),
        root: { remove: vi.fn() },
      },
    } as unknown as ComposerAgentControl;

    reconcileComposerNativeControls(control, true, true);

    expect(previous.hidden).toBe(false);
    expect(previous.getAttribute("aria-hidden")).toBeNull();
    expect(replacement.hidden).toBe(true);
    expect(replacement.getAttribute("aria-hidden")).toBe("true");
    expect(control.nativeModelControl?.element).toBe(replacement);
    vi.unstubAllGlobals();
  });

  it("resolves an inner contenteditable paragraph to its editor", () => {
    const editor = {} as Element;
    const paragraph = {
      matches: vi.fn(() => false),
      closest: vi.fn(() => editor),
    } as unknown as Element;

    expect(editorForElement(paragraph)).toBe(editor);
    expect(paragraph.closest).toHaveBeenCalledWith(
      'textarea, [contenteditable="true"], [role="textbox"]',
    );
  });

  it("recognizes keyboard input before contenteditable mutation events", () => {
    const event = (key: string, overrides: Partial<KeyboardEvent> = {}) =>
      ({ key, ctrlKey: false, metaKey: false, altKey: false, ...overrides }) as KeyboardEvent;

    expect(isComposerInputIntent(event("p"))).toBe(true);
    expect(isComposerInputIntent(event("Backspace"))).toBe(true);
    expect(isComposerInputIntent(event("v", { ctrlKey: true }))).toBe(true);
    expect(isComposerInputIntent(event("Process"))).toBe(true);
    expect(isComposerInputIntent(event("Delete"))).toBe(true);
    expect(isComposerInputIntent(event("ArrowLeft"))).toBe(false);
    expect(isComposerInputIntent(event("c", { ctrlKey: true }))).toBe(false);
  });

  it("recognizes only a uniquely described native context control", () => {
    const native = {
      hasAttribute: vi.fn(() => false),
      getAttribute: (name: string) => (name === "aria-label" ? "Context window usage" : null),
    } as unknown as HTMLElement;
    const composer = {
      querySelectorAll: vi.fn(() => [native]),
    } as unknown as Element;

    expect(isNativeContextUsageControlCandidate(native)).toBe(true);
    expect(nativeContextUsageControlForComposer(composer)).toBe(native);
    expect(formatRendererCacheHitRate(99.9)).toBe("CH 99.9%");
    expect(formatRendererCost(0.168)).toBe("$0.168");
    expect(formatRendererTokenCount(87000)).toBe("87k");
    expect(formatRendererTokenCount(6700)).toBe("6.7k");
    expect(formatRendererTokenCount(375000)).toBe("375k");
    expect(rendererUsageTriggerMaxWidth()).toBe("min(180px, 30vw)");
  });

  it("places Usage before the native context circle when it is present", () => {
    const modelRoot = { parentElement: {} } as HTMLElement;
    const nativeContext = {
      parentElement: {},
      hasAttribute: () => false,
      getAttribute: (name: string) => (name === "aria-label" ? "Context usage: 20%" : null),
    } as unknown as HTMLElement;
    const placeUsage = vi.fn();
    const placeCredits = vi.fn();
    const usageRoot = { remove: vi.fn() };
    const control = {
      composer: {
        querySelectorAll: (selector: string) =>
          selector.includes("[aria-label]") ? [nativeContext] : [],
      },
      modelPicker: { root: modelRoot, trigger: {} },
      nativeModelControl: null,
      nativePermissionModeControl: null,
      credits: {
        anchor: null,
        place: placeCredits,
        syncNativeModelClassName: vi.fn(),
        root: { remove: vi.fn() },
      },
      usage: {
        anchor: null,
        place: placeUsage,
        syncNativeModelClassName: vi.fn(),
        root: usageRoot,
      },
    } as unknown as ComposerAgentControl;

    reconcileComposerNativeControls(control, true, false);

    expect(placeUsage).toHaveBeenCalledWith(nativeContext);
    expect(placeUsage).not.toHaveBeenCalledWith(modelRoot);
    expect(placeCredits).not.toHaveBeenCalled();
  });

  it("places Usage before the model picker when the native context circle is absent", () => {
    const modelRoot = { parentElement: {} } as HTMLElement;
    const placeUsage = vi.fn();
    const placeCredits = vi.fn();
    const usageRoot = { remove: vi.fn() };
    const control = {
      composer: { querySelectorAll: () => [] },
      modelPicker: { root: modelRoot, trigger: {} },
      nativeModelControl: null,
      nativePermissionModeControl: null,
      credits: {
        anchor: null,
        place: placeCredits,
        syncNativeModelClassName: vi.fn(),
        root: { remove: vi.fn() },
      },
      usage: {
        anchor: null,
        place: placeUsage,
        syncNativeModelClassName: vi.fn(),
        root: usageRoot,
      },
    } as unknown as ComposerAgentControl;

    reconcileComposerNativeControls(control, true, false);

    expect(placeUsage).toHaveBeenCalledWith(modelRoot);
    expect(placeCredits).not.toHaveBeenCalled();
  });

  it("anchors credits to the leading footer control instead of Usage", () => {
    const plus = {
      hasAttribute: () => false,
      contains: () => false,
    };
    const usageRoot = {};
    const footer = {
      children: [plus, usageRoot],
    };
    Object.assign(plus, { parentElement: footer });
    Object.assign(usageRoot, { parentElement: footer });
    Object.assign(footer, { parentElement: {} });

    expect(creditsPlacementAnchor({} as Element, usageRoot as HTMLElement)).toBe(plus);
  });

  it("does not treat codexhost Usage controls as native anchors", () => {
    const usage = {
      hasAttribute: (name: string) => name === "data-codexhost-usage-control",
      getAttribute: () => "Context window usage",
    } as unknown as HTMLElement;
    const credits = {
      hasAttribute: (name: string) => name === "data-codexhost-credits-control",
      getAttribute: () => "Weekly limit",
    } as unknown as HTMLElement;
    expect(isNativeContextUsageControlCandidate(usage)).toBe(false);
    expect(isNativeContextUsageControlCandidate(credits)).toBe(false);
  });

  it("does not treat attachment controls as submission", () => {
    const button = (label: string, type = "button") =>
      ({
        type,
        getAttribute(name: string) {
          return name === "aria-label" ? label : null;
        },
      }) as HTMLButtonElement;

    expect(isComposerSubmitButton(button("Attach files"))).toBe(false);
    expect(isComposerSubmitButton(button("Send"))).toBe(true);
    expect(isComposerSubmitButton(button("", "submit"))).toBe(true);
  });

  it("freezes only on a non-composing Enter without Shift", () => {
    const event = (overrides: Partial<KeyboardEvent> = {}) =>
      ({ key: "Enter", shiftKey: false, isComposing: false, ...overrides }) as KeyboardEvent;

    expect(isComposerSubmissionKey(event())).toBe(true);
    expect(isComposerSubmissionKey(event({ shiftKey: true }))).toBe(false);
    expect(isComposerSubmissionKey(event({ isComposing: true }))).toBe(false);
    expect(isComposerSubmissionKey(event({ key: "Process" }))).toBe(false);
  });

  it("restores validated Host ownership and blocks unresolved submission", () => {
    const model = harnessModelRefSchema.parse({ id: "pi-model-v1.restored" });
    const thinkingOptionId = harnessThinkingOptionIdSchema.parse("high");
    expect(
      restoredThreadOwnership({
        owner: "external",
        harnessId: "pi",
        transportModelId: "codexhost/pi-native",
        history: { fork: true, forkAcrossCwd: true, rollbackLastTurn: false },
        effectiveModel: model,
        effectiveThinkingOptionId: thinkingOptionId,
        availableThinkingOptions: [
          { id: harnessThinkingOptionIdSchema.parse("off"), label: "Off" },
          { id: thinkingOptionId, label: "High" },
        ],
        locked: true,
      }),
    ).toEqual({ agent: "pi", model, thinkingOptionId });
    expect(restoredThreadOwnership({ owner: "codex", locked: true })).toEqual({
      agent: "codex",
    });
    expect(
      restoredThreadOwnership({
        owner: "external",
        harnessId: "claude-code",
        transportModelId: "codexhost/claude-code-native@claude-model-v1.c29ubmV0@acceptEdits@high",
        history: { fork: true, forkAcrossCwd: false, rollbackLastTurn: false },
        effectiveModel: harnessModelRefSchema.parse({ id: "claude-model-v1.c29ubmV0" }),
        effectiveThinkingOptionId: thinkingOptionId,
        availableThinkingOptions: [{ id: thinkingOptionId, label: "High" }],
        effectivePermissionModeId: harnessPermissionModeIdSchema.parse("acceptEdits"),
        resolvedModelLabel: "runtime-custom",
        locked: true,
      }),
    ).toEqual({
      agent: "claude-code",
      model: { id: "claude-model-v1.c29ubmV0" },
      thinkingOptionId: "high",
      permissionModeId: "acceptEdits",
    });
    expect(
      restoredThreadOwnership({
        owner: "external",
        harnessId: "claude-code",
        transportModelId: "codexhost/claude-code-native@claude-model-v1.c29ubmV0@acceptEdits",
        history: { fork: true, forkAcrossCwd: false, rollbackLastTurn: false },
        locked: true,
      }),
    ).toEqual({
      agent: "claude-code",
      model: { id: "claude-model-v1.c29ubmV0" },
      permissionModeId: "acceptEdits",
    });
    expect(
      restoredThreadOwnership({
        owner: "external",
        harnessId: "deepseek-harness",
        transportModelId: "codexhost/deepseek-harness-native@deepseek-harness-model-v1.Zmxhc2g",
        history: { fork: false, forkAcrossCwd: false, rollbackLastTurn: false },
        effectiveModel: harnessModelRefSchema.parse({
          id: "deepseek-harness-model-v1.Zmxhc2g",
        }),
        locked: true,
      }),
    ).toEqual({
      agent: "deepseek-harness",
      model: { id: "deepseek-harness-model-v1.Zmxhc2g" },
    });
    expect(() =>
      restoredThreadOwnership({
        owner: "external",
        harnessId: "pi",
        transportModelId: "official/model",
        history: { fork: true, forkAcrossCwd: true, rollbackLastTurn: false },
        locked: true,
      }),
    ).toThrow("incompatible transport Model");
    expect(isOwnershipSubmissionBlocked("loading")).toBe(true);
    expect(isOwnershipSubmissionBlocked("error")).toBe(true);
    expect(isOwnershipSubmissionBlocked("ready")).toBe(false);
    expect(isOwnershipSubmissionBlocked("not-required")).toBe(false);
  });

  it("resolves Draft Thinking from the selected Model's in-memory Catalog entry", () => {
    const reasoningModel = harnessModelRefSchema.parse({ id: "pi-model-v1.reasoning" });
    const plainModel = harnessModelRefSchema.parse({ id: "pi-model-v1.plain" });
    const catalog = harnessModelCatalogSchema.parse({
      models: [
        {
          ref: reasoningModel,
          label: "Reasoning",
          supportedThinkingOptionIds: ["off", "high", "max"],
        },
        {
          ref: plainModel,
          label: "Plain",
          supportedThinkingOptionIds: ["off"],
        },
      ],
      defaultModel: reasoningModel,
      thinkingOptions: [
        { id: "off", label: "Off" },
        { id: "high", label: "High" },
        { id: "max", label: "Max" },
      ],
      defaultThinkingOptionId: "high",
    });

    expect(
      draftThinkingOptionForModel(
        catalog,
        reasoningModel,
        harnessThinkingOptionIdSchema.parse("max"),
      ),
    ).toBe("max");
    expect(
      draftThinkingOptionForModel(catalog, plainModel, harnessThinkingOptionIdSchema.parse("max")),
    ).toBe("off");
    expect(draftThinkingOptionForModel(catalog, reasoningModel, undefined)).toBe("high");
  });

  it("selects only an Adapter-catalog Permission Mode and falls back to its default", () => {
    const catalog = harnessPermissionModeCatalogSchema.parse({
      modes: [
        { id: "plan", label: "Plan" },
        { id: "default", label: "Default" },
      ],
      defaultModeId: "default",
    });

    expect(draftPermissionMode(catalog, harnessPermissionModeIdSchema.parse("plan"))).toBe("plan");
    expect(draftPermissionMode(catalog, harnessPermissionModeIdSchema.parse("foreign"))).toBe(
      "default",
    );
    expect(draftPermissionMode(catalog, undefined)).toBe("default");
  });

  it("does not bind readable Thinking when current options are unavailable", () => {
    const model = harnessModelRefSchema.parse({ id: "pi-model-v1.legacy" });
    expect(
      restoredThreadOwnership({
        owner: "external",
        harnessId: "pi",
        transportModelId: `codexhost/pi-native@${model.id}`,
        history: { fork: true, forkAcrossCwd: true, rollbackLastTurn: false },
        effectiveModel: model,
        effectiveThinkingOptionId: harnessThinkingOptionIdSchema.parse("high"),
        locked: true,
      }),
    ).toEqual({ agent: "pi", model });
  });

  it("inspects an in-place conversation transition unless the source was submitted", () => {
    const defaultTarget = ["default"];
    const conversationTarget = ["conversation", "opaque-1"];

    expect(isLateConversationTarget(defaultTarget, conversationTarget)).toBe(true);
    expect(lateConversationTargetResolution(defaultTarget, conversationTarget, "draft")).toBe(
      "inspect",
    );
    expect(lateConversationTargetResolution(defaultTarget, conversationTarget, "locked")).toBe(
      "transfer",
    );
    expect(shouldRetryExternalThreadUsage("pi", null)).toBe(true);
    expect(lateConversationTargetResolution(defaultTarget, defaultTarget, "draft")).toBe("none");
    expect(isLateConversationTarget(conversationTarget, conversationTarget)).toBe(false);
    expect(isLateConversationTarget(conversationTarget, ["conversation", "opaque-2"])).toBe(true);
    expect(
      lateConversationTargetResolution(conversationTarget, ["conversation", "opaque-2"], "locked"),
    ).toBe("inspect");
    expect(isLateConversationTarget(null, conversationTarget)).toBe(true);
    expect(lateConversationTargetResolution(null, conversationTarget, "draft")).toBe("inspect");
  });

  it("does not transfer an unsubmitted default draft when an existing conversation opens", () => {
    const defaultTarget = ["default"];
    const firstConversationTarget = ["conversation", "opaque-1"];
    const otherConversationTarget = ["conversation", "opaque-2"];

    expect(shouldTransferComposerState(defaultTarget, defaultTarget, "draft")).toBe(true);
    expect(shouldTransferComposerState(defaultTarget, firstConversationTarget, "draft")).toBe(
      false,
    );
    expect(shouldTransferComposerState(defaultTarget, firstConversationTarget, "locked")).toBe(
      true,
    );
    expect(shouldTransferComposerState(firstConversationTarget, ["default"], "locked")).toBe(false);
    expect(
      shouldTransferComposerState(firstConversationTarget, otherConversationTarget, "locked"),
    ).toBe(false);
    expect(shouldTransferComposerState(null, firstConversationTarget, "locked")).toBe(false);
  });

  it("allows native Model writes only for a new-Thread draft target", () => {
    expect(isComposerModelWriteAllowed(["default", "draft"])).toBe(true);
    expect(isComposerModelWriteAllowed(["conversation", "pi-thread"])).toBe(false);
    expect(isComposerModelWriteAllowed(["conversation", "codex-thread"])).toBe(false);
    expect(isComposerModelWriteAllowed(null)).toBe(false);
  });

  it("never writes the native Model while repeatedly switching existing conversations", () => {
    const write = vi.fn(() => true);

    for (let index = 0; index < 100; index += 1) {
      const agent = index % 2 === 0 ? "pi" : "codex";
      expect(applyComposerModelWrite(["conversation", `${agent}-${index}`], write)).toBe(true);
    }

    expect(write).not.toHaveBeenCalled();
  });
});

const readyRemoteHarness = (modelId: string, label: string) => ({
  status: "ready" as const,
  catalog: {
    models: [{ ref: { id: modelId }, label }],
    defaultModel: { id: modelId },
    thinkingOptions: [{ id: "off", label: "Off" }],
    defaultThinkingOptionId: "off",
  },
  capabilities: {
    configuration: {
      selectModel: true,
      selectThinkingOption: true,
      selectPermissionMode: false,
    },
    history: { fork: true, forkAcrossCwd: true, rollbackLastTurn: false },
  },
});

const unavailableRemoteHarness = {
  status: "unavailable" as const,
  error: {
    code: "HARNESS_UNAVAILABLE",
    message: "Unavailable on this host",
    retryable: false,
  },
};

describe("Renderer host discovery cache", () => {
  it("keeps availability and catalogs isolated between native host IDs", async () => {
    const firstInspection = remoteHostInspectionSchema.parse({
      protocolMajor: REMOTE_HOST_PROTOCOL_MAJOR,
      hostId: "ssh:first",
      harnesses: {
        pi: readyRemoteHarness("pi-model-v1.first", "First Pi"),
        "claude-code": unavailableRemoteHarness,
      },
    });
    const secondInspection = remoteHostInspectionSchema.parse({
      protocolMajor: REMOTE_HOST_PROTOCOL_MAJOR,
      hostId: "ssh:second",
      harnesses: {
        pi: unavailableRemoteHarness,
        "claude-code": readyRemoteHarness("claude-model-v1.second", "Second Claude"),
      },
    });
    const cache = createRendererHostDiscoveryCache();

    const [first, second] = await Promise.all([
      cache.discover(
        { hostId: "ssh:first", cwd: "/srv/first" },
        { inspectHost: vi.fn(async () => firstInspection) },
      ),
      cache.discover(
        { hostId: "ssh:second", cwd: "/srv/second" },
        { inspectHost: vi.fn(async () => secondInspection) },
      ),
    ]);

    expect(first?.availability).toEqual({ pi: "ready", "claude-code": "unavailable" });
    expect(first?.catalogs.pi?.models[0]?.label).toBe("First Pi");
    expect(first?.catalogs["claude-code"]).toBeUndefined();
    expect(second?.availability).toEqual({ pi: "unavailable", "claude-code": "ready" });
    expect(second?.catalogs["claude-code"]?.models[0]?.label).toBe("Second Claude");
    expect(second?.catalogs.pi).toBeUndefined();
    expect(cache.capability("ssh:first")).toBe(first);
    expect(cache.capability("ssh:second")).toBe(second);
  });

  it("coalesces simultaneous inspection for one host and exposes nothing while pending", async () => {
    let resolveInspection: ((inspection: RemoteHostInspection) => void) | undefined;
    const inspectionPromise = new Promise<RemoteHostInspection>((resolve) => {
      resolveInspection = resolve;
    });
    const inspectHost = vi.fn(() => inspectionPromise);
    const cache = createRendererHostDiscoveryCache();
    const context = { hostId: "ssh:linux-dev", cwd: String.raw`/srv/opaque/../project` };

    const first = cache.discover(context, { inspectHost });
    const second = cache.discover(context, { inspectHost });

    expect(inspectHost).toHaveBeenCalledOnce();
    expect(inspectHost).toHaveBeenCalledWith({
      protocolMajor: 1,
      hostId: "ssh:linux-dev",
      cwd: String.raw`/srv/opaque/../project`,
    });
    expect(cache.status("ssh:linux-dev")).toBe("pending");
    expect(cache.capability("ssh:linux-dev")).toBeNull();

    resolveInspection?.(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: "ssh:linux-dev",
        harnesses: { pi: readyRemoteHarness("pi-model-v1.remote", "Remote Pi") },
      }),
    );
    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult).toBe(secondResult);
    expect(cache.status("ssh:linux-dev")).toBe("compatible");
    expect(cache.capability("ssh:linux-dev")).toBe(firstResult);
  });

  it("invalidates a failed request so the same host can be inspected again", async () => {
    const compatible = remoteHostInspectionSchema.parse({
      protocolMajor: 1,
      hostId: "ssh:linux-dev",
      harnesses: { pi: readyRemoteHarness("pi-model-v1.recovered", "Recovered Pi") },
    });
    const inspectHost = vi
      .fn<() => Promise<RemoteHostInspection>>()
      .mockRejectedValueOnce(new Error("remote disconnected"))
      .mockResolvedValueOnce(compatible);
    const cache = createRendererHostDiscoveryCache();
    const context = { hostId: "ssh:linux-dev" };

    await expect(cache.discover(context, { inspectHost })).resolves.toBeNull();
    expect(cache.status(context.hostId)).toBe("unavailable");
    expect(cache.capability(context.hostId)).toBeNull();

    await expect(cache.discover(context, { inspectHost })).resolves.toMatchObject({
      hostContext: context,
      inspection: compatible,
    });
    expect(inspectHost).toHaveBeenCalledTimes(2);
    expect(cache.status(context.hostId)).toBe("compatible");
  });

  it("removes a compatible capability when its host binding is invalidated", async () => {
    const cache = createRendererHostDiscoveryCache();
    const hostId = "ssh:linux-dev";
    await cache.discover(
      { hostId },
      {
        inspectHost: vi.fn(async () =>
          remoteHostInspectionSchema.parse({
            protocolMajor: 1,
            hostId,
            harnesses: { pi: readyRemoteHarness("pi-model-v1.remote", "Remote Pi") },
          }),
        ),
      },
    );
    expect(cache.capability(hostId)).not.toBeNull();

    cache.invalidate(hostId);

    expect(cache.status(hostId)).toBeUndefined();
    expect(cache.capability(hostId)).toBeNull();
  });

  it("does not publish a stale capability after pending discovery is invalidated", async () => {
    const stale = Promise.withResolvers<RemoteHostInspection>();
    const currentInspection = remoteHostInspectionSchema.parse({
      protocolMajor: 1,
      hostId: "ssh:linux-dev",
      harnesses: { pi: readyRemoteHarness("pi-model-v1.current", "Current Pi") },
    });
    const inspectHost = vi
      .fn<() => Promise<RemoteHostInspection>>()
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(currentInspection);
    const cache = createRendererHostDiscoveryCache();
    const context = { hostId: "ssh:linux-dev", cwd: "/srv/current" };

    const staleResult = cache.discover(context, { inspectHost });
    cache.invalidate(context.hostId);
    const currentResult = cache.discover(context, { inspectHost });
    stale.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: context.hostId,
        harnesses: { pi: readyRemoteHarness("pi-model-v1.stale", "Stale Pi") },
      }),
    );

    await expect(staleResult).resolves.toBeNull();
    await expect(currentResult).resolves.toMatchObject({ inspection: currentInspection });
    expect(cache.capability(context.hostId)?.inspection).toBe(currentInspection);
    expect(cache.capability(context.hostId)?.catalogs.pi?.models[0]?.label).toBe("Current Pi");
  });

  it("starts a new generation when the same host is reconciled with a different cwd", async () => {
    const stale = Promise.withResolvers<RemoteHostInspection>();
    const current = Promise.withResolvers<RemoteHostInspection>();
    const inspectHost = vi
      .fn<() => Promise<RemoteHostInspection>>()
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(current.promise);
    const cache = createRendererHostDiscoveryCache();
    const first = cache.discover({ hostId: "ssh:linux", cwd: "/srv/first" }, { inspectHost });
    const second = cache.discover({ hostId: "ssh:linux", cwd: "/srv/second" }, { inspectHost });

    expect(inspectHost).toHaveBeenCalledTimes(2);
    current.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: "ssh:linux",
        harnesses: { pi: readyRemoteHarness("pi-model-v1.second", "Second cwd") },
      }),
    );
    stale.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: "ssh:linux",
        harnesses: { pi: readyRemoteHarness("pi-model-v1.first", "First cwd") },
      }),
    );

    await expect(first).resolves.toBeNull();
    await expect(second).resolves.toMatchObject({
      hostContext: { hostId: "ssh:linux", cwd: "/srv/second" },
    });
    expect(cache.capability("ssh:linux")?.catalogs.pi?.models[0]?.label).toBe("Second cwd");
  });

  it("keeps simultaneous same-host discovery isolated by exact bridge identity", async () => {
    const first = Promise.withResolvers<RemoteHostInspection>();
    const second = Promise.withResolvers<RemoteHostInspection>();
    const firstClient = { inspectHost: vi.fn(() => first.promise) };
    const secondClient = { inspectHost: vi.fn(() => second.promise) };
    const firstIdentity = {};
    const secondIdentity = {};
    const cache = createRendererHostDiscoveryCache();
    const context = { hostId: "ssh:linux", cwd: "/srv/shared" };

    const firstResult = cache.discover(context, firstClient, firstIdentity);
    const secondResult = cache.discover(context, secondClient, secondIdentity);

    expect(firstClient.inspectHost).toHaveBeenCalledOnce();
    expect(secondClient.inspectHost).toHaveBeenCalledOnce();
    expect(cache.capability(context.hostId)).toBeNull();

    first.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: context.hostId,
        harnesses: { pi: readyRemoteHarness("pi-model-v1.first", "First bridge") },
      }),
    );
    second.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: context.hostId,
        harnesses: {
          "claude-code": readyRemoteHarness("claude-model-v1.second", "Second bridge"),
        },
      }),
    );

    await expect(firstResult).resolves.toMatchObject({
      catalogs: { pi: { models: [{ label: "First bridge" }] } },
    });
    await expect(secondResult).resolves.toMatchObject({
      catalogs: { "claude-code": { models: [{ label: "Second bridge" }] } },
    });
    expect(cache.capability(context.hostId, firstIdentity)?.catalogs.pi).toBeDefined();
    expect(cache.capability(context.hostId, secondIdentity)?.catalogs["claude-code"]).toBeDefined();
    expect(cache.capability(context.hostId)).toBeNull();
  });

  it("mounts simultaneous same-host composers only from their own exact bridges", async () => {
    const firstComposer = {} as Element;
    const secondComposer = {} as Element;
    const firstIdentity = {};
    const secondIdentity = {};
    const firstInspection = Promise.withResolvers<RemoteHostInspection>();
    const secondInspection = Promise.withResolvers<RemoteHostInspection>();
    const firstClient = { inspectHost: vi.fn(() => firstInspection.promise) };
    const secondClient = { inspectHost: vi.fn(() => secondInspection.promise) };
    const cache = createRendererHostDiscoveryCache();
    const context = { hostId: "ssh:linux", cwd: "/srv/shared" };
    const mount = vi.fn();
    const lifecycle = createRemoteComposerLifecycle({
      context: () => context,
      eligible: () => true,
      binding: (composer) => {
        const first = composer === firstComposer;
        const identity = first ? firstIdentity : secondIdentity;
        const client = first ? firstClient : secondClient;
        return {
          identity,
          inspect: async () =>
            (await cache.discover(context, client, identity))?.inspection ?? null,
        };
      },
      mount,
      unmount: vi.fn(),
      invalidate: ({ hostId }, identity) => cache.invalidate(hostId, identity),
    });

    lifecycle.reconcile(firstComposer);
    lifecycle.reconcile(secondComposer);
    expect(firstClient.inspectHost).toHaveBeenCalledOnce();
    expect(secondClient.inspectHost).toHaveBeenCalledOnce();

    firstInspection.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: context.hostId,
        harnesses: { pi: readyRemoteHarness("pi-model-v1.first", "First bridge") },
      }),
    );
    secondInspection.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: context.hostId,
        harnesses: {
          "claude-code": readyRemoteHarness("claude-model-v1.second", "Second bridge"),
        },
      }),
    );
    await Promise.all([firstInspection.promise, secondInspection.promise]);
    await Promise.resolve();
    await Promise.resolve();

    expect(mount).toHaveBeenCalledWith(
      firstComposer,
      expect.objectContaining({ identity: firstIdentity, readyHarnessIds: ["pi"] }),
    );
    expect(mount).toHaveBeenCalledWith(
      secondComposer,
      expect.objectContaining({
        identity: secondIdentity,
        readyHarnessIds: ["claude-code"],
      }),
    );
    lifecycle.dispose();
  });

  it("coalesces a successful refresh shared by two mounted composers on one bridge", async () => {
    const firstComposer = {} as Element;
    const secondComposer = {} as Element;
    const identity = {};
    const initial = Promise.withResolvers<RemoteHostInspection>();
    const refreshed = Promise.withResolvers<RemoteHostInspection>();
    const inspectHost = vi
      .fn<() => Promise<RemoteHostInspection>>()
      .mockReturnValueOnce(initial.promise)
      .mockImplementation(() => refreshed.promise);
    const cache = createRendererHostDiscoveryCache();
    const context = { hostId: "ssh:linux", cwd: "/srv/shared" };
    const mount = vi.fn();
    const unmount = vi.fn();
    let now = 0;
    const lifecycle = createRemoteComposerLifecycle({
      context: () => context,
      eligible: () => true,
      binding: () => ({
        identity,
        inspect: async (refresh = false) =>
          (await cache.discover(context, { inspectHost }, identity, refresh))?.inspection ?? null,
      }),
      mount,
      unmount,
      invalidate: ({ hostId }, currentIdentity) => cache.invalidate(hostId, currentIdentity),
      refreshIntervalMs: 1_000,
      now: () => now,
    });

    lifecycle.reconcile(firstComposer);
    lifecycle.reconcile(secondComposer);
    expect(inspectHost).toHaveBeenCalledOnce();
    initial.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: context.hostId,
        harnesses: { pi: readyRemoteHarness("pi-model-v1.initial", "Initial") },
      }),
    );
    await initial.promise;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mount).toHaveBeenCalledTimes(2);

    now = 1_000;
    lifecycle.reconcile(firstComposer);
    lifecycle.reconcile(secondComposer);
    expect(inspectHost).toHaveBeenCalledTimes(2);
    refreshed.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: context.hostId,
        harnesses: { pi: readyRemoteHarness("pi-model-v1.refreshed", "Refreshed") },
      }),
    );
    await refreshed.promise;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(unmount).toHaveBeenCalledTimes(2);
    expect(mount).toHaveBeenCalledTimes(4);
    expect(mount).toHaveBeenLastCalledWith(
      secondComposer,
      expect.objectContaining({
        inspection: expect.objectContaining({
          harnesses: expect.objectContaining({
            pi: expect.objectContaining({
              catalog: expect.objectContaining({
                models: [expect.objectContaining({ label: "Refreshed" })],
              }),
            }),
          }),
        }),
      }),
    );
    lifecycle.dispose();
  });

  it("coalesces a failed shared refresh and restores stock for both composers", async () => {
    const firstComposer = {} as Element;
    const secondComposer = {} as Element;
    const identity = {};
    const initial = Promise.withResolvers<RemoteHostInspection>();
    const refreshed = Promise.withResolvers<RemoteHostInspection>();
    const inspectHost = vi
      .fn<() => Promise<RemoteHostInspection>>()
      .mockReturnValueOnce(initial.promise)
      .mockImplementation(() => refreshed.promise);
    const cache = createRendererHostDiscoveryCache();
    const context = { hostId: "ssh:linux", cwd: "/srv/shared" };
    const mount = vi.fn();
    const unmount = vi.fn();
    let now = 0;
    const lifecycle = createRemoteComposerLifecycle({
      context: () => context,
      eligible: () => true,
      binding: () => ({
        identity,
        inspect: async (refresh = false) =>
          (await cache.discover(context, { inspectHost }, identity, refresh))?.inspection ?? null,
      }),
      mount,
      unmount,
      invalidate: ({ hostId }, currentIdentity) => cache.invalidate(hostId, currentIdentity),
      refreshIntervalMs: 1_000,
      now: () => now,
    });

    lifecycle.reconcile(firstComposer);
    lifecycle.reconcile(secondComposer);
    expect(inspectHost).toHaveBeenCalledOnce();
    initial.resolve(
      remoteHostInspectionSchema.parse({
        protocolMajor: 1,
        hostId: context.hostId,
        harnesses: { pi: readyRemoteHarness("pi-model-v1.initial", "Initial") },
      }),
    );
    await initial.promise;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mount).toHaveBeenCalledTimes(2);

    now = 1_000;
    lifecycle.reconcile(firstComposer);
    lifecycle.reconcile(secondComposer);
    expect(inspectHost).toHaveBeenCalledTimes(2);
    refreshed.reject(new Error("shared bridge disconnected"));
    await expect(refreshed.promise).rejects.toThrow("shared bridge disconnected");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(unmount).toHaveBeenCalledTimes(2);
    expect(unmount).toHaveBeenCalledWith(firstComposer);
    expect(unmount).toHaveBeenCalledWith(secondComposer);
    lifecycle.dispose();
  });
});
