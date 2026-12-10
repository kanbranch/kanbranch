import type { BoardDetail, Card } from "@kanbranch/api-client";
import { type RuleTextContext, waitingOnText } from "@kanbranch/core";
import { CircleCheckIcon, CircleDashedIcon, PlusIcon, XIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { errorMessage } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ruleContextOf } from "./board-lanes";
import {
  canNestAt,
  type DraftCard,
  type DraftCondition,
  type DraftGroup,
  draftOf,
  type FocusTarget,
  focusAfterRemoving,
  GROUP_LABELS,
  isGroupType,
  newCardCondition,
  newGroup,
  nextCardFor,
  type RulePath,
  removeAt,
  ruleOf,
  ruleProblems,
  updateAt,
  updateGroupAt,
  withType,
} from "./rule-draft";
import { prerequisiteIdsOf } from "./unlock-rules";
import { useSetUnlockRule } from "./use-unlock-rule";

/**
 * Side panel to edit the unlock rule of the card `cardId`, open while it is set.
 *
 * The rule is either the default (every prerequisite done) or a custom tree of "all of",
 * "any of" and "at least" groups over the card's prerequisites. Saving shows the new locks at
 * once; if the API refuses, the panel stays open with the reason.
 */
export function RuleSheet({
  board,
  cardId,
  onClose,
}: {
  board: BoardDetail;
  cardId: string | undefined;
  onClose: () => void;
}) {
  const card = board.cards.find((candidate) => candidate.id === cardId);

  return (
    <Sheet
      open={card !== undefined}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <SheetContent className="w-full sm:max-w-md">
        {card !== undefined && (
          <RuleForm key={card.id} board={board} card={card} onSaved={onClose} />
        )}
      </SheetContent>
    </Sheet>
  );
}

/** What the group and card editors need from the form. */
interface DraftEditor {
  readonly prerequisites: readonly Card[];
  readonly context: RuleTextContext;
  /** Problems by path, joined with dots. */
  readonly problems: ReadonlyMap<string, string>;
  update(path: RulePath, update: (condition: DraftCondition) => DraftCondition): void;
  updateGroup(path: RulePath, update: (group: DraftGroup) => DraftGroup): void;
  /** Removes the condition at `path` and moves focus to what `focusAfterRemoving` picks. */
  remove(path: RulePath): void;
}

/** Marks a control `focusAfterRemoving` may send focus to. */
function focusMark(target: FocusTarget): { "data-focus-target": string } {
  return { "data-focus-target": focusName(target) };
}

function focusName(target: FocusTarget): string {
  return `${target.control}:${target.key}`;
}

function RuleForm({
  board,
  card,
  onSaved,
}: {
  board: BoardDetail;
  card: Card;
  onSaved: () => void;
}) {
  const prerequisiteIds = prerequisiteIdsOf(board, card.id);
  const [custom, setCustom] = useState(card.unlockCondition !== null);
  const [draft, setDraft] = useState(() => draftOf(card.unlockCondition, prerequisiteIds));
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const setRule = useSetUnlockRule(board.id);
  const formRef = useRef<HTMLFormElement>(null);
  const pendingFocus = useRef<FocusTarget | undefined>(undefined);

  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (target === undefined) {
      return;
    }
    pendingFocus.current = undefined;
    formRef.current
      ?.querySelector<HTMLElement>(`[data-focus-target="${focusName(target)}"]`)
      ?.focus();
  });

  const problems = custom ? ruleProblems(draft) : [];
  const context = ruleContextOf(board);
  const editor: DraftEditor = {
    prerequisites: board.cards.filter((candidate) => prerequisiteIds.includes(candidate.id)),
    context,
    problems: new Map(problems.map((problem) => [problem.path.join("."), problem.message])),
    update: (path, update) => setDraft((current) => updateAt(current, path, update)),
    updateGroup: (path, update) => setDraft((current) => updateGroupAt(current, path, update)),
    remove: (path) => {
      pendingFocus.current = focusAfterRemoving(draft, path);
      setDraft((current) => removeAt(current, path));
    },
  };

  async function save(): Promise<void> {
    setSaveError(undefined);
    try {
      await setRule.mutateAsync({ cardId: card.id, rule: custom ? ruleOf(draft) : null });
      onSaved();
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  return (
    <form
      ref={formRef}
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <SheetHeader>
        <SheetTitle>Unlock rule</SheetTitle>
        <SheetDescription>When "{card.title}" unlocks.</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
        {prerequisiteIds.length === 0 ? (
          <p className="text-muted-foreground">
            This card requires no other cards, so it is always unlocked. Link cards to it in the
            tree view first.
          </p>
        ) : (
          <>
            <RadioGroup
              aria-label="Kind of rule"
              value={custom ? "custom" : "default"}
              onValueChange={(value) => setCustom(value === "custom")}
            >
              <Label className="font-normal">
                <RadioGroupItem value="default" />
                Every prerequisite done
              </Label>
              <Label className="font-normal">
                <RadioGroupItem value="custom" />
                Custom rule
              </Label>
            </RadioGroup>
            {custom && <GroupEditor group={draft} path={[]} editor={editor} />}
            <p role="status" className="rounded-md bg-muted px-3 py-2">
              {previewText(
                card,
                custom ? draft : draftOf(null, prerequisiteIds),
                problems.length,
                context,
              )}
            </p>
          </>
        )}
        {saveError !== undefined && (
          <p role="alert" className="text-destructive">
            Could not save the rule. {saveError}
          </p>
        )}
      </div>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button type="button" variant="outline" />}>Cancel</SheetClose>
        <Button
          type="submit"
          disabled={prerequisiteIds.length === 0 || problems.length > 0 || setRule.isPending}
        >
          {setRule.isPending ? "Saving..." : "Save"}
        </Button>
      </SheetFooter>
    </form>
  );
}

function GroupEditor({
  group,
  path,
  editor,
}: {
  group: DraftGroup;
  path: RulePath;
  editor: DraftEditor;
}) {
  const problem = editor.problems.get(path.join("."));
  const prerequisiteIds = editor.prerequisites.map((prerequisite) => prerequisite.id);
  const nested = path.length > 0;

  function add(condition: DraftCondition): void {
    editor.updateGroup(path, (current) => ({
      ...current,
      conditions: [...current.conditions, condition],
    }));
  }

  return (
    <fieldset
      aria-label={nested ? "Group" : "Rule"}
      className={cn("flex flex-col gap-2", nested && "rounded-lg border p-2")}
    >
      <div className="flex items-center gap-2">
        <MetMark met={waitingOnText(group, editor.context) === undefined} />
        <NativeSelect
          size="sm"
          aria-label="Group type"
          value={group.type}
          onChange={(event) => {
            const type = event.target.value;
            if (isGroupType(type)) {
              editor.updateGroup(path, (current) => withType(current, type));
            }
          }}
        >
          {Object.entries(GROUP_LABELS).map(([type, label]) => (
            <NativeSelectOption key={type} value={type}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {group.type === "atLeast" && (
          <>
            <Input
              type="number"
              min={1}
              max={group.conditions.length}
              aria-label="How many"
              aria-invalid={problem !== undefined}
              className="h-7 w-16"
              value={Number.isNaN(group.count) ? "" : group.count}
              onChange={(event) => {
                const count = event.target.valueAsNumber;
                editor.updateGroup(path, (current) =>
                  current.type === "atLeast" ? { ...current, count } : current,
                );
              }}
            />
            <span className="text-muted-foreground">of</span>
          </>
        )}
        {nested && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="ml-auto"
            aria-label="Remove group"
            {...focusMark({ control: "remove", key: group.key })}
            onClick={() => editor.remove(path)}
          >
            <XIcon />
          </Button>
        )}
      </div>
      {group.conditions.length > 0 && (
        <ul className="flex flex-col gap-2 border-l pl-3">
          {group.conditions.map((child, index) => {
            const childPath = [...path, index];
            return (
              <li key={child.key}>
                {child.type === "cardDone" ? (
                  <CardConditionRow condition={child} path={childPath} editor={editor} />
                ) : (
                  <GroupEditor group={child} path={childPath} editor={editor} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {problem !== undefined && <p className="text-destructive text-xs">{problem}</p>}
      <div className="flex gap-2">
        <Button
          type="button"
          size="xs"
          variant="outline"
          {...focusMark({ control: "addCard", key: group.key })}
          onClick={() => {
            const next = nextCardFor(group, prerequisiteIds);
            if (next !== undefined) {
              add(newCardCondition(next));
            }
          }}
        >
          <PlusIcon data-icon="inline-start" />
          Card
        </Button>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={!canNestAt(path)}
          onClick={() => add(newGroup("any"))}
        >
          <PlusIcon data-icon="inline-start" />
          Group
        </Button>
      </div>
    </fieldset>
  );
}

function CardConditionRow({
  condition,
  path,
  editor,
}: {
  condition: DraftCard;
  path: RulePath;
  editor: DraftEditor;
}) {
  const cardId = condition.card;
  const title = editor.context.titleOf(cardId);

  return (
    <div className="flex items-center gap-2">
      <MetMark met={editor.context.isDone(cardId)} />
      <NativeSelect
        size="sm"
        aria-label="Card"
        className="min-w-0 flex-1"
        value={cardId}
        onChange={(event) =>
          editor.update(path, () => ({ ...condition, card: event.target.value }))
        }
      >
        {editor.prerequisites.map((prerequisite) => (
          <NativeSelectOption key={prerequisite.id} value={prerequisite.id}>
            {prerequisite.title}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`Remove "${title}"`}
        {...focusMark({ control: "remove", key: condition.key })}
        onClick={() => editor.remove(path)}
      >
        <XIcon />
      </Button>
    </div>
  );
}

/** Whether a card is done, or a group is met, as a small icon. */
function MetMark({ met }: { met: boolean }) {
  return met ? (
    <CircleCheckIcon role="img" aria-label="Met" className="size-4 shrink-0 text-emerald-500" />
  ) : (
    <CircleDashedIcon
      role="img"
      aria-label="Not met"
      className="size-4 shrink-0 text-muted-foreground/60"
    />
  );
}

function previewText(
  card: Card,
  rule: DraftGroup,
  problemCount: number,
  context: RuleTextContext,
): string {
  if (problemCount > 0) {
    return "Fix the rule to see what it would wait on.";
  }
  const waiting = waitingOnText(rule, context);
  return waiting === undefined
    ? `With this rule, "${card.title}" is unlocked now.`
    : `With this rule, "${card.title}" waits on ${waiting}.`;
}
