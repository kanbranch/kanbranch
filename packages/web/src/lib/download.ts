/** Saves `text` as a file named `name` on the viewer's device, as the browser saves downloads. */
export function downloadText(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers only read it after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
