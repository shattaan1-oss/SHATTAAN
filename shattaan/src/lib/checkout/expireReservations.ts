import { prisma } from '@/lib/prisma';
import { getTestStripe } from '@/lib/stripe/server';
import { releaseInventoryReservation } from './inventory';

/**
 * Best-effort expiry reconciliation. Stripe's signed expired event is the
 * primary release path; this handles missed events without releasing stock
 * while a Checkout Session is still payable.
 */
export async function releaseExpiredCheckoutReservations() {
  const now = new Date();
  const expired = await prisma.order.findMany({
    where: {
      paymentStatus: 'pending',
      inventoryReservationStatus: 'ACTIVE',
      reservationExpiresAt: { lte: now },
    },
    select: { id: true, stripeCheckoutSessionId: true },
    take: 100,
  });

  if (expired.length === 0) return;
  const stripe = getTestStripe();

  for (const order of expired) {
    try {
      if (order.stripeCheckoutSessionId) {
        let checkout = await stripe.checkout.sessions.retrieve(order.stripeCheckoutSessionId);
        if (checkout.status === 'open') {
          checkout = await stripe.checkout.sessions.expire(order.stripeCheckoutSessionId);
        }
        if (checkout.status !== 'expired' || checkout.payment_status === 'paid') continue;
      }

      await prisma.$transaction((tx) => releaseInventoryReservation(tx, order.id));
    } catch {
      // Leave the reservation intact when Stripe cannot confirm expiration.
    }
  }
}
