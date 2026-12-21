'use client';

import { useEffect, useState } from 'react';

type Claim = {
  id: string;
  email: string;
  name: string;
  phone: string;
  emailVerifiedAt: string | null;
  expiresAt: string;
  customer: {
    id: string;
    name: string;
    email: string;
    totalOrders: number;
    status: string;
    user: { id: string } | null;
  };
};

export default function CustomerClaimsView() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyClaim, setBusyClaim] = useState<string | null>(null);

  async function loadClaims() {
    setError('');
    try {
      const response = await fetch('/api/admin/customer-claims', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not load claims.');
      setClaims(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load claims.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadClaims(); }, []);

  async function decide(claimId: string, decision: 'approve' | 'reject') {
    setBusyClaim(claimId);
    setError('');
    try {
      const response = await fetch('/api/admin/customer-claims', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimId, decision }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Claim decision failed.');
      await loadClaims();
    } catch (decisionError) {
      setError(decisionError instanceof Error ? decisionError.message : 'Claim decision failed.');
    } finally {
      setBusyClaim(null);
    }
  }

  return (
    <main className="mx-auto min-h-[70vh] max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-stone-500">Admin</p>
        <h1 className="mt-2 text-3xl font-bold text-stone-950">Customer account claims</h1>
        <p className="mt-2 max-w-3xl text-sm text-stone-600">Review requests only after email ownership has been confirmed. Approval links the login to the existing customer record and its order history.</p>
      </header>

      {error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {loading ? <p className="text-sm text-stone-600">Loading claims…</p> : claims.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-sm text-stone-600">No verified claims are waiting for review.</div>
      ) : (
        <div className="space-y-4">
          {claims.map((claim) => (
            <article key={claim.id} className="grid gap-5 rounded-2xl border border-stone-200 bg-white p-5 md:grid-cols-[1fr_1fr_auto] md:items-center">
              <section>
                <h2 className="font-semibold text-stone-950">Request: {claim.name}</h2>
                <p className="text-sm text-stone-600">{claim.email} · {claim.phone}</p>
                <p className="mt-1 text-xs text-emerald-700">Email confirmed {claim.emailVerifiedAt ? new Date(claim.emailVerifiedAt).toLocaleDateString() : ''}</p>
              </section>
              <section className="text-sm text-stone-700">
                <p>Existing profile: <strong>{claim.customer.name}</strong></p>
                <p>{claim.customer.email}</p>
                <p className="text-xs text-stone-500">{claim.customer.totalOrders} recorded orders · {claim.customer.status}</p>
                <p className="text-xs text-stone-500">Review by {new Date(claim.expiresAt).toLocaleDateString()}</p>
              </section>
              <div className="flex gap-2">
                <button type="button" disabled={busyClaim === claim.id} onClick={() => decide(claim.id, 'approve')} className="rounded-lg bg-stone-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve link</button>
                <button type="button" disabled={busyClaim === claim.id} onClick={() => decide(claim.id, 'reject')} className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-50">Reject</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
