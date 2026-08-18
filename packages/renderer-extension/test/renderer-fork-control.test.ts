import {
  hostThreadIdSchema,
  hostTurnIdSchema,
  type ThreadInspection,
} from "@codexhost/shared-contracts";
import { describe, expect, it, vi } from "vitest";

import {
  installRendererForkControl,
  rendererForkTargetFromButton,
  type RendererForkDom,
  type RendererForkTarget,
} from "../src/renderer-fork-control.js";
import type { RendererModelClient } from "../src/renderer-model-client.js";

class FakeForkDom implements RendererForkDom {
  listener: ((target: RendererForkTarget) => boolean) | null = null;
  readonly openThread = vi.fn(async () => undefined);
  readonly replay = vi.fn();

  listen(onFork: (target: RendererForkTarget) => boolean): () => void {
    this.listener = onFork;
    return () => {
      this.listener = null;
    };
  }

  emit(target: RendererForkTarget): boolean {
    return this.listener?.(target) ?? false;
  }
}

function clientWith(inspection: ThreadInspection): RendererModelClient {
  return {
    forkThread: vi.fn(async () => ({ threadId: hostThreadIdSchema.parse("derived-thread") })),
    inspectHarness: vi.fn(),
    inspectThread: vi.fn(async () => inspection),
    inspectThreadUsage: vi.fn(),
    listThreadOwnership: vi.fn(),
    selectThreadModel: vi.fn(),
    selectThreadThinking: vi.fn(),
    selectThreadPermissionMode: vi.fn(),
    checkUpdate: vi.fn(),
    startUpdate: vi.fn(),
    readUpdateStatus: vi.fn(),
  };
}

function target(isProjectlessConversation = true, hostId = "local"): RendererForkTarget {
  return {
    control: {},
    hostId,
    isProjectlessConversation,
    threadId: hostThreadIdSchema.parse("source-thread"),
    turnId: hostTurnIdSchema.parse("source-turn"),
  };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function forkButton(
  input: {
    domThreadId?: string;
    fiberThreadId?: string;
    domTurnId?: string;
    fiberTurnId?: string;
    forkSignature?: boolean;
    isProjectlessConversation?: boolean;
    projectlessSignature?: boolean;
    hostId?: string;
  } = {},
): HTMLButtonElement {
  const domThreadId = input.domThreadId ?? "source-thread";
  const fiberThreadId = input.fiberThreadId ?? domThreadId;
  const domTurnId = input.domTurnId ?? "source-turn";
  const fiberTurnId = input.fiberTurnId ?? domTurnId;
  const annotation = {
    getAttribute: (name: string) =>
      name === "data-response-annotation-conversation" ? domThreadId : null,
  };
  const turn = {
    getAttribute: (name: string) => (name === "data-content-search-turn-key" ? domTurnId : null),
  };
  const button = {
    closest(selector: string) {
      if (selector === "[data-response-annotation-conversation]") return annotation;
      if (selector === "[data-content-search-turn-key]") return turn;
      return null;
    },
  } as unknown as HTMLButtonElement;
  const fiber = {
    memoizedProps:
      input.forkSignature === false ? { onClick: vi.fn() } : { "aria-busy": undefined },
    return: {
      memoizedProps: {
        conversationId: fiberThreadId,
        turnId: fiberTurnId,
        hostId: input.hostId ?? "local",
        onFork: vi.fn(),
        ...(input.projectlessSignature === false
          ? {}
          : { isProjectlessConversation: input.isProjectlessConversation ?? false }),
      },
      return: null,
    },
  };
  Object.defineProperty(button, "__reactFiber$test", { value: fiber });
  return button;
}

describe("Renderer external Thread Fork control", () => {
  it("resolves a Fork button only when DOM and Fiber identities agree", () => {
    expect(rendererForkTargetFromButton(forkButton())).toMatchObject({
      hostId: "local",
      isProjectlessConversation: false,
      threadId: "source-thread",
      turnId: "source-turn",
    });
    expect(
      rendererForkTargetFromButton(forkButton({ fiberThreadId: "different-thread" })),
    ).toBeNull();
    expect(rendererForkTargetFromButton(forkButton({ fiberTurnId: "different-turn" }))).toBeNull();
    expect(rendererForkTargetFromButton(forkButton({ forkSignature: false }))).toBeNull();
    expect(rendererForkTargetFromButton(forkButton({ projectlessSignature: false }))).toBeNull();
  });

  it("preserves an exact remote host ID from the reviewed Fork Fiber", () => {
    expect(rendererForkTargetFromButton(forkButton({ hostId: "ssh:linux-dev" }))).toMatchObject({
      hostId: "ssh:linux-dev",
      threadId: "source-thread",
      turnId: "source-turn",
    });
  });

  it("intercepts a projectless external Fork and opens the derived Thread", async () => {
    const dom = new FakeForkDom();
    const client = clientWith({
      owner: "external",
      harnessId: "pi",
      transportModelId: "codexhost/pi-native",
      history: { fork: true, forkAcrossCwd: true, rollbackLastTurn: false },
      locked: true,
    });
    const control = installRendererForkControl({ getClient: () => client, dom });

    expect(dom.emit(target())).toBe(true);
    await settle();

    expect(client.forkThread).toHaveBeenCalledWith({
      threadId: "source-thread",
      lastTurnId: "source-turn",
    });
    expect(dom.openThread).toHaveBeenCalledWith("derived-thread", "local");
    expect(dom.replay).not.toHaveBeenCalled();
    control.dispose();
  });

  it("replays the native destination flow for a project external Thread", async () => {
    const dom = new FakeForkDom();
    const client = clientWith({
      owner: "external",
      harnessId: "pi",
      transportModelId: "codexhost/pi-native",
      history: { fork: true, forkAcrossCwd: true, rollbackLastTurn: false },
      locked: true,
    });
    const source = target(false);
    const control = installRendererForkControl({ getClient: () => client, dom });

    expect(dom.emit(source)).toBe(true);
    await settle();

    expect(dom.replay).toHaveBeenCalledWith(source);
    expect(client.forkThread).not.toHaveBeenCalled();
    control.dispose();
  });

  it("uses same-cwd Fork for a project Thread without cross-cwd capability", async () => {
    const dom = new FakeForkDom();
    const client = clientWith({
      owner: "external",
      harnessId: "claude-code",
      transportModelId: "codexhost/claude-code-native",
      history: { fork: true, forkAcrossCwd: false, rollbackLastTurn: false },
      locked: true,
    });
    const source = target(false);
    const control = installRendererForkControl({ getClient: () => client, dom });

    expect(dom.emit(source)).toBe(true);
    await settle();

    expect(client.forkThread).toHaveBeenCalledWith({
      threadId: "source-thread",
      lastTurnId: "source-turn",
    });
    expect(dom.openThread).toHaveBeenCalledWith("derived-thread", "local");
    expect(dom.replay).not.toHaveBeenCalled();
    control.dispose();
  });

  it("replays the native action for a Codex-owned Thread", async () => {
    const dom = new FakeForkDom();
    const client = clientWith({ owner: "codex", locked: true });
    const source = target();
    const control = installRendererForkControl({ getClient: () => client, dom });

    expect(dom.emit(source)).toBe(true);
    await settle();

    expect(dom.replay).toHaveBeenCalledWith(source);
    expect(client.forkThread).not.toHaveBeenCalled();
    control.dispose();
  });

  it("leaves the native action untouched when the fixed request client is unavailable", () => {
    const dom = new FakeForkDom();
    const control = installRendererForkControl({ getClient: () => null, dom });

    expect(dom.emit(target())).toBe(false);
    control.dispose();
    expect(dom.listener).toBeNull();
  });

  it("routes a remote Fork only through the client bound to its exact host", async () => {
    const dom = new FakeForkDom();
    const local = clientWith({ owner: "codex", locked: true });
    const remote = clientWith({
      owner: "external",
      harnessId: "pi",
      transportModelId: "codexhost/pi-native",
      history: { fork: true, forkAcrossCwd: true, rollbackLastTurn: false },
      locked: true,
    });
    const getClient = vi.fn((hostId: string) =>
      hostId === "ssh:linux-dev" ? remote : hostId === "local" ? local : null,
    );
    const control = installRendererForkControl({ getClient, dom });

    expect(dom.emit(target(true, "ssh:linux-dev"))).toBe(true);
    await settle();

    expect(getClient).toHaveBeenCalledWith("ssh:linux-dev");
    expect(remote.inspectThread).toHaveBeenCalledWith({ threadId: "source-thread" });
    expect(remote.forkThread).toHaveBeenCalledWith({
      threadId: "source-thread",
      lastTurnId: "source-turn",
    });
    expect(dom.openThread).toHaveBeenCalledWith("derived-thread", "ssh:linux-dev");
    expect(local.inspectThread).not.toHaveBeenCalled();
    expect(local.forkThread).not.toHaveBeenCalled();
    control.dispose();
  });

  it("declines a Fork when exact-host bridge selection is absent or ambiguous", () => {
    const dom = new FakeForkDom();
    const getClient = vi.fn(() => null);
    const control = installRendererForkControl({ getClient, dom });

    expect(dom.emit(target(true, "ssh:missing"))).toBe(false);
    expect(getClient).toHaveBeenCalledWith("ssh:missing");
    expect(dom.replay).not.toHaveBeenCalled();
    control.dispose();
  });

  it("keeps simultaneous Fork generations isolated by host ID", () => {
    const dom = new FakeForkDom();
    const pendingInspection = new Promise<ThreadInspection>(() => undefined);
    const first = clientWith({ owner: "codex", locked: true });
    const second = clientWith({ owner: "codex", locked: true });
    vi.mocked(first.inspectThread).mockReturnValue(pendingInspection);
    vi.mocked(second.inspectThread).mockReturnValue(pendingInspection);
    const control = installRendererForkControl({
      getClient: (hostId) => (hostId === "ssh:first" ? first : second),
      dom,
    });

    expect(dom.emit(target(true, "ssh:first"))).toBe(true);
    expect(dom.emit(target(true, "ssh:second"))).toBe(true);

    expect(first.inspectThread).toHaveBeenCalledOnce();
    expect(second.inspectThread).toHaveBeenCalledOnce();
    control.dispose();
  });
});
