import { Prisma } from '@/generated/prisma/client';

export async function releaseInventoryReservation(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<boolean> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });
  if (!order) return false;

  const released = await tx.order.updateMany({
    where: {
      id: orderId,
      paymentStatus: 'pending',
      inventoryReservationStatus: 'ACTIVE',
    },
    data: {
      inventoryReservationStatus: 'RELEASED',
      activeCheckoutCustomerId: null,
      paymentStatus: 'failed',
      fulfillmentStatus: 'cancelled',
    },
  });

  if (released.count !== 1) return false;

  for (const item of order.items) {
    await tx.product.update({
      where: { id: item.productId },
      data: { stock: { increment: item.quantity } },
    });
  }

  return true;
}
