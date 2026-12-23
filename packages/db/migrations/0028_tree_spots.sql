ALTER TABLE "cards" ADD COLUMN "tree_x" integer;--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "tree_y" integer;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_tree_spot_whole" CHECK (("cards"."tree_x" is null) = ("cards"."tree_y" is null));