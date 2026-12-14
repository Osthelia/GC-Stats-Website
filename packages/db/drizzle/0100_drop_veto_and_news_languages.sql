ALTER TABLE "lol_news" DROP CONSTRAINT IF EXISTS "lol_news_lang_news_languages_code_fk";--> statement-breakpoint
ALTER TABLE "val_news" DROP CONSTRAINT IF EXISTS "val_news_lang_news_languages_code_fk";--> statement-breakpoint
DROP TABLE IF EXISTS "news_languages";--> statement-breakpoint
DROP TABLE IF EXISTS "val_match_veto_sessions";--> statement-breakpoint
DROP TABLE IF EXISTS "val_tournament_veto_settings";--> statement-breakpoint
ALTER TABLE "lol_entrants" DROP CONSTRAINT IF EXISTS "lol_entrants_veto_token_unique";--> statement-breakpoint
ALTER TABLE "val_entrants" DROP CONSTRAINT IF EXISTS "val_entrants_veto_token_unique";--> statement-breakpoint
ALTER TABLE "lol_entrants" DROP COLUMN IF EXISTS "veto_token";--> statement-breakpoint
ALTER TABLE "lol_tournaments" DROP COLUMN IF EXISTS "veto_enabled";--> statement-breakpoint
ALTER TABLE "val_entrants" DROP COLUMN IF EXISTS "veto_token";--> statement-breakpoint
ALTER TABLE "val_tournaments" DROP COLUMN IF EXISTS "veto_enabled";--> statement-breakpoint
-- Language codes now follow the site locales.
UPDATE "val_news" SET "lang" = CASE trim("lang") WHEN 'zh_TW' THEN 'zh-TW' WHEN 'pt_BR' THEN 'pt' WHEN 'es_MX' THEN 'es' ELSE 'zh' END WHERE trim("lang") IN ('zh_Hans', 'zh_CN', 'zh_TW', 'pt_BR', 'es_MX');--> statement-breakpoint
UPDATE "lol_news" SET "lang" = CASE trim("lang") WHEN 'zh_TW' THEN 'zh-TW' WHEN 'pt_BR' THEN 'pt' WHEN 'es_MX' THEN 'es' ELSE 'zh' END WHERE trim("lang") IN ('zh_Hans', 'zh_CN', 'zh_TW', 'pt_BR', 'es_MX');--> statement-breakpoint
UPDATE "val_stream_channels" SET "language_code" = CASE trim("language_code") WHEN 'zh_TW' THEN 'zh-TW' WHEN 'pt_BR' THEN 'pt' WHEN 'es_MX' THEN 'es' ELSE 'zh' END WHERE trim("language_code") IN ('zh_CN', 'zh_TW', 'pt_BR', 'es_MX');--> statement-breakpoint
UPDATE "lol_stream_channels" SET "language_code" = CASE trim("language_code") WHEN 'zh_TW' THEN 'zh-TW' WHEN 'pt_BR' THEN 'pt' WHEN 'es_MX' THEN 'es' ELSE 'zh' END WHERE trim("language_code") IN ('zh_CN', 'zh_TW', 'pt_BR', 'es_MX');--> statement-breakpoint
UPDATE "val_vods" SET "language_code" = CASE trim("language_code") WHEN 'zh_TW' THEN 'zh-TW' WHEN 'pt_BR' THEN 'pt' WHEN 'es_MX' THEN 'es' ELSE 'zh' END WHERE trim("language_code") IN ('zh_CN', 'zh_TW', 'pt_BR', 'es_MX');--> statement-breakpoint
UPDATE "lol_vods" SET "language_code" = CASE trim("language_code") WHEN 'zh_TW' THEN 'zh-TW' WHEN 'pt_BR' THEN 'pt' WHEN 'es_MX' THEN 'es' ELSE 'zh' END WHERE trim("language_code") IN ('zh_CN', 'zh_TW', 'pt_BR', 'es_MX');--> statement-breakpoint
-- Permissions of the removed pages.
DELETE FROM "role_permissions" WHERE "permission_id" IN (SELECT "id" FROM "permissions" WHERE "name" IN ('finance.view', 'finance.manage', 'news-languages.view', 'news-languages.manage'));--> statement-breakpoint
DELETE FROM "permissions" WHERE "name" IN ('finance.view', 'finance.manage', 'news-languages.view', 'news-languages.manage');--> statement-breakpoint
DELETE FROM "organization_role_permissions" WHERE "permission" = 'organization.veto.manage';
