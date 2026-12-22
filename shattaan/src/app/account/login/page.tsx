"use client";

import { FormEvent, useState } from "react";
import Link from 'next/link';
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [isResending, setIsResending] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  async function resendVerification() {
    setError("");
    setVerificationMessage("");
    setIsResending(true);
    try {
      const response = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Request could not be completed.');
      setVerificationMessage(result.message);
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : 'Request could not be completed.');
    } finally {
      setIsResending(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setVerificationMessage("");
    setIsLoading(true);

    let result;
    try {
      result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });
    } catch {
      setError("Sign-in is temporarily unavailable.");
      setIsLoading(false);
      return;
    }

    if (!result || result.error) {
      setError("Invalid email or password.");
      setIsLoading(false);
      return;
    }

    const callbackUrl = searchParams.get("callbackUrl");
    const destination = callbackUrl?.startsWith("/") && !callbackUrl.startsWith("//")
      ? callbackUrl
      : "/account";

    router.push(destination);
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-neutral-950 px-6 py-16 text-white">
      <div className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center">
        <div className="w-full rounded-2xl border border-white/10 bg-white/[0.04] p-8 shadow-2xl">
          <div className="mb-8 text-center">
            <p className="mb-3 text-sm font-medium uppercase tracking-[0.3em] text-white/50">
              SHATTAAN
            </p>

            <h1 className="text-3xl font-semibold">
              Sign in to your account
            </h1>

            <p className="mt-3 text-sm text-white/60">
              Access your profile and order history.
            </p>
            {searchParams.get('verification') === 'required' && (
              <p role="status" className="mt-3 text-sm text-amber-200">Verify your email to access customer account features.</p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium text-white/80"
              >
                Email
              </label>

              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none transition focus:border-white/40"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium text-white/80"
              >
                Password
              </label>

              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none transition focus:border-white/40"
              />
              <div className="mt-2 text-right">
                <Link href="/account/forgot-password" className="text-sm text-white/70 underline underline-offset-4 hover:text-white">
                  Forgot password?
                </Link>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full rounded-xl bg-white px-4 py-3 font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          {email && <button type="button" onClick={resendVerification} disabled={isResending} className="mt-4 w-full text-sm text-white/70 underline disabled:opacity-50">
            {isResending ? 'Requesting…' : 'Resend verification email'}
          </button>}
          {verificationMessage && <p role="status" className="mt-3 text-center text-sm text-emerald-200">{verificationMessage}</p>}

          <p className="mt-6 text-center text-sm text-white/60">
            New to SHATTAAN? <Link href="/account/register" className="text-white underline">Create an account</Link>
          </p>

          <button
            type="button"
            onClick={() => router.push("/")}
            className="mt-6 w-full text-center text-sm text-white/50 transition hover:text-white"
          >
            ← Return to SHATTAAN
          </button>
        </div>
      </div>
    </main>
  );
}
