import { Pipe, PipeTransform } from '@angular/core';
import { HrLookup } from '../interfaces/hr';
import { SearchOption } from '../components/search-select/search-select';

// The departments as the choices of a dropdown, like the other trees (categories, locations): each with its path
// ("Management › Accounting"), the ones under a department right after it, by code (one without a code last).
export function departmentPathOptions(list: HrLookup[]): SearchOption[] {
  const byId = new Map(list.map(d => [d.id, d]));
  const parentOf = (d: HrLookup) => byId.get(d.parentId ?? 0);
  const sorted = [...list].sort((a, b) => Number(!a.code) - Number(!b.code)
    || (a.code ?? '').localeCompare(b.code ?? '', 'en', { numeric: true }) || (a.name ?? '').localeCompare(b.name ?? ''));

  const options: SearchOption[] = [];
  const done = new Set<number>();
  const add = (d: HrLookup, above: string) => {
    if (done.has(d.id)) return;
    done.add(d.id);
    const path = above + (d.name || d.nameEn || d.nameAr || '');
    options.push({ id: d.id, label: path, searchText: [d.code, d.nameEn, d.nameAr].filter(Boolean).join(' ') });
    sorted.filter(x => parentOf(x) === d).forEach(x => add(x, path + ' › '));
  };
  sorted.filter(d => !parentOf(d)).forEach(d => add(d, ''));
  sorted.forEach(d => add(d, ''));   // whatever is left (a loop in old data) is still offered
  return options;
}

// A department and every department under it: what a department filter shows (as fn_HrDepartmentTree in the database)
export function departmentTreeIds(list: HrLookup[], id: number): Set<number> {
  const ids = new Set([id]);
  for (let size = 0; size !== ids.size;) {
    size = ids.size;
    for (const d of list) if (d.parentId && ids.has(d.parentId)) ids.add(d.id);
  }
  return ids;
}

// The same in a template: [options]="departments() | departmentPaths"
@Pipe({ name: 'departmentPaths' })
export class DepartmentPathsPipe implements PipeTransform {
  transform(list: HrLookup[] | null | undefined): SearchOption[] {
    return departmentPathOptions(list ?? []);
  }
}
