type VerificationKind = 'registration' | 'customer-claim' | 'email-change' | 'account-reverify';

export type VerificationEmailErrorCode =
  | 'EMAIL_CONFIGURATION_INCOMPLETE'
  | 'PUBLIC_APP_URL_INVALID'
  | 'DEPLOYMENT_ENVIRONMENT_INVALID'
  | 'STAGING_ORIGIN_NOT_APPROVED'
  | 'EMAIL_PROVIDER_TIMEOUT'
  | 'EMAIL_PROVIDER_UNAVAILABLE'
  | 'EMAIL_PROVIDER_REJECTED';

export class VerificationEmailError extends Error {
  constructor(readonly code: VerificationEmailErrorCode) {
    super(code);
    this.name = 'VerificationEmailError';
  }
}

export function safeVerificationEmailErrorCode(error: unknown) {
  return error instanceof VerificationEmailError ? error.code : 'VERIFICATION_REQUEST_FAILED';
}

const PRODUCTION_APP_URL = 'https://shattaan.com';
const PRODUCTION_EQUIVALENT_HOSTS = new Set(['shattaan.com', 'www.shattaan.com']);

function parseOrigin(configuredUrl: string) {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(configuredUrl);
  } catch {
    throw new VerificationEmailError('PUBLIC_APP_URL_INVALID');
  }

  if (
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.pathname !== '/' ||
    parsedUrl.search ||
    parsedUrl.hash ||
    configuredUrl !== parsedUrl.origin
  ) {
    throw new VerificationEmailError('PUBLIC_APP_URL_INVALID');
  }

  return parsedUrl;
}

function normalizedHostname(hostname: string) {
  return hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

function isProductionEquivalentHost(hostname: string) {
  return PRODUCTION_EQUIVALENT_HOSTS.has(normalizedHostname(hostname));
}

export function getValidatedPublicAppUrl() {
  const deploymentEnvironment = process.env.SHATTAAN_DEPLOYMENT_ENV;
  const nodeEnvironment = process.env.NODE_ENV;
  const configuredUrl = process.env.PUBLIC_APP_URL;
  if (!configuredUrl) throw new VerificationEmailError('EMAIL_CONFIGURATION_INCOMPLETE');

  if (!['production', 'staging', 'development'].includes(deploymentEnvironment ?? '')) {
    throw new VerificationEmailError('DEPLOYMENT_ENVIRONMENT_INVALID');
  }

  const parsedUrl = parseOrigin(configuredUrl);

  if (deploymentEnvironment === 'production') {
    if (nodeEnvironment !== 'production' || configuredUrl !== PRODUCTION_APP_URL) {
      throw new VerificationEmailError('PUBLIC_APP_URL_INVALID');
    }
    return parsedUrl;
  }

  if (isProductionEquivalentHost(parsedUrl.hostname)) {
    throw new VerificationEmailError('PUBLIC_APP_URL_INVALID');
  }

  if (deploymentEnvironment === 'staging') {
    const approvedStagingUrl = process.env.SHATTAAN_APPROVED_STAGING_APP_URL;
    if (nodeEnvironment !== 'production') {
      throw new VerificationEmailError('DEPLOYMENT_ENVIRONMENT_INVALID');
    }
    if (!approvedStagingUrl) {
      throw new VerificationEmailError('STAGING_ORIGIN_NOT_APPROVED');
    }

    const approvedUrl = parseOrigin(approvedStagingUrl);
    if (
      approvedUrl.protocol !== 'https:' ||
      approvedUrl.port ||
      isProductionEquivalentHost(approvedUrl.hostname) ||
      approvedStagingUrl !== configuredUrl ||
      approvedUrl.origin !== parsedUrl.origin
    ) {
      throw new VerificationEmailError('STAGING_ORIGIN_NOT_APPROVED');
    }
    return parsedUrl;
  }

  if (nodeEnvironment !== 'development') {
    throw new VerificationEmailError('DEPLOYMENT_ENVIRONMENT_INVALID');
  }

  const host = normalizedHostname(parsedUrl.hostname);
  const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(host);
  const isLocalHttp = parsedUrl.protocol === 'http:' && isLocalhost;
  if (parsedUrl.protocol !== 'https:' && !isLocalHttp) {
    throw new VerificationEmailError('PUBLIC_APP_URL_INVALID');
  }

  return parsedUrl;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!);
}

async function sendConfiguredEmail(to: string, subject: string, text: string, html: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const sender = process.env.EMAIL_FROM;
  if (!apiKey || !sender) {
    throw new VerificationEmailError('EMAIL_CONFIGURATION_INCOMPLETE');
  }

  let response: Response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: sender, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(8_000),
      cache: 'no-store',
    });
  } catch (error) {
    const isTimeout = error instanceof Error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new VerificationEmailError(isTimeout ? 'EMAIL_PROVIDER_TIMEOUT' : 'EMAIL_PROVIDER_UNAVAILABLE');
  }

  if (!response.ok) throw new VerificationEmailError('EMAIL_PROVIDER_REJECTED');
}

export async function sendVerificationEmail(
  to: string,
  token: string,
  kind: VerificationKind,
) {
  const baseUrl = getValidatedPublicAppUrl();

  const verifyUrl = new URL('/account/verify-email', baseUrl);
  verifyUrl.hash = new URLSearchParams({ token }).toString();
  const copy: Record<VerificationKind, { subject: string; heading: string; message: string }> = {
    registration: {
      subject: 'Verify your SHATTAAN account',
      heading: 'Verify your email address',
      message: 'Confirm this email address to finish creating your SHATTAAN account.',
    },
    'customer-claim': {
      subject: 'Confirm your SHATTAAN account request',
      heading: 'Confirm your email address',
      message: 'Confirm that you control this email address. Existing customer profiles require a separate review before they are linked.',
    },
    'email-change': {
      subject: 'Confirm your new SHATTAAN email address',
      heading: 'Confirm your new email address',
      message: 'Confirm this address to update the email on your SHATTAAN account.',
    },
    'account-reverify': {
      subject: 'Verify your SHATTAAN account email',
      heading: 'Verify your account email',
      message: 'Confirm this address to restore access to your SHATTAAN customer account.',
    },
  };
  const content = copy[kind];
  const safeUrl = escapeHtml(verifyUrl.toString());

  await sendConfiguredEmail(
    to,
    content.subject,
    `${content.message}\n\nThis link expires in 30 minutes: ${verifyUrl.toString()}`,
    `<main><h1>${content.heading}</h1><p>${content.message}</p><p><a href="${safeUrl}">Continue securely</a></p><p>This link expires in 30 minutes. If you did not request this, ignore this email.</p></main>`,
  );
}

export async function sendPasswordResetEmail(to: string, token: string) {
  const baseUrl = getValidatedPublicAppUrl();
  const resetUrl = new URL('/account/reset-password', baseUrl);
  resetUrl.hash = new URLSearchParams({ token }).toString();
  const safeUrl = escapeHtml(resetUrl.toString());
  const message = 'Use this link to choose a new password for your SHATTAAN account.';

  await sendConfiguredEmail(
    to,
    'Reset your SHATTAAN password',
    `${message}\n\nThis link expires in 60 minutes: ${resetUrl.toString()}\n\nIf you did not request this, ignore this email.`,
    `<main><h1>Reset your password</h1><p>${message}</p><p><a href="${safeUrl}">Choose a new password</a></p><p>This link expires in 60 minutes. If you did not request this, ignore this email.</p></main>`,
  );
}
