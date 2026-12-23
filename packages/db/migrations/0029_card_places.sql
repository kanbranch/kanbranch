CREATE TABLE "card_places" (
	"user_id" uuid NOT NULL,
	"card_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"position" text COLLATE "C",
	"tree_x" integer,
	"tree_y" integer,
	CONSTRAINT "card_places_pk" PRIMARY KEY("user_id","card_id"),
	CONSTRAINT "card_places_tree_spot_whole" CHECK (("card_places"."tree_x" is null) = ("card_places"."tree_y" is null))
);
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "arrived_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "card_places" ADD CONSTRAINT "card_places_card_fk" FOREIGN KEY ("card_id","board_id") REFERENCES "public"."cards"("id","board_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_places" ADD CONSTRAINT "card_places_board_fk" FOREIGN KEY ("board_id","workspace_id") REFERENCES "public"."boards"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_places" ADD CONSTRAINT "card_places_member_fk" FOREIGN KEY ("workspace_id","user_id") REFERENCES "public"."workspace_members"("workspace_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_places_board_user_idx" ON "card_places" USING btree ("board_id","user_id");--> statement-breakpoint
CREATE INDEX "card_places_card_idx" ON "card_places" USING btree ("card_id");--> statement-breakpoint
CREATE INDEX "cards_column_idx" ON "cards" USING btree ("column_id");