CREATE TABLE IF NOT EXISTS "WorkVisibility" (
    "work_id" TEXT NOT NULL PRIMARY KEY,
    "audience" TEXT,
    "audience_changed_at" DATETIME,
    "recommendation_excluded" BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS "WorkProjectAudienceFence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "project_id" TEXT NOT NULL,
    "ceiling" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS "WorkProjectAudienceFence_project_id_created_at_idx"
ON "WorkProjectAudienceFence" ("project_id", "created_at");
CREATE TABLE IF NOT EXISTS "WorkFeedSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "owner_id" TEXT NOT NULL,
    "query_hash" TEXT NOT NULL,
    "pages_json" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS "WorkFeedSnapshot_expires_at_idx" ON "WorkFeedSnapshot" ("expires_at");
