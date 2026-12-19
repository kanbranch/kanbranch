import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

const REMARK_PLUGINS = [remarkGfm];

/** What a preview keeps: inline formatting. Blocks, links and pictures give way to their text. */
const PREVIEW_ELEMENTS = ["strong", "em", "del", "code"];

const COMPONENTS: Components = {
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
  // The Content-Security-Policy only loads pictures from the server itself, so they show as links.
  img: ({ src, alt }) => {
    const href = typeof src === "string" ? src : undefined;
    return (
      <a href={href} target="_blank" rel="noreferrer">
        {alt || href}
      </a>
    );
  },
};

/**
 * Text written in Markdown, GitHub's flavor, shown formatted: the `markdown` styles in
 * `index.css`. HTML in it shows as text, and links open in a new tab. A `preview`, such as the
 * first lines of a card's description, flows as one paragraph with only its inline formatting.
 */
export function Markdown({
  text,
  preview = false,
  className,
}: {
  text: string;
  preview?: boolean;
  className?: string;
}) {
  return (
    <div className={cn(preview ? "markdown-preview" : "markdown", className)}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        components={COMPONENTS}
        {...(preview && { allowedElements: PREVIEW_ELEMENTS, unwrapDisallowed: true })}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
