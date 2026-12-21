'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Registration request failed.');
      setMessage(result.message || 'If this address is eligible, follow the instructions if they arrive. Check spam or request another link if needed.');
      setPassword('');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Registration request failed.');
    } finally {
      setIsLoading(false);
    }
  }

  async function resend() {
    setError('');
    setMessage('');
    setIsResending(true);
    try {
      const response = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Request could not be completed.');
      setMessage(result.message);
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : 'Request could not be completed.');
    } finally {
      setIsResending(false);
    }
  }

  return (
    <main className="min-h-[70vh] bg-neutral-950 px-6 py-16 text-white">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-8 shadow-2xl">
        <div className="mb-8 text-center">
          <p className="mb-3 text-sm font-medium uppercase tracking-[0.3em] text-white/50">SHATTAAN</p>
          <h1 className="text-3xl font-semibold">Create your account</h1>
          <p className="mt-3 text-sm text-white/60">If your address is eligible, follow the instructions if they arrive. Check spam or request another link if needed.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-sm font-medium text-white/80">Name
            <input name="name" autoComplete="name" required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-white/40" />
          </label>
          <label className="block text-sm font-medium text-white/80">Email
            <input name="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-white/40" />
          </label>
          <label className="block text-sm font-medium text-white/80">Phone
            <input name="phone" type="tel" autoComplete="tel" required minLength={3} maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-white/40" />
          </label>
          <label className="block text-sm font-medium text-white/80">Password
            <input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-white/40" />
            <span className="mt-1 block text-xs text-white/50">Use at least 12 characters.</span>
          </label>

          {error && <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</div>}
          {message && <div role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">{message}</div>}

          <button type="submit" disabled={isLoading} className="w-full rounded-xl bg-white px-4 py-3 font-semibold text-black transition hover:bg-white/90 disabled:opacity-50">
            {isLoading ? 'Submitting…' : 'Continue'}
          </button>
        </form>

        {email && <button type="button" onClick={resend} disabled={isResending} className="mt-4 w-full text-sm text-white/70 underline disabled:opacity-50">
          {isResending ? 'Requesting…' : 'Resend verification email'}
        </button>}
        <p className="mt-6 text-center text-sm text-white/60">Already registered? <Link href="/account/login" className="text-white underline">Sign in</Link></p>
      </div>
    </main>
  );
}
