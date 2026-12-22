import { enforceAuthRateLimit } from '@/lib/auth/rateLimit';
import { completePasswordReset } from '@/lib/auth/passwordReset';
import { createPasswordResetCompletionHandler } from '@/lib/auth/passwordResetHandlers';

export const runtime = 'nodejs';

export const POST = createPasswordResetCompletionHandler({
  rateLimit: (request, token) => enforceAuthRateLimit(request, 'password-reset-complete', token, {
    max: 10,
    windowMs: 15 * 60 * 1000,
    blockMs: 15 * 60 * 1000,
  }),
  completeReset: completePasswordReset,
  logFailure: (requestId, code) => console.error('Password reset completion failed.', { requestId, code }),
});
