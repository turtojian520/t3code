import type { ModelSelection, ServerProvider } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { SendIcon, UsersIcon } from "lucide-react";
import { useState } from "react";

import {
  deriveProviderInstanceEntries,
  isProviderInstancePickerVisible,
} from "~/providerInstances";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import { ProviderModelPicker } from "../ProviderModelPicker";
import type { SwarmNode } from "./swarmForest";

export interface SwarmDispatchSubmit {
  readonly task: string;
  readonly modelSelection: ModelSelection;
  readonly count: number;
}

export function SwarmDispatchDialog(props: {
  readonly node: SwarmNode | null;
  readonly providers: ReadonlyArray<ServerProvider> | undefined;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onSubmit: (input: SwarmDispatchSubmit) => void;
}) {
  const gt = useGT();
  const { node } = props;
  const [task, setTask] = useState("");
  const [count, setCount] = useState(1);
  const [selection, setSelection] = useState<ModelSelection | null>(null);

  if (node === null) return null;
  const shell = node.shell;
  const effectiveSelection = selection ?? shell.modelSelection;
  const entries = deriveProviderInstanceEntries(props.providers ?? []).filter(
    isProviderInstancePickerVisible,
  );
  const modelOptionsByInstance = new Map(
    entries.map((entry) => [entry.instanceId, entry.models] as const),
  );
  const trimmedTask = task.trim();
  const canSubmit = trimmedTask.length > 0 && !props.busy;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !props.busy) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-lg">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSubmit) return;
            props.onSubmit({
              task: trimmedTask,
              modelSelection: effectiveSelection,
              count,
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                <SendIcon className="size-4" />
                {gt`Dispatch task`}
              </span>
            </DialogTitle>
            <DialogDescription>
              {gt`Send work to a subagent of ${{ title: shell.title.trim() || gt`this thread` }}. A live agent spawns children directly; an idle one is asked to delegate.`}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-3">
              <Textarea
                aria-label={gt`Task`}
                autoFocus
                placeholder={gt`What should the subagent do?`}
                value={task}
                rows={5}
                maxLength={8_000}
                onChange={(event) => setTask(event.target.value)}
              />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">{gt`Model`}</span>
                <ProviderModelPicker
                  environmentId={node.environmentId}
                  activeInstanceId={effectiveSelection.instanceId}
                  model={effectiveSelection.model}
                  lockedProvider={null}
                  instanceEntries={entries}
                  modelOptionsByInstance={modelOptionsByInstance}
                  compact
                  onInstanceModelChange={(instanceId, model) => setSelection({ instanceId, model })}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <UsersIcon className="size-3.5" />
                  {gt`Agents`}
                </span>
                <Input
                  aria-label={gt`Agents`}
                  type="number"
                  min={1}
                  max={8}
                  className="w-16"
                  value={count}
                  onChange={(event) => {
                    const next = Number.parseInt(event.target.value, 10);
                    setCount(Number.isFinite(next) ? Math.min(8, Math.max(1, next)) : 1);
                  }}
                />
                <span className="text-2xs text-muted-foreground">
                  {count > 1 ? gt`${count} parallel subagents form a roundtable` : gt`One subagent`}
                </span>
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={props.busy} onClick={props.onClose}>
              {gt`Cancel`}
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {gt`Dispatch`}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
