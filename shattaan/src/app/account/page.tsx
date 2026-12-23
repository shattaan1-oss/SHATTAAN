import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/../auth';
import { AccountView } from '@/components/views/AccountView';

export const metadata: Metadata = {
  title: 'Customer Account & Vault | SHATTAAN',
  description: 'Manage your profile, shipping addresses, order histories, and digital deliverables.',
  alternates: {
    canonical: '/account',
  },
};

export default async function AccountPage() {
  const session = await auth();
  if (!session?.user?.customerId) {
    redirect('/account/login?callbackUrl=/account');
  }

  return <AccountView />;
}
