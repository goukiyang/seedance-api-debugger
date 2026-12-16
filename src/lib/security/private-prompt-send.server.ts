import 'server-only';
import { privatePromptIndex, privatePromptPolicy, privateOrigin, PrivatePromptError, type PrivateOrigin, assertPrivateOrigins } from './private-prompts.server';

export type PrivateSendIdentity = { endpoint: string; provider: string; credential: string; model: string };
export function privateCredentialSendOrigins(origins: PrivateOrigin[] = []) {
  if (origins.length) return origins;
  const credential = privateOrigin('provider-credential', 'outbound-provider');
  return credential ? [credential] : [];
}
export function privateCredentialVersion(provider: string, credential: string) {
  return privatePromptIndex('provider-credential', JSON.stringify([provider, credential]));
}

export async function privateCredentialFetch(identity: PrivateSendIdentity, init: RequestInit,
  transport: typeof fetch = fetch): Promise<Response> {
  const origins = privateCredentialSendOrigins();
  return origins.length ? privatePromptFetch(identity, origins, init, transport) : transport(identity.endpoint, init);
}
export function assertPrivateSend(identity: PrivateSendIdentity, origins: PrivateOrigin[], aiSkillText = false) {
  assertPrivateOrigins(origins);
  let url: URL;
  try { url = new URL(identity.endpoint); } catch { throw new PrivatePromptError(); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || !identity.credential) throw new PrivatePromptError();
  const version = privateCredentialVersion(identity.provider, identity.credential);
  const policy = privatePromptPolicy();
  const matchesDestination = (destination: NonNullable<typeof policy>['destinations'][number]) => destination.endpoint === url.href
    && destination.provider === identity.provider && destination.credentialVersion === version
    && destination.models.includes(identity.model);
  const credentialOnly = origins.every(origin => origin.kind === 'provider-credential' && origin.id === 'outbound-provider');
  const approved = ((!aiSkillText || credentialOnly) && policy?.destinations.some(matchesDestination))
    || (aiSkillText && policy?.aiSkillTextDestinations?.some(destination => matchesDestination(destination)
      && (credentialOnly || origins.every(origin => destination.groups.some(group =>
        group.kind === origin.kind && group.id === origin.id && group.ownerId === origin.ownerId)))));
  if (!approved) throw new PrivatePromptError();
}

// Keep the check adjacent to the actual transport; a UI selection is not approval.
export async function privatePromptFetch(identity: PrivateSendIdentity, origins: PrivateOrigin[], init: RequestInit,
  transport: typeof fetch = fetch, aiSkillText = false): Promise<Response> {
  assertPrivateSend(identity, origins, aiSkillText);
  const response = await transport(identity.endpoint, { ...init, redirect: 'error' });
  if (response.redirected || response.status >= 300 && response.status < 400
    || response.url && new URL(response.url).href !== new URL(identity.endpoint).href) {
    const error = new PrivatePromptError();
    error.deliveryAttempted = true;
    throw error;
  }
  return response;
}
