import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { auth } from '@/../auth';
import { prisma } from '@/lib/prisma';
import { enforceAuthRateLimit } from '@/lib/auth/rateLimit';
import { issueVerificationChallenge } from '@/lib/auth/verification';
import { safeVerificationEmailErrorCode } from '@/lib/email/verificationEmail';

export async function POST(request: Request) {
  const requestId = randomUUID();
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (session.user.role === 'CUSTOMER' && !session.user.emailVerifiedAt) {
    return NextResponse.json({ error: 'Email verification required.' }, { status: 403 });
  }
  const customerId = session.user.customerId;
  if (!customerId) return NextResponse.json({ error: 'Customer profile unavailable.' }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const email = typeof body === 'object' && body !== null && 'email' in body && typeof body.email === 'string'
    ? body.email.trim().toLowerCase()
    : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }

  try {
    if (!await enforceAuthRateLimit(request, 'email-change', email, {
      max: 3,
      windowMs: 60 * 60 * 1000,
      blockMs: 60 * 60 * 1000,
    })) {
      return NextResponse.json({ error: 'Please wait before requesting another email.' }, { status: 429 });
    }

    const [user, customer, existingUser, existingCustomer] = await Promise.all([
      prisma.user.findUnique({ where: { customerId } }),
      prisma.customer.findUnique({ where: { id: customerId } }),
      prisma.user.findUnique({ where: { email }, select: { id: true } }),
      prisma.customer.findUnique({ where: { email }, select: { id: true } }),
    ]);
    if (!user || !customer || user.customerId !== customer.id) {
      return NextResponse.json({ error: 'Customer profile unavailable.' }, { status: 404 });
    }
    if (email === customer.email.trim().toLowerCase()) {
      return NextResponse.json({ message: 'This is already the current email address.' });
    }
    if ((existingUser && existingUser.id !== user.id) || (existingCustomer && existingCustomer.id !== customer.id)) {
      return NextResponse.json({ error: 'This email address cannot be used.' }, { status: 409 });
    }

    const pending = await prisma.pendingEmailChange.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        customerId: customer.id,
        email,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
      update: {
        customerId: customer.id,
        email,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        createdAt: new Date(),
      },
    });

    await issueVerificationChallenge({ email, purpose: 'EMAIL_CHANGE', targetId: pending.id, emailKind: 'email-change' });
    return NextResponse.json({
      message: 'Your email-change request is pending. If a verification message arrives, follow its instructions. Check spam or request another link if needed.',
      requestId,
    }, { status: 202 });
  } catch (error) {
    console.error('Email change request could not be completed.', {
      requestId,
      code: safeVerificationEmailErrorCode(error),
    });
    return NextResponse.json({
      error: 'Email change could not be completed. Please try again later or contact support.',
      requestId,
    }, { status: 503 });
  }
}
