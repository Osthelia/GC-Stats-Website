-- Passkeys are not carried over to Osthelia ID: mark everyone who had one so the account page shows the reset notice.
UPDATE "users" SET "preferences" = jsonb_set("preferences", '{passkeyReset}', '{"hadPasskey": true}'::jsonb, true)
WHERE "id" IN (SELECT DISTINCT "user_id" FROM "authenticators") AND NOT ("preferences" ? 'passkeyReset');
