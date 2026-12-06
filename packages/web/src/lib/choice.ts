/**
 * The option a select chose, typed as one of the choices it offered.
 *
 * @throws Error when `value` is not among `choices`: the select offered something else.
 */
export function choiceOf<Choice extends string>(value: string, choices: readonly Choice[]): Choice {
  const choice = choices.find((candidate) => candidate === value);
  if (choice === undefined) {
    throw new Error(`"${value}" is not one of the offered choices: ${choices.join(", ")}.`);
  }
  return choice;
}
