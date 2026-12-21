import { NextResponse } from 'next/server';
import { auth } from '@/../auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const customers = await prisma.customer.findMany({
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(customers.map((customer) => ({
      ...customer,
      totalSpent: Number(customer.totalSpent),
      joinedDate: customer.joinedDate.toISOString(),
    })));
  } catch {
    console.error('Failed to load admin customers.');
    return NextResponse.json({ error: 'Failed to load customers.' }, { status: 500 });
  }
}
