import { beforeEach, describe, expect, it, vi } from "vitest";

const checkRateLimit = vi.fn();
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: (...args: unknown[]) => checkRateLimit(...args) }));

import { checkLoginThrottle, checkPasswordResetThrottle, checkRegisterThrottle, checkTwoFactorThrottle, checkVerificationEmailThrottle } from "./auth-throttle";

beforeEach(() => {
  checkRateLimit.mockReset();
  checkRateLimit.mockResolvedValue(true);
});

describe("auth throttles", () => {
  it("login counts the lower cased email and the ip", async () => {
    await expect(checkLoginThrottle("A@B.com", "1.2.3.4")).resolves.toBe(true);
    expect(checkRateLimit).toHaveBeenCalledWith("login:email:a@b.com", 300_000, 10);
    expect(checkRateLimit).toHaveBeenCalledWith("login:ip:1.2.3.4", 300_000, 30);
  });

  it("login is refused when either key is over its limit", async () => {
    checkRateLimit.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(checkLoginThrottle("a@b.com", "1.2.3.4")).resolves.toBe(false);
  });

  it("two factor is keyed by user", async () => {
    await checkTwoFactorThrottle("u1");
    expect(checkRateLimit).toHaveBeenCalledWith("2fa:u1", 300_000, 8);
  });

  it("register is keyed by ip", async () => {
    await checkRegisterThrottle("1.2.3.4");
    expect(checkRateLimit).toHaveBeenCalledWith("register:ip:1.2.3.4", 3_600_000, 10);
  });

  it("password reset counts email and ip, refused if either fails", async () => {
    checkRateLimit.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(checkPasswordResetThrottle("A@B.com", "1.2.3.4")).resolves.toBe(false);
    expect(checkRateLimit).toHaveBeenCalledWith("pwreset:email:a@b.com", 3_600_000, 5);
    expect(checkRateLimit).toHaveBeenCalledWith("pwreset:ip:1.2.3.4", 3_600_000, 20);
  });

  it("verification email is keyed by user", async () => {
    await expect(checkVerificationEmailThrottle("u1")).resolves.toBe(true);
    expect(checkRateLimit).toHaveBeenCalledWith("verify-email:user:u1", 3_600_000, 3);
  });
});
