import { getSaved, putSaved } from './project.mjs';

const recordId = (provider) => 'service-key/' + provider;
const scope = (provider) => new TextEncoder().encode(recordId(provider));

export async function loadServiceCredentials(providers) {
  const entries = await Promise.all(providers.map(async (provider) => {
    const record = await getSaved(recordId(provider)).catch(() => null);
    if (!record) return null;
    try {
      const value = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: record.iv, additionalData: scope(provider) },
        record.key, record.data,
      );
      return [provider, new TextDecoder().decode(value)];
    } catch {
      return null;
    }
  }));
  return Object.fromEntries(entries.filter(Boolean));
}

export async function storeServiceCredential(provider, value) {
  if (!value) return putSaved(null, recordId(provider));
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: scope(provider) },
    key, new TextEncoder().encode(value),
  );
  await putSaved({ key, iv, data }, recordId(provider));
}
