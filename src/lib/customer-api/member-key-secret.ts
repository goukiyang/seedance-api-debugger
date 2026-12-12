import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { sessionSecret } from '@/lib/security/session-secret';
import { CustomerApiError, type ApiTx } from './auth';

export const memberKeySecretSetting = (keyId: string) => `member_api_key_secret:v1:${keyId}`;
const encryptionKey = () => createHash('sha256').update(`${sessionSecret()}:member-api-key:v1`).digest();
const binding = (ownerId: string, keyId: string) => Buffer.from(JSON.stringify(['member-api-key:v1', ownerId, keyId]));

export async function saveMemberKeySecret(tx: ApiTx, ownerId: string, keyId: string, token: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce);
  cipher.setAAD(binding(ownerId, keyId));
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const value_json = ['v1', nonce.toString('base64url'), ciphertext.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
  await tx.platformSetting.upsert({ where: { key: memberKeySecretSetting(keyId) },
    create: { key: memberKeySecretSetting(keyId), value_json, updated_by: ownerId },
    update: { value_json, updated_by: ownerId } });
}

export async function readMemberKeySecret(tx: ApiTx, ownerId: string, keyId: string) {
  const saved = await tx.platformSetting.findUnique({ where: { key: memberKeySecretSetting(keyId) }, select: { value_json: true } });
  if (!saved) throw new CustomerApiError('KEY_ORIGINAL_REQUIRED', '此 Key 尚未留存原文，请补录原 Key 后复制。', 409);
  try {
    const [version, nonce, ciphertext, tag] = saved.value_json.split('.');
    if (version !== 'v1') throw new Error();
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(nonce, 'base64url'));
    decipher.setAAD(binding(ownerId, keyId));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    throw new CustomerApiError('KEY_COPY_UNAVAILABLE', '暂时无法取回 Key，可核对并补录原 Key，不需要重新领取。', 409);
  }
}
