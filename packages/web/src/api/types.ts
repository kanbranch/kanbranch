import type { components } from "./schema";

// Names for the API's response shapes. `schema.d.ts` is generated: run `pnpm generate:api`.

type Schemas = components["schemas"];

export type Workspace = Schemas["Workspace"];
export type WorkspaceRole = Schemas["WorkspaceRole"];
export type Member = Schemas["Member"];
export type Agent = Schemas["Agent"];
export type AgentRole = Schemas["AgentRole"];
export type ApiToken = Schemas["ApiToken"];
export type IssuedApiToken = Schemas["IssuedApiToken"];
export type Board = Schemas["Board"];
export type BoardDetail = Schemas["BoardDetail"];
export type Column = Schemas["Column"];
export type Card = Schemas["Card"];
export type Dependency = Schemas["Dependency"];
export type UnlockCondition = Schemas["UnlockCondition"];
export type MovedCard = Schemas["MovedCard"];
export type Problem = Schemas["Problem"];
