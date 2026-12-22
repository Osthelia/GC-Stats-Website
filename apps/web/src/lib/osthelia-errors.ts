/**
 * GC-Stats - osthelia-errors
 *
 * The message that explains an Osthelia ID error code to the user. Every code resolves to a message in every locale: the codes the account pages can hit are listed, the rest fall back by name.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ErrorCode, OstheliaError } from "@osthelia/auth/client";

const unknown = "auth.error.unknown";

/** Message keys (from the root of the messages) by the codes that share them. */
const MESSAGES: Record<string, readonly ErrorCode[]> = {
  "auth.error.invalid-credentials": [
    "INVALID_EMAIL_OR_PASSWORD",
    "INVALID_USERNAME_OR_PASSWORD",
    "INVALID_USER",
    "USER_NOT_FOUND",
    "CREDENTIAL_ACCOUNT_NOT_FOUND",
  ],
  "accountSettings.email.error.currentInvalid": ["INVALID_PASSWORD"],
  "auth.error.too-many-attempts": ["RATE_LIMITED", "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE", "ACCOUNT_TEMPORARILY_LOCKED"],
  "auth.twoFactor.error.invalid-two-factor-code": ["INVALID_CODE", "INVALID_BACKUP_CODE", "OTP_HAS_EXPIRED"],
  "auth.resetPassword.error.invalidOrExpired": ["INVALID_TOKEN", "TOKEN_EXPIRED"],
  "auth.error.password.tooShort": ["PASSWORD_TOO_SHORT"],
  "auth.errors.passwordTooLong": ["PASSWORD_TOO_LONG"],
  "auth.error.username.invalid": ["USERNAME_TOO_SHORT", "USERNAME_TOO_LONG", "INVALID_USERNAME", "INVALID_DISPLAY_USERNAME"],
  "auth.error.username.taken": ["USERNAME_IS_ALREADY_TAKEN"],
  "auth.error.email.invalid": ["INVALID_EMAIL"],
  "accountSettings.email.error.taken": ["USER_ALREADY_EXISTS", "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"],
  "auth.errors.emailNotVerified": ["EMAIL_NOT_VERIFIED"],
  "accountSettings.email.verification.error.alreadyVerified": ["EMAIL_ALREADY_VERIFIED"],
  "auth.errors.sessionExpired": [
    "NO_SESSION",
    "SESSION_EXPIRED",
    "UNAUTHORIZED",
    "FAILED_TO_GET_SESSION",
    "INVALID_TWO_FACTOR_COOKIE",
    "SESSION_REQUIRED",
    "USER_ID_OR_SESSION_REQUIRED",
  ],
  "accountSettings.password.error.reauthRequired": ["SESSION_NOT_FRESH", "REAUTHENTICATION_REQUIRED"],
  "auth.errors.passkeyCancelled": ["AUTH_CANCELLED", "REGISTRATION_CANCELLED"],
  "auth.errors.passkeyFailed": [
    "AUTHENTICATION_FAILED",
    "FAILED_TO_VERIFY_REGISTRATION",
    "CHALLENGE_NOT_FOUND",
    "UNABLE_TO_CREATE_SESSION",
    "FAILED_TO_UPDATE_PASSKEY",
    "YOU_ARE_NOT_ALLOWED_TO_REGISTER_THIS_PASSKEY",
    "PASSKEY_NOT_FOUND",
    "RESOLVE_USER_REQUIRED",
    "RESOLVED_USER_INVALID",
  ],
  "auth.errors.passkeyExists": ["PREVIOUSLY_REGISTERED"],
  "accountSettings.connectedAccounts.error.lastAuthMethod": ["FAILED_TO_UNLINK_LAST_ACCOUNT"],
  "accountSettings.connectedAccounts.error.alreadyLinkedElsewhere": ["SOCIAL_ACCOUNT_ALREADY_LINKED", "LINKED_ACCOUNT_ALREADY_EXISTS"],
  "auth.errors.providerUnavailable": [
    "PROVIDER_NOT_FOUND",
    "PROVIDER_NOT_CONFIGURED",
    "PROVIDER_NOT_SUPPORTED",
    "ID_TOKEN_NOT_SUPPORTED",
    "FAILED_TO_GET_USER_INFO",
    "USER_EMAIL_NOT_FOUND",
    "ACCESS_TOKEN_NOT_FOUND",
    "FAILED_TO_GET_ACCESS_TOKEN",
    "FAILED_TO_REFRESH_ACCESS_TOKEN",
    "REFRESH_TOKEN_NOT_FOUND",
    "TOKEN_REFRESH_NOT_SUPPORTED",
    "OAUTH_LINK_ERROR",
    "LINKING_FAILED",
    "LINKING_NOT_ALLOWED",
    "LINKING_DIFFERENT_EMAILS_NOT_ALLOWED",
    "ORIGIN_NOT_CONFIGURED",
    "EMAIL_PASSWORD_DISABLED",
    "EMAIL_PASSWORD_SIGN_UP_DISABLED",
    "RESET_PASSWORD_DISABLED",
    "CHANGE_EMAIL_DISABLED",
    "VERIFICATION_EMAIL_NOT_ENABLED",
  ],
  "accountSettings.twoFactor.error.notEnabled": [
    "TWO_FACTOR_NOT_ENABLED",
    "TOTP_NOT_ENABLED",
    "TOTP_NOT_CONFIGURED",
    "OTP_NOT_ENABLED",
    "OTP_NOT_CONFIGURED",
    "BACKUP_CODES_NOT_ENABLED",
  ],
  "accountSettings.twoFactor.error.alreadyEnabled": ["TOTP_ALREADY_ENABLED"],
  "auth.errors.passwordAlreadySet": ["USER_ALREADY_HAS_PASSWORD", "PASSWORD_ALREADY_SET"],
  "accountSettings.profile.error.invalid": [
    "VALIDATION_ERROR",
    "MISSING_FIELD",
    "FIELD_NOT_ALLOWED",
    "BODY_MUST_BE_AN_OBJECT",
    "INVALID_ROLE",
    "ASYNC_VALIDATION_NOT_SUPPORTED",
    "CALLBACK_URL_REQUIRED",
    "EMAIL_MISMATCH",
  ],
  "auth.errors.blocked": [
    "INVALID_ORIGIN",
    "MISSING_OR_NULL_ORIGIN",
    "CROSS_SITE_NAVIGATION_LOGIN_BLOCKED",
    "UNKNOWN_HOST",
    "MISSING_CLIENT_ADDRESS",
    "INVALID_SERVICE_KEY",
    "MISSING_SCOPE",
    "INVALID_CALLBACK_URL",
    "INVALID_REDIRECT_URL",
    "INVALID_ERROR_CALLBACK_URL",
    "INVALID_NEW_USER_CALLBACK_URL",
  ],
  "auth.errors.notFound": ["NOT_FOUND", "ACCOUNT_NOT_FOUND", "GROUP_NOT_FOUND"],
  "auth.errors.notAllowed": [
    "NOT_ADMIN",
    "TWO_FACTOR_REQUIRED",
    "GROUP_MEMBER_TWO_FACTOR_REQUIRED",
    "USERNAME_IS_IMMUTABLE",
    "ORGANIZATION_OWNERSHIP_REQUIRED",
    "GROUP_ALREADY_EXISTS",
  ],
};

const byCode = new Map<string, string>(Object.entries(MESSAGES).flatMap(([key, codes]) => codes.map((code) => [code, key])));

/**
 * The key of the message for an error code. Organization and team codes are not listed one by one (organizations are
 * managed elsewhere): they fall back by name, and everything else is the generic message.
 */
export function ostheliaErrorKey(error: Pick<OstheliaError, "code" | "status"> | null | undefined): string {
  if (!error) return unknown;
  if (error.code) {
    const key = byCode.get(error.code);
    if (key) return key;
    if (/NOT_FOUND$/.test(error.code)) return "auth.errors.notFound";
    if (/^YOU_|NOT_ALLOWED|NOT_A_MEMBER|LIMIT|REACHED|ALREADY|ROLE|TEAM/.test(error.code)) return "auth.errors.notAllowed";
    return unknown;
  }
  // No code: the request never got an answer, or something in front of the server answered.
  if (error.status === 0) return "auth.errors.network";
  if (error.status === 429) return "auth.error.too-many-attempts";
  return unknown;
}

/** Every message key this module can return, to check them against the messages. */
export const OSTHELIA_ERROR_KEYS: readonly string[] = [
  ...new Set([...Object.keys(MESSAGES), unknown, "auth.errors.notFound", "auth.errors.notAllowed", "auth.errors.network"]),
];
