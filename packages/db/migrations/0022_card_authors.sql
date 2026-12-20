ALTER TABLE "cards" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cards_created_by_idx" ON "cards" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "cards_updated_by_idx" ON "cards" USING btree ("updated_by");