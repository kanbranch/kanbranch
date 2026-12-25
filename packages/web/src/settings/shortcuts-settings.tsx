import { type ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type { TreeMode } from "@/boards/tree-mode";
import { SettingRow } from "@/components/setting-row";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  ACTION_LABELS,
  type BoundAction,
  bindingProblem,
  bindingText,
  chooseBinding,
  DEFAULT_BINDINGS,
  keyBindingOf,
  MOUSE_BUTTONS,
  PAN_ACTIONS,
  useKeyBindings,
} from "./key-bindings";
import {
  chooseTreeWheel,
  DEFAULT_TREE_WHEEL,
  useTreeWheel,
  WHEEL_ACTIONS,
  WHEEL_TURNS,
  type WheelAction,
  type WheelTurn,
  withWheelAction,
} from "./tree-wheel";

/**
 * The keys and mouse buttons the viewer uses the app with, which this browser keeps. Every action
 * has one, and giving it another's leaves the other without.
 */
export function ShortcutsSettings() {
  return (
    <div className="flex flex-col gap-7">
      <p className="text-muted-foreground">
        Press a shortcut to change it, then the new keys. For this browser only.
      </p>
      <Shortcuts title="General">
        <BindingSetting action="toggleSidebar" />
      </Shortcuts>
      <Shortcuts title="Boards">
        <BindingSetting action="search" />
        <BindingSetting action="undo" />
        <BindingSetting action="redo" />
      </Shortcuts>
      <Shortcuts title="Tree">
        <BindingSetting action="selectMode" />
        <BindingSetting action="dragMode" />
        <BindingSetting action="fitTree" />
        <BindingSetting action="removeLinks" />
      </Shortcuts>
      <Shortcuts title="Tree in select mode">
        <TreeMouseSettings mode="select" />
      </Shortcuts>
      <Shortcuts title="Tree in drag mode">
        <TreeMouseSettings mode="drag" />
      </Shortcuts>
    </div>
  );
}

function Shortcuts({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="border-b pb-1.5 font-medium text-muted-foreground text-xs">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** What drags the tree in `mode`, and what each way to turn the wheel does there. */
function TreeMouseSettings({ mode }: { mode: TreeMode }) {
  return (
    <>
      <BindingSetting
        action={PAN_ACTIONS[mode]}
        detail="A mouse button, or a key to hold while dragging with the left one."
      />
      {WHEEL_TURNS.map((turn) => (
        <WheelSetting key={turn} mode={mode} turn={turn} />
      ))}
      <p className="text-muted-foreground">Ctrl and the wheel, or a pinch, always zoom.</p>
    </>
  );
}

const TURN_LABELS: Readonly<Record<WheelTurn, string>> = {
  plain: "Mouse wheel",
  shift: "Shift and mouse wheel",
  alt: "Alt and mouse wheel",
};

const WHEEL_ACTION_LABELS: Record<WheelAction, string> = {
  zoom: "Zoom",
  vertical: "Scroll up and down",
  horizontal: "Scroll sideways",
};

/** What one way to turn the wheel does in `mode`. Choosing another's action swaps the two. */
function WheelSetting({ mode, turn }: { mode: TreeMode; turn: WheelTurn }) {
  const wheel = useTreeWheel(mode);
  const id = `wheel-${mode}-${turn}`;
  const choose = (action: WheelAction) =>
    chooseTreeWheel(mode, withWheelAction(wheel, turn, action));

  return (
    <SettingRow
      id={id}
      label={TURN_LABELS[turn]}
      onReset={
        wheel[turn] === DEFAULT_TREE_WHEEL[turn]
          ? undefined
          : () => choose(DEFAULT_TREE_WHEEL[turn])
      }
    >
      <Select<WheelAction>
        items={WHEEL_ACTION_LABELS}
        value={wheel[turn]}
        onValueChange={(action) => {
          if (action !== null) {
            choose(action);
          }
        }}
      >
        <SelectTrigger id={id} className="font-medium">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" sideOffset={6} alignItemWithTrigger={false}>
          <SelectGroup>
            {WHEEL_ACTIONS.map((action) => (
              <SelectItem key={action} value={action}>
                {WHEEL_ACTION_LABELS[action]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

/**
 * The key of an action, on a button that takes the next key pressed instead. For what drags the
 * tree, pressing it again with a mouse button takes that button. Escape, or going elsewhere,
 * leaves the key as it was.
 */
function BindingSetting({ action, detail }: { action: BoundAction; detail?: string }) {
  const binding = useKeyBindings()[action];
  const [listening, setListening] = useState(false);
  // Why the last press can't be used, or which action lost its key to it.
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // The click that ends a press taken as a mouse button.
  const skipsClick = useRef(false);
  // Letting go of Space, taken as the key, would press the button in some browsers.
  const skipsKeyUp = useRef(false);
  const takesButtons = action === PAN_ACTIONS.select || action === PAN_ACTIONS.drag;
  const label = ACTION_LABELS[action];

  function choose(chosen: string | null): void {
    const problem = chosen === null ? undefined : bindingProblem(action, chosen);
    if (problem !== undefined) {
      setNotice(problem);
      return;
    }
    const taken = chooseBinding(action, chosen);
    setNotice(taken && `"${ACTION_LABELS[taken]}" has no key now.`);
    setListening(false);
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") {
      return;
    }
    // Neither the shortcuts nor the window, which Escape closes, get the press.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Escape") {
      setListening(false);
      setNotice(undefined);
      return;
    }
    const pressed = keyBindingOf(event);
    if (pressed !== undefined && !event.repeat) {
      skipsKeyUp.current = true;
      choose(pressed);
    }
  });
  useEffect(() => {
    if (!listening) {
      return;
    }
    const cancel = (event: PointerEvent) => {
      if (!(event.target instanceof Node && buttonRef.current?.contains(event.target))) {
        setListening(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", onKeyDown, { capture: true });
    window.addEventListener("pointerdown", cancel, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true });
      window.removeEventListener("pointerdown", cancel, { capture: true });
    };
  }, [listening]);

  const text = binding === null ? "Not set" : bindingText(binding);
  return (
    <SettingRow
      label={label}
      detail={detail}
      onReset={
        binding === DEFAULT_BINDINGS[action] ? undefined : () => choose(DEFAULT_BINDINGS[action])
      }
    >
      <div className="flex max-w-60 flex-col items-end gap-1">
        <Button
          ref={buttonRef}
          variant="outline"
          size="sm"
          aria-label={listening ? `${label}: press the new keys` : `${label}: ${text}`}
          aria-pressed={listening}
          className={cn("min-w-20", binding === null && !listening && "text-muted-foreground")}
          onPointerDown={(event) => {
            const button = MOUSE_BUTTONS[event.button];
            skipsClick.current = listening && takesButtons && button !== undefined;
            if (skipsClick.current && button !== undefined) {
              event.preventDefault();
              choose(button);
            }
          }}
          onContextMenu={(event) => takesButtons && event.preventDefault()}
          onKeyUp={(event) => {
            if (skipsKeyUp.current) {
              skipsKeyUp.current = false;
              event.preventDefault();
            }
          }}
          onClick={(event) => {
            // Keyboards click without a press of the pointer.
            if (event.detail > 0 && skipsClick.current) {
              return;
            }
            setNotice(undefined);
            setListening(!listening);
          }}
          onBlur={() => setListening(false)}
        >
          {listening ? (takesButtons ? "Press a key or button..." : "Press the keys...") : text}
        </Button>
        <p role="status" className="text-right text-muted-foreground text-xs empty:hidden">
          {notice}
        </p>
      </div>
    </SettingRow>
  );
}
