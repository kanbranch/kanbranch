import { SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { FloatingWindow } from "@/components/floating-window";
import { SettingRow } from "@/components/setting-row";
import { SourceLinks } from "@/components/source-links";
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
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { WindowTab, WindowTabs } from "@/components/window-tabs";
import { choiceOf } from "@/lib/choice";
import { AccountNameSetting, PasswordSetting } from "./account-settings";
import { ColorChoice } from "./color-choice";
import { DEFAULT_THEME_COLOR, THEME_COLORS } from "./custom-theme";
import { EmailSetting } from "./email-setting";
import {
  chooseGlass,
  chooseGlassBlur,
  GLASS_BLUR,
  resetGlass,
  resetGlassBlur,
  useGlass,
  useGlassBlur,
} from "./glass";
import { HiddenCardsSetting } from "./hidden-cards-setting";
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
import {
  chooseTreeWheel,
  DEFAULT_TREE_WHEEL,
  resetTreeWheel,
  TREE_WHEELS,
  type TreeWheel,
  useTreeWheel,
} from "./tree-wheel";

const SETTINGS_TABS = ["account", "appearance", "controls", "about"] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

const TAB_LABELS: Readonly<Record<SettingsTab, string>> = {
  account: "Account",
  appearance: "Appearance",
  controls: "Controls",
  about: "About",
};

const THEME_LABELS: Readonly<Record<Theme, string>> = {
  light: "Light",
  dark: "Dark",
  system: "System",
  custom: "Custom",
};

/**
 * The viewer's own settings, in a window over whatever page they are on, in tabs: their account,
 * how this browser shows the app and takes the mouse, and where its source code is. It shows the
 * tab it last showed.
 */
export function SettingsWindow({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const theme = useTheme();
  const [tab, setTab] = useState<SettingsTab>("account");

  return (
    // Rendered in place but empty: the window goes into a portal.
    <Tabs
      className="contents"
      value={tab}
      onValueChange={(value) => setTab(choiceOf(String(value), SETTINGS_TABS))}
    >
      <FloatingWindow
        title="Settings"
        icon={<SlidersHorizontalIcon aria-hidden />}
        resizable
        focusesField={false}
        open={open}
        onOpenChange={onOpenChange}
        toolbar={
          <WindowTabs label="Settings">
            {SETTINGS_TABS.map((choice) => (
              <WindowTab key={choice} value={choice}>
                {TAB_LABELS[choice]}
              </WindowTab>
            ))}
          </WindowTabs>
        }
      >
        <TabsContent value="account" className="flex flex-col gap-6">
          <AccountNameSetting />
          <EmailSetting />
          <PasswordSetting />
        </TabsContent>
        <TabsContent value="appearance" className="flex flex-col gap-6">
          <ThemeSetting />
          {theme === "custom" && <ThemeColorSetting />}
          <GlassSetting />
          <GlassBlurSetting />
          <HiddenCardsSetting />
        </TabsContent>
        <TabsContent value="controls">
          <TreeWheelSetting />
        </TabsContent>
        <TabsContent value="about">
          <SettingRow label="KanBranch" detail="Free software under the GNU AGPL, version 3.">
            <SourceLinks />
          </SettingRow>
        </TabsContent>
      </FloatingWindow>
    </Tabs>
  );
}

const TREE_WHEEL_LABELS: Record<TreeWheel, string> = {
  zoom: "Zoom",
  scroll: "Scroll",
};

/** What the mouse wheel does in a board's tree. */
function TreeWheelSetting() {
  const wheel = useTreeWheel();

  return (
    <SettingRow
      id="tree-wheel"
      label="Mouse wheel in the tree"
      detail="Zooms, or scrolls up and down. Ctrl always zooms, and Shift scrolls sideways. For this browser only."
      onReset={wheel === DEFAULT_TREE_WHEEL ? undefined : resetTreeWheel}
    >
      <Select<TreeWheel>
        items={TREE_WHEEL_LABELS}
        value={wheel}
        onValueChange={(choice) => {
          if (choice !== null) {
            chooseTreeWheel(choice);
          }
        }}
      >
        <SelectTrigger id="tree-wheel" aria-describedby="tree-wheel-detail" className="font-medium">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" sideOffset={6} alignItemWithTrigger={false}>
          <SelectGroup>
            {TREE_WHEELS.map((choice) => (
              <SelectItem key={choice} value={choice}>
                {TREE_WHEEL_LABELS[choice]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </SettingRow>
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
