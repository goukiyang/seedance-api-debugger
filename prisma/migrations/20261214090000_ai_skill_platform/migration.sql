-- CreateTable
CREATE TABLE "AiSkill" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "owner_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "definition_json" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "published_version_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "AiSkill_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AiSkill_published_version_id_fkey" FOREIGN KEY ("published_version_id") REFERENCES "AiSkillVersion" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiSkillVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "skill_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "source_revision" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "definition_json" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiSkillVersion_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "AiSkill" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiSkillGrant" (
    "skill_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("skill_id", "user_id"),
    CONSTRAINT "AiSkillGrant_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "AiSkill" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AiSkillGrant_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiSkillRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "skill_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "version_id" TEXT,
    "draft_revision" INTEGER,
    "request_key" TEXT NOT NULL,
    "request_digest" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "reported_model" TEXT,
    "status" TEXT NOT NULL DEFAULT 'running',
    "output" TEXT,
    "usage_json" TEXT,
    "provider_request" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" DATETIME,
    CONSTRAINT "AiSkillRun_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "AiSkill" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AiSkillRun_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AiSkillRun_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "AiSkillVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AiSkill_owner_id_updated_at_id_idx" ON "AiSkill"("owner_id", "updated_at", "id");

-- CreateIndex
CREATE INDEX "AiSkill_status_updated_at_id_idx" ON "AiSkill"("status", "updated_at", "id");

-- CreateIndex
CREATE INDEX "AiSkill_published_version_id_idx" ON "AiSkill"("published_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "AiSkillVersion_skill_id_number_key" ON "AiSkillVersion"("skill_id", "number");

-- CreateIndex
CREATE INDEX "AiSkillGrant_user_id_skill_id_idx" ON "AiSkillGrant"("user_id", "skill_id");

-- CreateIndex
CREATE INDEX "AiSkillRun_user_id_created_at_id_idx" ON "AiSkillRun"("user_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "AiSkillRun_skill_id_created_at_idx" ON "AiSkillRun"("skill_id", "created_at");

-- CreateIndex
CREATE INDEX "AiSkillRun_version_id_idx" ON "AiSkillRun"("version_id");

-- CreateIndex
CREATE UNIQUE INDEX "AiSkillRun_user_id_request_key_key" ON "AiSkillRun"("user_id", "request_key");
