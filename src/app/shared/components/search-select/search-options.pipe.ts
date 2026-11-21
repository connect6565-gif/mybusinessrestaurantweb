import { Pipe, PipeTransform } from '@angular/core';
import { SearchOption, toId } from './search-select';

// Any list as the options of an app-search-select, right in the template:
//   [options]="suppliers | searchOptions:'supplierId':'supplierName'"
// idKey / labelKey name the fields; searchKeys (optional) add text to search, e.g. the code or the other name.
// Ids that are digits become numbers; other ids (e.g. a user id) stay text.
// Some pages build their list anew on every check (a method, not a signal): while the options are the same,
// the same array is returned, so Angular does not see a change on every check (NG0100 in development).
@Pipe({ name: 'searchOptions' })
export class SearchOptionsPipe implements PipeTransform {
  private last: SearchOption[] = [];

  transform<T extends object>(list: T[] | null | undefined, idKey: keyof T & string, labelKey: keyof T & string,
                              ...searchKeys: (keyof T & string)[]): SearchOption[] {
    const options = (list ?? []).map(item => ({
      id: toId(item[idKey]) ?? '',
      label: String(item[labelKey] ?? ''),
      searchText: searchKeys.map(k => item[k] ?? '').join(' ')
    }));
    if (sameOptions(options, this.last)) return this.last;
    this.last = options;
    return options;
  }
}

// Like searchOptions, with a code shown before the name and searchable too ("S001 - Al Noor"):
//   [options]="suppliers | codeSearchOptions:'supplierId':'supplierCode':'supplierName':'supplierNameEn':'supplierNameAr'"
@Pipe({ name: 'codeSearchOptions' })
export class CodeSearchOptionsPipe implements PipeTransform {
  private last: SearchOption[] = [];

  transform<T extends object>(list: T[] | null | undefined, idKey: keyof T & string, codeKey: keyof T & string,
                              labelKey: keyof T & string, ...searchKeys: (keyof T & string)[]): SearchOption[] {
    const options = (list ?? []).map(item => {
      const code = String(item[codeKey] ?? '').trim();
      const name = String(item[labelKey] ?? '');
      return {
        id: toId(item[idKey]) ?? '',
        label: code ? `${code} - ${name}` : name,
        searchText: searchKeys.map(k => item[k] ?? '').join(' ')
      };
    });
    if (sameOptions(options, this.last)) return this.last;
    this.last = options;
    return options;
  }
}

export function sameOptions(a: SearchOption[], b: SearchOption[]): boolean {
  return a.length === b.length && a.every((o, i) =>
    o.id === b[i].id && o.label === b[i].label && o.searchText === b[i].searchText
    && o.disabled === b[i].disabled && o.hint === b[i].hint && o.group === b[i].group);
}
