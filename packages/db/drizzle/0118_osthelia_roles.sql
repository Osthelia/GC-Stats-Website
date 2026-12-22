ALTER TABLE "roles" ADD COLUMN "group_slug" text;--> statement-breakpoint
UPDATE "roles" r SET "group_slug" = s.slug || CASE WHEN s.rank > 1 THEN '-' || r.id ELSE '' END
FROM (
	SELECT id, slug, row_number() OVER (PARTITION BY slug ORDER BY id) AS rank
	FROM (
		SELECT id, trim(BOTH '-' FROM left(regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'), 40)) AS slug
		FROM "roles" WHERE scope_type = 'global'
	) named
) s
WHERE r.id = s.id;--> statement-breakpoint
-- A role limited to a game that the user doesn't also hold for every game becomes a role of its own, "Name (game)".
INSERT INTO "roles" ("name", "scope_type", "is_super_admin", "group_slug")
SELECT DISTINCT r.name || ' (' || u.game || ')', 'global', false, r.group_slug || '-' || u.game
FROM "user_roles" u JOIN "roles" r ON r.id = u.role_id
WHERE u.game IS NOT NULL AND r.scope_type = 'global'
	AND NOT EXISTS (SELECT 1 FROM "user_roles" e WHERE e.user_id = u.user_id AND e.role_id = u.role_id AND e.game IS NULL);--> statement-breakpoint
-- One permission per game in place of each permission over per-game content.
CREATE TEMPORARY TABLE "game_permission" ON COMMIT DROP AS
SELECT p.id AS old_id, p.name AS old_name, p.name || '.' || g.game AS name, g.game
FROM "permissions" p CROSS JOIN (VALUES ('valorant'), ('lol')) AS g(game)
WHERE p.name = 'admin.access' OR split_part(p.name, '.', 1) IN ('teams', 'players', 'point-types', 'change-requests', 'tournaments', 'resources');--> statement-breakpoint
INSERT INTO "permissions" ("name") SELECT name FROM "game_permission" ON CONFLICT ("name") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT rp.role_id, p.id FROM "role_permissions" rp
JOIN "game_permission" m ON m.old_id = rp.permission_id
JOIN "permissions" p ON p.name = m.name
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- The new single game roles only hold their game's permissions. A super admin limited to a game gets all of them.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT DISTINCT split.id, p.id
FROM "user_roles" u
JOIN "roles" r ON r.id = u.role_id
JOIN "roles" split ON split.group_slug = r.group_slug || '-' || u.game
JOIN "game_permission" m ON m.game = u.game
	AND (r.is_super_admin OR EXISTS (SELECT 1 FROM "role_permissions" rp WHERE rp.role_id = r.id AND rp.permission_id = m.old_id))
JOIN "permissions" p ON p.name = m.name
WHERE u.game IS NOT NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "user_roles" ("user_id", "role_id")
SELECT DISTINCT u.user_id, split.id
FROM "user_roles" u
JOIN "roles" r ON r.id = u.role_id
JOIN "roles" split ON split.group_slug = r.group_slug || '-' || u.game
WHERE u.game IS NOT NULL
	AND NOT EXISTS (SELECT 1 FROM "user_roles" e WHERE e.user_id = u.user_id AND e.role_id = u.role_id AND e.game IS NULL);--> statement-breakpoint
DELETE FROM "user_roles" WHERE "game" IS NOT NULL;--> statement-breakpoint
DELETE FROM "permissions" WHERE id IN (SELECT old_id FROM "game_permission");--> statement-breakpoint
ALTER TABLE "user_roles" DROP CONSTRAINT "user_roles_user_role_scope_unique";--> statement-breakpoint
ALTER TABLE "user_roles" DROP COLUMN "game";--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_group_slug_unique" UNIQUE("group_slug");--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_role_scope_unique" UNIQUE NULLS NOT DISTINCT("user_id","role_id","scope_id");
