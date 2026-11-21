import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import { TouchKind, TouchService } from './touch-service';

// <input appTouch="number|discount|text">: in touch mode, the on-screen pad types into it (the device's own
// keyboard stays closed); the field's own (input), (change), keydown / keyup Enter handlers work as they are.
@Directive({
  selector: 'input[appTouch], textarea[appTouch]',
  host: {
    '(focus)': 'touch.attach(el, kind())',
    '(click)': 'touch.attach(el, kind())',
    '(blur)': 'touch.detach(el)',
  },
})
export class TouchField {
  protected readonly touch = inject(TouchService);
  protected readonly el = inject<ElementRef<HTMLInputElement | HTMLTextAreaElement>>(ElementRef).nativeElement;
  readonly kind = input<TouchKind>('text', { alias: 'appTouch' });
  private original: string | null = null;

  constructor() {
    this.original = this.el.getAttribute('inputmode');
    // Touch mode: no device keyboard over the pad
    effect(() => {
      if (this.touch.enabled()) this.el.setAttribute('inputmode', 'none');
      else if (this.original) this.el.setAttribute('inputmode', this.original);
      else this.el.removeAttribute('inputmode');
    });
  }
}
