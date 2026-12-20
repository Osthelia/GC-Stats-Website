-- A tournament entrant can be disqualified from the whole tournament: its matches stay, but it is left out of the
-- tables, team lists and pick'em, and never counts as an opponent in a Buchholz. Can run again.
ALTER TABLE "val_entrants" ADD COLUMN IF NOT EXISTS "disqualified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lol_entrants" ADD COLUMN IF NOT EXISTS "disqualified" boolean DEFAULT false NOT NULL;
