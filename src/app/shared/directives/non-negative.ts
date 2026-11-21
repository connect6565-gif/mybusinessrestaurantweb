import { Directive, inject } from '@angular/core';
import { NgControl } from '@angular/forms';

// Keeps a number input at zero or above: the minus sign (and the exponent "e", which
// would let "-" back in) cannot be typed, the spinner stops at 0, and a pasted negative
// value is reset to 0. Pair it with Validators.min(0) on the form control.
@Directive({
  selector: 'input[type=number][appNonNegative]',
  host: {
    min: '0',
    '(keydown)': 'onKeyDown($event)',
    '(input)': 'onInput($event)',
  },
})
export class NonNegative {
  private readonly control = inject(NgControl, { self: true, optional: true });

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === '-' || event.key === 'e' || event.key === 'E') {
      event.preventDefault();
    }
  }

  onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (Number(input.value) < 0) {
      if (this.control?.control) {
        this.control.control.setValue(0);
      } else {
        input.value = '0';
      }
    }
  }
}
