import type { ColumnPreset, Workspace } from "@kanbranch/api-client";
import {
  COLUMN_CATEGORIES,
  type ColumnCategory,
  DEFAULT_BOARD_COLUMNS,
  roleAllows,
} from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon, CopyIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { workspacesQuery } from "@/api/queries";
import { CATEGORY_TEXT } from "@/boards/column-edits";
import { CopyButton } from "@/components/copy-button";
import { IconButton } from "@/components/icon-button";
import { InlineRename } from "@/components/inline-rename";
import { NameForm } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { focusMark, useFocusMarks } from "@/components/use-focus-marks";
import {
  isDefaultPreset,
  type PresetRow,
  parsePreset,
  presetJson,
  presetOf,
  presetRows,
  presetSummary,
  samePreset,
  withoutPresetColumn,
  withPresetChange,
  withPresetColumn,
  withPresetMoved,
} from "./column-presets";
import { useSaveNewBoardColumns } from "./use-workspace-edits";

const CATEGORY_LABELS: Readonly<Record<ColumnCategory, string>> = {
  not_started: CATEGORY_TEXT.not_started.label,
  active: CATEGORY_TEXT.active.label,
  done: CATEGORY_TEXT.done.label,
};

/**
 * The columns a workspace's new boards start with, as a list and as JSON. Owners and admins
 * change them in either, each change saved at once; everyone may copy the JSON.
 */
export function NewBoardColumnsPanel({ workspace }: { workspace: Workspace }) {
  const canChange = roleAllows(workspace.role, "editWorkspace");
  const { rows, change, reset } = usePresetRows(workspace);
  const headingId = useId();
  const { containerRef, focusAfterRender } = useFocusMarks<HTMLOListElement>();

  function move(row: PresetRow, offset: -1 | 1): void {
    const index = rows.indexOf(row) + offset;
    const atEnd = offset === -1 ? index === 0 : index === rows.length - 1;
    focusAfterRender(`${atEnd ? -offset : offset}-${row.key}`);
    change(withPresetMoved(rows, row.key, offset));
  }

  function remove(row: PresetRow): void {
    const index = rows.indexOf(row);
    const neighbor = rows[index + 1] ?? rows[index - 1];
    if (neighbor !== undefined) {
      focusAfterRender(`remove-${neighbor.key}`);
    }
    change(withoutPresetColumn(rows, row.key));
  }

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby={headingId} className="flex flex-col gap-2">
        <h3 id={headingId} className="sr-only">
          Columns for new boards
        </h3>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-prose text-muted-foreground">
            New boards in this workspace start with these columns, in this order. Each board then
            changes its own.
          </p>
          {canChange && (
            <div className="flex flex-wrap gap-2">
              <CopyFromWorkspace
                workspaceId={workspace.id}
                rows={rows}
                onCopy={(columns) => change(presetRows(columns))}
              />
              <Button variant="outline" size="sm" disabled={isDefaultPreset(rows)} onClick={reset}>
                Use the default columns
              </Button>
            </div>
          )}
        </div>
        <ol ref={containerRef} aria-labelledby={headingId} className="flex flex-col">
          {rows.map((row, index) =>
            canChange ? (
              <li key={row.key} className="flex min-h-10 flex-wrap items-center gap-1">
                <InlineRename
                  name={row.name}
                  label={`column ${row.name}`}
                  className="min-w-32 flex-1"
                  onRename={async (name) => change(withPresetChange(rows, row.key, { name }))}
                />
                <div className="ml-auto flex items-center gap-1">
                  <CategorySelect
                    row={row}
                    onChange={(category) => change(withPresetChange(rows, row.key, { category }))}
                  />
                  <IconButton
                    label={`Move ${row.name} up`}
                    variant="ghost"
                    disabled={index === 0}
                    onClick={() => move(row, -1)}
                    {...focusMark(`-1-${row.key}`)}
                  >
                    <ArrowUpIcon aria-hidden />
                  </IconButton>
                  <IconButton
                    label={`Move ${row.name} down`}
                    variant="ghost"
                    disabled={index === rows.length - 1}
                    onClick={() => move(row, 1)}
                    {...focusMark(`1-${row.key}`)}
                  >
                    <ArrowDownIcon aria-hidden />
                  </IconButton>
                  <IconButton
                    label={`Remove ${row.name}`}
                    variant="ghost"
                    disabled={rows.length === 1}
                    onClick={() => remove(row)}
                    {...focusMark(`remove-${row.key}`)}
                  >
                    <XIcon aria-hidden />
                  </IconButton>
                </div>
              </li>
            ) : (
              <li key={row.key} className="flex items-center justify-between gap-4 py-1.5">
                <span className="min-w-0 wrap-anywhere">{row.name}</span>
                <span className="shrink-0 text-muted-foreground">
                  {CATEGORY_LABELS[row.category]}
                </span>
              </li>
            ),
          )}
        </ol>
        {canChange ? (
          <NameForm
            label="New column"
            hideLabel
            placeholder="New column"
            submitLabel="Add"
            onSubmit={async (name) => change(withPresetColumn(rows, name))}
          />
        ) : (
          <p className="text-muted-foreground">Only owners and admins can change them.</p>
        )}
      </section>
      <PresetJson rows={rows} canChange={canChange} onApply={(columns) => change(columns)} />
    </div>
  );
}

/** A menu of the viewer's other workspaces, which copies the columns of the one chosen. */
function CopyFromWorkspace({
  workspaceId,
  rows,
  onCopy,
}: {
  workspaceId: string;
  rows: readonly PresetRow[];
  onCopy: (columns: readonly ColumnPreset[]) => void;
}) {
  const workspaces = useQuery(workspacesQuery());
  const others = (workspaces.data?.items ?? [])
    .filter(({ id }) => id !== workspaceId)
    .toSorted((first, second) => first.name.localeCompare(second.name));
  if (others.length === 0) {
    return null;
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <CopyIcon data-icon="inline-start" aria-hidden />
        Copy from a workspace
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto max-w-80 min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Use the columns of</DropdownMenuLabel>
          {others.map((other) => (
            <DropdownMenuItem
              key={other.id}
              disabled={samePreset(other.newBoardColumns, rows)}
              onClick={() => onCopy(other.newBoardColumns)}
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{other.name}</span>
                <span className="truncate text-muted-foreground text-xs">
                  {presetSummary(other.newBoardColumns)}
                </span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A column's category, as a select of the three. */
function CategorySelect({
  row,
  onChange,
}: {
  row: PresetRow;
  onChange: (category: ColumnCategory) => void;
}) {
  return (
    <Select<ColumnCategory>
      items={CATEGORY_LABELS}
      value={row.category}
      onValueChange={(category) => {
        if (category !== null) {
          onChange(category);
        }
      }}
    >
      <SelectTrigger aria-label={`Category of ${row.name}`} className="w-34 shrink-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" sideOffset={6} alignItemWithTrigger={false}>
        <SelectGroup>
          {COLUMN_CATEGORIES.map((category) => (
            <SelectItem key={category} value={category}>
              {CATEGORY_LABELS[category]}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/**
 * The columns as JSON, folded until opened: to copy, and for owners and admins to edit and apply,
 * e.g. with columns copied from another workspace.
 */
function PresetJson({
  rows,
  canChange,
  onApply,
}: {
  rows: readonly PresetRow[];
  canChange: boolean;
  onApply: (rows: PresetRow[]) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const text = draft ?? presetJson(rows);

  function apply(): void {
    const parsed = parsePreset(text);
    if (parsed.problem !== undefined) {
      setProblem(parsed.problem);
      return;
    }
    onApply(presetRows(parsed.columns));
    setDraft(undefined);
    setProblem(undefined);
  }

  function discard(): void {
    setDraft(undefined);
    setProblem(undefined);
  }

  return (
    <Collapsible className="flex flex-col gap-2">
      <CollapsibleTrigger
        render={<Button variant="ghost" size="sm" className="group self-start" />}
      >
        <ChevronRightIcon
          data-icon="inline-start"
          aria-hidden
          className="transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none"
        />
        As JSON
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-2">
        <p id={`${id}-detail`} className="text-muted-foreground">
          {canChange
            ? "Edit them here, or paste columns copied from elsewhere, then apply. Copy them to keep or share."
            : "Copy them to keep or share."}
        </p>
        <Textarea
          id={id}
          aria-label="Columns for new boards, as JSON"
          aria-describedby={problem === undefined ? `${id}-detail` : `${id}-problem`}
          aria-invalid={problem !== undefined}
          value={text}
          readOnly={!canChange}
          spellCheck={false}
          wrap="off"
          className="max-h-80 font-mono text-xs md:text-xs"
          onChange={(event) => {
            setDraft(event.target.value);
            setProblem(undefined);
          }}
        />
        {problem !== undefined && (
          <p id={`${id}-problem`} className="text-destructive">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <CopyButton text={text} what="columns as JSON" variant="outline" />
          {canChange && draft !== undefined && (
            <Button variant="ghost" onClick={discard}>
              Discard
            </Button>
          )}
          {canChange && (
            <Button disabled={draft === undefined} onClick={apply}>
              Apply
            </Button>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/**
 * The preset's rows, which change at once and save in the background, one save at a time. They
 * follow the workspace's columns when those change while no save is under way, such as after
 * another owner changed them, and go back to them when a save fails.
 */
function usePresetRows(workspace: Workspace): {
  rows: PresetRow[];
  change: (rows: PresetRow[]) => void;
  reset: () => void;
} {
  const save = useSaveNewBoardColumns(workspace.id);
  const saved = workspace.newBoardColumns;
  const [rows, setRows] = useState(() => presetRows(saved));
  const [followed, setFollowed] = useState(saved);
  const [unsaved, setUnsaved] = useState(0);
  const [failed, setFailed] = useState(false);

  // Only on news from the API: the end of a save may render before its answer does.
  if (saved !== followed || (failed && unsaved === 0)) {
    setFollowed(saved);
    if (unsaved === 0) {
      setFailed(false);
      if (!samePreset(rows, saved)) {
        setRows(presetRows(saved));
      }
    }
  }

  function changeTo(next: PresetRow[], columns: ColumnPreset[] | null): void {
    setRows(next);
    setUnsaved((count) => count + 1);
    save
      .mutateAsync(columns)
      .catch((error: unknown) => {
        setFailed(true);
        toast.error("Could not save the columns for new boards.", {
          description: errorMessage(error),
        });
      })
      .finally(() => setUnsaved((count) => count - 1));
  }

  return {
    rows,
    change: (next) => changeTo(next, presetOf(next)),
    reset: () => changeTo(presetRows(DEFAULT_BOARD_COLUMNS), null),
  };
}
