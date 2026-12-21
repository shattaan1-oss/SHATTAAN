import { prisma } from '@/lib/prisma';
import { hashVerificationToken } from '@/lib/auth/verification';

export type VerificationResult = 'registration' | 'customer-claim' | 'email-change' | 'account-reverify';

export async function completeEmailVerification(token: string): Promise<VerificationResult | null> {
  const tokenHash = hashVerificationToken(token);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const challenge = await tx.emailVerificationChallenge.findFirst({
      where: { tokenHash, consumedAt: null, expiresAt: { gt: now } },
    });
    if (!challenge) return null;

    const consumed = await tx.emailVerificationChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) return null;

    if (challenge.purpose === 'REGISTRATION') {
      const pending = await tx.pendingRegistration.findUnique({ where: { id: challenge.targetId } });
      if (!pending || pending.expiresAt <= now || pending.email !== challenge.email) return null;

      const customerId = `cust-${crypto.randomUUID()}`;
      await tx.customer.create({
        data: {
          id: customerId,
          name: pending.name,
          email: pending.email,
          phone: pending.phone,
          emailVerifiedAt: now,
        },
      });
      await tx.user.create({
        data: {
          name: pending.name,
          email: pending.email,
          passwordHash: pending.passwordHash,
          role: 'CUSTOMER',
          customerId,
          emailVerifiedAt: now,
        },
      });
      await tx.pendingRegistration.delete({ where: { id: pending.id } });
      return 'registration';
    }

    if (challenge.purpose === 'CUSTOMER_CLAIM') {
      const claim = await tx.customerClaim.findUnique({
        where: { id: challenge.targetId },
        include: { customer: { include: { user: { select: { id: true } } } } },
      });
      if (
        !claim || claim.status !== 'EMAIL_PENDING' || claim.expiresAt <= now ||
        claim.email !== challenge.email || claim.customer.email.trim().toLowerCase() !== challenge.email
      ) return null;
      if (claim.customer.user) return null;

      await tx.customer.update({
        where: { id: claim.customerId },
        data: { emailVerifiedAt: now },
      });
      await tx.customerClaim.update({
        where: { id: claim.id },
        data: { status: 'PENDING_REVIEW', emailVerifiedAt: now },
      });
      return 'customer-claim';
    }

    if (challenge.purpose === 'ACCOUNT_REVERIFY') {
      const user = await tx.user.findUnique({
        where: { id: challenge.targetId },
        include: { customer: true },
      });
      if (!user || user.role !== 'CUSTOMER' || user.email !== challenge.email ||
          !user.customer || user.customer.email.trim().toLowerCase() !== challenge.email) return null;
      await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: now } });
      await tx.customer.update({ where: { id: user.customer.id }, data: { emailVerifiedAt: now } });
      return 'account-reverify';
    }

    const pendingChange = await tx.pendingEmailChange.findUnique({
      where: { id: challenge.targetId },
      include: { user: true, customer: true },
    });
    if (
      !pendingChange || pendingChange.expiresAt <= now ||
      pendingChange.email !== challenge.email ||
      pendingChange.user.customerId !== pendingChange.customerId
    ) return null;

    const [existingUser, existingCustomer] = await Promise.all([
      tx.user.findUnique({ where: { email: challenge.email }, select: { id: true } }),
      tx.customer.findUnique({ where: { email: challenge.email }, select: { id: true } }),
    ]);
    if ((existingUser && existingUser.id !== pendingChange.userId) ||
        (existingCustomer && existingCustomer.id !== pendingChange.customerId)) return null;

    await tx.user.update({
      where: { id: pendingChange.userId },
      data: { email: challenge.email, emailVerifiedAt: now },
    });
    await tx.customer.update({
      where: { id: pendingChange.customerId },
      data: { email: challenge.email, emailVerifiedAt: now },
    });
    await tx.pendingEmailChange.delete({ where: { id: pendingChange.id } });
    return 'email-change';
  });
}
