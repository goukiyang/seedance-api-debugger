ALTER TABLE "AiSkill" ADD COLUMN "original_author_id" TEXT;
ALTER TABLE "AiSkill" ADD COLUMN "deleted_at" DATETIME;
ALTER TABLE "AiSkill" ADD COLUMN "audience" TEXT NOT NULL DEFAULT 'private';
ALTER TABLE "AiSkill" ADD COLUMN "audience_project_id" TEXT;
ALTER TABLE "AiSkillGrant" ADD COLUMN "can_view_instruction" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AiSkillGrant" ADD COLUMN "can_copy_config" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AiSkillGrant" ADD COLUMN "can_edit_draft" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AiSkillRun" ADD COLUMN "test_fingerprint" TEXT;
CREATE INDEX "AiSkillRun_skill_id_test_fingerprint_status_idx" ON "AiSkillRun"("skill_id", "test_fingerprint", "status");

CREATE TABLE "AiSkillFavorite" (
    "skill_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("skill_id", "user_id"),
    CONSTRAINT "AiSkillFavorite_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "AiSkill"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiSkillFavorite_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AiSkillFavorite_user_id_created_at_idx" ON "AiSkillFavorite"("user_id", "created_at");

CREATE TABLE "AiPromptOptimization" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "version_id" TEXT NOT NULL,
    "request_key" TEXT NOT NULL,
    "request_digest" TEXT NOT NULL,
    "context_json" TEXT NOT NULL,
    "context_revision" TEXT NOT NULL,
    "chosen_skills_json" TEXT NOT NULL DEFAULT '[]',
    "model" TEXT NOT NULL,
    "reasoning_effort" TEXT,
    "provider_request" TEXT,
    "usage_json" TEXT,
    "status" TEXT NOT NULL DEFAULT 'running',
    "result_json" TEXT,
    "error" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" DATETIME,
    CONSTRAINT "AiPromptOptimization_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AiPromptOptimization_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "AiSkillVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AiPromptOptimization_user_id_request_key_key" ON "AiPromptOptimization"("user_id", "request_key");
CREATE INDEX "AiPromptOptimization_user_id_project_id_created_at_idx" ON "AiPromptOptimization"("user_id", "project_id", "created_at");

CREATE TABLE "AiPromptApplication" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "optimization_id" TEXT NOT NULL,
    "edited_prompt" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undone_at" DATETIME,
    CONSTRAINT "AiPromptApplication_optimization_id_fkey" FOREIGN KEY ("optimization_id") REFERENCES "AiPromptOptimization"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AiPromptApplication_optimization_id_created_at_idx" ON "AiPromptApplication"("optimization_id", "created_at");

CREATE TABLE "AiPromptGeneration" (
    "task_id" TEXT NOT NULL PRIMARY KEY,
    "application_id" TEXT NOT NULL,
    "edited_again" BOOLEAN NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "feedback_code" TEXT,
    "feedback_at" DATETIME,
    CONSTRAINT "AiPromptGeneration_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "AiPromptApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AiPromptGeneration_application_id_idx" ON "AiPromptGeneration"("application_id");
