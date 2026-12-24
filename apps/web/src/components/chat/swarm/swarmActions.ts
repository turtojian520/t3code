import { resolveActiveThreadRun } from "@t3tools/client-runtime/state/thread-workflows";
import type { EnvironmentThreadStructure } from "@t3tools/client-runtime/state/models";
import {
  CommandId,
  type ModelSelection,
  type NodeId,
  type OrchestrationV2Command,
  type ProviderInteractionMode,
  type RunId,
  type RuntimeMode,
  type ScopedThreadRef,
} from "@t3tools/contracts";

import { randomUUID, newMessageId } from "~/lib/utils";
import { orchestrationEnvironment } from "~/state/orchestration";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { threadEnvironment } from "~/state/threads";

/** The parent run a user-initiated delegation hangs its child node on, when one is live. */
export function resolveActiveDelegateAnchor(
  structure: EnvironmentThreadStructure | null | undefined,
): { readonly runId: RunId; readonly nodeId: NodeId } | null {
  if (structure == null) return null;
  const run = resolveActiveThreadRun(structure.projection);
  if (run === null || run.rootNodeId === null) return null;
  return { runId: run.id, nodeId: run.rootNodeId };
}

export interface SwarmDispatchInput {
  readonly parentRef: ScopedThreadRef;
  readonly task: string;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
  readonly interactionMode: ProviderInteractionMode;
  /** Parallel children for one prompt: 1 is a plain delegation, more is a roundtable. */
  readonly count: number;
  /** The parent's projection, read for the live run a direct delegation attaches to. */
  readonly parentProjection: EnvironmentThreadStructure | null | undefined;
}

export type SwarmDispatchOutcome =
  | { readonly ok: true; readonly dispatched: number; readonly mode: "delegate" | "prompt" }
  | { readonly ok: false };

/**
 * Sends the dispatch: a live parent run takes real `delegated_task.request` commands
 * (one child each); an idle parent gets one message asking its agent to delegate instead,
 * since the server only attaches a child to an active run.
 */
export function useSwarmDispatch() {
  const dispatchCommand = useOrchestrationCommand(orchestrationEnvironment.v2.dispatchCommand);
  return async (input: SwarmDispatchInput): Promise<SwarmDispatchOutcome> => {
    const { parentRef, task, modelSelection, runtimeMode, interactionMode } = input;
    const count = Math.max(1, Math.min(input.count, 8));
    const anchor = resolveActiveDelegateAnchor(input.parentProjection);
    if (anchor !== null) {
      for (let index = 0; index < count; index += 1) {
        const command: OrchestrationV2Command = {
          type: "delegated_task.request",
          createdBy: "user",
          creationSource: "web",
          commandId: CommandId.make(randomUUID()),
          parentThreadId: parentRef.threadId,
          parentRunId: anchor.runId,
          parentNodeId: anchor.nodeId,
          task,
          modelSelection,
          runtimeMode,
          interactionMode,
          completionWake: "always",
        };
        const result = await dispatchCommand({
          environmentId: parentRef.environmentId,
          input: command,
        });
        if (result._tag === "Failure") return { ok: false };
      }
      return { ok: true, dispatched: count, mode: "delegate" };
    }
    const instruction =
      count === 1
        ? `Delegate this task to one subagent with delegate_task, then report its result:\n\n${task}`
        : `Run a roundtable: delegate this same task to ${count} parallel subagents with delegate_task (one subagent per call, different models are fine), then synthesize their answers:\n\n${task}`;
    const result = await dispatchCommand({
      environmentId: parentRef.environmentId,
      input: {
        type: "message.dispatch",
        createdBy: "user",
        creationSource: "web",
        commandId: CommandId.make(randomUUID()),
        threadId: parentRef.threadId,
        messageId: newMessageId(),
        text: instruction,
        attachments: [],
        dispatchMode: { type: "queue_after_active" },
      },
    });
    if (result._tag === "Failure") return { ok: false };
    return { ok: true, dispatched: 1, mode: "prompt" };
  };
}

/** Interrupts a working thread's current turn; resolves false when the stop did not land. */
export function useSwarmStop() {
  const interruptTurn = useOrchestrationCommand(threadEnvironment.interruptTurn);
  return async (ref: ScopedThreadRef): Promise<boolean> => {
    const result = await interruptTurn({
      environmentId: ref.environmentId,
      input: { threadId: ref.threadId },
    });
    return result._tag !== "Failure";
  };
}
