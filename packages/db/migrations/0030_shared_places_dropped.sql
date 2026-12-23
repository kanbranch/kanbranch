ALTER TABLE "cards" DROP CONSTRAINT "cards_position_unique";--> statement-breakpoint
ALTER TABLE "cards" DROP CONSTRAINT "cards_tree_spot_whole";--> statement-breakpoint
ALTER TABLE "cards" DROP COLUMN "position";--> statement-breakpoint
ALTER TABLE "cards" DROP COLUMN "tree_x";--> statement-breakpoint
ALTER TABLE "cards" DROP COLUMN "tree_y";