-- CreateTable
CREATE TABLE "ApiImageRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customer_id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "batch_id" TEXT NOT NULL,
    "quote_id" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "reserved_points" REAL NOT NULL,
    "day_key" TEXT NOT NULL,
    "month_key" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApiImageRequest_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "ApiCustomer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Additive only: existing keys and quotes stay video; older code ignores the new columns.
ALTER TABLE "ApiKey" ADD COLUMN "product" TEXT NOT NULL DEFAULT 'video';
ALTER TABLE "ApiQuote" ADD COLUMN "product" TEXT NOT NULL DEFAULT 'video';

-- CreateIndex
CREATE INDEX "ApiKey_customer_id_product_active_idx" ON "ApiKey"("customer_id", "product", "active");

-- CreateIndex
CREATE UNIQUE INDEX "ApiImageRequest_batch_id_key" ON "ApiImageRequest"("batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "ApiImageRequest_quote_id_key" ON "ApiImageRequest"("quote_id");

-- CreateIndex
CREATE INDEX "ApiImageRequest_customer_id_day_key_idx" ON "ApiImageRequest"("customer_id", "day_key");

-- CreateIndex
CREATE INDEX "ApiImageRequest_customer_id_month_key_idx" ON "ApiImageRequest"("customer_id", "month_key");

-- CreateIndex
CREATE INDEX "ApiImageRequest_customer_id_agent_id_id_idx" ON "ApiImageRequest"("customer_id", "agent_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApiImageRequest_customer_id_request_id_key" ON "ApiImageRequest"("customer_id", "request_id");

