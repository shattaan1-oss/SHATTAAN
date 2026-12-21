import { Metadata } from 'next';
import { CheckoutView } from '@/components/views/CheckoutView';

export const metadata: Metadata = {
  title: 'Test Checkout | SHATTAAN',
  description: 'Test-mode Stripe Hosted Checkout for USD product prices.',
  alternates: {
    canonical: '/checkout',
  },
};

export default function CheckoutPage() {
  return <CheckoutView />;
}
