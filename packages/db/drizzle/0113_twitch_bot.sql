CREATE TABLE "twitch_bot_channels" (
	"broadcaster_id" text PRIMARY KEY NOT NULL,
	"broadcaster_login" text NOT NULL,
	"user_id" text NOT NULL,
	"game" text,
	"team_id" bigint,
	"prefix" text DEFAULT '!' NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"timezone" text DEFAULT 'Europe/Paris' NOT NULL,
	"cooldown_seconds" integer DEFAULT 5 NOT NULL,
	"commands" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"subscription_id" text,
	"disabled_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "twitch_bot_custom_commands" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"broadcaster_id" text NOT NULL,
	"name" text NOT NULL,
	"response" text NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "twitch_bot_channels" ADD CONSTRAINT "twitch_bot_channels_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "twitch_bot_custom_commands" ADD CONSTRAINT "twitch_bot_custom_commands_broadcaster_id_twitch_bot_channels_broadcaster_id_fk" FOREIGN KEY ("broadcaster_id") REFERENCES "public"."twitch_bot_channels"("broadcaster_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "twitch_bot_custom_commands_broadcaster_idx" ON "twitch_bot_custom_commands" USING btree ("broadcaster_id");--> statement-breakpoint
CREATE UNIQUE INDEX "twitch_bot_custom_commands_name_unique" ON "twitch_bot_custom_commands" USING btree ("broadcaster_id","name");