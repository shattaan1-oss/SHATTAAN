import type { Metadata } from 'next';
import VerifyEmailForm from './verify-email-form';

export const metadata: Metadata = {
  title: 'Verify your email | SHATTAAN',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function VerifyEmailPage() {
  return <VerifyEmailForm />;
}
