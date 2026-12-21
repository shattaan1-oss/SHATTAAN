import { NextResponse } from 'next/server';

/** Order creation is available only through the server-created Stripe Checkout flow. */
export async function POST() {
  return NextResponse.json(
    { error: 'Use the secure checkout flow to create an order.' },
    { status: 410 },
  );
}
