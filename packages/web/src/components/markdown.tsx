import { type ComponentProps, createContext, type ReactNode, useContext } from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import { remarkCardNumbers } from "./card-number-nodes";

const REMARK_PLUGINS = [remarkGfm];
const REMARK_PLUGINS_WITH_CARD_NUMBERS = [remarkGfm, remarkCardNumbers];

/** What a preview keeps: inline formatting. Blocks, links and pictures give way to their text. */
const PREVIEW_ELEMENTS = ["strong", "em", "del", "code"];

/** Shows a card number written in the text, such as `#12`, given as `text`. */
export type CardNumberRenderer = (number: number, text: ReactNode) => ReactNode;

// The renderer reaches links through context, so that the components stay the same between
// renders and React keeps the links, with their focus, when it changes.
const CardNumberContext = createContext<CardNumberRenderer | undefined>(undefined);

function Anchor({ node, children, ...props }: ComponentProps<"a"> & ExtraProps) {
  const cardNumber = useContext(CardNumberContext);
  const number = Number(node?.properties.dataCardNumber);
  if (cardNumber !== undefined && Number.isInteger(number) && number > 0) {
    return cardNumber(number, children);
  }
  return (
    <a {...props} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

const COMPONENTS: Components = {
  a: Anchor,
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
 *
 * @param cardNumber Shows the card numbers in the text, such as `#12`, outside links and code.
 *   Without it they stay text.
 */
export function Markdown({
  text,
  preview = false,
  cardNumber,
  className,
}: {
  text: string;
  preview?: boolean;
  cardNumber?: CardNumberRenderer | undefined;
  className?: string;
}) {
  return (
    <div className={cn(preview ? "markdown-preview" : "markdown", className)}>
      <CardNumberContext value={cardNumber}>
        <ReactMarkdown
          remarkPlugins={
            cardNumber === undefined ? REMARK_PLUGINS : REMARK_PLUGINS_WITH_CARD_NUMBERS
          }
          components={COMPONENTS}
          {...(preview && { allowedElements: PREVIEW_ELEMENTS, unwrapDisallowed: true })}
        >
          {text}
        </ReactMarkdown>
      </CardNumberContext>
    </div>
  );
}
