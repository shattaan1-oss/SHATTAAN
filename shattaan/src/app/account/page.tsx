import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/../auth';
import { AccountView } from '@/components/views/AccountView';
import { AccountUnavailableView } from '@/components/views/AccountUnavailableView';

export const metadata: Metadata = {
  title: 'Customer Account & Vault | SHATTAAN',
  description: 'Manage your profile, shipping addresses, order histories, and digital deliverables.',
  alternates: {
    canonical: '/account',
  },
};

export default async function AccountPage() {
  const session = await auth();
  if (!session?.user) redirect('/account/login?callbackUrl=%2Faccount');
  if (session.user.role === 'CUSTOMER' && !session.user.emailVerifiedAt) {
    redirect('/account/login?verification=required');
  }
  if (!session.user.customerId) return <AccountUnavailableView />;
  return <AccountView />;
}
