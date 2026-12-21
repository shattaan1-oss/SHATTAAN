import { NextResponse } from 'next/server';
import { auth } from '@/../auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (session.user.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  try {
    const claims = await prisma.customerClaim.findMany({
      where: { status: 'PENDING_REVIEW', emailVerifiedAt: { not: null }, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        status: true,
        emailVerifiedAt: true,
        expiresAt: true,
        createdAt: true,
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            totalOrders: true,
            status: true,
            user: { select: { id: true } },
          },
        },
      },
    });
    return NextResponse.json(claims);
  } catch {
    console.error('Failed to load customer claims.');
    return NextResponse.json({ error: 'Failed to load customer claims.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (session.user.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (typeof body !== 'object' || body === null || !('claimId' in body) || typeof body.claimId !== 'string' ||
      !('decision' in body) || (body.decision !== 'approve' && body.decision !== 'reject')) {
    return NextResponse.json({ error: 'A valid claim and decision are required.' }, { status: 400 });
  }
  const claimId = body.claimId;
  const decision = body.decision;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const claim = await tx.customerClaim.findUnique({
        where: { id: claimId },
        include: { customer: { include: { user: true } } },
      });
      if (!claim || claim.status !== 'PENDING_REVIEW' || !claim.emailVerifiedAt || claim.expiresAt <= new Date()) {
        throw new Error('CLAIM_NOT_REVIEWABLE');
      }

      if (decision === 'reject') {
        await tx.customerClaim.update({
          where: { id: claim.id },
          data: { status: 'REJECTED', passwordHash: null, activeCustomerId: null, reviewedAt: new Date(), reviewedByUserId: session.user.id },
        });
        return { status: 'REJECTED' as const };
      }

      if (claim.customer.user || !claim.passwordHash ||
          claim.customer.email.trim().toLowerCase() !== claim.email.trim().toLowerCase() ||
          !claim.customer.emailVerifiedAt) {
        throw new Error('CLAIM_NOT_REVIEWABLE');
      }

      const existingUser = await tx.user.findUnique({ where: { email: claim.email }, select: { id: true } });
      if (existingUser) throw new Error('CLAIM_NOT_REVIEWABLE');

      await tx.user.create({
        data: {
          name: claim.customer.name,
          email: claim.email,
          passwordHash: claim.passwordHash,
          role: 'CUSTOMER',
          customerId: claim.customerId,
          emailVerifiedAt: claim.emailVerifiedAt,
        },
      });
      await tx.customerClaim.update({
        where: { id: claim.id },
        data: { status: 'APPROVED', passwordHash: null, activeCustomerId: null, reviewedAt: new Date(), reviewedByUserId: session.user.id },
      });
      return { status: 'APPROVED' as const };
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'CLAIM_NOT_REVIEWABLE') {
      return NextResponse.json({ error: 'This claim cannot be reviewed in its current state.' }, { status: 409 });
    }
    console.error('Customer claim review failed.');
    return NextResponse.json({ error: 'Customer claim review failed.' }, { status: 500 });
  }
}
