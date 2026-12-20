ALTER TABLE "users" ALTER COLUMN "pronouns" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "pronouns" SET DATA TYPE text USING CASE "pronouns" WHEN 0 THEN 'she/her' WHEN 1 THEN 'he/him' WHEN 2 THEN 'they/them' END;
