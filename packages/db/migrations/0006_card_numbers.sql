ALTER TABLE "cards" ADD COLUMN "number" integer;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "last_card_number" integer DEFAULT 0 NOT NULL;