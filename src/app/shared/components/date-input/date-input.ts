import { Component, ElementRef, computed, forwardRef, input, output, signal, viewChild, effect } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

// A date field that always shows and accepts dd-MM-yyyy, whatever the browser's or the computer's regional
// format (a native <input type="date"> shows the date the way the computer is set up, which a page cannot change).
// The value given and returned stays 'yyyy-MM-dd' (or '' for no date), as with <input type="date">, so the pages
// and the API are unchanged. Typing accepts - / . as separators, 2-digit years and ddMMyyyy; the calendar button
// opens the browser's own date picker.
//   <app-date-input [value]="dateFrom()" (valueChange)="dateFrom.set($event)" />
//   <app-date-input formControlName="dateFrom" />
@Component({
  selector: 'app-date-input',
  templateUrl: './date-input.html',
  host: { class: 'block min-w-0' },
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DateInput), multi: true }],
})
export class DateInput implements ControlValueAccessor {
  value = input<string | null | undefined>(undefined);
  disabled = input(false);
  inputClass = input('w-full border rounded-lg px-2 py-1.5');
  placeholder = input('dd-mm-yyyy');
  // No width class (w-…) given: a compact box, with the calendar button right at its end
  readonly compact = computed(() => !/(^|\s)!?w-/.test(this.inputClass()));
  valueChange = output<string>();

  private readonly picker = viewChild<ElementRef<HTMLInputElement>>('picker');

  iso = signal('');               // the value, yyyy-MM-dd
  text = signal('');              // what the box shows
  invalid = signal(false);
  private formDisabled = signal(false);
  readonly isDisabled = () => this.disabled() || this.formDisabled();

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  constructor() {
    // [value] given by the page
    effect(() => {
      const v = this.value();
      if (v !== undefined) this.show(v ?? '');
    });
  }

  // ---- ControlValueAccessor (formControlName / ngModel) ----
  writeValue(value: string | null): void {
    this.show(value ?? '');
  }
  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }

  // Typed text: taken when the box is left or Enter is pressed
  commit(raw: string): void {
    const text = (raw ?? '').trim();
    if (!text) {
      this.invalid.set(false);
      this.set('');
      return;
    }
    const iso = parseDate(text);
    if (!iso) {
      this.invalid.set(true);   // keep what was typed, marked red, until it is a date
      return;
    }
    this.invalid.set(false);
    this.set(iso);
  }

  // The browser's date picker
  openPicker(): void {
    if (this.isDisabled()) return;
    const el = this.picker()?.nativeElement;
    if (!el) return;
    el.value = this.iso();
    try {
      (el as any).showPicker ? (el as any).showPicker() : el.click();
    } catch {
      el.click();
    }
  }

  picked(value: string): void {
    if (value) {
      this.invalid.set(false);
      this.set(value);
    }
  }

  blurred(raw: string): void {
    this.commit(raw);
    this.onTouched();
  }

  private set(iso: string): void {
    const changed = iso !== this.iso();
    this.show(iso);
    if (changed) {
      this.onChange(iso);
      this.valueChange.emit(iso);
    }
  }

  private show(iso: string): void {
    const day = (iso ?? '').substring(0, 10);
    this.iso.set(/^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '');
    this.text.set(formatDate(this.iso()));
  }
}

// 'yyyy-MM-dd' -> 'dd-MM-yyyy'
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

// 'dd-MM-yyyy' (also / or . and 2-digit years, or ddMMyyyy / ddMMyy) -> 'yyyy-MM-dd'; null when not a real date
export function parseDate(text: string): string | null {
  const t = (text ?? '').trim().replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  let d: number, m: number, y: number;
  const parts = t.split(/[-/.\s]+/);
  if (parts.length === 3 && parts.every(p => /^\d+$/.test(p))) {
    [d, m, y] = parts.map(Number);
  } else if (/^\d{8}$/.test(t)) {
    d = +t.slice(0, 2); m = +t.slice(2, 4); y = +t.slice(4);
  } else if (/^\d{6}$/.test(t)) {
    d = +t.slice(0, 2); m = +t.slice(2, 4); y = +t.slice(4);
  } else {
    return null;
  }
  if (y < 100) y += 2000;
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
