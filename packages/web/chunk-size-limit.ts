import type { Plugin, Rolldown } from "vite";

/**
 * Warns about the chunks one entry loads, at once or lazily, that pass `limitKb`: what Vite's
 * `chunkSizeWarningLimit` does for every entry, for those whose size matters.
 *
 * @param entryName The entry's name, its key in the build's `input`.
 * @param limitKb The largest a chunk may be, minified, in kB of 1000 bytes, as Vite counts them.
 * @throws Error at build time if no entry has that name.
 */
export function chunkSizeLimit(entryName: string, limitKb: number): Plugin {
  return {
    name: "kanbranch:chunk-size-limit",
    apply: "build",
    generateBundle(_options, bundle) {
      for (const chunk of chunksLoadedBy(entryName, bundle)) {
        const sizeKb = Buffer.byteLength(chunk.code) / 1000;
        if (sizeKb > limitKb) {
          this.warn(
            `${chunk.fileName} is ${sizeKb.toFixed(0)} kB, over the ${limitKb} kB allowed in the chunks of the ${entryName} entry. Put its libraries in a chunk of their own (LIBRARY_CHUNKS in vite.config.ts) or load them lazily.`,
          );
        }
      }
    },
  };
}

function chunksLoadedBy(entryName: string, bundle: Rolldown.OutputBundle): Rolldown.OutputChunk[] {
  const chunks = new Map<string, Rolldown.OutputChunk>();
  for (const output of Object.values(bundle)) {
    if (output.type === "chunk") {
      chunks.set(output.fileName, output);
    }
  }
  const entry = [...chunks.values()].find((chunk) => chunk.isEntry && chunk.name === entryName);
  if (entry === undefined) {
    throw new Error(`The build has no entry named ${entryName}.`);
  }
  const loaded = new Map<string, Rolldown.OutputChunk>();
  const waiting = [entry];
  for (let chunk = waiting.pop(); chunk !== undefined; chunk = waiting.pop()) {
    if (loaded.has(chunk.fileName)) {
      continue;
    }
    loaded.set(chunk.fileName, chunk);
    for (const fileName of [...chunk.imports, ...chunk.dynamicImports]) {
      const imported = chunks.get(fileName);
      if (imported !== undefined) {
        waiting.push(imported);
      }
    }
  }
  return [...loaded.values()];
}
