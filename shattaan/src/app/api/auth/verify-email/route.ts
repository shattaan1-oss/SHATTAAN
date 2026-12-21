import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { completeEmailVerification } from '@/lib/auth/completeVerification';
import { enforceAuthRateLimit } from '@/lib/auth/rateLimit';

export async function POST(request: Request) {
  const requestId = randomUUID();
  let token = '';
  try {
    const body: unknown = await request.json();
    if (typeof body === 'object' && body !== null && 'token' in body && typeof body.token === 'string') {
      token = body.token;
    }
  } catch {
    return NextResponse.json({ error: 'This verification link is invalid or expired.' }, { status: 400 });
  }

  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    return NextResponse.json({ error: 'This verification link is invalid or expired.' }, { status: 400 });
  }

  try {
    if (!await enforceAuthRateLimit(request, 'verification-consume', token, {
      max: 20,
      windowMs: 60 * 60 * 1000,
      blockMs: 60 * 60 * 1000,
    })) {
      return NextResponse.json({ error: 'Please wait before trying again.' }, { status: 429 });
    }
    const result = await completeEmailVerification(token);
    if (!result) {
      return NextResponse.json({ error: 'This verification link is invalid or expired.' }, { status: 400 });
    }
    return NextResponse.json({ success: true, result });
  } catch {
    console.error('Email verification could not be completed.', {
      requestId,
      code: 'EMAIL_VERIFICATION_FAILED',
    });
    return NextResponse.json({
      error: 'Verification is temporarily unavailable. Please try again later.',
      requestId,
    }, { status: 503 });
  }
}
