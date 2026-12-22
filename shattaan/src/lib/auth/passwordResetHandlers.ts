import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isValidNewPassword, isValidPasswordResetToken } from './passwordReset';

export const PASSWORD_RESET_REQUEST_MESSAGE = 'If an account exists for that address, password reset instructions will be sent. Check your inbox and spam folder, or request another link later.';
export const PASSWORD_RESET_INVALID_MESSAGE = 'This reset link is invalid or expired. Request a new password reset link and try again.';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(body: Record<string, string>, status: number) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

type PasswordResetRequestDependencies = {
  rateLimit: (request: Request, identifier: string) => Promise<boolean>;
  findUser: (email: string) => Promise<{ id: string; email: string } | null>;
  issueToken: (userId: string) => Promise<{ id: string; token: string }>;
  sendEmail: (email: string, token: string) => Promise<void>;
  invalidateToken: (id: string) => Promise<void>;
  logFailure: (requestId: string, code: string) => void;
};

export function createPasswordResetRequestHandler(dependencies: PasswordResetRequestDependencies) {
  return async function POST(request: Request) {
    const requestId = randomUUID();
    let input: unknown;
    try {
      input = await request.json();
    } catch {
      return json({ error: 'Enter a valid email address.' }, 400);
    }

    const rawEmail = input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>).email
      : undefined;
    const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
    if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
      return json({ error: 'Enter a valid email address.' }, 400);
    }

    try {
      if (!await dependencies.rateLimit(request, email)) {
        return json({ error: 'Too many requests. Please wait before trying again.' }, 429);
      }
    } catch {
      dependencies.logFailure(requestId, 'PASSWORD_RESET_RATE_LIMIT_UNAVAILABLE');
      return json({ message: PASSWORD_RESET_REQUEST_MESSAGE, requestId }, 202);
    }

    try {
      const user = await dependencies.findUser(email);
      if (user) {
        const issued = await dependencies.issueToken(user.id);
        try {
          await dependencies.sendEmail(user.email, issued.token);
        } catch {
          try {
            await dependencies.invalidateToken(issued.id);
          } catch {
            // Never expose provider or database details to the requester.
          }
          dependencies.logFailure(requestId, 'PASSWORD_RESET_EMAIL_FAILED');
        }
      }
    } catch {
      dependencies.logFailure(requestId, 'PASSWORD_RESET_REQUEST_FAILED');
    }

    return json({ message: PASSWORD_RESET_REQUEST_MESSAGE, requestId }, 202);
  };
}

type PasswordResetCompletionDependencies = {
  rateLimit: (request: Request, identifier: string) => Promise<boolean>;
  completeReset: (token: string, password: string) => Promise<boolean>;
  logFailure: (requestId: string, code: string) => void;
};

export function createPasswordResetCompletionHandler(dependencies: PasswordResetCompletionDependencies) {
  return async function POST(request: Request) {
    const requestId = randomUUID();
    let input: unknown;
    try {
      input = await request.json();
    } catch {
      return json({ error: PASSWORD_RESET_INVALID_MESSAGE }, 400);
    }

    const body = input && typeof input === 'object' && !Array.isArray(input)
      ? input as Record<string, unknown>
      : {};
    const token = typeof body.token === 'string' ? body.token : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    try {
      if (!await dependencies.rateLimit(request, token)) {
        return json({ error: 'Too many attempts. Request a new reset link later.' }, 429);
      }
    } catch {
      dependencies.logFailure(requestId, 'PASSWORD_RESET_RATE_LIMIT_UNAVAILABLE');
      return json({ error: 'Password reset is temporarily unavailable. Please try again later.' }, 503);
    }

    if (!isValidPasswordResetToken(token)) {
      return json({ error: PASSWORD_RESET_INVALID_MESSAGE }, 400);
    }
    if (!isValidNewPassword(password)) {
      return json({ error: 'Use a password with at least 12 characters and no more than 72 UTF-8 bytes.' }, 400);
    }
    if (password !== confirmPassword) {
      return json({ error: 'The passwords do not match.' }, 400);
    }

    try {
      if (!await dependencies.completeReset(token, password)) {
        return json({ error: PASSWORD_RESET_INVALID_MESSAGE }, 400);
      }
    } catch {
      dependencies.logFailure(requestId, 'PASSWORD_RESET_COMPLETION_FAILED');
      return json({ error: 'Password reset is temporarily unavailable. Please try again later.' }, 503);
    }

    return json({ message: 'Your password has been reset. Sign in with your new password.' }, 200);
  };
}
