import { Component, computed, effect, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TouchKind, TouchService } from './touch-service';

const EN = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', '-'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', '.', '@', '/'],
];
const AR = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج', 'د'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ', 'ذ'],
];

// The on-screen pad of the POS (touch mode): a number pad (amounts, quantities, discounts with %) or a keyboard
// (English / Arabic), docked at the bottom for the focused appTouch field, or in a dialog for TouchService.ask.
// Its keys never take the focus, so the field keeps it and its own handlers run.
@Component({
  selector: 'app-touch-pad',
  imports: [TranslocoDirective],
  templateUrl: './touch-pad.html',
})
export class TouchPad {
  protected readonly touch = inject(TouchService);
  readonly lang = signal<'en' | 'ar'>(document.documentElement.lang?.startsWith('ar') ? 'ar' : 'en');
  readonly rows = computed(() => this.lang() === 'ar' ? AR : EN);
  // The dialog's own value
  readonly dialogValue = signal('');

  readonly dockKind = computed<TouchKind | null>(() => this.touch.field()?.kind ?? null);
  readonly numberKeys = ['7', '8', '9', '4', '5', '6', '1', '2', '3'];

  constructor() {
    effect(() => {
      const a = this.touch.asking();
      if (a) this.dialogValue.set(a.value);
    });
    // Room under the page for the docked pad
    effect(() => {
      const open = !!this.touch.field();
      document.body.style.paddingBottom = open ? (this.dockKind() === 'text' ? '18rem' : '16rem') : '';
    });
  }

  // ---- The docked pad: typed into the field ----
  press(key: string): void {
    const f = this.touch.field();
    if (!f) return;
    const el = f.el;
    if (f.kind !== 'text' && !this.allowed(el.value, key, f.kind)) return;
    if (el.type === 'number') {
      el.value = el.value + key;
    } else {
      const start = el.selectionStart ?? el.value.length, end = el.selectionEnd ?? el.value.length;
      el.value = el.value.slice(0, start) + key + el.value.slice(end);
      const at = start + key.length;
      el.setSelectionRange(at, at);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  backspace(): void {
    const f = this.touch.field();
    if (!f) return;
    const el = f.el;
    if (el.type === 'number') {
      el.value = el.value.slice(0, -1);
    } else {
      const start = el.selectionStart ?? el.value.length, end = el.selectionEnd ?? el.value.length;
      const from = start === end ? Math.max(0, start - 1) : start;
      el.value = el.value.slice(0, from) + el.value.slice(end);
      el.setSelectionRange(from, from);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  clear(): void {
    const f = this.touch.field();
    if (!f) return;
    f.el.value = '';
    f.el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // Enter: the field's change and Enter handlers (apply the discount, add the payment, search ...)
  enter(): void {
    const f = this.touch.field();
    if (!f) return;
    const el = f.el;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
    if (f.kind !== 'text') this.close();
  }

  close(): void {
    const f = this.touch.field();
    if (!f) return;
    f.el.dispatchEvent(new Event('change', { bubbles: true }));
    this.touch.detach();
    f.el.blur();
  }

  // ---- The dialog ----
  dialogPress(key: string): void {
    const a = this.touch.asking();
    if (!a || (a.kind !== 'text' && !this.allowed(this.dialogValue(), key, a.kind))) return;
    this.dialogValue.update(v => v + key);
  }

  dialogBack(): void {
    this.dialogValue.update(v => v.slice(0, -1));
  }

  // Digits, one decimal point, and for a discount one % at the end
  private allowed(current: string, key: string, kind: TouchKind): boolean {
    if (current.includes('%')) return false;
    if (key === '%') return kind === 'discount' && current.length > 0;
    if (key === '.') return !current.includes('.');
    return /^[0-9]+$/.test(key);
  }

  toggleLang(): void {
    this.lang.update(l => l === 'ar' ? 'en' : 'ar');
  }
}
