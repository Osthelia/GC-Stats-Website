ALTER TABLE "twitch_bot_channels" ADD COLUMN "mode" text DEFAULT 'team' NOT NULL;--> statement-breakpoint
ALTER TABLE "twitch_bot_channels" ADD COLUMN "person_id" bigint;--> statement-breakpoint
ALTER TABLE "twitch_bot_channels" ADD COLUMN "name_source" text DEFAULT 'twitch' NOT NULL;--> statement-breakpoint
ALTER TABLE "twitch_bot_channels" ADD COLUMN "broadcaster_name" text;--> statement-breakpoint
ALTER TABLE "twitch_bot_channels" ADD COLUMN "shared_chat_source_only" boolean DEFAULT true NOT NULL;