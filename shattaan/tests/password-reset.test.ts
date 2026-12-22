import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '../src/generated/prisma/client';
import {
  consumePasswordResetToken,
  createPasswordResetToken,
  hashPasswordResetToken,
} from '../src/lib/auth/passwordReset';
import {
  createPasswordResetCompletionHandler,
  createPasswordResetRequestHandler,
  PASSWORD_RESET_INVALID_MESSAGE,
} from '../src/lib/auth/passwordResetHandlers';

function request(body: unknown) {
  return new Request('http://localhost/api/auth/password-reset-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function fakeTransaction(initial: { expiresAt: Date; usedAt: Date | null } | null) {
  const record = initial ? { id: 'token-row', userId: 'test-user', ...initial } : null;
  const user = { passwordHash: 'old-hash', sessionVersion: 0 };
  const tx = {
    passwordResetToken: {
      findUnique: async () => record,
      updateMany: async ({ where, data }: { where: { usedAt?: null; id?: string; userId?: string }; data: { usedAt: Date } }) => {
        if (!record || record.usedAt || (where.id && where.id !== record.id) || (where.userId && where.userId !== record.userId)) {
          return { count: 0 };
        }
        record.usedAt = data.usedAt;
        return { count: 1 };
      },
    },
    user: {
      update: async ({ data }: { data: { passwordHash: string; sessionVersion: { increment: number } } }) => {
        user.passwordHash = data.passwordHash;
        user.sessionVersion += data.sessionVersion.increment;
        return user;
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { tx, record, user };
}

test('reset tokens are random and only their SHA-256 hashes are suitable for storage', () => {
  const first = createPasswordResetToken();
  const second = createPasswordResetToken();
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first, second);
  const tokenHash = hashPasswordResetToken(first);
  assert.equal(tokenHash.length, 64);
  assert.notEqual(tokenHash, first);
  assert.equal(hashPasswordResetToken(first), tokenHash);
});

test('valid reset consumes the token, changes the password hash, and invalidates existing sessions', async () => {
  const now = new Date('2026-12-21T12:00:00.000Z');
  const { tx, record, user } = fakeTransaction({ expiresAt: new Date(now.getTime() + 60_000), usedAt: null });
  assert.equal(await consumePasswordResetToken(tx, 'hashed-token', 'new-bcrypt-hash', now), true);
  assert.equal(record?.usedAt?.getTime(), now.getTime());
  assert.equal(user.passwordHash, 'new-bcrypt-hash');
  assert.equal(user.sessionVersion, 1);
  assert.equal(await consumePasswordResetToken(tx, 'hashed-token', 'another-hash', now), false);
});

test('expired and invalid tokens cannot reset a password', async () => {
  const now = new Date('2026-12-21T12:00:00.000Z');
  const expired = fakeTransaction({ expiresAt: new Date(now.getTime() - 1), usedAt: null });
  assert.equal(await consumePasswordResetToken(expired.tx, 'hashed-token', 'new-hash', now), false);
  const invalid = fakeTransaction(null);
  assert.equal(await consumePasswordResetToken(invalid.tx, 'unknown-hash', 'new-hash', now), false);
});

test('request responses do not reveal whether the account exists', async () => {
  async function responseFor(user: { id: string; email: string } | null) {
    const handler = createPasswordResetRequestHandler({
      rateLimit: async () => true,
      findUser: async () => user,
      issueToken: async () => ({ id: 'synthetic-token-row', token: 'synthetic-token' }),
      sendEmail: async () => undefined,
      invalidateToken: async () => undefined,
      logFailure: () => undefined,
    });
    const response = await handler(request({ email: 'person@example.test' }));
    return { status: response.status, message: (await response.json()).message };
  }

  assert.deepEqual(await responseFor(null), await responseFor({ id: 'synthetic-user', email: 'person@example.test' }));
});

test('password reset requests are rate limited before account lookup', async () => {
  let lookedUp = false;
  const handler = createPasswordResetRequestHandler({
    rateLimit: async () => false,
    findUser: async () => { lookedUp = true; return null; },
    issueToken: async () => ({ id: 'unused', token: 'unused' }),
    sendEmail: async () => undefined,
    invalidateToken: async () => undefined,
    logFailure: () => undefined,
  });
  const response = await handler(request({ email: 'person@example.test' }));
  assert.equal(response.status, 429);
  assert.equal(lookedUp, false);
});

test('invalid, expired, and reused completion attempts use the same response', async () => {
  const now = new Date('2026-12-21T12:00:00.000Z');
  const cases = [
    fakeTransaction(null),
    fakeTransaction({ expiresAt: new Date(now.getTime() - 1), usedAt: null }),
    fakeTransaction({ expiresAt: new Date(now.getTime() + 60_000), usedAt: now }),
  ];
  const results = [];
  for (const { tx } of cases) {
    const token = createPasswordResetToken();
    const handler = createPasswordResetCompletionHandler({
      rateLimit: async () => true,
      completeReset: async (rawToken, password) => consumePasswordResetToken(
        tx,
        hashPasswordResetToken(rawToken),
        password,
        now,
      ),
      logFailure: () => undefined,
    });
    const response = await handler(request({
      token,
      password: 'A-long-strong-password-42',
      confirmPassword: 'A-long-strong-password-42',
    }));
    results.push({ status: response.status, error: (await response.json()).error });
  }
  assert.deepEqual(results, cases.map(() => ({ status: 400, error: PASSWORD_RESET_INVALID_MESSAGE })));
});

test('completion endpoint reports success only after the reset dependency succeeds', async () => {
  let receivedToken = '';
  let receivedPassword = '';
  const handler = createPasswordResetCompletionHandler({
    rateLimit: async () => true,
    completeReset: async (token, password) => {
      receivedToken = token;
      receivedPassword = password;
      return true;
    },
    logFailure: () => undefined,
  });
  const token = createPasswordResetToken();
  const response = await handler(request({
    token,
    password: 'A-long-strong-password-42',
    confirmPassword: 'A-long-strong-password-42',
  }));
  assert.equal(response.status, 200);
  assert.equal(receivedToken, token);
  assert.equal(receivedPassword, 'A-long-strong-password-42');
});

test('completion endpoint rate limits token attempts', async () => {
  let completed = false;
  const handler = createPasswordResetCompletionHandler({
    rateLimit: async () => false,
    completeReset: async () => { completed = true; return true; },
    logFailure: () => undefined,
  });
  const response = await handler(request({
    token: 'A'.repeat(43),
    password: 'A-long-strong-password-42',
    confirmPassword: 'A-long-strong-password-42',
  }));
  assert.equal(response.status, 429);
  assert.equal(completed, false);
});
