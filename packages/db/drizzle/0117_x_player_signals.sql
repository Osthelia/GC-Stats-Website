CREATE TABLE "x_player_signals" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tweet_id" text NOT NULL,
	"person_id" bigint NOT NULL,
	"x_handle" text NOT NULL,
	"tweet_url" text NOT NULL,
	"text" text NOT NULL,
	"text_en" text,
	"media" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tweeted_at" timestamp with time zone NOT NULL,
	"stage" text NOT NULL,
	"exclusion_rule_id" text,
	"verdict" text,
	"topic" text,
	"players" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"llm_reason" text,
	"llm_model" text,
	"llm_input_tokens" integer,
	"llm_output_tokens" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "x_player_signals_tweet_id_unique" UNIQUE("tweet_id")
);
--> statement-breakpoint
ALTER TABLE "x_player_signals" ADD CONSTRAINT "x_player_signals_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "x_player_signals_person_id_idx" ON "x_player_signals" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "x_player_signals_verdict_status_idx" ON "x_player_signals" USING btree ("verdict","status");--> statement-breakpoint
CREATE INDEX "x_player_signals_topic_idx" ON "x_player_signals" USING btree ("topic");--> statement-breakpoint
CREATE INDEX "x_player_signals_tweeted_at_idx" ON "x_player_signals" USING btree ("tweeted_at");