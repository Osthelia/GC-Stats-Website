CREATE TABLE "data_explorer_org_grants" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"organization_id" bigint NOT NULL,
	"user_id" text,
	"role_id" bigint,
	"limits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "data_explorer_org_grants_user_unique" UNIQUE("organization_id","user_id"),
	CONSTRAINT "data_explorer_org_grants_role_unique" UNIQUE("organization_id","role_id"),
	CONSTRAINT "data_explorer_org_grants_target_check" CHECK (("data_explorer_org_grants"."user_id" IS NULL) <> ("data_explorer_org_grants"."role_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "data_explorer_org_usages" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"organization_id" bigint NOT NULL,
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"platform_requests_count" integer DEFAULT 0 NOT NULL,
	"org_key_requests_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "data_explorer_org_usages_unique" UNIQUE("organization_id","user_id","day")
);
--> statement-breakpoint
ALTER TABLE "data_explorer_api_keys" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "data_explorer_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "data_explorer_monthly_quota" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "data_explorer_api_keys" ADD COLUMN "organization_id" bigint;--> statement-breakpoint
ALTER TABLE "data_explorer_org_grants" ADD CONSTRAINT "data_explorer_org_grants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_explorer_org_grants" ADD CONSTRAINT "data_explorer_org_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_explorer_org_grants" ADD CONSTRAINT "data_explorer_org_grants_role_id_organization_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."organization_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_explorer_org_usages" ADD CONSTRAINT "data_explorer_org_usages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_explorer_org_usages" ADD CONSTRAINT "data_explorer_org_usages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_explorer_api_keys" ADD CONSTRAINT "data_explorer_api_keys_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_explorer_api_keys" ADD CONSTRAINT "data_explorer_api_keys_org_provider_unique" UNIQUE("organization_id","provider");--> statement-breakpoint
ALTER TABLE "data_explorer_api_keys" ADD CONSTRAINT "data_explorer_api_keys_owner_check" CHECK (("data_explorer_api_keys"."user_id" IS NULL) <> ("data_explorer_api_keys"."organization_id" IS NULL));