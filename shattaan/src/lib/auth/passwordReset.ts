import { createHash, randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/generated/prisma/client';

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

export function createPasswordResetToken() {
  return randomBytes(32).toString('base64url');
}

export function hashPasswordResetToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function isValidPasswordResetToken(token: unknown): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function isValidNewPassword(password: unknown): password is string {
  return typeof password === 'string' &&
    password.length >= 12 &&
    password.length <= 128 &&
    new TextEncoder().encode(password).length <= 72;
}

export async function issuePasswordResetToken(userId: string) {
  const token = createPasswordResetToken();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
  const tokenHash = hashPasswordResetToken(token);
  const record = await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.deleteMany({ where: { userId } });
    return tx.passwordResetToken.create({
      data: { userId, tokenHash, expiresAt },
      select: { id: true },
    });
  });

  return { id: record.id, token };
}

export async function invalidatePasswordResetToken(id: string) {
  await prisma.passwordResetToken.deleteMany({ where: { id } });
}

export async function consumePasswordResetToken(
  tx: Prisma.TransactionClient,
  tokenHash: string,
  passwordHash: string,
  now: Date,
) {
  const token = await tx.passwordResetToken.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, expiresAt: true, usedAt: true },
  });
  if (!token || token.usedAt || token.expiresAt <= now) return false;

  const claimed = await tx.passwordResetToken.updateMany({
    where: { id: token.id, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (claimed.count !== 1) return false;

  await tx.passwordResetToken.updateMany({
    where: { userId: token.userId, usedAt: null },
    data: { usedAt: now },
  });
  await tx.user.update({
    where: { id: token.userId },
    data: {
      passwordHash,
      sessionVersion: { increment: 1 },
    },
  });
  return true;
}

export async function completePasswordReset(token: string, newPassword: string) {
  if (!isValidPasswordResetToken(token) || !isValidNewPassword(newPassword)) return false;
  const tokenHash = hashPasswordResetToken(token);
  const passwordHash = await hash(newPassword, 12);
  const now = new Date();

  return prisma.$transaction((tx) => consumePasswordResetToken(tx, tokenHash, passwordHash, now));
}
