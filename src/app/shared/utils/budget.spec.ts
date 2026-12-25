import { BudgetAccount, matchBudgetRows, monthsOf, spreadEvenly } from './budget';

describe('budget', () => {
  const acc = (id: number, code: string): BudgetAccount => ({ accountId: id, accountCode: code, accountNameEn: 'A' + id, accountNameAr: null, block: 'E' });
  const months = ['2026-10', '2026-11', '2026-12'];
  const H = ['Account code', 'Account name', 'Section', ...months, 'Year total'];
  const run = (...rows: string[][]) => matchBudgetRows(rows, [acc(1, '5101'), acc(2, '5102')], months, (k) => k);

  it('lists the months of a year, across calendar years', () => {
    expect(monthsOf('2026-10-01T00:00:00', '2026-12-31')).toEqual(months);
    expect(monthsOf('2026-07-15', '2027-06-30').length).toBe(12);
  });

  it('spreads a year evenly, the rest in the last month', () => {
    expect(spreadEvenly(100000, 12).reduce((a, b) => a + b, 0)).toBe(100000);
    expect(spreadEvenly(100000, 3)).toEqual([33333, 33333, 33334]);
    expect(spreadEvenly(-1000, 3)).toEqual([-333, -333, -334]);
  });

  it('reads months, a year total to spread and amounts below 0; leaves out empty rows', () => {
    const r = run(['Budget 2026'], H, ['5101', '', '', '1.5', '', '-2', ''], ['5102', '', '', '', '', '', '100'], ['5103', '', '', '', '', '', '']);
    expect(r.headerProblem).toBeNull();
    expect(r.problems).toEqual([]);
    expect([...r.amounts]).toEqual([[1, [1500, 0, -2000]], [2, [33333, 33333, 33334]]]);
  });

  it('names the rows it cannot use', () => {
    const r = run(H, ['9', '', '', '1'], ['', '', '', '1'], ['5101', '', '', 'x'], ['5101', '', '', '1', '', '', '5'], ['5102', '', '', '1'], ['5102', '', '', '2']);
    expect(r.problems.map(p => [p.rowNo, p.problem])).toEqual([[2, 'notFound'], [3, 'noCode'], [4, 'badAmount'], [5, 'totalDiffers'], [7, 'twice']]);
  });

  it('refuses a file of another year or without the columns', () => {
    expect(run(['Account code', '2025-10'], ['5101', '1']).headerProblem).toBe('otherYear');
    expect(run(['5101', '1']).headerProblem).toBe('noHeader');
  });
});
