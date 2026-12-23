import assert from "node:assert/strict";
import test from "node:test";
import {
  createRateLimitKeyHash,
  getClientIp,
  getRetryAfterSeconds,
  isBucketBlocked,
  normalizeLoginEmail,
} from "../src/lib/auth/loginRateLimitPolicy";

test("normalizes email identifiers consistently", () => {
  assert.equal(normalizeLoginEmail("  CUSTOMER@Example.COM "), "customer@example.com");
});

test("stores only keyed hashes and separates namespaces", () => {
  const email = "customer@example.com";
  const emailHash = createRateLimitKeyHash("test-only-secret", "email", email);
  const ipHash = createRateLimitKeyHash("test-only-secret", "ip", email);

  assert.match(emailHash, /^[a-f0-9]{64}$/);
  assert.notEqual(emailHash, ipHash);
  assert.equal(emailHash, createRateLimitKeyHash("test-only-secret", "email", email));
  assert.equal(emailHash.includes(email), false);
});

test("uses the first valid forwarded client IP and rejects malformed values", () => {
  assert.equal(getClientIp("203.0.113.7, 10.0.0.2"), "203.0.113.7");
  assert.equal(getClientIp("2001:db8::1, 10.0.0.2"), "2001:db8::1");
  assert.equal(getClientIp("not-an-ip, 10.0.0.2"), null);
  assert.equal(getClientIp(null), null);
});

test("blocks at the configured threshold only while the window is active", () => {
  const now = new Date("2026-12-23T18:00:00.000Z");
  const expiry = new Date("2026-12-23T18:15:00.000Z");

  assert.equal(isBucketBlocked(4, expiry, now, 5), false);
  assert.equal(isBucketBlocked(5, expiry, now, 5), true);
  assert.equal(isBucketBlocked(5, now, now, 5), false);
});

test("calculates a positive retry-after duration", () => {
  const now = new Date("2026-12-23T18:00:00.000Z");
  assert.equal(
    getRetryAfterSeconds(new Date("2026-12-23T18:00:01.100Z"), now),
    2,
  );
  assert.equal(getRetryAfterSeconds(now, now), 1);
});
