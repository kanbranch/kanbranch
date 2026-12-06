import { servedOpenApiDocument, writeOpenApiFile } from "./openapi-file";

await writeOpenApiFile(await servedOpenApiDocument());
console.log("Wrote packages/api/openapi.json.");
