ALTER TABLE "val_map_round_player_positions_raw" DROP CONSTRAINT IF EXISTS "val_map_round_player_positions_raw_map_id_maps_id_fk";
--> statement-breakpoint
ALTER TABLE "val_map_round_player_positions_raw" DROP CONSTRAINT IF EXISTS "val_map_round_player_positions_raw_map_id_val_maps_id_fk";
--> statement-breakpoint
ALTER TABLE "val_map_round_player_positions_raw" ADD CONSTRAINT "val_map_round_player_positions_raw_map_id_val_maps_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."val_maps"("id") ON DELETE cascade ON UPDATE no action;