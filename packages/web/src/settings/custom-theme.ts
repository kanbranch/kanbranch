import type { LevelColor } from "@kanbranch/core";

/** A theme made from one color, as `public/theme.js` reads it. */
export interface CustomTheme {
  /** The page's background, as `#rrggbb`. */
  readonly color: string;
  /** Whether it is a dark theme, with light text. */
  readonly dark: boolean;
  /** What tokens of index.css become: its colors, and the saturation of its glass. */
  readonly tokens: Readonly<Record<`--${string}`, string>>;
}

/** The color of a custom theme until someone chooses another. */
export const DEFAULT_THEME_COLOR = "#0b1224";

/** The colors offered for a custom theme: dark ones, then light ones. The default comes first. */
export const THEME_COLORS: readonly { name: string; color: string }[] = [
  { name: "Midnight", color: DEFAULT_THEME_COLOR },
  { name: "Ocean", color: "#0a2230" },
  { name: "Forest", color: "#0f2118" },
  { name: "Plum", color: "#1f1329" },
  { name: "Wine", color: "#2a1018" },
  { name: "Cocoa", color: "#211812" },
  { name: "Paper", color: "#faf6ec" },
  { name: "Sand", color: "#f0e4cc" },
  { name: "Mint", color: "#e0f2e6" },
  { name: "Sky", color: "#dfeefa" },
  { name: "Lavender", color: "#e8e4f8" },
  { name: "Rose", color: "#f9e3e6" },
];

/** Red, green and blue, from 0 to 255. */
type Rgb = readonly [number, number, number];

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

/** The app's glass makes the page behind it more vivid, so a colored one would turn another color. */
const PLAIN_GLASS = {
  "--win-glass-saturate": "100%",
  "--sidebar-glass-saturate": "100%",
} as const;

/** The least contrast of text with what is behind it: WCAG's AA. */
const TEXT_CONTRAST = 4.5;
/** The least contrast of a shape that means something, such as a level's color, with its surface. */
const GRAPHIC_CONTRAST = 3;
/** With less than this, surfaces step away from the text's color instead of towards it. */
const ROOMY_CONTRAST = 7;

/**
 * How far each surface is from the background, as a share of the way to black or white. With
 * these, the app's own backgrounds give its own light and dark themes.
 */
const STEPS = {
  dark: {
    card: 0.053,
    muted: 0.102,
    accent: 0.085,
    active: 0.102,
    sidebarBorder: 0.1,
    border: 0.15,
  },
  light: {
    card: 0.7,
    muted: 0.032,
    accent: 0.045,
    active: 0.074,
    sidebarBorder: 0.066,
    border: 0.11,
  },
} as const;

/** The app's own text and delete buttons, which a theme keeps as far as they can be read. */
const TEXT = { dark: [250, 250, 250], light: [24, 24, 27] } as const;
const DESTRUCTIVE = { dark: [255, 100, 103], light: [231, 0, 11] } as const;

/**
 * The colors levels may have besides gray, which is the muted text's. A theme keeps each as far as
 * it can be seen on its surfaces; with the app's own backgrounds, they give its own themes'
 * `--level-*` tokens.
 */
const LEVEL_HUES: Readonly<
  Record<"dark" | "light", Readonly<Record<Exclude<LevelColor, "gray">, Rgb>>>
> = {
  dark: {
    red: [248, 113, 113],
    orange: [251, 146, 60],
    yellow: [251, 191, 36],
    green: [74, 222, 128],
    teal: [45, 212, 191],
    blue: [96, 165, 250],
    purple: [167, 139, 250],
    pink: [244, 114, 182],
  },
  light: {
    red: [220, 38, 38],
    orange: [234, 88, 12],
    yellow: [202, 138, 4],
    green: [22, 163, 74],
    teal: [13, 148, 136],
    blue: [37, 99, 235],
    purple: [124, 58, 237],
    pink: [219, 39, 119],
  },
};

/**
 * Derives a whole theme from its background. Text is light or dark, whichever reads better on it,
 * and every text color keeps a contrast of 4.5:1 with every surface it is on, whatever the color.
 *
 * @param color The background, as `#rrggbb`.
 * @throws Error when `color` is anything else.
 */
export function customTheme(color: string): CustomTheme {
  const background = parseColor(color);
  const dark = contrast(WHITE, background) >= contrast(BLACK, background);
  const scheme = dark ? "dark" : "light";
  const steps = STEPS[scheme];
  const [strongest, opposite] = dark ? [WHITE, BLACK] : [BLACK, WHITE];

  const furthest = mix(background, strongest, steps.active);
  const towards = contrast(strongest, furthest) >= ROOMY_CONTRAST ? strongest : opposite;
  const surface = (step: number) => mix(background, towards, step);
  const card = dark ? surface(steps.card) : mix(background, WHITE, steps.card);
  const muted = surface(steps.muted);
  const accent = surface(steps.accent);
  const active = surface(steps.active);
  const surfaces = [background, card, muted, accent, active];

  const text = readable(TEXT[scheme], strongest, surfaces);
  const mutedText = readable(mix(text, background, 0.35), text, surfaces);
  const destructive = readable(DESTRUCTIVE[scheme], text, surfaces);
  const levels = Object.entries(LEVEL_HUES[scheme]).map(
    ([name, hue]) =>
      [`--level-${name}`, readable(hue, strongest, surfaces, GRAPHIC_CONTRAST)] as const,
  );
  const ring = mix(background, text, 0.45);
  const sidebarBorder = surface(steps.sidebarBorder);

  const colors: Readonly<Record<`--${string}`, Rgb>> = {
    "--background": background,
    "--foreground": text,
    "--card": card,
    "--card-foreground": text,
    "--popover": card,
    "--popover-foreground": text,
    "--primary": text,
    "--primary-foreground": background,
    "--secondary": muted,
    "--secondary-foreground": text,
    "--muted": muted,
    "--muted-foreground": mutedText,
    "--accent": accent,
    "--accent-foreground": text,
    "--active": active,
    "--destructive": destructive,
    "--border": surface(steps.border),
    "--ring": ring,
    "--sidebar": card,
    "--sidebar-foreground": text,
    "--sidebar-primary": text,
    "--sidebar-primary-foreground": background,
    "--sidebar-accent-foreground": text,
    "--sidebar-border": sidebarBorder,
    "--sidebar-ring": ring,
    ...Object.fromEntries(levels),
  };
  const formatted = Object.entries(colors).map(([token, value]) => [token, formatColor(value)]);
  return { color, dark, tokens: { ...Object.fromEntries(formatted), ...PLAIN_GLASS } };
}

/** The contrast between two colors, from 1 to 21, as WCAG defines it. */
export function contrast(first: Rgb, second: Rgb): number {
  const [darker, lighter] = [luminance(first), luminance(second)].sort((a, b) => a - b) as [
    number,
    number,
  ];
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Reads `#rrggbb`, as color pickers give it.
 *
 * @throws Error when `color` is anything else.
 */
export function parseColor(color: string): Rgb {
  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    throw new Error(`"${color}" is not a color like #1e293b.`);
  }
  const channel = (start: number) => Number.parseInt(color.slice(start, start + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

function formatColor(color: Rgb): string {
  return `#${color.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

/** `share` of the way from one color to another. */
function mix(from: Rgb, to: Rgb, share: number): Rgb {
  const channel = (index: 0 | 1 | 2) => Math.round(from[index] + (to[index] - from[index]) * share);
  return [channel(0), channel(1), channel(2)];
}

/**
 * `color`, moved towards `strongest` only as far as it takes to read it on all `surfaces`.
 *
 * @param minimum The contrast it needs with each: text's unless given.
 */
function readable(
  color: Rgb,
  strongest: Rgb,
  surfaces: readonly Rgb[],
  minimum = TEXT_CONTRAST,
): Rgb {
  for (let percent = 0; percent < 100; percent += 5) {
    const candidate = mix(color, strongest, percent / 100);
    if (surfaces.every((surface) => contrast(candidate, surface) >= minimum)) {
      return candidate;
    }
  }
  return strongest;
}

/** How bright a color looks, from 0 to 1. */
function luminance([red, green, blue]: Rgb): number {
  const linear = (channel: number) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}
