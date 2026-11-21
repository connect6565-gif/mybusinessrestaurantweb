import { Injectable, signal } from '@angular/core';

// What a field takes from the on-screen pad: digits, a discount ("10%" or an amount), or text
export type TouchKind = 'number' | 'discount' | 'text';

// A dialog with the pad (no field on the page: a quantity, a weight, a note)
export interface TouchAsk {
  kind: TouchKind;
  title: string;
  value: string;
  hint?: string | null;
  resolve: (value: string | null) => void;
}

// Touch mode of the POS (a touch screen, or chosen on the toolbar; remembered in this browser) and the on-screen
// pad: docked at the bottom for the field that has the focus (appTouch fields), or in a dialog (ask).
@Injectable({ providedIn: 'root' })
export class TouchService {
  private static readonly storageKey = 'mb.posTouch';

  readonly enabled = signal(TouchService.initial());
  // The field the docked pad types into (null: hidden)
  readonly field = signal<{ el: HTMLInputElement | HTMLTextAreaElement; kind: TouchKind } | null>(null);
  readonly asking = signal<TouchAsk | null>(null);

  private static initial(): boolean {
    try {
      const saved = localStorage.getItem(TouchService.storageKey);
      if (saved === '1' || saved === '0') return saved === '1';
    } catch { /* storage blocked */ }
    // A touch screen (finger, no mouse): on by default
    return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  }

  toggle(): void {
    const on = !this.enabled();
    this.enabled.set(on);
    if (!on) this.field.set(null);
    try { localStorage.setItem(TouchService.storageKey, on ? '1' : '0'); } catch { /* storage blocked */ }
  }

  // A field focused by the page itself (focusQuietly): its focus does not open the pad, a tap on it still does
  private quiet: HTMLElement | null = null;

  focusQuietly(el: HTMLInputElement | HTMLTextAreaElement | null): void {
    if (!el) return;
    this.quiet = el;
    el.focus();
    this.quiet = null;
  }

  attach(el: HTMLInputElement | HTMLTextAreaElement, kind: TouchKind): void {
    if (!this.enabled() || el.disabled || el.readOnly || el === this.quiet) return;
    this.field.set({ el, kind });
    // Not under the pad
    setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  }

  detach(el?: HTMLElement): void {
    const f = this.field();
    if (!f || (el && f.el !== el)) return;
    this.field.set(null);
  }

  // The pad in a dialog: the value typed (null: cancelled)
  ask(kind: TouchKind, title: string, value = '', hint: string | null = null): Promise<string | null> {
    return new Promise(resolve => this.asking.set({ kind, title, value, hint, resolve }));
  }

  answer(value: string | null): void {
    const a = this.asking();
    this.asking.set(null);
    a?.resolve(value);
  }
}
