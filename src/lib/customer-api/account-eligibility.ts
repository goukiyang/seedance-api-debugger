export function isInternalApiAccount(account: { account_type: string; role: string }) {
  return account.account_type === 'internal' && (account.role === 'user' || account.role === 'admin');
}
