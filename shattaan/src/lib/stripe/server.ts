import 'server-only';
import Stripe from 'stripe';

let stripeClient: Stripe | null = null;

export class StripeConfigurationError extends Error {
  constructor() {
    super('Stripe test configuration is unavailable.');
    this.name = 'StripeConfigurationError';
  }
}

function assertNonProductionTestDeployment() {
  const deployment = process.env.SHATTAAN_DEPLOYMENT_ENV;
  const nodeEnvironment = process.env.NODE_ENV;
  const allowed =
    (deployment === 'development' && nodeEnvironment === 'development') ||
    (deployment === 'staging' && nodeEnvironment === 'production');
  if (!allowed) throw new StripeConfigurationError();
}

export function getTestStripe(): Stripe {
  assertNonProductionTestDeployment();
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey || !secretKey.startsWith('sk_test_')) {
    throw new StripeConfigurationError();
  }

  if (!stripeClient) {
    stripeClient = new Stripe(secretKey, {
      timeout: 10_000,
      maxNetworkRetries: 2,
    });
  }

  return stripeClient;
}

export function getTestWebhookSecret(): string {
  assertNonProductionTestDeployment();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !secret.startsWith('whsec_')) {
    throw new StripeConfigurationError();
  }
  return secret;
}
