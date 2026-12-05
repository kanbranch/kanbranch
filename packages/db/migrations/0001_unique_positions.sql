DROP INDEX "board_columns_board_idx";--> statement-breakpoint
DROP INDEX "cards_column_idx";--> statement-breakpoint
ALTER TABLE "board_columns" ADD CONSTRAINT "board_columns_position_unique" UNIQUE("board_id","position");--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_position_unique" UNIQUE("column_id","position");