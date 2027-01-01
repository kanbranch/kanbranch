import { KANBRANCH_VERSION } from "@kanbranch/core";
import { SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { FloatingWindow } from "@/components/floating-window";
import { SettingRow } from "@/components/setting-row";
import { NewTabLink, SourceLinks } from "@/components/source-links";
import { EmailLink, useSupportEmail } from "@/components/support-email";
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
import { ShortcutsSettings } from "./shortcuts-settings";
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

const SETTINGS_TABS = ["account", "appearance", "shortcuts", "about"] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

const TAB_LABELS: Readonly<Record<SettingsTab, string>> = {
  account: "Account",
  appearance: "Appearance",
  shortcuts: "Shortcuts",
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
 * how this browser shows the app and takes the keyboard and mouse, and where its source code is. It shows the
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
        </TabsContent>
        <TabsContent value="shortcuts">
          <ShortcutsSettings />
        </TabsContent>
        <TabsContent value="about" className="flex flex-col gap-3">
          <SettingRow
            label={`KanBranch ${KANBRANCH_VERSION}`}
            detail="Free software under the GNU AGPL, version 3."
          >
            <SourceLinks />
          </SettingRow>
          <SupportRow />
          {/* In place of the credit React Flow shows over the tree. */}
          <p className="text-muted-foreground">
            Tree view built with <NewTabLink href="https://reactflow.dev">React Flow</NewTabLink>
          </p>
        </TabsContent>
      </FloatingWindow>
    </Tabs>
  );
}

/** Where to write for help with this server, when its operator set an address. */
function SupportRow() {
  const supportEmail = useSupportEmail();
  return (
    supportEmail !== undefined && (
      <SettingRow label="Support" detail="Write here for help with this server.">
        <EmailLink address={supportEmail} />
      </SettingRow>
    )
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
