import { TriangleAlertIcon } from "lucide-react";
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
  heldKeyOf,
  isPanAction,
  isWheelAction,
  keyBindingOf,
  MOUSE_BUTTONS,
  PAN_ACTIONS,
  useKeyBindings,
  WHEEL_ACTIONS,
  WHEEL_KEY_ACTIONS,
  type WheelAction,
} from "./key-bindings";
import { chooseWheelAction, DEFAULT_WHEEL_ACTION, useTreeWheel } from "./tree-wheel";

/**
 * The keys and mouse buttons the viewer uses the app with, which this browser keeps. Every action
 * has one, and giving it another's leaves the other without, with a warning.
 */
export function ShortcutsSettings() {
  return (
    <div className="flex flex-col gap-7">
      <p className="text-muted-foreground">
        Press a shortcut to change it, then the new keys. For this browser only.
      </p>
      <Shortcuts title="General">
        <BindingSetting action="toggleSidebar" />
        <BindingSetting action="search" />
      </Shortcuts>
      <Shortcuts title="Boards">
        <BindingSetting action="undo" />
        <BindingSetting action="redo" />
      </Shortcuts>
      <Shortcuts title="Kanban">
        <BindingSetting
          action="panInKanban"
          detail="A mouse button other than the left one, which moves cards."
        />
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

/**
 * What drags the tree in `mode`, what the wheel does there by itself, and the keys to hold for it
 * to do the rest.
 */
function TreeMouseSettings({ mode }: { mode: TreeMode }) {
  const { alone } = useTreeWheel(mode);
  const keyActions = WHEEL_KEY_ACTIONS[mode];
  /** The key of an action by default: the default one has that of what took its place. */
  const defaultKey = (action: WheelAction) =>
    DEFAULT_BINDINGS[keyActions[action === DEFAULT_WHEEL_ACTION ? alone : action]];

  return (
    <>
      <BindingSetting
        action={PAN_ACTIONS[mode]}
        detail="A mouse button, or a key to hold while dragging with the left one."
      />
      <WheelSetting mode={mode} />
      {WHEEL_ACTIONS.filter((action) => action !== alone).map((action) => (
        <BindingSetting
          key={action}
          action={keyActions[action]}
          defaultBinding={defaultKey(action)}
          detail="A key to hold while turning the wheel."
        />
      ))}
      <p className="text-muted-foreground">Ctrl and the wheel, or a pinch, always zoom.</p>
    </>
  );
}

const WHEEL_ACTION_LABELS: Record<WheelAction, string> = {
  zoom: "Zoom",
  vertical: "Scroll up and down",
  horizontal: "Scroll sideways",
};

/** What the wheel does by itself in `mode`. */
function WheelSetting({ mode }: { mode: TreeMode }) {
  const { alone } = useTreeWheel(mode);
  const id = `wheel-${mode}`;

  return (
    <SettingRow
      id={id}
      label="Mouse wheel"
      onReset={
        alone === DEFAULT_WHEEL_ACTION
          ? undefined
          : () => chooseWheelAction(mode, DEFAULT_WHEEL_ACTION)
      }
    >
      <Select<WheelAction>
        items={WHEEL_ACTION_LABELS}
        value={alone}
        onValueChange={(action) => {
          if (action !== null) {
            chooseWheelAction(mode, action);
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
 * The key of an action, on a button that takes the next key pressed instead. For what drags a
 * board's views, pressing it again with a mouse button takes that button, and for the wheel's, Shift and
 * Alt are keys too. Escape, or going elsewhere, leaves the key as it was.
 */
function BindingSetting({
  action,
  detail,
  defaultBinding = DEFAULT_BINDINGS[action],
}: {
  action: BoundAction;
  detail?: string;
  defaultBinding?: string | null;
}) {
  const binding = useKeyBindings()[action];
  const [listening, setListening] = useState(false);
  // Why the last press can't be used, or which action lost its key to it.
  const [warning, setWarning] = useState<string | undefined>(undefined);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // The click that ends a press taken as a mouse button.
  const skipsClick = useRef(false);
  // Letting go of Space, taken as the key, would press the button in some browsers.
  const skipsKeyUp = useRef(false);
  const takesButtons = isPanAction(action);
  const isWheelKey = isWheelAction(action);
  const label = ACTION_LABELS[action];

  function choose(chosen: string | null): void {
    const problem = chosen === null ? undefined : bindingProblem(action, chosen);
    if (problem !== undefined) {
      setWarning(problem);
      return;
    }
    const taken = chooseBinding(action, chosen);
    setWarning(taken && `Already set for "${ACTION_LABELS[taken]}", which has no key now.`);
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
      setWarning(undefined);
      return;
    }
    const pressed = isWheelKey ? heldKeyOf(event) : keyBindingOf(event);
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

  const prompt = takesButtons
    ? action === "panInKanban"
      ? "Press a button..."
      : "Press a key or button..."
    : isWheelKey
      ? "Press a key..."
      : "Press the keys...";
  const text = binding === null ? "Not set" : bindingText(binding);
  return (
    <SettingRow
      label={label}
      detail={detail}
      onReset={binding === defaultBinding ? undefined : () => choose(defaultBinding)}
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
            setWarning(undefined);
            setListening(!listening);
          }}
          onBlur={() => setListening(false)}
        >
          {listening ? prompt : text}
        </Button>
        <p role="status" className="flex items-start gap-1.5 text-xs empty:hidden">
          {warning !== undefined && (
            <>
              <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-level-orange" />
              <span>{warning}</span>
            </>
          )}
        </p>
      </div>
    </SettingRow>
  );
}
