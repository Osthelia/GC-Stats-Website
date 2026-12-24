-- The full access role ("Super Admin", or "President") is now named "Admin". Its group_slug is kept: it names the Osthelia ID group whose members hold it.
UPDATE "roles" SET "name" = 'Admin'
WHERE "scope_type" = 'global' AND "is_super_admin" AND "name" IN ('Super Admin', 'President')
	AND NOT EXISTS (SELECT 1 FROM "roles" WHERE "scope_type" = 'global' AND "name" = 'Admin');
