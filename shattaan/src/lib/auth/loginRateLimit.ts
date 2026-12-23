import { prisma } from "@/lib/prisma";
import {
  createRateLimitKeyHash,
  getClientIp,
  getRetryAfterSeconds,
  isBucketBlocked,
  LOGIN_EMAIL_FAILURE_LIMIT,
  LOGIN_IP_FAILURE_LIMIT,
  LOGIN_RATE_LIMIT_WINDOW_MS,
  normalizeLoginEmail,
} from "@/lib/auth/loginRateLimitPolicy";

type RateLimitBucket = {
  keyHash: string;
  limit: number;
};

type StoredBucket = {
  attempts: number;
  expiresAt: Date;
};

function getRateLimitSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Authentication rate-limit secret unavailable");
  return secret;
}

function getBuckets(email: string, headers: Headers): RateLimitBucket[] {
  const secret = getRateLimitSecret();
  const buckets: RateLimitBucket[] = [
    {
      keyHash: createRateLimitKeyHash(
        secret,
        "email",
        normalizeLoginEmail(email),
      ),
      limit: LOGIN_EMAIL_FAILURE_LIMIT,
    },
  ];

  const ip = getClientIp(headers.get("x-forwarded-for"));
  if (ip) {
    buckets.push({
      keyHash: createRateLimitKeyHash(secret, "ip", ip),
      limit: LOGIN_IP_FAILURE_LIMIT,
    });
  }

  return buckets;
}

export async function isLoginRateLimited(
  email: string,
  headers: Headers,
): Promise<{ blocked: boolean; retryAfterSeconds?: number }> {
  try {
    const buckets = getBuckets(email, headers);
    const now = new Date();
    const storedBuckets = await Promise.all(
      buckets.map(async (bucket) => {
        const rows = await prisma.$queryRaw<StoredBucket[]>`
          SELECT "attempts", "expiresAt"
          FROM "AuthRateLimit"
          WHERE "keyHash" = ${bucket.keyHash}
          LIMIT 1
        `;
        return { bucket, stored: rows[0] };
      }),
    );

    const blocked = storedBuckets
      .filter(
        ({ bucket, stored }) =>
          stored &&
          isBucketBlocked(
            stored.attempts,
            stored.expiresAt,
            now,
            bucket.limit,
          ),
      )
      .map(({ stored }) => stored!);

    if (blocked.length === 0) return { blocked: false };

    return {
      blocked: true,
      retryAfterSeconds: Math.max(
        ...blocked.map((stored) => getRetryAfterSeconds(stored.expiresAt, now)),
      ),
    };
  } catch {
    // Fail closed if the table or required signing secret is unavailable.
    return { blocked: true, retryAfterSeconds: 60 };
  }
}

export async function recordLoginFailure(
  email: string,
  headers: Headers,
): Promise<void> {
  const buckets = getBuckets(email, headers);
  const now = new Date();
  const newExpiry = new Date(now.getTime() + LOGIN_RATE_LIMIT_WINDOW_MS);

  await Promise.all(
    buckets.map((bucket) =>
      prisma.$queryRaw<StoredBucket[]>`
        INSERT INTO "AuthRateLimit" ("keyHash", "attempts", "windowStartedAt", "expiresAt")
        VALUES (${bucket.keyHash}, 1, ${now}, ${newExpiry})
        ON CONFLICT ("keyHash") DO UPDATE SET
          "attempts" = CASE
            WHEN "AuthRateLimit"."expiresAt" <= ${now} THEN 1
            ELSE "AuthRateLimit"."attempts" + 1
          END,
          "windowStartedAt" = CASE
            WHEN "AuthRateLimit"."expiresAt" <= ${now} THEN ${now}
            ELSE "AuthRateLimit"."windowStartedAt"
          END,
          "expiresAt" = CASE
            WHEN "AuthRateLimit"."expiresAt" <= ${now} THEN ${newExpiry}
            ELSE "AuthRateLimit"."expiresAt"
          END
        RETURNING "attempts", "expiresAt"
      `,
    ),
  );

  // Expired keys are no longer enforced; remove them during failed-login
  // traffic so arbitrary identifiers cannot accumulate indefinitely.
  await prisma.$executeRaw`
    DELETE FROM "AuthRateLimit"
    WHERE "expiresAt" <= ${now}
  `;
}

export async function clearLoginFailureCount(email: string): Promise<void> {
  const emailKey = createRateLimitKeyHash(
    getRateLimitSecret(),
    "email",
    normalizeLoginEmail(email),
  );

  await prisma.$executeRaw`
    DELETE FROM "AuthRateLimit"
    WHERE "keyHash" = ${emailKey}
  `;
}
