import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { cardAtChange, recordCardEdit } from "../history";
import { graphOf, stripCardFromRules } from "../locks";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, ProblemError, problemContent } from "../problem";
import { dependencySchema, jsonResponse, toDependency } from "../schemas";
import { loadBoardContents, lockBoard } from "../store/boards";
import { findCard, lockCard } from "../store/cards";
import { deleteDependency, insertDependency } from "../store/dependencies";

const tags = ["Dependencies"];
const dependencyParams = z.object({
  cardId: z.uuid().openapi({ description: "The card that requires the prerequisite." }),
  prerequisiteId: z.uuid(),
});

const addPrerequisiteRoute = createRoute({
  method: "put",
  path: "/cards/{cardId}/prerequisites/{prerequisiteId}",
  tags,
  summary: "Make a card require another card on the same board",
  description:
    "Idempotent. Cards with the default rule start waiting for the new prerequisite right away; a custom rule only counts it once the rule references it.",
  request: { params: dependencyParams },
  responses: {
    200: jsonResponse("The dependency already existed.", dependencySchema),
    201: jsonResponse("The dependency was added.", dependencySchema),
    400: problemContent("The prerequisite is not on the card's board."),
    404: problemContent("No such card."),
    409: problemContent("The dependency would close a cycle; `cycle` lists it."),
  },
});

const removePrerequisiteRoute = createRoute({
  method: "delete",
  path: "/cards/{cardId}/prerequisites/{prerequisiteId}",
  tags,
  summary: "Stop a card from requiring another card",
  description: "The prerequisite is also removed from the card's unlock rule.",
  request: { params: dependencyParams },
  responses: {
    204: { description: "The dependency is gone." },
    404: problemContent("No such card or dependency."),
  },
});

export function dependencyRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(addPrerequisiteRoute, async (c) => {
      const { cardId, prerequisiteId } = c.req.valid("param");
      const { userId } = principalOf(c);
      const dependency = { prerequisite: prerequisiteId, dependent: cardId };

      const created = await db.transaction(async (tx) => {
        const card = await findCard(tx, cardId, userId);
        if (card === undefined) {
          throw notFound("Card", cardId);
        }
        await lockBoard(tx, card.boardId);

        const prerequisite = await findCard(tx, prerequisiteId, userId);
        if (prerequisite === undefined || prerequisite.boardId !== card.boardId) {
          throw invalidField("prerequisiteId", "Must be a card on the same board.", "path");
        }

        const contents = await loadBoardContents(tx, card.boardId, userId);
        const cycle = graphOf(contents).cycleCreatedBy(dependency);
        if (cycle !== undefined) {
          throw new ProblemError(
            409,
            `This dependency would close a cycle: ${cycle.join(" -> ")}.`,
            { kind: "dependencyCycle", cycle },
          );
        }

        const inserted = await insertDependency(tx, {
          workspaceId: card.workspaceId,
          boardId: card.boardId,
          prerequisiteId,
          dependentId: cardId,
        });
        if (inserted) {
          await recordCardEdit(tx, userId, card, card, {
            prerequisites: { added: [cardAtChange(prerequisite)], removed: [] },
          });
        }
        return inserted;
      });

      return c.json(toDependency(dependency), created ? 201 : 200);
    })
    .openapi(removePrerequisiteRoute, async (c) => {
      const { cardId, prerequisiteId } = c.req.valid("param");

      await db.transaction(async (tx) => {
        const { userId } = principalOf(c);
        const found = await findCard(tx, cardId, userId);
        if (found === undefined) {
          throw notFound("Card", cardId);
        }
        await lockBoard(tx, found.boardId);
        const card = await lockCard(tx, cardId);
        const prerequisite = await findCard(tx, prerequisiteId, userId);
        if (
          card === undefined ||
          prerequisite === undefined ||
          !(await deleteDependency(tx, { prerequisite: prerequisiteId, dependent: cardId }))
        ) {
          throw new ProblemError(404, `Card ${cardId} does not require card ${prerequisiteId}.`);
        }
        await stripCardFromRules(tx, prerequisiteId, [cardId], userId);
        const after = (await lockCard(tx, cardId)) ?? card;
        await recordCardEdit(tx, userId, card, after, {
          prerequisites: { added: [], removed: [cardAtChange(prerequisite)] },
        });
      });

      return c.body(null, 204);
    });
}
