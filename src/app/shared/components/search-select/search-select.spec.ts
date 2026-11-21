import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { SearchOption, SearchSelect } from './search-select';

@Component({
  imports: [ReactiveFormsModule, SearchSelect],
  template: `<app-search-select [formControl]="control" [options]="options()" noneLabel="Not linked" noResultsText="No matches" />`,
})
class Host {
  control = new FormControl<number | null>(null);
  options = signal<SearchOption[]>([
    { id: 60, label: '101010001 - Petty Cash', searchText: 'Petty Cash صندوق النثرية', group: 'Other' },
    { id: 68, label: '201010001 - Local Suppliers', searchText: 'Local Suppliers الموردون المحليون', group: 'Other' },
    { id: 69, label: '201010002 - Foreign Suppliers', searchText: 'Foreign Suppliers', group: 'Other', disabled: true, hint: 'linked to ABC' },
  ]);
}

describe('SearchSelect', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const input = el.querySelector('input') as HTMLInputElement;
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const key = (k: string) => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
      fixture.detectChanges();
    };
    // "label" or "label | hint" per row (label and hint are separate elements)
    const rows = () => Array.from(el.querySelectorAll('li[role="option"]')).map(li =>
      Array.from(li.querySelectorAll('span')).map(s => s.textContent!.trim()).join(' | '));
    return { fixture, host: fixture.componentInstance, input, type, key, rows, el };
  }

  it('filters by account code', () => {
    const { type, rows } = setup();
    type('20101');
    expect(rows()).toEqual(['201010001 - Local Suppliers', '201010002 - Foreign Suppliers | linked to ABC']);
  });

  it('filters by any words of the name, in any order, and by the Arabic name', () => {
    const { type, rows } = setup();
    type('suppliers local');
    expect(rows()).toEqual(['201010001 - Local Suppliers']);
    type('المحليون');
    expect(rows()).toEqual(['201010001 - Local Suppliers']);
  });

  it('shows a message when nothing matches', () => {
    const { type, el } = setup();
    type('zzz');
    expect(el.textContent).toContain('No matches');
  });

  it('picks with the keyboard and skips disabled accounts', () => {
    const { host, type, key } = setup();
    type('suppliers');          // Local (enabled), Foreign (disabled)
    key('ArrowDown');           // stays on Local: Foreign cannot be picked
    key('Enter');
    expect(host.control.value).toBe(68);
  });

  it('does not pick a disabled account on click', () => {
    const { host, type, el, fixture } = setup();
    type('foreign');
    (el.querySelector('li[role="option"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(host.control.value).toBeNull();
  });

  it('shows the chosen account and can clear it', () => {
    const { host, input, fixture, el } = setup();
    host.control.setValue(60);
    fixture.detectChanges();
    expect(input.value).toBe('101010001 - Petty Cash');
    (el.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.control.value).toBeNull();
  });
});
