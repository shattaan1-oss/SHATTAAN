import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_EMAIL_FAILURE_LIMIT = 5;
export const LOGIN_IP_FAILURE_LIMIT = 30;

export function normalizeLoginEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function getClientIp(forwardedFor: string | null): string | null {
  if (!forwardedFor) return null;

  // Vercel overwrites x-forwarded-for at its edge. Use only the first address,
  // which represents the client, and reject malformed values.
  const candidate = forwardedFor.split(",", 1)[0]?.trim();
  return candidate && isIP(candidate) !== 0 ? candidate.toLowerCase() : null;
}

export function createRateLimitKeyHash(
  secret: string,
  namespace: "email" | "ip",
  identifier: string,
): string {
  return createHmac("sha256", secret)
    .update(`shattaan:auth-rate-limit:v1:${namespace}:${identifier}`)
    .digest("hex");
}

export function isBucketBlocked(
  attempts: number,
  expiresAt: Date,
  now: Date,
  limit: number,
): boolean {
  return expiresAt.getTime() > now.getTime() && attempts >= limit;
}

export function getRetryAfterSeconds(expiresAt: Date, now: Date): number {
  return Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));
}
