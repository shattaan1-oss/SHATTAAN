import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { sendVerificationEmail } from '@/lib/email/verificationEmail';
import type { EmailVerificationPurpose } from '@/generated/prisma/enums';

export const VERIFICATION_TTL_MS = 30 * 60 * 1000;

export function hashVerificationToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function issueVerificationChallenge(input: {
  email: string;
  purpose: EmailVerificationPurpose;
  targetId: string;
  emailKind: 'registration' | 'customer-claim' | 'email-change' | 'account-reverify';
}) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashVerificationToken(token);
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

  const challenge = await prisma.emailVerificationChallenge.create({
    data: {
      email: input.email,
      tokenHash,
      purpose: input.purpose,
      targetId: input.targetId,
      expiresAt,
    },
  });

  try {
    await sendVerificationEmail(input.email, token, input.emailKind);
  } catch (error) {
    await prisma.emailVerificationChallenge.deleteMany({ where: { id: challenge.id } });
    throw error;
  }

  await prisma.emailVerificationChallenge.deleteMany({
    where: {
      purpose: input.purpose,
      targetId: input.targetId,
      id: { not: challenge.id },
    },
  });
}
