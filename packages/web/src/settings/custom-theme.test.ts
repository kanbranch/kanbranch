import { describe, expect, it } from "vitest";
import styles from "../index.css?raw";
import { contrast, customTheme, parseColor, THEME_COLORS } from "./custom-theme";

const SURFACES = [
  "--background",
  "--card",
  "--muted",
  "--accent",
  "--active",
  "--sidebar",
] as const;
const TEXTS = ["--foreground", "--muted-foreground", "--destructive"] as const;

/** A color from every part of the spectrum: each channel at 0, 51, 102, 153, 204 and 255. */
const SPECTRUM = Array.from({ length: 216 }, (_, index) =>
  [index / 36, (index / 6) % 6, index % 6]
    .map((step) => (Math.floor(step) * 51).toString(16).padStart(2, "0"))
    .join(""),
).map((digits) => `#${digits}`);

/** The contrast between two tokens of a theme. */
function contrastIn(tokens: Readonly<Record<string, string>>, text: string, surface: string) {
  return contrast(parseColor(tokens[text] ?? ""), parseColor(tokens[surface] ?? ""));
}

describe("customTheme", () => {
  it("takes the color as the page's background, unchanged", () => {
    expect(SPECTRUM.filter((color) => customTheme(color).tokens["--background"] !== color)).toEqual(
      [],
    );
  });

  it("is dark under light text, and light under dark text", () => {
    expect(customTheme("#0b1224").dark).toBe(true);
    expect(customTheme("#f0e4cc").dark).toBe(false);
  });

  it("gives close to the app's own themes from their backgrounds", () => {
    expect(customTheme("#0a0a0d").tokens).toMatchObject({
      "--card": "#17171a",
      "--active": "#232326",
      "--border": "#2f2f31",
      "--foreground": "#fafafa",
    });
    expect(customTheme("#f4f4f5").tokens).toMatchObject({
      "--muted": "#ececed",
      "--active": "#e2e2e3",
      "--border": "#d9d9da",
      "--foreground": "#18181b",
    });
  });

  it("puts the sidebar in the cards' color, above the page", () => {
    for (const { color } of THEME_COLORS) {
      const { tokens } = customTheme(color);
      expect(tokens["--sidebar"]).toBe(tokens["--card"]);
    }
  });

  it("keeps every text readable on every surface, whatever the color", () => {
    const unreadable = [...SPECTRUM, "#757575", "#777777"].flatMap((color) => {
      const { tokens } = customTheme(color);
      const pairs = TEXTS.flatMap((text) => SURFACES.map((surface) => [text, surface] as const));
      return [...pairs, ["--primary-foreground", "--primary"] as const]
        .filter(([text, surface]) => contrastIn(tokens, text, surface) < 4.5)
        .map(([text, surface]) => `${color}: ${text} on ${surface}`);
    });

    expect(unreadable).toEqual([]);
  });

  it("keeps every level color visible on every surface, whatever the color", () => {
    const unseen = [...SPECTRUM, "#757575", "#777777"].flatMap((color) => {
      const { tokens } = customTheme(color);
      const levels = Object.keys(tokens).filter((token) => token.startsWith("--level-"));
      return levels.flatMap((level) =>
        SURFACES.filter((surface) => contrastIn(tokens, level, surface) < 3).map(
          (surface) => `${color}: ${level} on ${surface}`,
        ),
      );
    });

    expect(unseen).toEqual([]);
  });

  it("gives the app's own level colors from its own backgrounds", () => {
    for (const background of ["#f4f4f5", "#0a0a0d"]) {
      const levels = Object.entries(customTheme(background).tokens).filter(([token]) =>
        token.startsWith("--level-"),
      );
      expect(levels).toHaveLength(8);
      for (const [token, value] of levels) {
        expect(styles).toContain(`  ${token}: ${value};`);
      }
    }
  });

  it("sets cards apart from the page in every offered color", () => {
    for (const { color } of THEME_COLORS) {
      const { tokens } = customTheme(color);
      expect(tokens["--card"]).not.toBe(tokens["--background"]);
      expect(tokens["--border"]).not.toBe(tokens["--card"]);
    }
  });

  it("changes only tokens the app's styles have", () => {
    const tokens = Object.keys(customTheme("#0b1224").tokens);
    expect(tokens.filter((token) => !styles.includes(`  ${token}: `))).toEqual([]);
  });

  it("refuses anything but #rrggbb", () => {
    expect(() => customTheme("red")).toThrow('"red" is not a color like #1e293b.');
  });
});
