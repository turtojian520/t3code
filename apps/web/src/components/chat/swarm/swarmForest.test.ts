import { describe, expect, it } from "vite-plus/test";

import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { buildSwarmForest, defaultExpandedKeys, isSwarmShellActive } from "./swarmForest";

const env = EnvironmentId.make("env-1");

function shell(
  id: string,
  overrides: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell {
  return {
    environmentId: env,
    id: ThreadId.make(id),
    title: id,
    deletedAt: null,
    archivedAt: null,
    updatedAt: "2026-12-24T10:00:00.000Z",
    remoteWorking: undefined,
    latestRun: null,
    lineage: {
      parentThreadId: null,
      relationshipToParent: null,
      rootThreadId: ThreadId.make(id),
    },
    source: {
      status: "idle",
      activityRunStatus: null,
    },
    ...overrides,
  } as EnvironmentThreadShell;
}

describe("buildSwarmForest", () => {
  it("nests children under in-set parents and roots the rest", () => {
    const forest = buildSwarmForest([
      shell("root"),
      shell("child", {
        lineage: {
          parentThreadId: ThreadId.make("root"),
          relationshipToParent: "subagent",
          rootThreadId: ThreadId.make("root"),
        },
      }),
      shell("orphan-child", {
        lineage: {
          parentThreadId: ThreadId.make("missing"),
          relationshipToParent: "subagent",
          rootThreadId: ThreadId.make("missing"),
        },
      }),
    ]);
    expect(forest.roots.map((node) => node.threadId as string)).toEqual(["root", "orphan-child"]);
    expect(forest.roots[0]!.children.map((node) => node.threadId as string)).toEqual(["child"]);
    expect(forest.roots[0]!.children[0]!.depth).toBe(1);
    expect(forest.totalCount).toBe(3);
  });

  it("keeps archived, deleted, side-chat and hidden threads out", () => {
    const forest = buildSwarmForest(
      [
        shell("live"),
        shell("archived", { archivedAt: "2026-12-01T00:00:00.000Z" }),
        shell("deleted", { deletedAt: "2026-12-01T00:00:00.000Z" }),
        shell("side-chat", {
          lineage: {
            parentThreadId: null,
            relationshipToParent: null,
            rootThreadId: ThreadId.make("side-chat"),
            sideChat: true,
          },
        }),
        shell("filtered"),
      ],
      { isHidden: (key) => key.includes("filtered") },
    );
    expect(forest.roots.map((node) => node.shell.title)).toEqual(["live"]);
    expect(forest.totalCount).toBe(1);
  });

  it("counts working threads from run status and remote work", () => {
    const forest = buildSwarmForest([
      shell("running", {
        source: { status: "running", activityRunStatus: "running" } as never,
      }),
      shell("idle"),
      shell("remote", { remoteWorking: true }),
    ]);
    expect(forest.workingCount).toBe(2);
    expect(forest.doneCount).toBe(1);
    expect(isSwarmShellActive(shell("idle"))).toBe(false);
  });

  it("sorts active roots before idle ones", () => {
    const forest = buildSwarmForest([
      shell("idle", { updatedAt: "2026-12-24T11:00:00.000Z" }),
      shell("busy", {
        updatedAt: "2026-12-24T09:00:00.000Z",
        source: { status: "running", activityRunStatus: "running" } as never,
      }),
    ]);
    expect(forest.roots.map((node) => node.shell.title)).toEqual(["busy", "idle"]);
  });
});

describe("defaultExpandedKeys", () => {
  it("expands active chains and the current thread's ancestors", () => {
    const forest = buildSwarmForest([
      shell("quiet-root"),
      shell("quiet-child", {
        lineage: {
          parentThreadId: ThreadId.make("quiet-root"),
          relationshipToParent: "subagent",
          rootThreadId: ThreadId.make("quiet-root"),
        },
      }),
      shell("busy-root", {
        source: { status: "running", activityRunStatus: "running" } as never,
      }),
      shell("busy-child", {
        lineage: {
          parentThreadId: ThreadId.make("busy-root"),
          relationshipToParent: "subagent",
          rootThreadId: ThreadId.make("busy-root"),
        },
      }),
    ]);
    const key = (id: string) => threadKey({ environmentId: env, threadId: ThreadId.make(id) });
    const expanded = defaultExpandedKeys(forest, { currentKey: key("quiet-child") });
    expect(expanded.has(key("busy-root"))).toBe(true);
    expect(expanded.has(key("quiet-child"))).toBe(true);
    expect(expanded.has(key("quiet-root"))).toBe(true);
    expect(expanded.has(key("busy-child"))).toBe(false);
  });
});
