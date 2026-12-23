CREATE TABLE "data_explorer_request_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"outcome" text NOT NULL,
	"tier" text NOT NULL,
	"duration_ms" integer NOT NULL,
	"query_ms" integer DEFAULT 0 NOT NULL,
	"queue_ms" integer DEFAULT 0 NOT NULL,
	"row_count" integer DEFAULT 0 NOT NULL,
	"user_id" text,
	"client_hash" char(16) NOT NULL,
	"pressure" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "data_explorer_request_log" ADD CONSTRAINT "data_explorer_request_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "data_explorer_request_log_created_at_idx" ON "data_explorer_request_log" USING btree ("created_at");