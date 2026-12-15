import { SlidersHorizontalIcon } from "lucide-react";
import { FloatingWindow } from "@/components/floating-window";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { chooseTheme, THEMES, type Theme, useTheme } from "./theme";

const THEME_LABELS: Readonly<Record<Theme, string>> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

/** The viewer's own settings, in a window over whatever page they are on. */
export function SettingsWindow({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <FloatingWindow
      title="Settings"
      icon={<SlidersHorizontalIcon aria-hidden />}
      open={open}
      onOpenChange={onOpenChange}
    >
      <ThemeSetting />
    </FloatingWindow>
  );
}

/** The theme of this browser, which changes as soon as another is chosen. */
function ThemeSetting() {
  const theme = useTheme();

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor="theme" className="font-semibold">
          Theme
        </Label>
        <p id="theme-scope" className="text-muted-foreground">
          For this browser only. System follows your device.
        </p>
      </div>
      <Select<Theme>
        items={THEME_LABELS}
        value={theme}
        onValueChange={(choice) => {
          if (choice !== null) {
            chooseTheme(choice);
          }
        }}
      >
        <SelectTrigger id="theme" aria-describedby="theme-scope" className="font-medium">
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
    </div>
  );
}
