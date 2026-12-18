ALTER TABLE "cards" ALTER COLUMN "number" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_workspace_number_unique" UNIQUE("workspace_id","number");