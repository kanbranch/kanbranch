/** The part of a Markdown syntax tree this plugin reads and writes. */
interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
  data?: { hName?: string; hProperties?: Record<string, string> };
}

/** `#12`, not inside a word or after another `#`, and not followed by a letter or digit. */
const CARD_NUMBER = /(?<![\w#&])#([1-9]\d*)(?!\w)/g;

/** Nodes whose text is already a link, or is code, so a number in them stays text. */
const KEPT_AS_TEXT = new Set(["link", "linkReference", "inlineCode", "code", "html"]);

/**
 * A remark plugin that marks card numbers such as `#12` in text, outside links and code: each
 * becomes an `a` element with a `dataCardNumber` property, which the Markdown component's
 * renderer turns into a link to the card.
 */
export function remarkCardNumbers() {
  return (tree: MarkdownNode): void => markCardNumbers(tree);
}

function markCardNumbers(node: MarkdownNode): void {
  if (node.children === undefined || KEPT_AS_TEXT.has(node.type)) {
    return;
  }
  node.children = node.children.flatMap((child) => {
    if (child.type === "text" && child.value !== undefined) {
      return withCardNumbers(child.value);
    }
    markCardNumbers(child);
    return [child];
  });
}

function withCardNumbers(text: string): MarkdownNode[] {
  const nodes: MarkdownNode[] = [];
  let last = 0;
  for (const match of text.matchAll(CARD_NUMBER)) {
    const [whole, number = ""] = match;
    if (match.index > last) {
      nodes.push({ type: "text", value: text.slice(last, match.index) });
    }
    nodes.push({
      type: "cardNumber",
      children: [{ type: "text", value: whole }],
      data: { hName: "a", hProperties: { dataCardNumber: number } },
    });
    last = match.index + whole.length;
  }
  if (last < text.length) {
    nodes.push({ type: "text", value: text.slice(last) });
  }
  return nodes;
}
