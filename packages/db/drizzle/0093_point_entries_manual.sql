ALTER TABLE "lol_point_entries" ADD COLUMN "category" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "lol_point_entries" ADD COLUMN "awarded_at" date DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "val_point_entries" ADD COLUMN "category" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "val_point_entries" ADD COLUMN "awarded_at" date DEFAULT now() NOT NULL;