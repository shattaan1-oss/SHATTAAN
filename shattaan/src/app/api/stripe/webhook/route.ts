import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { prisma } from '@/lib/prisma';
import { getTestStripe, getTestWebhookSecret } from '@/lib/stripe/server';
import { releaseInventoryReservation } from '@/lib/checkout/inventory';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function amountInCents(amount: number) {
  return Math.round(amount * 100);
}

export async function POST(request: Request) {
  let event: Stripe.Event;
  try {
    const signature = request.headers.get('stripe-signature');
    if (!signature) return NextResponse.json({ error: 'Missing Stripe signature.' }, { status: 400 });
    const [stripe, webhookSecret] = [getTestStripe(), getTestWebhookSecret()];
    const rawBody = await request.text();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: 'Invalid test webhook.' }, { status: 400 });
  }

  if (event.livemode) {
    return NextResponse.json({ error: 'Live Stripe events are not accepted.' }, { status: 400 });
  }

  const supportedEvents = new Set([
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed',
    'checkout.session.expired',
  ]);
  if (!supportedEvents.has(event.type)) return NextResponse.json({ received: true });

  const checkout = event.data.object as Stripe.Checkout.Session;
  const orderId = checkout.metadata?.orderId;
  if (!orderId || checkout.mode !== 'payment') {
    return NextResponse.json({ error: 'Invalid checkout event.' }, { status: 400 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.stripeWebhookEvent.create({ data: { id: event.id, type: event.type } });

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (!order || order.stripeCheckoutSessionId !== checkout.id) {
        throw new Error('CHECKOUT_SESSION_MISMATCH');
      }
      if (checkout.currency !== 'usd' || checkout.amount_total !== amountInCents(Number(order.total))) {
        throw new Error('CHECKOUT_TOTAL_MISMATCH');
      }

      if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
        if (checkout.payment_status !== 'paid') return;

        const paymentIntentId = typeof checkout.payment_intent === 'string'
          ? checkout.payment_intent
          : checkout.payment_intent?.id ?? null;
        if (!order.customerId) throw new Error('ORDER_CUSTOMER_MISSING');
        const updated = await tx.order.updateMany({
          where: {
            id: order.id,
            paymentStatus: 'pending',
            inventoryReservationStatus: 'ACTIVE',
            fulfillmentStatus: 'pending',
          },
          data: {
            paymentStatus: 'paid',
            fulfillmentStatus: 'processing',
            inventoryReservationStatus: 'CONSUMED',
            activeCheckoutCustomerId: null,
            stripePaymentIntentId: paymentIntentId,
          },
        });

        if (updated.count === 1) {
          await tx.customer.update({
            where: { id: order.customerId },
            data: {
              totalOrders: { increment: 1 },
              totalSpent: { increment: order.total },
            },
          });
        } else if (
          order.paymentStatus === 'paid' &&
          (!order.stripePaymentIntentId || !paymentIntentId || order.stripePaymentIntentId === paymentIntentId)
        ) {
          return;
        } else {
          throw new Error('ORDER_NOT_RESERVED');
        }
        return;
      }

      if (event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed') {
        await releaseInventoryReservation(tx, order.id);
      }
    });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'P2002') {
      const alreadyHandled = await prisma.stripeWebhookEvent.findUnique({ where: { id: event.id }, select: { id: true } });
      if (alreadyHandled) return NextResponse.json({ received: true, duplicate: true });
    }
    console.error('Stripe webhook processing failed', {
      eventId: event.id,
      code: code === 'P2002' ? 'DUPLICATE_EVENT_CONFLICT' : 'WEBHOOK_PROCESSING_FAILED',
    });
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
