CREATE TYPE "public"."lock_policy" AS ENUM('block', 'warn');--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "lock_policy" "lock_policy" DEFAULT 'block' NOT NULL;