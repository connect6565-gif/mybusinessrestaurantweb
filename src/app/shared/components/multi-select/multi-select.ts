import { Component, computed, ElementRef, inject, input, model, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

export interface MultiSelectOption {
  id: string | number;
  label?: string | null;          // or the text key labelPrefix + id
}

// A dropdown list of checkboxes: the box shows "All", the names chosen (up to two) or "n selected"; the list opens
// with Select all / Clear all at the top. A click outside the list or Esc closes it.
//   <app-multi-select [options]="opts" [(selected)]="ids" [allLabel]="t('common.all')" />
//   <app-multi-select [options]="[{ id: 'RCV' }, ...]" labelPrefix="acctPost.types." [(selected)]="ids" />
@Component({
  selector: 'app-multi-select',
  imports: [TranslocoDirective],
  templateUrl: './multi-select.html',
  host: {
    class: 'block relative',
    '(document:click)': 'outside($event)',
    '(keydown.escape)': 'open.set(false)',
  },
})
export class MultiSelect {
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly options = input<MultiSelectOption[]>([]);
  readonly selected = model<(string | number)[]>([]);
  readonly labelPrefix = input<string | null>(null);   // the options' labels are the texts labelPrefix + id
  readonly allLabel = input<string | null>(null);      // shown when every option is chosen
  readonly placeholder = input<string | null>(null);   // shown when none is chosen
  readonly disabled = input(false);

  readonly open = signal(false);
  readonly chosen = computed(() => new Set(this.selected()));
  readonly picked = computed(() => this.options().filter(o => this.chosen().has(o.id)));
  readonly allPicked = computed(() => this.options().length > 0 && this.picked().length === this.options().length);

  // The label of an option (its own, else its text)
  label(o: MultiSelectOption, t: (key: string) => string): string {
    const prefix = this.labelPrefix();
    return o.label ?? (prefix ? t(prefix + o.id) : String(o.id));
  }

  toggleOpen(): void {
    if (!this.disabled()) this.open.update(v => !v);
  }

  toggle(id: string | number, on: boolean): void {
    const next = new Set(this.selected());
    if (on) next.add(id); else next.delete(id);
    // In the options' order
    this.selected.set(this.options().map(o => o.id).filter(x => next.has(x)));
  }

  selectAll(): void {
    this.selected.set(this.options().map(o => o.id));
  }

  clearAll(): void {
    this.selected.set([]);
  }

  outside(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }
}
