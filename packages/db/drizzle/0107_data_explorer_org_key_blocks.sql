CREATE TABLE "data_explorer_org_key_blocks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"key_id" bigint NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "data_explorer_org_key_blocks_unique" UNIQUE("key_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "data_explorer_org_key_blocks" ADD CONSTRAINT "data_explorer_org_key_blocks_key_id_data_explorer_api_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."data_explorer_api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_explorer_org_key_blocks" ADD CONSTRAINT "data_explorer_org_key_blocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;