-- Organization, roster watch, team request and coverage permissions become one permission per game.
CREATE TEMPORARY TABLE "staff_game_permission" ON COMMIT DROP AS
SELECT p.id AS old_id, p.name || '.' || g.game AS name, g.game
FROM "permissions" p CROSS JOIN (VALUES ('valorant'), ('lol')) AS g(game)
WHERE p.name IN (
	'organizations.view', 'organizations.edit', 'organizations.manage-access', 'organizations.delete', 'organizations.access-dashboard',
	'roster-watch.view', 'roster-watch.manage', 'team-requests.view', 'team-requests.manage', 'coverage.view', 'coverage.manage'
);--> statement-breakpoint
INSERT INTO "permissions" ("name") SELECT name FROM "staff_game_permission" ON CONFLICT ("name") DO NOTHING;--> statement-breakpoint
-- A role gets them for the games it administers. One without admin access of its own (used alongside another role) gets both.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT rp.role_id, p.id
FROM "role_permissions" rp
JOIN "staff_game_permission" m ON m.old_id = rp.permission_id
JOIN "permissions" p ON p.name = m.name
WHERE EXISTS (
		SELECT 1 FROM "role_permissions" a JOIN "permissions" ap ON ap.id = a.permission_id
		WHERE a.role_id = rp.role_id AND ap.name = 'admin.access.' || m.game
	)
	OR NOT EXISTS (
		SELECT 1 FROM "role_permissions" a JOIN "permissions" ap ON ap.id = a.permission_id
		WHERE a.role_id = rp.role_id AND ap.name LIKE 'admin.access.%'
	)
ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "role_permissions" WHERE "permission_id" IN (SELECT old_id FROM "staff_game_permission");--> statement-breakpoint
DELETE FROM "permissions" WHERE id IN (SELECT old_id FROM "staff_game_permission");
