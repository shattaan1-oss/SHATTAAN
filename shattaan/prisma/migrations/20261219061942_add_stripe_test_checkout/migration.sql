CREATE TYPE "InventoryReservationStatus" AS ENUM ('ACTIVE', 'CONSUMED', 'RELEASED');

ALTER TABLE "Order"
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'usd',
  ADD COLUMN "stripeCheckoutSessionId" TEXT,
  ADD COLUMN "stripePaymentIntentId" TEXT,
  ADD COLUMN "checkoutIdempotencyKey" TEXT,
  ADD COLUMN "checkoutRequestHash" TEXT,
  ADD COLUMN "activeCheckoutCustomerId" TEXT,
  ADD COLUMN "inventoryReservationStatus" "InventoryReservationStatus",
  ADD COLUMN "reservationExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Order_stripeCheckoutSessionId_key" ON "Order"("stripeCheckoutSessionId");
CREATE UNIQUE INDEX "Order_stripePaymentIntentId_key" ON "Order"("stripePaymentIntentId");
CREATE UNIQUE INDEX "Order_checkoutIdempotencyKey_key" ON "Order"("checkoutIdempotencyKey");
CREATE UNIQUE INDEX "Order_activeCheckoutCustomerId_key" ON "Order"("activeCheckoutCustomerId");
CREATE INDEX "Order_reservationExpiresAt_inventoryReservationStatus_idx"
  ON "Order"("reservationExpiresAt", "inventoryReservationStatus");

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_activeCheckoutCustomerId_fkey"
  FOREIGN KEY ("activeCheckoutCustomerId") REFERENCES "Customer"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "StripeWebhookEvent" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StripeWebhookEvent_pkey" PRIMARY KEY ("id")
);
