export const workWithdrawalKey = (viewerId: string) => `sd2:works:withdrawal:v1:${viewerId}`;

export function notifyWorkWithdrawal(viewerId: string, receipt: Record<string, unknown>) {
  if (receipt.kind !== 'lifecycle' || receipt.withdrawn !== true || typeof receipt.workId !== 'string' || typeof receipt.revision !== 'number') return;
  try {
    localStorage.setItem(workWithdrawalKey(viewerId), `${receipt.workId}:${receipt.revision}`);
  } catch { /* The committed operation already exists even if a tab cannot be notified. */ }
}
