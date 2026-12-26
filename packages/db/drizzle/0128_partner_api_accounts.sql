CREATE TABLE "partner_api_accounts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text,
	"organization_id" bigint,
	"rate_limit" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_api_accounts_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "partner_api_accounts_organization_id_unique" UNIQUE("organization_id")
);
--> statement-breakpoint
ALTER TABLE "partner_api_accounts" ADD CONSTRAINT "partner_api_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_api_accounts" ADD CONSTRAINT "partner_api_accounts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_api_accounts" ADD CONSTRAINT "partner_api_accounts_owner_check" CHECK (num_nonnulls("user_id", "organization_id") = 1);--> statement-breakpoint
-- Every owner of an active partner key keeps its throughput: the sum of its active keys, unlimited as soon as one of
-- them is unlimited, capped at the highest limit the admin form accepts. Owners whose keys were all deactivated were revoked and get no account.
INSERT INTO "partner_api_accounts" ("user_id", "organization_id", "rate_limit")
SELECT "user_id", "organization_id",
  CASE WHEN bool_or("rate_limit" IS NULL) THEN NULL ELSE LEAST(sum("rate_limit"), 1000000) END
FROM "api_key"
WHERE "kind" = 'partner' AND "is_active"
GROUP BY "user_id", "organization_id";