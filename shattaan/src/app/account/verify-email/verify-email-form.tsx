'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

export default function VerifyEmailForm() {
  const [token, setToken] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    setToken(new URLSearchParams(fragment).get('token') || '');
  }, []);

  async function verify() {
    setIsLoading(true);
    setError('');
    try {
      const response = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Verification failed.');

      window.history.replaceState(null, '', '/account/verify-email');
      setStatus(result.result === 'customer-claim'
        ? 'Your email is confirmed. An administrator will review the existing-profile request before it is linked.'
        : result.result === 'email-change'
          ? 'Your account email has been updated.'
          : result.result === 'account-reverify'
            ? 'Your email is verified. Sign in again to restore customer account access.'
          : 'Your email is verified. You can now sign in.');
    } catch (verificationError) {
      setError(verificationError instanceof Error ? verificationError.message : 'Verification failed.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="min-h-[60vh] bg-neutral-950 px-6 py-16 text-white">
      <section className="mx-auto max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-8 text-center">
        <p className="text-sm uppercase tracking-[0.3em] text-white/50">SHATTAAN</p>
        <h1 className="mt-3 text-2xl font-semibold">Confirm your email</h1>
        <p className="mt-3 text-sm text-white/60">Continue only if you requested this account action.</p>
        {status ? <p role="status" className="mt-6 text-sm text-emerald-200">{status}</p> : (
          <button type="button" onClick={verify} disabled={!token || isLoading} className="mt-6 w-full rounded-xl bg-white px-4 py-3 font-semibold text-black disabled:opacity-50">
            {isLoading ? 'Verifying…' : 'Verify email'}
          </button>
        )}
        {error && <p role="alert" className="mt-4 text-sm text-red-200">{error}</p>}
        {status && <Link href="/account/login" className="mt-6 inline-block text-sm underline">Continue to sign in</Link>}
        {!token && <p className="mt-4 text-sm text-white/60">No verification token was provided.</p>}
      </section>
    </main>
  );
}
