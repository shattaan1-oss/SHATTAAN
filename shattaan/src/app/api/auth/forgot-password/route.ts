import { prisma } from '@/lib/prisma';
import { enforceAuthRateLimit } from '@/lib/auth/rateLimit';
import {
  invalidatePasswordResetToken,
  issuePasswordResetToken,
} from '@/lib/auth/passwordReset';
import { createPasswordResetRequestHandler } from '@/lib/auth/passwordResetHandlers';
import { sendPasswordResetEmail } from '@/lib/email/verificationEmail';

export const runtime = 'nodejs';

export const POST = createPasswordResetRequestHandler({
  rateLimit: (request, email) => enforceAuthRateLimit(request, 'password-reset-request', email, {
    max: 5,
    windowMs: 15 * 60 * 1000,
    blockMs: 15 * 60 * 1000,
  }),
  findUser: (email) => prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true },
  }),
  issueToken: issuePasswordResetToken,
  sendEmail: sendPasswordResetEmail,
  invalidateToken: invalidatePasswordResetToken,
  logFailure: (requestId, code) => console.error('Password reset request failed.', { requestId, code }),
});
