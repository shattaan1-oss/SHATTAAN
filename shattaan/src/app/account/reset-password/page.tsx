'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { Eye, EyeOff } from 'lucide-react';

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    setToken(new URLSearchParams(fragment).get('token') || '');
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!token) {
      setError('This reset link is invalid or expired. Request a new password reset link and try again.');
      return;
    }
    if (password.length < 12 || password.length > 128 || new TextEncoder().encode(password).length > 72) {
      setError('Use a password with at least 12 characters and no more than 72 UTF-8 bytes.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password, confirmPassword }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Password reset could not be completed.');
      setToken('');
      setPassword('');
      setConfirmPassword('');
      setMessage(result.message || 'Your password has been reset. Sign in with your new password.');
      setIsComplete(true);
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : 'Password reset could not be completed.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="min-h-[70vh] bg-neutral-950 px-6 py-16 text-white">
      <section className="mx-auto w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-8 shadow-2xl">
        <div className="mb-8 text-center">
          <p className="mb-3 text-sm font-medium uppercase tracking-[0.3em] text-white/50">SHATTAAN</p>
          <h1 className="text-3xl font-semibold">Choose a new password</h1>
          <p className="mt-3 text-sm text-white/60">Reset links expire after 60 minutes and can only be used once.</p>
        </div>

        {isComplete ? (
          <div className="space-y-6">
            <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">{message}</p>
            <Link href="/account/login" className="block w-full rounded-xl bg-white px-4 py-3 text-center font-semibold text-black transition hover:bg-white/90">Sign In</Link>
          </div>
        ) : !token ? (
          <div className="space-y-5">
            <p role="alert" className="rounded-xl border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">No valid reset link was provided. Request a new link to continue.</p>
            <Link href="/account/forgot-password" className="block text-center text-sm underline">Request a new reset link</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <label htmlFor="new-password" className="block text-sm font-medium text-white/80">
              New Password
              <span className="relative mt-2 block">
                <input id="new-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 pr-12 text-white outline-none transition focus:border-white/40" />
                <button type="button" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'Hide new password' : 'Show new password'} className="absolute inset-y-0 right-3 flex items-center text-white/60 hover:text-white">
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </span>
              <span className="mt-1 block text-xs text-white/50">Use at least 12 characters. Passwords are limited to 72 UTF-8 bytes.</span>
            </label>

            <label htmlFor="confirm-password" className="block text-sm font-medium text-white/80">
              Confirm Password
              <span className="relative mt-2 block">
                <input id="confirm-password" name="confirmPassword" type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 pr-12 text-white outline-none transition focus:border-white/40" />
                <button type="button" onClick={() => setShowConfirmPassword((shown) => !shown)} aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'} className="absolute inset-y-0 right-3 flex items-center text-white/60 hover:text-white">
                  {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </span>
            </label>

            {error && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}
            <button type="submit" disabled={isLoading} className="w-full rounded-xl bg-white px-4 py-3 font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50">
              {isLoading ? 'Resetting password…' : 'Reset Password'}
            </button>
          </form>
        )}

        {!isComplete && <p className="mt-6 text-center text-sm text-white/60">Remembered your password? <Link href="/account/login" className="text-white underline">Sign in</Link></p>}
      </section>
    </main>
  );
}
