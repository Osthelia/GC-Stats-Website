CREATE TABLE "lol_resource_categories" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"title_en" text NOT NULL,
	"title_fr" text,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lol_resource_links" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"category_id" bigint NOT NULL,
	"title_en" text NOT NULL,
	"title_fr" text,
	"description_en" text,
	"description_fr" text,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"url" text NOT NULL,
	"image_url" text,
	"order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "val_resource_categories" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"title_en" text NOT NULL,
	"title_fr" text,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "val_resource_links" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"category_id" bigint NOT NULL,
	"title_en" text NOT NULL,
	"title_fr" text,
	"description_en" text,
	"description_fr" text,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"url" text NOT NULL,
	"image_url" text,
	"order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lol_resource_links" ADD CONSTRAINT "lol_resource_links_category_id_lol_resource_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."lol_resource_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "val_resource_links" ADD CONSTRAINT "val_resource_links_category_id_val_resource_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."val_resource_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lol_resource_links_category_id_idx" ON "lol_resource_links" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "val_resource_links_category_id_idx" ON "val_resource_links" USING btree ("category_id");--> statement-breakpoint
INSERT INTO "permissions" ("name") VALUES ('resources.view'), ('resources.manage') ON CONFLICT ("name") DO NOTHING;
