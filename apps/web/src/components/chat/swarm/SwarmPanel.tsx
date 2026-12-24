import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadStructure } from "@t3tools/client-runtime/state/models";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef, ServerProvider } from "@t3tools/contracts";
import { useGT, T } from "gt-react";
import { BotIcon, ChevronsDownUpIcon, ChevronsUpDownIcon } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { cn } from "~/lib/utils";
import {
  useHiddenThreadKeys,
  useQuietThreadProjection,
  useQuietThreadShells,
} from "~/state/entities";
import { useEnvironmentIdentities, useEnvironmentProviders } from "~/state/environments";
import { buildThreadRouteParams } from "~/threadRoutes";
import { Button } from "../../ui/button";
import { ScrollArea } from "../../ui/scroll-area";
import { toastManager } from "../../ui/toast";
import { TooltipProvider } from "../../ui/tooltip";
import { SwarmDispatchDialog, type SwarmDispatchSubmit } from "./SwarmDispatchDialog";
import { SwarmTreeRow } from "./SwarmTreeRow";
import { buildSwarmForest, defaultExpandedKeys, type SwarmNode } from "./swarmForest";
import { useSwarmDispatch, useSwarmStop } from "./swarmActions";

export function SwarmPanel({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const navigate = useNavigate();
  const shells = useQuietThreadShells();
  const hiddenKeys = useHiddenThreadKeys();
  const environments = useEnvironmentIdentities();
  const providersByEnvironment = useEnvironmentProviders();
  const stopNode = useSwarmStop();
  const dispatchTask = useSwarmDispatch();

  const currentKey = threadKey(threadRef);
  const forest = buildSwarmForest(shells, { isHidden: (key) => hiddenKeys.has(key) });
  const defaultExpanded = defaultExpandedKeys(forest, { currentKey });
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [stoppingKey, setStoppingKey] = useState<string | null>(null);
  const [dispatchNode, setDispatchNode] = useState<SwarmNode | null>(null);
  const [dispatchBusy, setDispatchBusy] = useState(false);

  const environmentLabelById = new Map(
    environments.map((env) => [env.environmentId, env.label] as const),
  );
  const showEnvironmentLabel = forest.environmentIds.length > 1;

  const isExpanded = (key: string): boolean => overrides.get(key) ?? defaultExpanded.has(key);
  const toggle = (key: string): void => {
    setOverrides((current) => new Map(current).set(key, !isExpanded(key)));
  };
  const setAllExpanded = (expanded: boolean): void => {
    const next = new Map<string, boolean>();
    for (const key of forest.byKey.keys()) next.set(key, expanded);
    setOverrides(next);
  };

  const visibleRows: SwarmNode[] = [];
  const walk = (nodes: ReadonlyArray<SwarmNode>): void => {
    for (const node of nodes) {
      visibleRows.push(node);
      if (isExpanded(node.key)) walk(node.children);
    }
  };
  walk(forest.roots);

  const openInMain = (ref: ScopedThreadRef): void => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(ref),
    });
  };
  const onStop = (ref: ScopedThreadRef): void => {
    if (stoppingKey !== null) return;
    setStoppingKey(threadKey(ref));
    void stopNode(ref).then((ok) => {
      if (!ok) toastManager.add({ type: "error", title: gt`Could not stop thread` });
      setStoppingKey(null);
    });
  };
  const onDispatchSubmit = (
    input: SwarmDispatchSubmit,
    parentProjection: EnvironmentThreadStructure | null,
  ): void => {
    const node = dispatchNode;
    if (node === null) return;
    setDispatchBusy(true);
    void dispatchTask({
      parentRef: scopeThreadRef(node.environmentId, node.threadId),
      task: input.task,
      modelSelection: input.modelSelection,
      count: input.count,
      runtimeMode: node.shell.runtimeMode,
      interactionMode: node.shell.interactionMode,
      parentProjection,
    })
      .then((result) => {
        if (!result.ok) {
          toastManager.add({ type: "error", title: gt`Could not dispatch task` });
          return;
        }
        toastManager.add({
          type: "success",
          title:
            result.mode === "delegate"
              ? gt`Dispatched ${{ count: result.dispatched }} subagent(s)`
              : gt`Asked the agent to delegate`,
        });
        setDispatchNode(null);
      })
      .catch(() => {
        toastManager.add({ type: "error", title: gt`Could not dispatch task` });
      })
      .finally(() => setDispatchBusy(false));
  };

  return (
    <TooltipProvider>
      <div data-testid="swarm-panel" className="flex h-full min-h-0 flex-col">
        <header className="flex items-center gap-2 border-b border-border/60 px-2.5 py-1.5">
          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
            {gt`Agent Swarm`}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-2xs tabular-nums">
            <span
              className={cn(
                "rounded-full px-1.5 py-px",
                forest.workingCount > 0 ? "bg-info/15 text-info" : "bg-muted text-muted-foreground",
              )}
            >
              {gt`${forest.workingCount} working`}
            </span>
            <span className="rounded-full bg-muted px-1.5 py-px text-muted-foreground">
              {gt`${forest.doneCount} done`}
            </span>
          </span>
          <Button
            variant="ghost"
            size="icon-micro"
            aria-label={gt`Expand all`}
            disabled={forest.totalCount === 0}
            onClick={() => setAllExpanded(true)}
          >
            <ChevronsUpDownIcon aria-hidden className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-micro"
            aria-label={gt`Collapse all`}
            disabled={forest.totalCount === 0}
            onClick={() => setAllExpanded(false)}
          >
            <ChevronsDownUpIcon aria-hidden className="size-3.5" />
          </Button>
        </header>

        {forest.totalCount === 0 ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
            <BotIcon aria-hidden className="size-6 text-muted-foreground/60" />
            <p className="text-sm font-medium">
              <T>No threads yet</T>
            </p>
            <p className="text-xs text-muted-foreground">
              <T>Threads and subagents appear here as work starts.</T>
            </p>
          </div>
        ) : (
          <ScrollArea scrollFade className="min-h-0 flex-1">
            <ul aria-label={gt`Agent Swarm`} className="m-0 flex list-none flex-col p-1.5">
              {visibleRows.map((node) => (
                <li key={node.key} className="list-none">
                  <SwarmTreeRow
                    node={node}
                    expanded={isExpanded(node.key)}
                    environmentLabel={
                      environmentLabelById.get(node.environmentId) ?? gt`Unknown host`
                    }
                    showEnvironmentLabel={showEnvironmentLabel}
                    stopping={stoppingKey === node.key}
                    onToggle={toggle}
                    onOpen={openInMain}
                    onStop={onStop}
                    onDispatch={setDispatchNode}
                  />
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}

        <footer className="flex items-center justify-between border-t border-border/60 px-2.5 py-1.5 text-2xs text-muted-foreground">
          <span className="min-w-0 truncate tabular-nums">
            {gt`${forest.workingCount} working · ${forest.doneCount} done · ${forest.totalCount} total`}
          </span>
        </footer>

        {dispatchNode !== null ? (
          <SwarmDispatchWithProjection
            key={dispatchNode.key}
            node={dispatchNode}
            providers={providersByEnvironment.get(dispatchNode.environmentId)}
            busy={dispatchBusy}
            onClose={() => {
              if (!dispatchBusy) setDispatchNode(null);
            }}
            onSubmit={onDispatchSubmit}
          />
        ) : null}
      </div>
    </TooltipProvider>
  );
}

/** Mounted only while the dialog is open so its projection subscription lives with it. */
function SwarmDispatchWithProjection(props: {
  readonly node: SwarmNode;
  readonly providers: ReadonlyArray<ServerProvider> | undefined;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onSubmit: (
    input: SwarmDispatchSubmit,
    parentProjection: EnvironmentThreadStructure | null,
  ) => void;
}) {
  const projection = useQuietThreadProjection(
    scopeThreadRef(props.node.environmentId, props.node.threadId),
  );
  return (
    <SwarmDispatchDialog
      node={props.node}
      providers={props.providers}
      busy={props.busy}
      onClose={props.onClose}
      onSubmit={(input) => props.onSubmit(input, projection)}
    />
  );
}
