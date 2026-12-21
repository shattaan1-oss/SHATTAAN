import { NextResponse } from 'next/server';
import { auth } from '@/../auth';
import { prisma } from '@/lib/prisma';
import { getValidatedPublicAppUrl } from '@/lib/email/verificationEmail';
import { releaseInventoryReservation } from '@/lib/checkout/inventory';
import { getTestStripe } from '@/lib/stripe/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.customerId || session.user.role !== 'CUSTOMER' || !session.user.emailVerifiedAt) {
      return NextResponse.json({ error: 'Verified customer account required.' }, { status: 403 });
    }
    if (request.headers.get('origin') !== getValidatedPublicAppUrl().origin) {
      return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 });
    }

    const input = await request.json().catch(() => null);
    const orderNumber = input && typeof input === 'object' ? (input as Record<string, unknown>).orderNumber : null;
    if (typeof orderNumber !== 'string' || orderNumber.length > 80) {
      return NextResponse.json({ error: 'Invalid checkout reference.' }, { status: 400 });
    }

    const order = await prisma.order.findFirst({
      where: { orderNumber, customerId: session.user.customerId },
      select: { id: true, paymentStatus: true, inventoryReservationStatus: true, stripeCheckoutSessionId: true },
    });
    if (!order) return NextResponse.json({ error: 'Checkout was not found.' }, { status: 404 });
    if (order.paymentStatus !== 'pending' || order.inventoryReservationStatus !== 'ACTIVE') {
      return NextResponse.json({ released: order.inventoryReservationStatus === 'RELEASED', status: order.paymentStatus });
    }

    if (order.stripeCheckoutSessionId) {
      const stripe = getTestStripe();
      let checkout = await stripe.checkout.sessions.retrieve(order.stripeCheckoutSessionId);
      if (checkout.status === 'open') {
        checkout = await stripe.checkout.sessions.expire(order.stripeCheckoutSessionId);
      }
      if (checkout.status !== 'expired' || checkout.payment_status === 'paid') {
        return NextResponse.json({ released: false, status: 'pending' });
      }
    }

    const released = await prisma.$transaction((tx) => releaseInventoryReservation(tx, order.id));
    if (released) return NextResponse.json({ released: true });
    const latest = await prisma.order.findUnique({
      where: { id: order.id },
      select: { paymentStatus: true, inventoryReservationStatus: true },
    });
    return NextResponse.json({
      released: latest?.inventoryReservationStatus === 'RELEASED',
      status: latest?.paymentStatus ?? 'pending',
    });
  } catch {
    return NextResponse.json({ error: 'Checkout cancellation could not be confirmed.' }, { status: 503 });
  }
}
