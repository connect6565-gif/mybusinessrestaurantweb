// The accounts that take entries: last-level (no account has them as its parent) and active (status 1). The only
// ones offered when an account is searched for or chosen; the server refuses the others on a voucher.
export function leafAccounts<T extends { accountId: number; accountParentId?: number | null; accountStatusId?: number | null }>(
  all: T[] | null | undefined): T[] {
  const list = all ?? [];
  const parents = new Set(list.map(a => a.accountParentId).filter((id): id is number => !!id));
  return list.filter(a => !parents.has(a.accountId) && (a.accountStatusId || 1) === 1);
}
