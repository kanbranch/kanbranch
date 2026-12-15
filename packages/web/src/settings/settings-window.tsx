import { RotateCcwIcon, SlidersHorizontalIcon } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { FloatingWindow } from "@/components/floating-window";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ColorChoice } from "./color-choice";
import { DEFAULT_THEME_COLOR, THEME_COLORS } from "./custom-theme";
import {
  chooseGlass,
  chooseGlassBlur,
  GLASS_BLUR,
  resetGlass,
  resetGlassBlur,
  useGlass,
  useGlassBlur,
} from "./glass";
import {
  chooseTheme,
  chooseThemeColor,
  DEFAULT_THEME,
  resetTheme,
  resetThemeColor,
  THEMES,
  type Theme,
  useTheme,
  useThemeColor,
} from "./theme";

const THEME_LABELS: Readonly<Record<Theme, string>> = {
  light: "Light",
  dark: "Dark",
  system: "System",
  custom: "Custom",
};

/** The viewer's own settings, in a window over whatever page they are on. */
export function SettingsWindow({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const theme = useTheme();

  return (
    <FloatingWindow
      title="Settings"
      icon={<SlidersHorizontalIcon aria-hidden />}
      resizable
      open={open}
      onOpenChange={onOpenChange}
    >
      <div className="flex flex-col gap-6">
        <ThemeSetting />
        {theme === "custom" && <ThemeColorSetting />}
        <GlassSetting />
        <GlassBlurSetting />
      </div>
    </FloatingWindow>
  );
}

/**
 * A setting's name and what it does, beside its control, which takes `id` and refers to the text
 * by `id` with `-label` and `-detail` after it. A setting that isn't at its default has an
 * `onReset`, offered by a button beside its name, where showing it moves nothing else.
 */
function SettingRow({
  id,
  label,
  detail,
  onReset,
  children,
}: {
  id: string;
  label: string;
  detail: string;
  onReset: (() => void) | undefined;
  children: ReactNode;
}) {
  const controlRef = useRef<HTMLDivElement>(null);

  function reset(): void {
    onReset?.();
    // The button goes away, and would take the focus with it.
    controlRef.current
      ?.querySelector<HTMLElement>("button, input, [role=switch], [role=radio]")
      ?.focus();
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <Label id={`${id}-label`} htmlFor={id} className="font-semibold">
            {label}
          </Label>
          {onReset && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Reset ${label}`}
              title="Reset to default"
              className="-my-1.5 text-muted-foreground"
              onClick={reset}
            >
              <RotateCcwIcon aria-hidden />
            </Button>
          )}
        </div>
        <p id={`${id}-detail`} className="text-muted-foreground">
          {detail}
        </p>
      </div>
      <div ref={controlRef}>{children}</div>
    </div>
  );
}

/** The theme of this browser, which changes as soon as another is chosen. */
function ThemeSetting() {
  const theme = useTheme();

  return (
    <SettingRow
      id="theme"
      label="Theme"
      detail="For this browser only. System follows your device."
      onReset={theme === DEFAULT_THEME ? undefined : resetTheme}
    >
      <Select<Theme>
        items={THEME_LABELS}
        value={theme}
        onValueChange={(choice) => {
          if (choice !== null) {
            chooseTheme(choice);
          }
        }}
      >
        <SelectTrigger id="theme" aria-describedby="theme-detail" className="font-medium">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" sideOffset={6} alignItemWithTrigger={false}>
          <SelectGroup>
            {THEMES.map((choice) => (
              <SelectItem key={choice} value={choice}>
                {THEME_LABELS[choice]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

/** The color a custom theme is made from, which changes the page while it is picked. */
function ThemeColorSetting() {
  const color = useThemeColor();

  return (
    <SettingRow
      id="theme-color"
      label="Theme color"
      detail="The page's background. Every other color follows from it."
      onReset={color === DEFAULT_THEME_COLOR ? undefined : resetThemeColor}
    >
      <ColorChoice
        id="theme-color"
        colors={THEME_COLORS}
        value={color}
        onChange={chooseThemeColor}
      />
    </SettingRow>
  );
}

/** Whether the sidebar, windows and menus of this browser are glass or solid. */
function GlassSetting() {
  const glass = useGlass();

  return (
    <SettingRow
      id="glass"
      label="Glass"
      detail="Lets the page show through the sidebar, windows and menus. For this browser only."
      onReset={glass ? undefined : resetGlass}
    >
      <Switch
        id="glass"
        aria-describedby="glass-detail"
        checked={glass}
        onCheckedChange={chooseGlass}
      />
    </SettingRow>
  );
}

/** The blur of this browser's glass, which follows the slider while it is dragged. */
function GlassBlurSetting() {
  const glass = useGlass();
  const blur = useGlassBlur();

  return (
    <SettingRow
      id="glass-blur"
      label="Glass blur"
      detail="How much it blurs the page behind it."
      // Without glass, the blur is out of use.
      onReset={glass && blur !== GLASS_BLUR.default ? resetGlassBlur : undefined}
    >
      <div className="flex w-56 items-center gap-3">
        <span aria-hidden className="w-10 shrink-0 text-right text-muted-foreground tabular-nums">
          {blur} px
        </span>
        <Slider
          id="glass-blur"
          aria-labelledby="glass-blur-label"
          aria-describedby="glass-blur-detail"
          className="[&_[data-slot=slider-track]]:bg-input"
          disabled={!glass}
          min={GLASS_BLUR.min}
          max={GLASS_BLUR.max}
          // An array, as the component draws two thumbs for a single number.
          value={[blur]}
          onValueChange={(values) => chooseGlassBlur([values].flat()[0] ?? GLASS_BLUR.default)}
        />
      </div>
    </SettingRow>
  );
}
