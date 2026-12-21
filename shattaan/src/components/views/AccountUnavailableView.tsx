import Link from 'next/link';

export function AccountUnavailableView() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">Customer profile unavailable</h1>
      <p className="text-sm text-stone-600">
        This sign-in is not linked to a customer profile. Contact support to link an existing account.
      </p>
      <Link href="/contact" className="rounded-xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white">
        Contact support
      </Link>
    </main>
  );
}
