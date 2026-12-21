import { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { auth } from '@/../auth';
import { prisma } from '@/lib/prisma';
import { Order } from '@/types';
import { OrderSuccessView } from '@/components/views/OrderSuccessView';

export const metadata: Metadata = {
  title: 'Order Confirmation & Receipt | SHATTAAN',
  description: 'Official transaction receipt, fulfillment summary, and digital deliverable access for your SHATTAAN order.',
};

export default async function OrderSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; orderId?: string }>;
}) {
  const { id, orderId } = await searchParams;
  const orderReference = id || orderId;
  if (!orderReference) notFound();

  const session = await auth();
  const customerId = session?.user?.customerId;
  if (session?.user?.role === 'CUSTOMER' && !session.user.emailVerifiedAt) {
    redirect('/account/login?verification=required');
  }
  if (!customerId) {
    const callback = encodeURIComponent(`/order-success?id=${encodeURIComponent(orderReference)}`);
    redirect(`/account/login?callbackUrl=${callback}`);
  }

  const order = await prisma.order.findFirst({
    where: {
      customerId,
      OR: [{ id: orderReference }, { orderNumber: orderReference }],
    },
    include: { items: true, customer: true },
  });
  if (!order) notFound();

  const customer = order.customer;
  const initialOrder: Order = {
    id: order.id,
    orderNumber: order.orderNumber,
    date: order.createdAt.toISOString(),
    customer: {
      id: customer?.id,
      name: customer?.name ?? '',
      email: customer?.email ?? '',
      phone: customer?.phone ?? '',
      shippingAddress: order.shippingAddress as unknown as Order['customer']['shippingAddress'],
      billingAddress: order.billingAddress as unknown as Order['customer']['billingAddress'],
    },
    shippingAddress: order.shippingAddress as unknown as Order['shippingAddress'],
    items: order.items.map((item) => ({
      productId: item.productId,
      title: item.title,
      price: Number(item.price),
      image: item.image,
      selectedColor: item.selectedColor ?? undefined,
      selectedSize: item.selectedSize ?? undefined,
      quantity: item.quantity,
      isDigital: item.isDigital,
      downloadUrl: item.downloadUrl ?? undefined,
    })),
    subtotal: Number(order.subtotal),
    discount: Number(order.discount),
    shippingFee: Number(order.shippingFee),
    tax: Number(order.tax),
    total: Number(order.total),
    appliedPromoCode: order.appliedPromoCode ?? undefined,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    trackingNumber: order.trackingNumber ?? undefined,
    trackingCarrier: order.trackingCarrier ?? undefined,
    estimatedDeliveryDate: order.estimatedDeliveryDate?.toISOString().slice(0, 10),
    notes: order.notes ?? undefined,
  };

  return (
    <OrderSuccessView initialOrder={initialOrder} />
  );
}
