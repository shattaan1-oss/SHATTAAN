import { createHash, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { auth } from '@/../auth';
import { prisma } from '@/lib/prisma';
import { getValidatedPublicAppUrl } from '@/lib/email/verificationEmail';
import { getTestStripe, getTestWebhookSecret } from '@/lib/stripe/server';
import { releaseExpiredCheckoutReservations } from '@/lib/checkout/expireReservations';

export const runtime = 'nodejs';

type CheckoutItemInput = {
  productId: string;
  quantity: number;
  selectedColor?: string;
  selectedSize?: string;
};

type AddressInput = {
  fullName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phone: string;
};

function validText(value: unknown, max = 160): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
}

function validateAddress(value: unknown): AddressInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const address = value as Record<string, unknown>;
  if (
    !validText(address.fullName) || !validText(address.addressLine1) ||
    (address.addressLine2 !== undefined && typeof address.addressLine2 !== 'string') ||
    !validText(address.city) || !validText(address.state) ||
    !validText(address.postalCode, 40) || !validText(address.country, 80) ||
    !validText(address.phone, 40)
  ) return null;

  return {
    fullName: address.fullName.trim(),
    addressLine1: address.addressLine1.trim(),
    addressLine2: typeof address.addressLine2 === 'string' ? address.addressLine2.trim() : undefined,
    city: address.city.trim(),
    state: address.state.trim(),
    postalCode: address.postalCode.trim(),
    country: address.country.trim(),
    phone: address.phone.trim(),
  };
}

function moneyToCents(value: number) {
  return Math.round(value * 100);
}

function centsToDecimal(cents: number) {
  return (cents / 100).toFixed(2);
}

function isValidEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function POST(request: Request) {
  const requestId = randomUUID();

  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    if (session.user.role !== 'CUSTOMER' || !session.user.emailVerifiedAt) {
      return NextResponse.json({ error: 'A verified customer account is required.' }, { status: 403 });
    }
    const accountEmail = session.user.email?.trim();
    if (!isValidEmail(accountEmail)) {
      return NextResponse.json({ error: 'A valid account email is required for checkout.' }, { status: 403 });
    }
    if (!session.user.customerId) return NextResponse.json({ error: 'Customer account unavailable.' }, { status: 403 });

    const publicOrigin = getValidatedPublicAppUrl().origin;
    if (request.headers.get('origin') !== publicOrigin) {
      return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 });
    }

    const idempotencyKey = request.headers.get('idempotency-key') ?? '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
      return NextResponse.json({ error: 'A valid checkout request key is required.' }, { status: 400 });
    }

    const stripe = getTestStripe();
    getTestWebhookSecret();
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const input = body as Record<string, unknown>;
    const rawItems = input.items;
    if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 50) {
      return NextResponse.json({ error: 'Choose between one and fifty cart lines.' }, { status: 400 });
    }
    const items: CheckoutItemInput[] = [];
    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return NextResponse.json({ error: 'Invalid cart item.' }, { status: 400 });
      }
      const item = raw as Record<string, unknown>;
      if (
        !validText(item.productId, 120) || !Number.isInteger(item.quantity) ||
        Number(item.quantity) < 1 || Number(item.quantity) > 20 ||
        (item.selectedColor !== undefined && !validText(item.selectedColor, 80)) ||
        (item.selectedSize !== undefined && !validText(item.selectedSize, 80))
      ) return NextResponse.json({ error: 'Invalid cart item.' }, { status: 400 });
      items.push({
        productId: item.productId.trim(),
        quantity: Number(item.quantity),
        selectedColor: typeof item.selectedColor === 'string' ? item.selectedColor.trim() : undefined,
        selectedSize: typeof item.selectedSize === 'string' ? item.selectedSize.trim() : undefined,
      });
    }

    const address = validateAddress(input.shippingAddress);
    if (!address) return NextResponse.json({ error: 'A valid delivery address is required.' }, { status: 400 });
    if (input.notes !== undefined && typeof input.notes !== 'string') {
      return NextResponse.json({ error: 'Invalid order notes.' }, { status: 400 });
    }
    const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 1000) : '';
    const canonicalRequest = JSON.stringify({ items, address, notes });
    const requestHash = createHash('sha256').update(canonicalRequest).digest('hex');

    await releaseExpiredCheckoutReservations();

    let order = await prisma.order.findUnique({
      where: { checkoutIdempotencyKey: idempotencyKey },
      include: { items: true },
    });
    if (order && (order.customerId !== session.user.customerId || order.checkoutRequestHash !== requestHash)) {
      return NextResponse.json({ error: 'Checkout request key was already used.' }, { status: 409 });
    }
    if (order && (order.paymentStatus !== 'pending' || order.inventoryReservationStatus !== 'ACTIVE')) {
      return NextResponse.json({ error: 'This checkout attempt has expired. Start a new checkout.' }, { status: 409 });
    }

    if (!order) {
      const activeCheckout = await prisma.order.findFirst({
        where: { activeCheckoutCustomerId: session.user.customerId },
        select: { id: true },
      });
      if (activeCheckout) {
        return NextResponse.json({ error: 'Finish or cancel your current checkout before starting another.' }, { status: 409 });
      }

      const reservationExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
      order = await prisma.$transaction(async (tx) => {
        const customer = await tx.customer.findUnique({ where: { id: session.user.customerId! } });
        if (!customer) throw new Error('CUSTOMER_UNAVAILABLE');

        const verifiedItems: Array<{
          productId: string;
          title: string;
          price: string;
          image: string;
          selectedColor: string | null;
          selectedSize: string | null;
          quantity: number;
          isDigital: boolean;
          downloadUrl: null;
        }> = [];
        const requiredByProduct = new Map<string, number>();
        let subtotalCents = 0;

        for (const item of items) {
          const product = await tx.product.findUnique({
            where: { id: item.productId },
            include: { colors: true },
          });
          if (!product) throw new Error('PRODUCT_UNAVAILABLE');
          if (product.type === 'digital') throw new Error('DIGITAL_CHECKOUT_UNAVAILABLE');
          if (product.price.lessThanOrEqualTo(0)) throw new Error('PRODUCT_PRICE_INVALID');
          if (item.selectedColor) {
            const color = product.colors.find((candidate) => candidate.name === item.selectedColor);
            if (!color || !color.inStock) throw new Error('PRODUCT_VARIANT_UNAVAILABLE');
          }
          if (item.selectedSize && !product.sizes.includes(item.selectedSize)) {
            throw new Error('PRODUCT_VARIANT_UNAVAILABLE');
          }

          const price = Number(product.price);
          const unitCents = moneyToCents(price);
          if (!Number.isSafeInteger(unitCents) || unitCents < 1) throw new Error('PRODUCT_PRICE_INVALID');
          subtotalCents += unitCents * item.quantity;
          requiredByProduct.set(product.id, (requiredByProduct.get(product.id) ?? 0) + item.quantity);
          const selectedColor = item.selectedColor
            ? product.colors.find((candidate) => candidate.name === item.selectedColor)
            : undefined;

          verifiedItems.push({
            productId: product.id,
            title: product.title,
            price: centsToDecimal(unitCents),
            image: selectedColor?.images[0] ?? product.images[0] ?? '',
            selectedColor: item.selectedColor ?? null,
            selectedSize: item.selectedSize ?? null,
            quantity: item.quantity,
            isDigital: false,
            downloadUrl: null,
          });
        }
        if (!Number.isSafeInteger(subtotalCents) || subtotalCents < 1 || subtotalCents > 99_999_999) {
          throw new Error('ORDER_TOTAL_INVALID');
        }

        for (const [productId, quantity] of requiredByProduct) {
          const reserved = await tx.product.updateMany({
            where: { id: productId, stock: { gte: quantity } },
            data: { stock: { decrement: quantity } },
          });
          if (reserved.count !== 1) throw new Error('INSUFFICIENT_INVENTORY');
        }

        return tx.order.create({
          data: {
            id: `ord-${randomUUID()}`,
            orderNumber: `SHT-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
            customerId: customer.id,
            subtotal: centsToDecimal(subtotalCents),
            discount: '0.00',
            shippingFee: '0.00',
            tax: '0.00',
            total: centsToDecimal(subtotalCents),
            appliedPromoCode: null,
            paymentMethod: 'stripe_checkout_test',
            paymentStatus: 'pending',
            fulfillmentStatus: 'pending',
            currency: 'usd',
            checkoutIdempotencyKey: idempotencyKey,
            checkoutRequestHash: requestHash,
            activeCheckoutCustomerId: customer.id,
            inventoryReservationStatus: 'ACTIVE',
            reservationExpiresAt,
            shippingAddress: address,
            billingAddress: null,
            notes: notes || null,
            items: { create: verifiedItems },
          },
          include: { items: true },
        });
      });
    }

    if (order.stripeCheckoutSessionId) {
      const existingSession = await stripe.checkout.sessions.retrieve(order.stripeCheckoutSessionId);
      if (existingSession.status === 'open' && existingSession.url) {
        return NextResponse.json({ url: existingSession.url, orderNumber: order.orderNumber });
      }
      return NextResponse.json({ error: 'This checkout session is no longer open.' }, { status: 409 });
    }

    const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60;
    const stripeSession = await stripe.checkout.sessions.create({
      mode: 'payment',
      allowed_payment_method_types: ['card'],
      allow_promotion_codes: false,
      customer_email: accountEmail,
      client_reference_id: order.id,
      metadata: { orderId: order.id },
      payment_intent_data: { metadata: { orderId: order.id } },
      line_items: order.items.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: 'usd',
          unit_amount: moneyToCents(Number(item.price)),
          product_data: { name: item.title.slice(0, 250) },
        },
      })),
      success_url: `${publicOrigin}/order-success?id=${encodeURIComponent(order.orderNumber)}`,
      cancel_url: `${publicOrigin}/checkout?cancelled=1&orderNumber=${encodeURIComponent(order.orderNumber)}`,
      expires_at: expiresAt,
    }, { idempotencyKey: `shattaan-checkout-${order.id}` });

    if (stripeSession.livemode || !stripeSession.url || stripeSession.currency !== 'usd') {
      throw new Error('STRIPE_TEST_SESSION_INVALID');
    }

    const attached = await prisma.order.updateMany({
      where: {
        id: order.id,
        paymentStatus: 'pending',
        inventoryReservationStatus: 'ACTIVE',
      },
      data: {
        stripeCheckoutSessionId: stripeSession.id,
        reservationExpiresAt: new Date(stripeSession.expires_at * 1000),
      },
    });
    if (attached.count !== 1) {
      if (stripeSession.status === 'open') await stripe.checkout.sessions.expire(stripeSession.id);
      throw new Error('CHECKOUT_RESERVATION_CLOSED');
    }

    return NextResponse.json({ url: stripeSession.url, orderNumber: order.orderNumber });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if ((error as { code?: string })?.code === 'P2002') {
      return NextResponse.json({ error: 'Finish or cancel your current checkout before starting another.' }, { status: 409 });
    }
    const knownErrors: Record<string, { status: number; text: string }> = {
      CUSTOMER_UNAVAILABLE: { status: 403, text: 'Customer account unavailable.' },
      PRODUCT_UNAVAILABLE: { status: 400, text: 'A cart item is no longer available.' },
      DIGITAL_CHECKOUT_UNAVAILABLE: { status: 400, text: 'Digital products are unavailable in this test checkout.' },
      PRODUCT_PRICE_INVALID: { status: 400, text: 'A cart item has an invalid price.' },
      PRODUCT_VARIANT_UNAVAILABLE: { status: 400, text: 'A selected product option is unavailable.' },
      INSUFFICIENT_INVENTORY: { status: 409, text: 'Inventory changed. Update your cart and try again.' },
      ORDER_TOTAL_INVALID: { status: 400, text: 'The order total is not valid for checkout.' },
      STRIPE_TEST_SESSION_INVALID: { status: 502, text: 'A test checkout session could not be confirmed.' },
      CHECKOUT_RESERVATION_CLOSED: { status: 409, text: 'This checkout reservation is no longer active. Start a new checkout.' },
    };
    const known = knownErrors[message];
    console.error('Checkout session request failed', { requestId, code: known ? message : 'CHECKOUT_UNAVAILABLE' });
    return NextResponse.json(
      { error: known?.text ?? 'Checkout is temporarily unavailable.', requestId },
      { status: known?.status ?? 503 },
    );
  }
}
