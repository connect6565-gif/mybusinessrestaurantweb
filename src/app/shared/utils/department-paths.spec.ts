import { departmentPathOptions, departmentTreeIds } from './department-paths';

describe('departmentPathOptions', () => {
  const dep = (id: number, code: string | null, name: string, parentId?: number | null) =>
    ({ id, code, nameEn: name, nameAr: null, name, isActive: true, parentId });
  const labels = (list: ReturnType<typeof dep>[]) => departmentPathOptions(list).map(o => o.label);

  it('shows each department with its path, in tree order by code', () => {
    expect(labels([dep(7, '0101', 'Accounting', 6), dep(9, '0103', 'Human resources', 6), dep(8, '0102', 'IT', 6), dep(6, '01', 'Management', null)]))
      .toEqual(['Management', 'Management › Accounting', 'Management › IT', 'Management › Human resources']);
  });

  it('goes as deep as the tree and keeps children under their parent whatever their code', () => {
    expect(labels([dep(7, 'NUR', 'Nursing', 6), dep(10, 'FIN', 'Finance', 5), dep(5, 'MGT', 'Management'), dep(6, 'MED', 'Medical', 5)]))
      .toEqual(['Management', 'Management › Finance', 'Management › Medical', 'Management › Medical › Nursing']);
  });

  it('is searchable by code', () => {
    expect(departmentPathOptions([dep(8, '0102', 'IT')])[0].searchText).toContain('0102');
  });

  it('shows the names when the API gives no parents, and never drops a department', () => {
    expect(labels([dep(2, null, 'B'), dep(1, null, 'A')])).toEqual(['A', 'B']);
    expect(labels([dep(1, '01', 'A', 99)])).toEqual(['A']);                          // parent not in the list
    expect(departmentPathOptions([dep(1, '01', 'A', 2), dep(2, '02', 'B', 1)]).length).toBe(2);   // a loop
  });
});

describe('departmentTreeIds', () => {
  const dep = (id: number, parentId?: number | null) => ({ id, code: null, nameEn: null, nameAr: null, isActive: true, parentId });

  it('gives the department and every one under it', () => {
    const list = [dep(5), dep(6, 5), dep(7, 6), dep(10, 5), dep(20)];
    expect([...departmentTreeIds(list, 5)].sort((a, b) => a - b)).toEqual([5, 6, 7, 10]);
    expect([...departmentTreeIds(list, 7)]).toEqual([7]);
    expect([...departmentTreeIds([], 7)]).toEqual([7]);                    // the list not loaded yet
    expect(departmentTreeIds([dep(1, 2), dep(2, 1)], 1).size).toBe(2);     // a loop
  });
});
