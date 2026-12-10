import { Prisma } from '@prisma/client';

export type WorkVideoStorage = 'local' | 'api-private' | 'stored';

export function workVideoStorageSql(alias: 't' | 'video_source') {
  const task = Prisma.raw(alias);
  return Prisma.sql`CASE
    WHEN ${task}.source_type = 'customer_api' AND ${task}.local_video_path GLOB 'api-private://videos/?*' THEN 'api-private'
    WHEN ${task}.local_video_path GLOB '/videos/?*' THEN 'local'
    WHEN NULLIF(${task}.local_video_path, '') IS NULL AND NULLIF(${task}.public_video_url, '') IS NOT NULL
      AND ${task}.public_video_storage_provider IN ('r2','tos','local-public')
      AND ${task}.public_video_cached_at IS NOT NULL AND ${task}.public_video_file_size > 0 THEN 'stored'
    END`;
}
