-- Phase 1a: tenant foundation. Existing data becomes Tenant #1.
CREATE TABLE "Tenant" (
  "id" SERIAL NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");
INSERT INTO "Tenant" ("id","name","slug") VALUES (1, COALESCE((SELECT "value" FROM "Setting" WHERE "key" = 'storeName' LIMIT 1), 'My Pharmacy'), 'main');
SELECT setval(pg_get_serial_sequence('"Tenant"','id'), 1, true);

ALTER TABLE "Branch" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "User" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Category" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Medicine" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Batch" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "StockMovement" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Supplier" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Purchase" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Customer" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CashSession" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Sale" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "SaleReturn" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Expense" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "AuditLog" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "OnlineOrder" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "SupplierPayment" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "PurchaseReturn" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CustomerLedger" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "StockCount" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "StockTransfer" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "PrescriptionLog" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;

-- Global unique rules become per-tenant rules (no table or row is dropped)
DROP INDEX IF EXISTS "Branch_name_key";
CREATE UNIQUE INDEX "Branch_tenantId_name_key" ON "Branch"("tenantId", "name");
DROP INDEX IF EXISTS "Category_name_key";
CREATE UNIQUE INDEX "Category_tenantId_name_key" ON "Category"("tenantId", "name");
DROP INDEX IF EXISTS "Medicine_sku_key";
CREATE UNIQUE INDEX "Medicine_tenantId_sku_key" ON "Medicine"("tenantId", "sku");
DROP INDEX IF EXISTS "Medicine_barcode_key";
CREATE UNIQUE INDEX "Medicine_tenantId_barcode_key" ON "Medicine"("tenantId", "barcode");
DROP INDEX IF EXISTS "Supplier_name_key";
CREATE UNIQUE INDEX "Supplier_tenantId_name_key" ON "Supplier"("tenantId", "name");
DROP INDEX IF EXISTS "Customer_phone_key";
CREATE UNIQUE INDEX "Customer_tenantId_phone_key" ON "Customer"("tenantId", "phone");
DROP INDEX IF EXISTS "Sale_invoiceNo_key";
CREATE UNIQUE INDEX "Sale_tenantId_invoiceNo_key" ON "Sale"("tenantId", "invoiceNo");

CREATE INDEX "Branch_tenantId_idx" ON "Branch"("tenantId");
CREATE INDEX "User_tenantId_idx" ON "User"("tenantId");
CREATE INDEX "Category_tenantId_idx" ON "Category"("tenantId");
CREATE INDEX "Medicine_tenantId_idx" ON "Medicine"("tenantId");
CREATE INDEX "Batch_tenantId_idx" ON "Batch"("tenantId");
CREATE INDEX "StockMovement_tenantId_idx" ON "StockMovement"("tenantId");
CREATE INDEX "Supplier_tenantId_idx" ON "Supplier"("tenantId");
CREATE INDEX "Purchase_tenantId_idx" ON "Purchase"("tenantId");
CREATE INDEX "Customer_tenantId_idx" ON "Customer"("tenantId");
CREATE INDEX "CashSession_tenantId_idx" ON "CashSession"("tenantId");
CREATE INDEX "Sale_tenantId_idx" ON "Sale"("tenantId");
CREATE INDEX "SaleReturn_tenantId_idx" ON "SaleReturn"("tenantId");
CREATE INDEX "Expense_tenantId_idx" ON "Expense"("tenantId");
CREATE INDEX "AuditLog_tenantId_idx" ON "AuditLog"("tenantId");
CREATE INDEX "OnlineOrder_tenantId_idx" ON "OnlineOrder"("tenantId");
CREATE INDEX "SupplierPayment_tenantId_idx" ON "SupplierPayment"("tenantId");
CREATE INDEX "PurchaseReturn_tenantId_idx" ON "PurchaseReturn"("tenantId");
CREATE INDEX "CustomerLedger_tenantId_idx" ON "CustomerLedger"("tenantId");
CREATE INDEX "StockCount_tenantId_idx" ON "StockCount"("tenantId");
CREATE INDEX "StockTransfer_tenantId_idx" ON "StockTransfer"("tenantId");
CREATE INDEX "PrescriptionLog_tenantId_idx" ON "PrescriptionLog"("tenantId");
