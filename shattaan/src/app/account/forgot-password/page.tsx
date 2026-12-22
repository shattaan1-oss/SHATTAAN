'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The request could not be completed. Please try again later.');
      setMessage(result.message || 'If an account exists for that address, password reset instructions will be sent.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The request could not be completed. Please try again later.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="min-h-[70vh] bg-neutral-950 px-6 py-16 text-white">
      <section className="mx-auto w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-8 shadow-2xl">
        <div className="mb-8 text-center">
          <p className="mb-3 text-sm font-medium uppercase tracking-[0.3em] text-white/50">SHATTAAN</p>
          <h1 className="text-3xl font-semibold">Forgot your password?</h1>
          <p className="mt-3 text-sm text-white/60">Enter the email address for your account and we’ll provide the next step if it’s eligible.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <label htmlFor="reset-request-email" className="block text-sm font-medium text-white/80">
            Email
            <input
              id="reset-request-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none transition focus:border-white/40"
            />
          </label>

          {error && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}
          {message && <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">{message}</p>}

          <button type="submit" disabled={isLoading} className="w-full rounded-xl bg-white px-4 py-3 font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50">
            {isLoading ? 'Submitting…' : 'Send Reset Link'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-white/60">
          Remembered your password? <Link href="/account/login" className="text-white underline">Sign in</Link>
        </p>
      </section>
    </main>
  );
}
