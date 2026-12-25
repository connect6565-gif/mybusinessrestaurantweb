import { matchVoucherRows, toFils } from './voucher-import';

describe('matchVoucherRows', () => {
  const acc = (id: number, code: string, en: string, ar: string) =>
    ({ accountId: id, accountCode: code, accountNameEn: en, accountNameAr: ar, accountTypeId: 1, accountStatusId: 1, accountBalance: 0 });
  const accounts = [acc(1, '1201010001', 'Cash', 'الصندوق'), acc(2, '4101010001', 'Sales', 'المبيعات'), acc(3, '007', 'Rent', 'الإيجار'), acc(4, '008', 'Rent', 'إيجار 2')];
  const centers = [{ costCenterId: 5, costCenterNameEn: 'Main branch', costCenterNameAr: 'الفرع الرئيسي', costCenterStatusId: 1 },
    { costCenterId: 6, costCenterNameEn: 'Closed', costCenterNameAr: 'مغلق', costCenterStatusId: 0 }];
  const H = ['Account code', 'Account name', 'Debit', 'Credit', 'Cost center', 'Description'];
  const run = (...sheet: string[][]) => matchVoucherRows(sheet, accounts, centers, (k) => k);
  const problem = (debit: string, credit = '') => run(H, ['1201010001', '', debit, credit]).rows[0]?.problem;

  it('matches the template, leaves out accounts without an amount and keeps the row numbers', () => {
    const r = run(H, ['1201010001', 'Cash', '12.500', '', 'main BRANCH', 'Opening'], [], ['007', 'Rent', '', '0'], ['4101010001', 'Sales', '', '12.5']);
    expect(r.skipped).toBe(1);
    expect(r.rows.map(x => [x.rowNo, x.account?.accountId, x.debit, x.credit, x.costCenterId, x.description, x.problem]))
      .toEqual([[2, 1, 12.5, 0, 5, 'Opening', null], [5, 2, 0, 12.5, null, '', null]]);
  });

  it('reads Arabic headers in any order below a title, and Arabic digits', () => {
    const r = run(['قيد افتتاحي'], [], ['البيان', 'دائن', 'مدين', 'رمز الحساب'], ['نقد', '', '١٢٫٢٥٠', '١٢٠١٠١٠٠٠١']);
    expect(r.rows[0]).toMatchObject({ rowNo: 4, debit: 12.25, description: 'نقد', problem: null });
    expect(r.rows[0].account?.accountId).toBe(1);
  });

  it('reads a file without a header row in the order of the template', () => {
    expect(run(['1201010001', 'Cash', '1', '']).rows[0]).toMatchObject({ rowNo: 1, debit: 1, problem: null });
  });

  it('finds the account by its shown text or by a name only one account has', () => {
    expect(run(H, ['1201010001 - Cash', '', '1']).rows[0].account?.accountId).toBe(1);
    expect(run(H, ['', 'المبيعات', '1']).rows[0].account?.accountId).toBe(2);
    expect(run(H, ['', 'Rent', '1']).rows[0].problem).toBe('nameTwice');
    expect(run(H, ['999', '', '1']).rows[0].problem).toBe('notFound');
    expect(run(H, ['', '', '100', '100']).rows[0].problem).toBe('noCode');
  });

  it('reads amounts and refuses the doubtful ones', () => {
    expect(run(H, ['007', '', '1,250.500']).rows[0].debit).toBe(1250.5);
    expect(run(H, ['007', '', '1,250,000']).rows[0].debit).toBe(1250000);
    expect(run(H, ['007', '', '12,5']).rows[0].debit).toBe(12.5);
    expect(run(H, ['007', '', '0.30000000000000004']).rows[0].debit).toBe(0.3);
    expect(problem('1,250')).toBe('comma');
    expect(problem('1.2345')).toBe('decimals');
    expect(problem('-5')).toBe('negative');
    expect(problem('abc')).toBe('badAmount');
    expect(problem('5', '5')).toBe('both');
  });

  it('refuses an unknown or inactive cost center', () => {
    expect(run(H, ['007', '', '1', '', 'Closed']).rows[0].problem).toBe('costCenter');
    expect(run(H, ['007', '', '1', '', '5']).rows[0].costCenterId).toBe(5);
  });

  it('adds up exactly in fils', () => {
    expect([0.1, 0.2, '0.005', null, ''].reduce((s: number, v) => s + toFils(v), 0)).toBe(305);
  });
});
