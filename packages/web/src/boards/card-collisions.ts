import type { CollisionDetector } from "@dnd-kit/abstract";
import { defaultCollisionDetection, pointerIntersection } from "@dnd-kit/collision";

/**
 * How a kanban card meets the card dragged over it: only in the column under the pointer, by the
 * pointer over it, or else by the dragged card overlapping it there. Without that, the cards of
 * the column a card leaves keep it, as it still overlaps them, until most of it has left.
 */
export const cardCollision: CollisionDetector = (input) => {
  const pointer = input.dragOperation.position.current;
  const box = input.droppable.shape?.boundingRectangle;
  if (box === undefined || pointer.x < box.left || pointer.x > box.right) {
    return null;
  }
  return defaultCollisionDetection(input);
};

/** How a kanban column meets a dragged card: only by the pointer over it. */
export const columnCollision: CollisionDetector = pointerIntersection;
