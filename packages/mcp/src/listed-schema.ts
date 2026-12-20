import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";

type JsonSchema = Record<string, unknown>;

/**
 * `schema` as the tool list shows it, without what zod writes in every schema and agents don't
 * need: the `$schema` dialect, which MCP assumes, and the bounds of JavaScript's safe integers.
 * The tool list goes into agents' context in every session, so this keeps it smaller. Validation
 * is the schema's own.
 */
export function listed<Schema extends StandardSchemaWithJSON>(schema: Schema): Schema {
  const standard = schema["~standard"];
  const leanStandard = {
    ...standard,
    jsonSchema: {
      input: (options: Parameters<typeof standard.jsonSchema.input>[0]) =>
        leanJsonSchema(standard.jsonSchema.input(options)),
      output: (options: Parameters<typeof standard.jsonSchema.output>[0]) =>
        leanJsonSchema(standard.jsonSchema.output(options)),
    },
  };
  return new Proxy(schema, {
    get: (target, key, receiver) =>
      key === "~standard" ? leanStandard : Reflect.get(target, key, receiver),
  });
}

/** `schema` without its `$schema` and integer bounds as wide as JavaScript's safe ones. */
export function leanJsonSchema(schema: JsonSchema): JsonSchema {
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key, value]) => !isNoise(key, value))
      .map(([key, value]) => [key, leanValue(value)]),
  );
}

function leanValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(leanValue);
  }
  return isJsonSchema(value) ? leanJsonSchema(value) : value;
}

function isNoise(key: string, value: unknown): boolean {
  return (
    key === "$schema" ||
    (key === "minimum" && value === Number.MIN_SAFE_INTEGER) ||
    (key === "maximum" && value === Number.MAX_SAFE_INTEGER)
  );
}

function isJsonSchema(value: unknown): value is JsonSchema {
  return typeof value === "object" && value !== null;
}
