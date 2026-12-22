'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { Address } from '@/types';
import { useStore } from '@/context/StoreContext';
import { ArrowLeft, ArrowRight, Lock, ShieldCheck } from 'lucide-react';

export const CheckoutView: React.FC = () => {
  const { cart, hasDigitalItems, currentUser, createCheckoutSession, addToast } = useStore();
  const { data: session, status: sessionStatus } = useSession();
  const email = typeof session?.user?.email === 'string' ? session.user.email.trim() : '';
  const hasValidAccountEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const isLoadingSession = sessionStatus === 'loading';
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [fullName, setFullName] = useState(currentUser.defaultAddress?.fullName || currentUser.name || '');
  const [addressLine1, setAddressLine1] = useState(currentUser.defaultAddress?.addressLine1 || '');
  const [addressLine2, setAddressLine2] = useState(currentUser.defaultAddress?.addressLine2 || '');
  const [city, setCity] = useState(currentUser.defaultAddress?.city || '');
  const [region, setRegion] = useState(currentUser.defaultAddress?.state || '');
  const [postalCode, setPostalCode] = useState(currentUser.defaultAddress?.postalCode || '');
  const [country, setCountry] = useState(currentUser.defaultAddress?.country || '');
  const [notes, setNotes] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelMessage, setCancelMessage] = useState('');
  const idempotencyKey = useRef<string | null>(null);
  const cancellationHandled = useRef(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('cancelled') !== '1' || cancellationHandled.current) return;
    cancellationHandled.current = true;
    setCancelPending(true);
    const orderNumber = url.searchParams.get('orderNumber');
    if (!orderNumber) {
      setCancelMessage('Checkout was not completed. Any unexpired inventory reservation will be released automatically.');
      return;
    }

    fetch('/api/checkout/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber }),
    }).then(async (response) => {
      const result = await response.json();
      if (response.ok && result.released) {
        idempotencyKey.current = null;
        setCancelPending(false);
        setCancelMessage('Checkout was cancelled and the inventory reservation was released.');
        url.searchParams.delete('cancelled');
        url.searchParams.delete('orderNumber');
        window.history.replaceState({}, '', url.toString());
      } else {
        setCancelMessage('Payment status is still being confirmed. Refresh your order page before trying again.');
      }
    }).catch(() => {
      setCancelMessage('Cancellation could not be confirmed. The reservation will be reconciled after the Checkout Session expires.');
    });
  }, []);

  async function handleCheckout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isProcessing) return;
    if (cart.length === 0) return;
    if (!hasValidAccountEmail) {
      addToast('error', 'Account email unavailable', 'We could not confirm a valid email for your signed-in account. Checkout is unavailable until your account email is available.');
      return;
    }
    if (hasDigitalItems) {
      addToast('error', 'Digital checkout unavailable', 'Digital products are disabled during this test-mode rollout.');
      return;
    }
    if (!fullName.trim() || !phone.trim() || !addressLine1.trim() || !city.trim() ||
      !region.trim() || !postalCode.trim() || !country.trim()) {
      addToast('error', 'Delivery details required', 'Complete the delivery address before continuing.');
      return;
    }

    setIsProcessing(true);
    idempotencyKey.current ??= crypto.randomUUID();
    const shippingAddress: Address = {
      fullName: fullName.trim(),
      addressLine1: addressLine1.trim(),
      addressLine2: addressLine2.trim() || undefined,
      city: city.trim(),
      state: region.trim(),
      postalCode: postalCode.trim(),
      country: country.trim(),
      phone: phone.trim(),
    };

    const checkoutUrl = await createCheckoutSession({
      shippingAddress,
      notes,
      idempotencyKey: idempotencyKey.current,
    });
    if (checkoutUrl) {
      window.location.assign(checkoutUrl);
      return;
    }
    setIsProcessing(false);
  }

  if (cart.length === 0) {
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-20 text-center">
        <h2 className="text-2xl font-bold text-stone-900">Your bag is empty</h2>
        <Link href="/shop" className="inline-block rounded-xl bg-stone-900 px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white">
          Return to Store
        </Link>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-12">
      <header className="border-b border-stone-200 pb-6">
        <Link href="/cart" className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 hover:text-stone-900">
          <ArrowLeft className="h-4 w-4" /> Return to Bag
        </Link>
        <h1 className="text-2xl font-extrabold text-stone-950 sm:text-3xl">Secure Checkout</h1>
      </header>

      <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <strong>Stripe test mode only.</strong> The hosted page charges in USD using server-verified product prices.
        Promotions, taxes, shipping charges, currency conversion, and digital fulfillment are not included.
        Do not use this checkout for a live purchase.
      </div>
      {cancelMessage && <p role="status" className="rounded-xl border border-stone-300 bg-white p-4 text-sm text-stone-800">{cancelMessage}</p>}

      {hasDigitalItems && (
        <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          This bag contains a digital product. Digital checkout is unavailable until secure fulfillment is implemented.
        </div>
      )}

      <form onSubmit={handleCheckout} className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <section className="space-y-6 lg:col-span-7">
          <div className="space-y-4 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-stone-950">Delivery contact</h2>
            <div>
              <label htmlFor="checkout-email" className="mb-1 block text-xs font-bold text-stone-800">Account email</label>
              <input id="checkout-email" type="email" value={email} readOnly aria-invalid={!isLoadingSession && !hasValidAccountEmail} placeholder={isLoadingSession ? 'Loading account email…' : 'Email unavailable'} className="w-full rounded-xl border border-stone-300 bg-stone-100 px-3.5 py-2.5 text-sm" />
              {isLoadingSession ? (
                <p className="mt-1 text-xs text-stone-500">Loading your signed-in account email…</p>
              ) : hasValidAccountEmail ? (
                <p className="mt-1 text-xs text-stone-500">Payment confirmation is matched to your signed-in account.</p>
              ) : (
                <p role="alert" className="mt-1 text-xs text-red-700">We could not confirm a valid email for your signed-in account. Checkout is unavailable until the account email is available.</p>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="checkout-name" className="mb-1 block text-xs font-bold text-stone-800">Recipient name</label>
                <input id="checkout-name" required maxLength={160} value={fullName} onChange={(event) => setFullName(event.target.value)} className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" />
              </div>
              <div>
                <label htmlFor="checkout-phone" className="mb-1 block text-xs font-bold text-stone-800">Phone</label>
                <input id="checkout-phone" required maxLength={40} type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" />
              </div>
            </div>
          </div>

          <div className="space-y-4 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-stone-950">Delivery address</h2>
            <div>
              <label htmlFor="checkout-address1" className="mb-1 block text-xs font-bold text-stone-800">Street address</label>
              <input id="checkout-address1" required maxLength={160} value={addressLine1} onChange={(event) => setAddressLine1(event.target.value)} className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label htmlFor="checkout-address2" className="mb-1 block text-xs font-bold text-stone-800">Apartment or unit (optional)</label>
              <input id="checkout-address2" maxLength={160} value={addressLine2} onChange={(event) => setAddressLine2(event.target.value)} className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="checkout-city" className="mb-1 block text-xs font-bold text-stone-800">City</label>
                <input id="checkout-city" required maxLength={160} value={city} onChange={(event) => setCity(event.target.value)} className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" />
              </div>
              <div>
                <label htmlFor="checkout-region" className="mb-1 block text-xs font-bold text-stone-800">State or region</label>
                <input id="checkout-region" required maxLength={160} value={region} onChange={(event) => setRegion(event.target.value)} className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" />
              </div>
              <div>
                <label htmlFor="checkout-postal" className="mb-1 block text-xs font-bold text-stone-800">Postal code</label>
                <input id="checkout-postal" required maxLength={40} value={postalCode} onChange={(event) => setPostalCode(event.target.value)} className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" />
              </div>
              <div>
                <label htmlFor="checkout-country" className="mb-1 block text-xs font-bold text-stone-800">Country</label>
                <input id="checkout-country" required maxLength={80} value={country} onChange={(event) => setCountry(event.target.value)} className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" />
              </div>
            </div>
            <div>
              <label htmlFor="checkout-notes" className="mb-1 block text-xs font-bold text-stone-800">Delivery notes (optional)</label>
              <textarea id="checkout-notes" maxLength={1000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" />
            </div>
          </div>
        </section>

        <aside className="space-y-5 rounded-3xl border border-stone-200 bg-stone-50 p-6 sm:p-8 lg:col-span-5">
          <h2 className="text-lg font-bold text-stone-950">Order review</h2>
          <ul className="divide-y divide-stone-200">
            {cart.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                <span className="min-w-0 font-medium text-stone-800">{item.title}<span className="text-stone-500"> × {item.quantity}</span></span>
                {item.selectedColor && <span className="shrink-0 text-xs text-stone-500">{item.selectedColor}</span>}
              </li>
            ))}
          </ul>
          <p className="text-sm text-stone-700">Stripe will show the exact server-calculated USD product total before payment.</p>
          <p className="text-xs text-stone-600">No card details are entered or stored on SHATTAAN. Card payment is handled on Stripe’s hosted page.</p>
          <button
            type="submit"
            disabled={isProcessing || hasDigitalItems || cancelPending || isLoadingSession || !hasValidAccountEmail}
            aria-busy={isProcessing}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-stone-950 px-5 py-4 text-xs font-extrabold uppercase tracking-widest text-white transition-colors hover:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-500"
          >
            <Lock className="h-4 w-4" />
            {isProcessing ? 'Opening Stripe…' : 'Continue to Stripe Test Checkout'}
            {!isProcessing && <ArrowRight className="h-4 w-4" />}
          </button>
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-stone-500">
            <ShieldCheck className="h-4 w-4" /> Test payments only; fulfillment requires verified payment confirmation.
          </p>
          <p className="text-center text-xs text-stone-500">Shipping and taxes are not calculated in this test integration.</p>
        </aside>
      </form>
    </main>
  );
};
