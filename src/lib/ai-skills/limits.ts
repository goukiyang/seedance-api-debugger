export const SKILL_IMPORT_MAX_KB = 512;
export const SKILL_IMPORT_MAX_BYTES = SKILL_IMPORT_MAX_KB * 1024;
export const SKILL_INSTRUCTION_MAX_CHARS = 128_000;

// Each byte of file text can occupy up to six bytes when escaped inside JSON.
export const SKILL_IMPORT_REQUEST_MAX_BYTES = SKILL_IMPORT_MAX_BYTES * 6 + 1024;
export const SKILL_EDIT_REQUEST_MAX_BYTES = 1024 * 1024;
