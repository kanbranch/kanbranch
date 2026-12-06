import { readFile, writeFile } from "node:fs/promises";
import { createDatabase } from "@kanbranch/db";
import { API_PREFIX, createApp } from "./app";

/** Committed copy of the OpenAPI document: the contract `web` and `mcp` generate clients from. */
const OPENAPI_FILE = new URL("../openapi.json", import.meta.url);

/** Never signs anything: building the document creates no session. */
const DOCUMENT_ONLY_AUTH = { secret: "unused-".repeat(5), publicUrl: "http://127.0.0.1" };

/** The OpenAPI document exactly as `createApp` serves it. Needs no database. */
export async function servedOpenApiDocument(): Promise<unknown> {
  // Pools connect lazily and building the document runs no query, so this one never connects.
  const connection = createDatabase("postgres://unused@127.0.0.1:1/unused");
  try {
    const app = createApp({ db: connection.db, auth: DOCUMENT_ONLY_AUTH });
    const response = await app.request(`${API_PREFIX}/openapi.json`);
    return await response.json();
  } finally {
    await connection.close();
  }
}

export async function readOpenApiFile(): Promise<unknown> {
  return JSON.parse(await readFile(OPENAPI_FILE, "utf8"));
}

export async function writeOpenApiFile(document: unknown): Promise<void> {
  await writeFile(OPENAPI_FILE, `${JSON.stringify(document, null, 2)}\n`);
}
