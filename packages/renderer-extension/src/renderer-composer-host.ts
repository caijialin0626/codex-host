import {
  isNativePermissionModeControlCandidate,
  type ComposerHostContext,
} from "./renderer-composer-dom.js";

export type { ComposerHostContext };

export function composerHostContext(composer: Element): ComposerHostContext | null {
  const selector = 'button[aria-haspopup="menu"][data-composer-navigation-target="permissions"]';
  const candidates = (
    composer.matches(selector) ? [composer] : [...composer.querySelectorAll<HTMLElement>(selector)]
  ).filter((candidate) => isNativePermissionModeControlCandidate(candidate));
  if (candidates.length !== 1) return null;
  const candidate = candidates[0];
  if (!candidate) return null;

  const fiberName = Object.getOwnPropertyNames(candidate).find((name) =>
    name.startsWith("__reactFiber$"),
  );
  let fiber = fiberName
    ? (Object.getOwnPropertyDescriptor(candidate, fiberName)?.value as {
        return?: unknown;
        memoizedProps?: unknown;
      } | null)
    : null;

  let hostId: string | undefined;
  let cwd: string | undefined;
  for (let depth = 0; fiber && depth < 60; depth += 1) {
    const props = fiber.memoizedProps;
    if (isRecord(props) && typeof props.permissionsHostId === "string") {
      if (hostId !== undefined && hostId !== props.permissionsHostId) return null;
      hostId = props.permissionsHostId;
      if (typeof props.permissionsCwdOverride === "string") {
        cwd = props.permissionsCwdOverride;
      }
    }
    const parent = fiber.return;
    fiber =
      (typeof parent === "object" || typeof parent === "function") && parent !== null
        ? (parent as typeof fiber)
        : null;
  }

  if (hostId === undefined) return null;
  return cwd !== undefined ? { hostId, cwd } : { hostId };
}

interface PrewarmTarget {
  addNotificationCallback?: (
    method: string | readonly string[],
    callback: (notification: unknown) => void,
  ) => () => void;
  enqueueRequest?: (...args: unknown[]) => unknown;
  prewarmThreadStart?: (params: unknown, options?: unknown) => Promise<unknown> | unknown;
  sendRequest?: (method: string, params: unknown, options?: unknown) => Promise<unknown> | unknown;
  requestClient?: PrewarmTarget;
  hostId?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasPrewarmMethod(value: unknown): value is PrewarmTarget {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as { prewarmThreadStart?: unknown }).prewarmThreadStart === "function"
  );
}

function isActiveRequestManager(value: unknown): value is PrewarmTarget {
  if (!isRecord(value) || typeof value.sendRequest !== "function") return false;
  const source = Function.prototype.toString.call(value.sendRequest);
  return source.includes("send-cli-request-for-host") && hasPrewarmMethod(value.requestClient);
}

function matchesCurrentPrewarmSignature(target: PrewarmTarget): boolean {
  const bridge = target.requestClient ?? target;
  if (typeof bridge.hostId !== "string" || bridge.hostId.length === 0) return false;
  const stableApiShape =
    typeof bridge.sendRequest === "function" &&
    typeof bridge.prewarmThreadStart === "function" &&
    typeof bridge.enqueueRequest === "function";
  if (stableApiShape) return true;

  const prewarm = target.prewarmThreadStart ?? target.requestClient?.prewarmThreadStart;
  if (!prewarm) return false;
  const source = Function.prototype.toString.call(prewarm);
  return (
    (source.includes("enqueueRequest") && source.includes("thread-prewarm-start")) ||
    source.includes("prewarm-thread-start-for-host")
  );
}

export function findActivePrewarmTargets(root: ParentNode, hostId?: string): PrewarmTarget[] {
  const editor = root.querySelector<HTMLElement>(
    '[data-codex-composer], [contenteditable="true"][role="textbox"]',
  );
  if (!editor) return [];

  let fiberElement: Element | undefined = [editor, ...editor.querySelectorAll("*")].find(
    (element) =>
      Object.getOwnPropertyNames(element).some((name) => name.startsWith("__reactFiber$")),
  );
  for (let ancestor = editor.parentElement; !fiberElement && ancestor;) {
    if (Object.getOwnPropertyNames(ancestor).some((name) => name.startsWith("__reactFiber$"))) {
      fiberElement = ancestor;
      break;
    }
    ancestor = ancestor.parentElement;
  }
  const fiberName = fiberElement
    ? Object.getOwnPropertyNames(fiberElement).find((name) => name.startsWith("__reactFiber$"))
    : null;
  const firstFiber =
    fiberElement && fiberName
      ? Object.getOwnPropertyDescriptor(fiberElement, fiberName)?.value
      : null;
  if ((typeof firstFiber !== "object" && typeof firstFiber !== "function") || !firstFiber) {
    return [];
  }

  const targets = new Set<PrewarmTarget>();
  let fiber = firstFiber as { return?: unknown; memoizedState?: unknown };
  for (let depth = 0; depth < 200; depth += 1) {
    let hook = fiber.memoizedState as { memoizedState?: unknown; next?: unknown } | null;
    for (let hookIndex = 0; hook && hookIndex < 100; hookIndex += 1) {
      const hookState = hook.memoizedState;
      if (isRecord(hookState)) {
        const requestClient = hookState.requestClient;
        if (isActiveRequestManager(hookState) && matchesCurrentPrewarmSignature(hookState)) {
          targets.add(hookState);
        } else if (
          hasPrewarmMethod(requestClient) &&
          matchesCurrentPrewarmSignature(requestClient)
        ) {
          targets.add(requestClient);
        }
      }
      hook =
        typeof hook.next === "object" && hook.next !== null
          ? (hook.next as { memoizedState?: unknown; next?: unknown })
          : null;
    }
    const parent = fiber.return;
    if ((typeof parent !== "object" && typeof parent !== "function") || parent === null) break;
    fiber = parent as typeof fiber;
  }

  if (hostId === undefined) return [...targets];
  return [...targets].filter((target) => {
    const bridge = target.requestClient ?? target;
    return bridge.hostId === hostId;
  });
}
