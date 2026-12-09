-- India-first localization.
--
-- Money moves from integer minor units to PostgreSQL numeric/decimal with
-- explicit currency codes. Existing integer amounts are preserved by dividing
-- by 100; their currency values are intentionally left untouched. New Indian
-- demo records use INR explicitly.

-- Enums ---------------------------------------------------------------------

ALTER TYPE "ShipmentStatus" ADD VALUE IF NOT EXISTS 'PICKED_UP';
ALTER TYPE "ShipmentStatus" ADD VALUE IF NOT EXISTS 'DELAYED';
ALTER TYPE "ShipmentStatus" ADD VALUE IF NOT EXISTS 'RETURN_TO_ORIGIN';
ALTER TYPE "ShipmentStatus" ADD VALUE IF NOT EXISTS 'LOST';

ALTER TYPE "TicketCategory" ADD VALUE IF NOT EXISTS 'PAYMENT';
ALTER TYPE "TicketCategory" ADD VALUE IF NOT EXISTS 'PRODUCT_ISSUE';

CREATE TYPE "PaymentMethod" AS ENUM (
  'UPI',
  'CASH_ON_DELIVERY',
  'CREDIT_CARD',
  'DEBIT_CARD',
  'NET_BANKING',
  'WALLET',
  'NEFT',
  'IMPS'
);

CREATE TYPE "PaymentStatus" AS ENUM (
  'PENDING',
  'SUCCESS',
  'FAILED',
  'PARTIALLY_REFUNDED',
  'REFUNDED'
);

-- Localization and demo markers ---------------------------------------------

ALTER TABLE "Organization"
  ADD COLUMN "locale" VARCHAR(10) NOT NULL DEFAULT 'en-IN',
  ADD COLUMN "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  ADD COLUMN "country" VARCHAR(2) NOT NULL DEFAULT 'IN',
  ADD COLUMN "gstin" TEXT,
  ADD COLUMN "billingState" TEXT,
  ADD COLUMN "billingAddress" JSONB,
  ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Organization" ALTER COLUMN "timezone" SET DEFAULT 'Asia/Kolkata';

ALTER TABLE "User" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Customer"
  ADD COLUMN "gstin" TEXT,
  ADD COLUMN "address" JSONB,
  ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Shipment" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- Products: priceCents (integer minor units) -> price (numeric major units) --

ALTER TABLE "Product" RENAME COLUMN "priceCents" TO "price";
ALTER TABLE "Product"
  ALTER COLUMN "price" TYPE DECIMAL(12, 2) USING ("price"::numeric / 100);
ALTER TABLE "Product"
  ADD COLUMN "hsnCode" TEXT,
  ADD COLUMN "gstRate" DECIMAL(5, 2) NOT NULL DEFAULT 18,
  ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ALTER COLUMN "currency" SET DEFAULT 'INR';

-- Orders --------------------------------------------------------------------

ALTER TABLE "Order" RENAME COLUMN "totalCents" TO "total";
ALTER TABLE "Order"
  ALTER COLUMN "total" TYPE DECIMAL(14, 2) USING ("total"::numeric / 100);
ALTER TABLE "Order"
  ADD COLUMN "placeOfSupply" TEXT,
  ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Order" ALTER COLUMN "currency" SET DEFAULT 'INR';

ALTER TABLE "OrderItem" RENAME COLUMN "unitPriceCents" TO "unitPrice";
ALTER TABLE "OrderItem"
  ALTER COLUMN "unitPrice" TYPE DECIMAL(12, 2) USING ("unitPrice"::numeric / 100);
ALTER TABLE "OrderItem"
  ADD COLUMN "hsnCode" TEXT,
  ADD COLUMN "gstRate" DECIMAL(5, 2) NOT NULL DEFAULT 18;

-- Payments ------------------------------------------------------------------

CREATE TABLE "Payment" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "method" "PaymentMethod" NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "amount" DECIMAL(14, 2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "reference" TEXT NOT NULL,
  "provider" TEXT,
  "notes" TEXT,
  "paidAt" TIMESTAMP(3),
  "refundedAmount" DECIMAL(14, 2),
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");
CREATE INDEX "Payment_organizationId_status_createdAt_idx"
  ON "Payment"("organizationId", "status", "createdAt");
CREATE INDEX "Payment_organizationId_method_idx"
  ON "Payment"("organizationId", "method");
CREATE INDEX "Payment_orderId_idx" ON "Payment"("orderId");

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- GST-oriented invoices -----------------------------------------------------

CREATE TABLE "Invoice" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "invoiceNumber" TEXT NOT NULL,
  "invoiceDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "placeOfSupply" TEXT NOT NULL,
  "gstin" TEXT,
  "taxableAmount" DECIMAL(14, 2) NOT NULL,
  "cgst" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "sgst" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "igst" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "totalTax" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "totalAmount" DECIMAL(14, 2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "billingAddress" JSONB NOT NULL,
  "shippingAddress" JSONB NOT NULL,
  "notice" TEXT NOT NULL DEFAULT 'Demo invoice — not a tax document',
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Invoice_orderId_key" ON "Invoice"("orderId");
CREATE UNIQUE INDEX "Invoice_organizationId_invoiceNumber_key"
  ON "Invoice"("organizationId", "invoiceNumber");
CREATE INDEX "Invoice_organizationId_invoiceDate_idx"
  ON "Invoice"("organizationId", "invoiceDate");

ALTER TABLE "Invoice"
  ADD CONSTRAINT "Invoice_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invoice"
  ADD CONSTRAINT "Invoice_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Mark the known legacy seed organization as demonstration data. Currency is
-- deliberately not rewritten; only the seed procedure replaces demo records.
UPDATE "Organization" SET "isDemo" = true WHERE "slug" = 'northstar-supply';
