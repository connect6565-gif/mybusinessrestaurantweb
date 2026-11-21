import { Component, computed, ElementRef, HostListener, inject, input, output, signal, effect } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

// A month field that always shows and accepts MM-yyyy, whatever the computer's regional format (a native
// <input type="month"> shows the month the way the computer is set up). The value given and returned stays
// 'yyyy-MM' (or '' for none), as with <input type="month">. Typing accepts - / . as separators, a 2-digit year
// and MMyyyy; the calendar button opens a year with its 12 months.
//   <app-month-input [value]="month()" (valueChange)="setMonth($event)" />
@Component({
  selector: 'app-month-input',
  templateUrl: './month-input.html',
  host: { class: 'block min-w-0' },
})
export class MonthInput {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly transloco = inject(TranslocoService);

  value = input<string | null | undefined>(undefined);
  disabled = input(false);
  inputClass = input('w-full border rounded-lg px-2 py-1.5');
  placeholder = input('mm-yyyy');
  valueChange = output<string>();

  iso = signal('');              // yyyy-MM
  text = signal('');             // MM-yyyy
  invalid = signal(false);
  open = signal(false);
  year = signal(new Date().getFullYear());   // the year the month grid shows

  readonly months = computed(() => {
    const lang = this.transloco.getActiveLang() === 'ar' ? 'ar-u-nu-latn' : 'en';
    const name = new Intl.DateTimeFormat(lang, { month: 'short' });
    return Array.from({ length: 12 }, (_, i) => ({ number: i + 1, label: String(i + 1).padStart(2, '0'), name: name.format(new Date(2000, i, 1)) }));
  });

  constructor() {
    effect(() => {
      const v = this.value();
      if (v !== undefined) this.show(v ?? '');
    });
  }

  isCurrent(month: number): boolean {
    return this.iso() === `${this.year()}-${String(month).padStart(2, '0')}`;
  }

  isThisMonth(month: number): boolean {
    const now = new Date();
    return this.year() === now.getFullYear() && month === now.getMonth() + 1;
  }

  toggle(): void {
    if (this.disabled()) return;
    if (!this.open()) this.year.set(this.iso() ? +this.iso().substring(0, 4) : new Date().getFullYear());
    this.open.update(o => !o);
  }

  pick(month: number): void {
    this.open.set(false);
    this.invalid.set(false);
    this.set(`${this.year()}-${String(month).padStart(2, '0')}`);
  }

  // Typed text: taken when the box is left or Enter is pressed
  commit(raw: string): void {
    const text = (raw ?? '').trim();
    if (!text) {
      this.invalid.set(false);
      this.set('');
      return;
    }
    const iso = parseMonth(text);
    if (!iso) {
      this.invalid.set(true);   // keep what was typed, marked red, until it is a month
      return;
    }
    this.invalid.set(false);
    this.set(iso);
  }

  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.open.set(false);
  }

  private set(iso: string): void {
    const changed = iso !== this.iso();
    this.show(iso);
    if (changed) this.valueChange.emit(iso);
  }

  private show(iso: string): void {
    const m = (iso ?? '').substring(0, 7);
    this.iso.set(/^\d{4}-\d{2}$/.test(m) ? m : '');
    this.text.set(formatMonth(this.iso()));
  }
}

// 'yyyy-MM' -> 'MM-yyyy'
export function formatMonth(iso: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[2]}-${m[1]}` : '';
}

// 'MM-yyyy' (also / . or a space, a 2-digit year, MMyyyy / MMyy) -> 'yyyy-MM'; null when not a month
export function parseMonth(text: string): string | null {
  const t = (text ?? '').trim().replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  let m: number, y: number;
  const parts = t.split(/[-/.\s]+/);
  if (parts.length === 2 && parts.every(p => /^\d+$/.test(p))) {
    [m, y] = parts.map(Number);
  } else if (/^\d{6}$/.test(t) || /^\d{4}$/.test(t)) {
    m = +t.slice(0, 2); y = +t.slice(2);
  } else {
    return null;
  }
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || y < 1900 || y > 2999) return null;
  return `${y}-${String(m).padStart(2, '0')}`;
}
