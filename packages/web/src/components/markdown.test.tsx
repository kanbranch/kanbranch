import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Markdown } from "./markdown";

describe("Markdown", () => {
  it("formats GitHub's Markdown: headings, lists, tasks, code and tables", () => {
    const text = [
      "## Steps",
      "",
      "- [x] Write the **spec**",
      "- [ ] Ship `v1`",
      "",
      "| Part | Owner |",
      "| ---- | ----- |",
      "| API  | Ana   |",
      "",
      "~~Old plan~~",
    ].join("\n");
    render(<Markdown text={text} />);

    expect(screen.getByRole("heading", { level: 2, name: "Steps" })).toBeDefined();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent?.trim())).toEqual([
      "Write the spec",
      "Ship v1",
    ]);
    expect(screen.getAllByRole("checkbox").map((box) => (box as HTMLInputElement).checked)).toEqual(
      [true, false],
    );
    expect(screen.getByText("spec").tagName).toBe("STRONG");
    expect(screen.getByText("v1").tagName).toBe("CODE");
    expect(screen.getByRole("cell", { name: "Ana" })).toBeDefined();
    expect(screen.getByText("Old plan").tagName).toBe("DEL");
  });

  it("opens links in a new tab, never runs them, and shows pictures as links", () => {
    render(
      <Markdown
        text={
          "[Guide](https://example.com/guide) [Trap](javascript:alert(1)) ![Logo](https://example.com/logo.png)"
        }
      />,
    );

    const guide = screen.getByRole("link", { name: "Guide" });
    expect(guide.getAttribute("href")).toBe("https://example.com/guide");
    expect(guide.getAttribute("target")).toBe("_blank");
    expect(guide.getAttribute("rel")).toBe("noreferrer");
    expect(screen.getByText("Trap").closest("a")?.getAttribute("href") ?? "").not.toMatch(
      /javascript/,
    );
    expect(screen.getByRole("link", { name: "Logo" }).getAttribute("href")).toBe(
      "https://example.com/logo.png",
    );
    expect(document.querySelector("img")).toBeNull();
  });

  it("shows HTML as text instead of putting it on the page", () => {
    const { container } = render(
      <Markdown text={'<b>Bold</b> <img src="x" onerror="alert(1)">'} />,
    );

    expect(container.querySelector("b, img")).toBeNull();
    expect(container.textContent).toBe('<b>Bold</b> <img src="x" onerror="alert(1)">');
  });

  it("previews only the start of a long text, in whole words", () => {
    const { container } = render(<Markdown preview text={"word ".repeat(1000)} />);

    const shown = container.textContent ?? "";
    expect(shown.length).toBeLessThan(700);
    expect(shown).toMatch(/^(word )+word$/);
  });

  it("previews as one paragraph with only inline formatting", () => {
    const { container } = render(
      <Markdown preview text={"# Plan\n\n- Write the **spec**\n- [Read](https://example.com)"} />,
    );

    expect(container.querySelector("h1, ul, li, a, p")).toBeNull();
    expect(container.textContent?.replace(/\s+/g, " ").trim()).toBe("Plan Write the spec Read");
    expect(screen.getByText("spec").tagName).toBe("STRONG");
  });

  it("hands card numbers to its renderer, outside words, links and code", () => {
    const { container } = render(
      <Markdown
        text={"Needs #2, then **#13**. Not a#2, ##2, #2b, `#2` or [#2](https://example.com)."}
        cardNumber={(number, text) => <mark data-number={number}>{text}</mark>}
      />,
    );

    expect(
      [...container.querySelectorAll("mark")].map((mark) => [
        mark.dataset.number,
        mark.textContent,
      ]),
    ).toEqual([
      ["2", "#2"],
      ["13", "#13"],
    ]);
    expect(container.textContent).toBe("Needs #2, then #13. Not a#2, ##2, #2b, #2 or #2.");
  });

  it("leaves card numbers as text without a renderer", () => {
    const { container } = render(<Markdown text="Needs #2." />);

    expect(container.querySelector("a")).toBeNull();
  });
});
