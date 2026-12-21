import type { Metadata } from 'next';
import CustomerClaimsView from '@/components/admin/CustomerClaimsView';

export const metadata: Metadata = {
  title: 'Customer Account Claims | SHATTAAN Admin',
  robots: { index: false, follow: false },
};

export default function CustomerClaimsPage() {
  return <CustomerClaimsView />;
}
