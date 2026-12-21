import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { enforceAuthRateLimit } from '@/lib/auth/rateLimit';
import { issueVerificationChallenge } from '@/lib/auth/verification';
import { safeVerificationEmailErrorCode } from '@/lib/email/verificationEmail';

type RegistrationInput = {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  password?: unknown;
};

const GENERIC_MESSAGE = 'If this address is eligible, follow the instructions if they arrive. Inbox delivery cannot be confirmed here. Check spam, use resend, or try again later.';

export async function POST(request: Request) {
  const requestId = randomUUID();
  let body: RegistrationInput;
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    body = parsed as RegistrationInput;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  try {
    if (!await enforceAuthRateLimit(request, 'register', email, {
      max: 5,
      windowMs: 15 * 60 * 1000,
      blockMs: 15 * 60 * 1000,
    })) {
      return NextResponse.json({ error: 'Please wait before trying again.' }, { status: 429 });
    }
  } catch {
    return NextResponse.json({ error: 'Registration is temporarily unavailable.' }, { status: 503 });
  }

  if (name.length < 2 || name.length > 100) {
    return NextResponse.json({ error: 'Name must be between 2 and 100 characters.' }, { status: 400 });
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }
  if (phone.length < 3 || phone.length > 40) {
    return NextResponse.json({ error: 'Enter a valid phone number.' }, { status: 400 });
  }
  if (password.length < 12 || password.length > 128 || new TextEncoder().encode(password).length > 72) {
    return NextResponse.json({ error: 'Use a password between 12 and 72 bytes.' }, { status: 400 });
  }

  try {
    const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existingUser) return NextResponse.json({ message: GENERIC_MESSAGE, requestId }, { status: 202 });

    const existingCustomer = await prisma.customer.findUnique({
      where: { email },
      include: { user: { select: { id: true } } },
    });

    if (existingCustomer) {
      if (existingCustomer.user) return NextResponse.json({ message: GENERIC_MESSAGE, requestId }, { status: 202 });

      await prisma.customerClaim.updateMany({
        where: {
          customerId: existingCustomer.id,
          activeCustomerId: existingCustomer.id,
          status: { in: ['EMAIL_PENDING', 'PENDING_REVIEW'] },
          expiresAt: { lte: new Date() },
        },
        data: { status: 'EXPIRED', passwordHash: null, activeCustomerId: null },
      });

      let claim = await prisma.customerClaim.findFirst({
        where: {
          customerId: existingCustomer.id,
          status: { in: ['EMAIL_PENDING', 'PENDING_REVIEW'] },
          expiresAt: { gt: new Date() },
        },
      });

      if (!claim) {
        claim = await prisma.customerClaim.create({
          data: {
            customerId: existingCustomer.id,
            activeCustomerId: existingCustomer.id,
            email,
            name,
            phone,
            passwordHash: await hash(password, 12),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });
      }

      if (claim.status === 'EMAIL_PENDING') {
        try {
          await issueVerificationChallenge({ email, purpose: 'CUSTOMER_CLAIM', targetId: claim.id, emailKind: 'customer-claim' });
        } catch (error) {
          console.error('Account verification email request failed.', {
            requestId,
            code: safeVerificationEmailErrorCode(error),
          });
        }
      }
      return NextResponse.json({ message: GENERIC_MESSAGE, requestId }, { status: 202 });
    }

    let pending = await prisma.pendingRegistration.findUnique({ where: { email } });
    const now = new Date();
    if (pending && pending.expiresAt <= now) {
      await prisma.emailVerificationChallenge.deleteMany({ where: { purpose: 'REGISTRATION', targetId: pending.id } });
      await prisma.pendingRegistration.delete({ where: { id: pending.id } });
      pending = null;
    }

    if (!pending) {
      pending = await prisma.pendingRegistration.create({
        data: {
          name,
          email,
          phone,
          passwordHash: await hash(password, 12),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
    }

    try {
      await issueVerificationChallenge({ email, purpose: 'REGISTRATION', targetId: pending.id, emailKind: 'registration' });
    } catch (error) {
      console.error('Account verification email request failed.', {
        requestId,
        code: safeVerificationEmailErrorCode(error),
      });
    }
    return NextResponse.json({ message: GENERIC_MESSAGE, requestId }, { status: 202 });
  } catch {
    console.error('Customer registration request failed.', { requestId, code: 'REGISTRATION_REQUEST_FAILED' });
    return NextResponse.json({
      error: 'Registration is temporarily unavailable. Please try again later.',
      requestId,
    }, { status: 503 });
  }
}
