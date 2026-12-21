import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { enforceAuthRateLimit } from '@/lib/auth/rateLimit';
import { issueVerificationChallenge } from '@/lib/auth/verification';
import { safeVerificationEmailErrorCode } from '@/lib/email/verificationEmail';

export async function POST(request: Request) {
  const requestId = randomUUID();
  let email = '';
  try {
    const body: unknown = await request.json();
    if (typeof body === 'object' && body !== null && 'email' in body && typeof body.email === 'string') {
      email = body.email.trim().toLowerCase();
    }
  } catch {
    // Keep malformed and unknown-address responses indistinguishable.
  }

  const responseBody = {
    message: 'If this address is eligible, follow the instructions if they arrive. Inbox delivery cannot be confirmed here. Check spam or try requesting another link later.',
    requestId,
  };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(responseBody, { status: 202 });
  }

  try {
    if (!await enforceAuthRateLimit(request, 'verification-resend', email, {
      max: 3,
      windowMs: 60 * 60 * 1000,
      blockMs: 60 * 60 * 1000,
    })) {
      return NextResponse.json({ error: 'Please wait before requesting another email.' }, { status: 429 });
    }

    const pending = await prisma.pendingRegistration.findUnique({ where: { email } });
    if (pending && pending.expiresAt > new Date()) {
      await issueVerificationChallenge({ email, purpose: 'REGISTRATION', targetId: pending.id, emailKind: 'registration' });
    } else {
      const claim = await prisma.customerClaim.findFirst({
        where: { status: 'EMAIL_PENDING', expiresAt: { gt: new Date() }, customer: { email } },
      });
      if (claim) {
        await issueVerificationChallenge({ email, purpose: 'CUSTOMER_CLAIM', targetId: claim.id, emailKind: 'customer-claim' });
      } else {
        const pendingChange = await prisma.pendingEmailChange.findUnique({ where: { email } });
        if (pendingChange && pendingChange.expiresAt > new Date()) {
          await issueVerificationChallenge({ email, purpose: 'EMAIL_CHANGE', targetId: pendingChange.id, emailKind: 'email-change' });
          return NextResponse.json(responseBody, { status: 202 });
        }
        const user = await prisma.user.findUnique({ where: { email } });
        if (user?.role === 'CUSTOMER' && !user.emailVerifiedAt) {
          await issueVerificationChallenge({ email, purpose: 'ACCOUNT_REVERIFY', targetId: user.id, emailKind: 'account-reverify' });
        }
      }
    }
  } catch (error) {
    console.error('Verification email request could not be completed.', {
      requestId,
      code: safeVerificationEmailErrorCode(error),
    });
  }

  return NextResponse.json(responseBody, { status: 202 });
}
