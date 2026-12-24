import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";

/** A run in one of these states is still working; mirrors the server's active-run check. */
const ACTIVE_RUN_STATUSES: ReadonlySet<string> = new Set([
  "preparing",
  "queued",
  "starting",
  "running",
  "waiting",
]);

export interface SwarmNode {
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly shell: EnvironmentThreadShell;
  readonly depth: number;
  readonly children: SwarmNode[];
  /** The thread's own run (or remote work) is in progress. */
  readonly active: boolean;
  /** This thread or any descendant is active. */
  readonly subtreeActive: boolean;
}

export interface SwarmForest {
  readonly roots: SwarmNode[];
  readonly byKey: ReadonlyMap<string, SwarmNode>;
  readonly totalCount: number;
  readonly workingCount: number;
  readonly doneCount: number;
  /** Environment ids that hold at least one node, in first-seen order. */
  readonly environmentIds: ReadonlyArray<EnvironmentId>;
}

export function isSwarmShellActive(shell: EnvironmentThreadShell): boolean {
  if (shell.remoteWorking === true) return true;
  const source = shell.source;
  if (source.activityRunStatus != null) return true;
  if (ACTIVE_RUN_STATUSES.has(source.status)) return true;
  return false;
}

function swarmShellFailed(shell: EnvironmentThreadShell): boolean {
  return shell.source.status === "failed";
}

export type SwarmRowStatus = "working" | "failed" | "done";

export function swarmRowStatus(shell: EnvironmentThreadShell): SwarmRowStatus {
  if (isSwarmShellActive(shell)) return "working";
  if (swarmShellFailed(shell)) return "failed";
  return "done";
}

/**
 * Builds the environment-spanning forest shown by the swarm panel: every listed thread
 * nested under its `lineage.parentThreadId` when the parent is also in the set. Side chats
 * and archived/deleted threads stay out; roots sort active-first, then by recent activity.
 */
export function buildSwarmForest(
  shells: ReadonlyArray<EnvironmentThreadShell>,
  options: {
    readonly isHidden?: (key: string) => boolean | undefined;
  } = {},
): SwarmForest {
  const isHidden = options.isHidden ?? (() => false);
  const eligible = shells.filter((shell) => {
    if (shell.deletedAt !== null || shell.archivedAt !== null) return false;
    if (shell.lineage.sideChat === true) return false;
    return !isHidden(threadKey({ environmentId: shell.environmentId, threadId: shell.id }));
  });

  const byKey = new Map<string, EnvironmentThreadShell>();
  for (const shell of eligible) {
    byKey.set(threadKey({ environmentId: shell.environmentId, threadId: shell.id }), shell);
  }

  const childKeys = new Map<string, string[]>();
  const rootKeys: string[] = [];
  for (const shell of eligible) {
    const key = threadKey({ environmentId: shell.environmentId, threadId: shell.id });
    const parentId = shell.lineage.parentThreadId;
    const parentKey =
      parentId === null
        ? null
        : threadKey({ environmentId: shell.environmentId, threadId: parentId });
    if (parentKey !== null && parentKey !== key && byKey.has(parentKey)) {
      const siblings = childKeys.get(parentKey);
      if (siblings === undefined) childKeys.set(parentKey, [key]);
      else siblings.push(key);
    } else {
      rootKeys.push(key);
    }
  }

  const activityMs = (shell: EnvironmentThreadShell): number => Date.parse(shell.updatedAt) || 0;
  const compareNodes = (aKey: string, bKey: string): number => {
    const a = byKey.get(aKey)!;
    const b = byKey.get(bKey)!;
    const aActive = isSwarmShellActive(a);
    const bActive = isSwarmShellActive(b);
    if (aActive !== bActive) return aActive ? -1 : 1;
    const aFailed = swarmShellFailed(a);
    const bFailed = swarmShellFailed(b);
    if (aFailed !== bFailed) return aFailed ? -1 : 1;
    return activityMs(b) - activityMs(a);
  };
  for (const keys of childKeys.values()) keys.sort(compareNodes);
  rootKeys.sort(compareNodes);

  const byKeyNodes = new Map<string, SwarmNode>();
  const build = (key: string, depth: number, seen: Set<string>): SwarmNode | null => {
    if (seen.has(key)) return null;
    seen.add(key);
    const shell = byKey.get(key);
    if (shell === undefined) return null;
    const childIds = (childKeys.get(key) ?? []).toSorted(compareNodes);
    const children: SwarmNode[] = [];
    for (const childId of childIds) {
      const child = build(childId, depth + 1, seen);
      if (child !== null) children.push(child);
    }
    const active = isSwarmShellActive(shell);
    const node: SwarmNode = {
      key,
      environmentId: shell.environmentId,
      threadId: shell.id,
      shell,
      depth,
      children,
      active,
      subtreeActive: active || children.some((child) => child.subtreeActive),
    };
    byKeyNodes.set(key, node);
    return node;
  };

  const roots: SwarmNode[] = [];
  const seen = new Set<string>();
  for (const key of rootKeys) {
    const node = build(key, 0, seen);
    if (node !== null) roots.push(node);
  }

  let totalCount = 0;
  let workingCount = 0;
  let doneCount = 0;
  const environmentIds: EnvironmentId[] = [];
  const seenEnvironments = new Set<string>();
  for (const node of byKeyNodes.values()) {
    totalCount += 1;
    if (isSwarmShellActive(node.shell)) workingCount += 1;
    else doneCount += 1;
    const envKey = node.environmentId as string;
    if (!seenEnvironments.has(envKey)) {
      seenEnvironments.add(envKey);
      environmentIds.push(node.environmentId);
    }
  }

  return { roots, byKey: byKeyNodes, totalCount, workingCount, doneCount, environmentIds };
}

/** Ancestors of `key` plus the key itself, so default expansion follows the open thread. */
export function ancestorChainKeys(forest: SwarmForest, key: string): string[] {
  const chain: string[] = [];
  let current = forest.byKey.get(key);
  while (current !== undefined) {
    chain.push(current.key);
    const parentId = current.shell.lineage.parentThreadId;
    if (parentId === null) break;
    current = forest.byKey.get(
      threadKey({ environmentId: current.environmentId, threadId: parentId }),
    );
  }
  return chain;
}

/** Keys worth expanding on first render: roots with active work and the open thread's chain. */
export function defaultExpandedKeys(
  forest: SwarmForest,
  options: { readonly currentKey?: string | null | undefined } = {},
): Set<string> {
  const expanded = new Set<string>();
  const markActiveChain = (node: SwarmNode): void => {
    if (!node.subtreeActive) return;
    expanded.add(node.key);
    for (const child of node.children) markActiveChain(child);
  };
  for (const root of forest.roots) markActiveChain(root);
  if (options.currentKey != null) {
    for (const key of ancestorChainKeys(forest, options.currentKey)) expanded.add(key);
  }
  return expanded;
}
