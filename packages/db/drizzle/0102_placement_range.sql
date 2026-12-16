ALTER TABLE "lol_stage_qualifications" ADD COLUMN "placement_to" integer;--> statement-breakpoint
ALTER TABLE "val_stage_qualifications" ADD COLUMN "placement_to" integer;--> statement-breakpoint
-- A label that is only a range ("5-6th place") gives the two ends, widened to the stored placement when they disagree.
UPDATE "lol_stage_qualifications" AS q SET "placement" = LEAST(q."placement", r.m[1]::int), "placement_to" = GREATEST(q."placement", r.m[2]::int)
FROM (SELECT "id", regexp_match("placement_label", '^\s*([0-9]{1,4})(?:st|nd|rd|th)?\s*-\s*([0-9]{1,4})(?:st|nd|rd|th)?(?:\s+place)?\s*$', 'i') AS m FROM "lol_stage_qualifications") AS r
WHERE q."id" = r."id" AND r.m IS NOT NULL AND r.m[1]::int <= r.m[2]::int AND q."placement" IS NOT NULL;--> statement-breakpoint
UPDATE "lol_stage_qualifications" SET "placement_to" = "placement" WHERE "placement" IS NOT NULL AND "placement_to" IS NULL;--> statement-breakpoint
-- A label that is only a range ("5-6th place") gives the two ends, widened to the stored placement when they disagree.
UPDATE "val_stage_qualifications" AS q SET "placement" = LEAST(q."placement", r.m[1]::int), "placement_to" = GREATEST(q."placement", r.m[2]::int)
FROM (SELECT "id", regexp_match("placement_label", '^\s*([0-9]{1,4})(?:st|nd|rd|th)?\s*-\s*([0-9]{1,4})(?:st|nd|rd|th)?(?:\s+place)?\s*$', 'i') AS m FROM "val_stage_qualifications") AS r
WHERE q."id" = r."id" AND r.m IS NOT NULL AND r.m[1]::int <= r.m[2]::int AND q."placement" IS NOT NULL;--> statement-breakpoint
UPDATE "val_stage_qualifications" SET "placement_to" = "placement" WHERE "placement" IS NOT NULL AND "placement_to" IS NULL;
