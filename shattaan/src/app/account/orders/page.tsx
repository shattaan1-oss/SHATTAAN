import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/../auth';
import { AccountView } from '@/components/views/AccountView';

export const metadata: Metadata = {
  title: 'My Order History | SHATTAAN Account',
  description: 'View historical orders, delivery milestones, and official receipts.',
  alternates: {
    canonical: '/account/orders',
  },
};

export default async function AccountOrdersPage() {
  const session = await auth();
  if (!session?.user?.customerId) {
    redirect('/account/login?callbackUrl=/account/orders');
  }

  return <AccountView initialTab="orders" />;
}
