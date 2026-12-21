import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/../auth';
import { AccountView } from '@/components/views/AccountView';
import { AccountUnavailableView } from '@/components/views/AccountUnavailableView';

export const metadata: Metadata = {
  title: 'My Order History | SHATTAAN Account',
  description: 'View historical orders, delivery milestones, and official receipts.',
  alternates: {
    canonical: '/account/orders',
  },
};

export default async function AccountOrdersPage() {
  const session = await auth();
  if (!session?.user) redirect('/account/login?callbackUrl=%2Faccount%2Forders');
  if (session.user.role === 'CUSTOMER' && !session.user.emailVerifiedAt) {
    redirect('/account/login?verification=required');
  }
  if (!session.user.customerId) return <AccountUnavailableView />;
  return <AccountView initialTab="orders" />;
}
