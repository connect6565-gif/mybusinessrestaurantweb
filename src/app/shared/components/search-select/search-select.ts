import { Component, computed, DestroyRef, effect, ElementRef, forwardRef, HostListener, inject, input, output, signal, viewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

// An option's id: a number (most lists) or text (e.g. a user id)
export type SearchOptionId = number | string;

// One choice of a SearchSelect
export interface SearchOption {
  id: SearchOptionId;
  label: string;            // shown, and searched
  searchText?: string;      // extra text to search (e.g. the name in the other language)
  group?: string;           // heading the option is listed under
  disabled?: boolean;       // shown greyed out, cannot be picked
  hint?: string;            // small text after the label (e.g. why it is disabled)
}

// A dropdown you can type into: filters by every word typed (in any order) against the
// label and searchText. Works with formControlName / ngModel; the value is the option id or null.
//   <app-search-select formControlName="accountId" [options]="..." [placeholder]="..." [noneLabel]="..." />
// Or bound directly (signals): [selected] is the id shown, (picked) gives the id chosen (null = none).
//   <app-search-select [options]="list | searchOptions:'locationId':'locationName'" [selected]="locationId()" (picked)="locationId.set($event)" />
@Component({
  selector: 'app-search-select',
  templateUrl: './search-select.html',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SearchSelect), multi: true }],
})
export class SearchSelect implements ControlValueAccessor {
  private readonly host = inject(ElementRef<HTMLElement>);

  options = input<SearchOption[]>([]);
  placeholder = input('');
  noneLabel = input('');             // the "nothing chosen" entry; empty = no such entry
  noResultsText = input('No matches');
  clearTitle = input('Clear');
  maxResults = input(200);           // keeps long lists fast; type more to narrow
  selected = input<SearchOptionId | null | undefined>(undefined);   // bound directly instead of a form control
  disabled = input(false);
  picked = output<any>();             // the id chosen, null = none

  value = signal<SearchOptionId | null>(null);
  query = signal('');
  open = signal(false);
  active = signal(-1);                // highlighted row (keyboard)
  private formDisabled = signal(false);
  readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  constructor() {
    effect(() => {
      const s = this.selected();
      if (s !== undefined) this.value.set(toId(s));
    });
  }

  private readonly inputEl = viewChild<ElementRef<HTMLInputElement>>('box');
  private readonly listEl = viewChild<ElementRef<HTMLElement>>('list');

  readonly selectedOption = computed(() => this.options().find(o => o.id === this.value()) ?? null);

  // The rows of the open list: matching options, grouped, after the "none" entry
  readonly rows = computed(() => {
    const words = normalize(this.query()).split(' ').filter(Boolean);
    const matches = this.options().filter(o => {
      const text = normalize(`${o.label} ${o.searchText ?? ''}`);
      return words.every(w => text.includes(w));
    }).slice(0, this.maxResults());

    const rows: { option: SearchOption | null; group?: string }[] = [];
    if (this.noneLabel() && words.length === 0) rows.push({ option: null });
    let lastGroup: string | undefined;
    for (const option of matches) {
      rows.push({ option, group: option.group !== lastGroup ? option.group : undefined });
      lastGroup = option.group;
    }
    return rows;
  });

  // What the box shows: the search text while open, the chosen label while closed
  readonly display = computed(() => this.open() ? this.query() : (this.selectedOption()?.label ?? ''));

  private onChange: (value: SearchOptionId | null) => void = () => {};
  private onTouched: () => void = () => {};

  // ---- ControlValueAccessor ----
  writeValue(value: SearchOptionId | null): void {
    this.value.set(toId(value));
  }
  registerOnChange(fn: (value: SearchOptionId | null) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }

  // ---- Interaction ----
  // The open list floats over the page (fixed), so a card that clips its content (overflow-hidden) does not
  // cut it off; it opens upwards when there is not room for it below the box.
  readonly listPos = signal<{ left: number; width: number; top: number | null; bottom: number | null }>(
    { left: 0, width: 0, top: 0, bottom: null });

  private place(): void {
    const box = this.inputEl()?.nativeElement;
    if (!box) return;
    const r = box.getBoundingClientRect();
    const listHeight = 288 + 8;   // max-h-72 and the gap
    const below = window.innerHeight - r.bottom;
    const up = below < listHeight && r.top > below;
    this.listPos.set({
      left: r.left,
      width: r.width,
      top: up ? null : r.bottom + 4,
      bottom: up ? window.innerHeight - r.top + 4 : null,
    });
  }

  // Keep the list with the box while the page (or a scrolling panel: scroll does not bubble, hence the
  // capturing listener) scrolls or the window resizes
  private readonly follow = (event: Event) => {
    if (!this.open()) return;
    if (event.type === 'scroll' && this.listEl()?.nativeElement.contains(event.target as Node)) return;   // the list itself
    this.place();
  };
  private readonly listenViewport = (() => {
    document.addEventListener('scroll', this.follow, true);
    window.addEventListener('resize', this.follow);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('scroll', this.follow, true);
      window.removeEventListener('resize', this.follow);
    });
  })();

  openList(): void {
    if (this.isDisabled() || this.open()) return;
    this.query.set('');
    this.place();
    this.open.set(true);
    // Highlight the current choice
    const index = this.rows().findIndex(r => (r.option?.id ?? null) === this.value());
    this.active.set(index);
    setTimeout(() => this.scrollToActive());
  }

  close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.query.set('');
    this.onTouched();
  }

  onInput(text: string): void {
    this.query.set(text);
    if (!this.open()) this.place();
    this.open.set(true);
    this.active.set(this.firstEnabled(0, 1));
  }

  choose(option: SearchOption | null): void {
    if (option?.disabled) return;
    const id = option?.id ?? null;
    if (id !== this.value()) {
      this.value.set(id);
      this.onChange(id);
      this.picked.emit(id);
    }
    this.close();
    this.inputEl()?.nativeElement.blur();
  }

  clear(event: Event): void {
    event.stopPropagation();
    this.choose(null);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (this.isDisabled()) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!this.open()) { this.openList(); return; }
        this.move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (this.open()) this.move(-1);
        break;
      case 'Enter':
        if (this.open()) {
          event.preventDefault();   // do not submit the form
          const row = this.rows()[this.active()];
          if (row) this.choose(row.option);
        }
        break;
      case 'Escape':
        if (this.open()) {
          event.preventDefault();
          this.close();
        }
        break;
      case 'Tab':
        this.close();
        break;
    }
  }

  // Close when clicking anywhere else
  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  private move(step: number): void {
    const next = this.firstEnabled(this.active() + step, step);
    if (next >= 0) {
      this.active.set(next);
      this.scrollToActive();
    }
  }

  // The first row from `start` in direction `step` that can be picked; -1 if none
  private firstEnabled(start: number, step: number): number {
    const rows = this.rows();
    for (let i = start; i >= 0 && i < rows.length; i += step) {
      if (!rows[i].option?.disabled) return i;
    }
    return -1;
  }

  private scrollToActive(): void {
    const item = this.listEl()?.nativeElement.querySelector<HTMLElement>(`[data-row="${this.active()}"]`);
    item?.scrollIntoView({ block: 'nearest' });
  }
}

// An id as the options hold it: null for none, digits as a number (a form may hold "5"), other text as is
export function toId(value: unknown): SearchOptionId | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return value;
  const text = String(value);
  return /^-?\d+$/.test(text) ? Number(text) : text;
}

// Lower case; Arabic letter variants folded (أ إ آ -> ا, ة -> ه, ى -> ي); extra spaces removed
function normalize(text: string): string {
  return (text ?? '')
    .toLocaleLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ً-ْ]/g, '')   // Arabic diacritics
    .replace(/\s+/g, ' ')
    .trim();
}
