// The one place that reads SESSION_SECRET for signing. The public placeholder
// below is never accepted while serving in production: a service started without
// its secret fails loudly instead of signing tokens anyone can forge.
const PUBLIC_PLACEHOLDER = 'dev-secret-change-in-production';

function servingProduction() {
  return process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build';
}

export function sessionSecret(): string {
  const value = process.env.SESSION_SECRET?.trim();
  if (value && value !== PUBLIC_PLACEHOLDER) return value;
  if (servingProduction()) throw new Error('SESSION_SECRET 未配置：生产环境拒绝使用公开默认值签名');
  return PUBLIC_PLACEHOLDER;
}

// A dedicated secret when configured, otherwise the session secret.
export function scopedSecret(dedicated: string | undefined): string {
  return dedicated?.trim() || sessionSecret();
}
