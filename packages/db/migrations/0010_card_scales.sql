CREATE TYPE "public"."card_scale" AS ENUM('priority', 'complexity');--> statement-breakpoint
CREATE TABLE "scale_levels" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"scale_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" text COLLATE "C" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scale_levels_id_workspace_unique" UNIQUE("id","workspace_id"),
	CONSTRAINT "scale_levels_position_unique" UNIQUE("scale_id","position")
);
--> statement-breakpoint
CREATE TABLE "scales" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"board_id" uuid,
	"kind" "card_scale" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scales_owner_kind_unique" UNIQUE NULLS NOT DISTINCT("workspace_id","board_id","kind"),
	CONSTRAINT "scales_id_workspace_unique" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "priority_id" uuid;--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "complexity_id" uuid;--> statement-breakpoint
ALTER TABLE "scale_levels" ADD CONSTRAINT "scale_levels_scale_fk" FOREIGN KEY ("scale_id","workspace_id") REFERENCES "public"."scales"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scales" ADD CONSTRAINT "scales_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scales" ADD CONSTRAINT "scales_board_fk" FOREIGN KEY ("board_id","workspace_id") REFERENCES "public"."boards"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "scale_levels_name_unique" ON "scale_levels" USING btree ("scale_id",lower("name"));--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_priority_fk" FOREIGN KEY ("priority_id","workspace_id") REFERENCES "public"."scale_levels"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_complexity_fk" FOREIGN KEY ("complexity_id","workspace_id") REFERENCES "public"."scale_levels"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cards_priority_idx" ON "cards" USING btree ("priority_id");--> statement-breakpoint
CREATE INDEX "cards_complexity_idx" ON "cards" USING btree ("complexity_id");