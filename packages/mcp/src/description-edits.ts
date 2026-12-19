/** A replacement of one passage of a description. */
export interface DescriptionEdit {
  readonly oldText: string;
  readonly newText: string;
}

/**
 * The description with each edit applied in order, each to the text the edits before it leave.
 *
 * @throws Error naming the first edit whose old text doesn't occur exactly once, in which case no
 *   edit counts.
 */
export function editedDescription(description: string, edits: readonly DescriptionEdit[]): string {
  return edits.reduce((text, edit, index) => {
    const count = occurrences(text, edit.oldText);
    if (count !== 1) {
      const which = edits.length === 1 ? "The old text" : `Edit ${index + 1}'s old text`;
      const problem =
        count === 0
          ? "is not in the description: copy it exactly from get_card"
          : `occurs ${count} times in the description: give more of the text around it`;
      throw new Error(`${which} ${problem}. Nothing was saved.`);
    }
    const at = text.indexOf(edit.oldText);
    return text.slice(0, at) + edit.newText + text.slice(at + edit.oldText.length);
  }, description);
}

/** How many times `passage` occurs in `text`, overlapping ones included. */
function occurrences(text: string, passage: string): number {
  let count = 0;
  for (let at = text.indexOf(passage); at !== -1; at = text.indexOf(passage, at + 1)) {
    count += 1;
  }
  return count;
}
