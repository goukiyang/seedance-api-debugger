-- Additive only: existing task, key, ledger and work rows are unchanged.
-- CreateTable
CREATE TABLE "Model3DTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "quote_id" TEXT NOT NULL,
    "input_hash" TEXT NOT NULL,
    "input_json" TEXT NOT NULL,
    "asset_versions_json" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "stage" TEXT NOT NULL DEFAULT 'queued',
    "dry_run" BOOLEAN NOT NULL DEFAULT false,
    "max_tripo_credits" INTEGER NOT NULL,
    "points_per_credit" REAL NOT NULL,
    "estimated_credits" INTEGER NOT NULL,
    "frozen_cost" REAL NOT NULL,
    "freeze_snapshot" TEXT NOT NULL,
    "actual_cost" REAL,
    "tripo_credits" REAL,
    "refund_amount" REAL,
    "settled_at" DATETIME,
    "runner_id" TEXT,
    "lease_digest" TEXT,
    "lease_until" DATETIME,
    "claimed_at" DATETIME,
    "tripo_task_id" TEXT,
    "review_required" BOOLEAN NOT NULL DEFAULT false,
    "error_code" TEXT,
    "error_message" TEXT,
    "completion_hash" TEXT,
    "quote_feedback_json" TEXT,
    "completed_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Model3DVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "task_id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'glb',
    "storage_key" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Model3DVersion_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "Model3DTask" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Model3DTask_quote_id_key" ON "Model3DTask"("quote_id");

-- CreateIndex
CREATE INDEX "Model3DTask_status_lease_until_created_at_idx" ON "Model3DTask"("status", "lease_until", "created_at");

-- CreateIndex
CREATE INDEX "Model3DTask_user_id_created_at_idx" ON "Model3DTask"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "Model3DTask_user_id_request_id_key" ON "Model3DTask"("user_id", "request_id");

-- CreateIndex
CREATE INDEX "Model3DVersion_owner_id_created_at_idx" ON "Model3DVersion"("owner_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "Model3DVersion_task_id_format_key" ON "Model3DVersion"("task_id", "format");
