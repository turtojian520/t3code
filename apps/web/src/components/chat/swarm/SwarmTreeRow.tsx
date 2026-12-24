import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { AuthOrchestrationOperateScope, type ScopedThreadRef } from "@t3tools/contracts";
import { useMessages, useGT } from "gt-react";
import { ArrowUpRightIcon, ChevronDownIcon, SendIcon, SquareIcon } from "lucide-react";
import type { ReactNode } from "react";

import { RelativeTime } from "~/components/RelativeTime";
import { useEnvironmentScope } from "~/state/session";
import { cn } from "~/lib/utils";
import { Button } from "../../ui/button";
import { SharedTooltipTrigger } from "../../ui/shared-tooltip";
import { Spinner } from "../../ui/spinner";
import { AgentElapsed } from "../AgentElapsed";
import { threadRelationshipStatusLabel } from "../ThreadRelationshipIcon";
import { EnvironmentSubagentAvatar } from "../V2LifecycleRow";
import type { SwarmNode, SwarmRowStatus } from "./swarmForest";

const ROW_CLASS =
  "group/swarm-row relative flex w-full items-center gap-2 rounded-md py-1.5 pr-1.5 text-left";
const HOVER_HIDE_CLASS =
  "transition-opacity group-hover/swarm-row:opacity-0 group-has-[[data-swarm-action]:focus-visible]/swarm-row:opacity-0 pointer-coarse:opacity-0";
const TRIGGER_CLASS =
  "flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70";

function RowActionButton(props: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <Button
          data-swarm-action=""
          variant="ghost"
          size="icon-micro"
          aria-label={props.label}
          disabled={props.disabled}
          onClick={(event) => {
            event.stopPropagation();
            props.onClick();
          }}
          className="relative"
        >
          {props.children}
        </Button>
      }
      label={props.label}
    />
  );
}

function swarmStatusString(
  status: SwarmRowStatus,
  shell: SwarmNode["shell"],
): "running" | "failed" | "idle" | "completed" {
  if (status === "working") return "running";
  if (status === "failed") return "failed";
  return shell.latestRun === null ? "idle" : "completed";
}

export function SwarmTreeRow(props: {
  readonly node: SwarmNode;
  readonly expanded: boolean;
  readonly environmentLabel: string;
  readonly showEnvironmentLabel: boolean;
  readonly stopping: boolean;
  readonly onToggle: (key: string) => void;
  readonly onOpen: (ref: ScopedThreadRef) => void;
  readonly onStop: (ref: ScopedThreadRef) => void;
  readonly onDispatch: (node: SwarmNode) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { node } = props;
  const canOperate = useEnvironmentScope(node.environmentId, AuthOrchestrationOperateScope);
  const { shell } = node;
  const status: SwarmRowStatus = node.active
    ? "working"
    : shell.source.status === "failed"
      ? "failed"
      : "done";
  const statusString = swarmStatusString(status, shell);
  const label = threadRelationshipStatusLabel(statusString, m);
  const ref = scopeThreadRef(node.environmentId, node.threadId);
  const hasChildren = node.children.length > 0;
  const run = shell.latestRun;
  const model = shell.modelSelection.model;

  const trailing =
    status === "working" ? (
      <span className="flex items-center gap-1 text-info">
        <span className="font-medium">{label}</span>
        {run?.startedAt != null ? (
          <>
            <span aria-hidden>·</span>
            <AgentElapsed
              agent={{ status: "running", startedAt: run.startedAt, completedAt: null }}
              compact
            />
          </>
        ) : null}
      </span>
    ) : status === "failed" ? (
      <span className="text-destructive">{label}</span>
    ) : (
      <span className="flex items-center gap-1 text-muted-foreground">
        {run !== null ? <span>{label}</span> : null}
        <RelativeTime timestamp={shell.updatedAt} />
      </span>
    );

  const body = (
    <>
      {hasChildren ? (
        <button
          type="button"
          aria-expanded={props.expanded}
          aria-label={props.expanded ? gt`Collapse` : gt`Expand`}
          onClick={(event) => {
            event.stopPropagation();
            props.onToggle(node.key);
          }}
          className="-ml-0.5 flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent/70 hover:text-foreground"
        >
          <ChevronDownIcon
            aria-hidden
            className={cn("size-3.5 transition-transform", !props.expanded && "-rotate-90")}
          />
        </button>
      ) : (
        <span aria-hidden className="-ml-0.5 size-5 shrink-0" />
      )}
      <EnvironmentSubagentAvatar
        environmentId={node.environmentId}
        providerInstanceId={shell.providerInstanceId}
        status={statusString}
      />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate text-sm font-medium text-foreground">
            {shell.title.trim().length > 0 ? shell.title : gt`Untitled thread`}
          </span>
          <span className="shrink-0 rounded bg-muted px-1 py-px text-2xs text-muted-foreground">
            {model}
          </span>
          {props.showEnvironmentLabel ? (
            <span className="shrink-0 text-2xs text-muted-foreground">
              {props.environmentLabel}
            </span>
          ) : null}
          <span
            className={cn(
              "ml-auto flex shrink-0 items-center gap-1 text-2xs tabular-nums",
              hasChildren && HOVER_HIDE_CLASS,
            )}
          >
            {trailing}
          </span>
        </span>
        {node.children.length > 0 ? (
          <span className="flex min-w-0 items-center gap-1.5 text-2xs text-muted-foreground">
            <span className="tabular-nums">{gt`${node.children.length} direct`}</span>
            {node.subtreeActive && !node.active ? (
              <span className="text-info">{gt`working below`}</span>
            ) : null}
          </span>
        ) : null}
      </span>
    </>
  );

  return (
    <div
      data-swarm-row={node.key}
      className={ROW_CLASS}
      style={{ paddingLeft: `${0.25 + Math.min(node.depth, 6) * 1.1}rem` }}
    >
      {node.depth > 0 ? (
        <span
          aria-hidden
          className="pointer-events-none absolute top-0 h-1/2 w-2 rounded-bl-sm border-b border-l border-border/70"
          style={{ left: `${0.15 + (node.depth - 1) * 1.1}rem` }}
        />
      ) : null}
      <SharedTooltipTrigger
        render={
          <button type="button" className={TRIGGER_CLASS} onClick={() => props.onOpen(ref)}>
            {body}
          </button>
        }
        label={
          <span className="block">
            <span className="block font-medium">
              {shell.title.trim().length > 0 ? shell.title : gt`Untitled thread`}
            </span>
            <span className="block text-muted-foreground">
              {model} · {props.environmentLabel}
            </span>
          </span>
        }
      />
      <span
        className={cn(
          "absolute top-1/2 flex -translate-y-1/2 items-center gap-0.5 rounded-r-md bg-background py-0.5 pr-0.5 pl-4",
          "right-1",
          "[mask-image:linear-gradient(to_right,transparent,black_1rem)]",
          "pointer-events-none opacity-0 group-hover/swarm-row:pointer-events-auto group-hover/swarm-row:opacity-100",
          "has-[[data-swarm-action]:focus-visible]:pointer-events-auto has-[[data-swarm-action]:focus-visible]:opacity-100",
          "pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
        )}
      >
        <span aria-hidden className="absolute inset-0 bg-accent/60" />
        {node.active && canOperate ? (
          <RowActionButton
            label={gt`Stop`}
            disabled={props.stopping}
            onClick={() => props.onStop(ref)}
          >
            {props.stopping ? (
              <Spinner size="xs" />
            ) : (
              <SquareIcon aria-hidden className="size-3 fill-current text-destructive" />
            )}
          </RowActionButton>
        ) : null}
        <RowActionButton label={gt`Dispatch task`} onClick={() => props.onDispatch(node)}>
          <SendIcon aria-hidden className="size-3.5" />
        </RowActionButton>
        <RowActionButton label={gt`Open in main view`} onClick={() => props.onOpen(ref)}>
          <ArrowUpRightIcon aria-hidden className="size-3.5" />
        </RowActionButton>
      </span>
    </div>
  );
}
