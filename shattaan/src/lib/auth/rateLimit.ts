import { createHmac } from 'node:crypto';
import { prisma } from '@/lib/prisma';

type RateLimitPolicy = {
  max: number;
  windowMs: number;
  blockMs: number;
};

function digest(value: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error('Authentication rate limiting is not configured.');
  return createHmac('sha256', secret).update(value).digest('hex');
}

function getRequestIp(request: Request) {
  // Only trust these headers when the deployment ingress overwrites them.
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || 'unknown';
}

async function consumeBucket(keyHash: string, policy: RateLimitPolicy) {
  const now = new Date();
  const resetBefore = new Date(now.getTime() - policy.windowMs);
  const blockedUntil = new Date(now.getTime() + policy.blockMs);
  const rows = await prisma.$queryRaw<Array<{ blockedUntil: Date | null }>>`
    INSERT INTO "AuthRateLimit" AS existing
      ("keyHash", "count", "windowStartedAt", "blockedUntil", "updatedAt")
    VALUES (${keyHash}, 1, ${now}, NULL, ${now})
    ON CONFLICT ("keyHash") DO UPDATE SET
      "count" = CASE
        WHEN existing."windowStartedAt" <= ${resetBefore} THEN 1
        ELSE existing."count" + 1
      END,
      "windowStartedAt" = CASE
        WHEN existing."windowStartedAt" <= ${resetBefore} THEN ${now}
        ELSE existing."windowStartedAt"
      END,
      "blockedUntil" = CASE
        WHEN existing."blockedUntil" > ${now} THEN existing."blockedUntil"
        WHEN existing."windowStartedAt" <= ${resetBefore} THEN NULL
        WHEN existing."count" + 1 >= ${policy.max} THEN ${blockedUntil}
        ELSE NULL
      END,
      "updatedAt" = ${now}
    RETURNING "blockedUntil"
  `;

  return !rows[0]?.blockedUntil || rows[0].blockedUntil <= now;
}

export async function enforceAuthRateLimit(
  request: Request,
  action: string,
  identifier: string,
  policy: RateLimitPolicy,
) {
  const normalized = identifier.trim().toLowerCase() || 'missing';
  const ip = getRequestIp(request);
  const keys = [digest(`${action}:identity:${normalized}`), digest(`${action}:ip:${ip}`)];

  let allowed = true;
  for (const key of keys) {
    const bucketAllowed = await consumeBucket(key, policy);
    allowed = allowed && bucketAllowed;
  }
  return allowed;
}
