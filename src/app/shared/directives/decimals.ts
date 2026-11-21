import { afterNextRender, Directive, effect, ElementRef, inject, input } from '@angular/core';
import { NgControl } from '@angular/forms';
import { DecimalsService, PriceKind } from '../../core/services/settings/decimals-service';

// A price input that follows the decimal places of Settings: the spinner steps by that much (0.01 for
// 2 decimals), a typed value is rounded to it, and the box shows all the decimals (150 -> 150.000)
// when it is left and whenever the form sets a value (not while typing).
//   <input type="number" formControlName="itemCost" appDecimals="purchase">
//   <input type="number" appDecimals="sell" [value]="x | priceInput" (change)="...">   (the page rounds what it keeps)
@Directive({
  selector: 'input[appDecimals]',
  host: {
    '[attr.step]': 'decimals.step(kind())',
    '(change)': 'onChange()',
    '(blur)': 'show()',
  },
})
export class Decimals {
  readonly appDecimals = input<PriceKind | ''>('sell');
  protected readonly decimals = inject(DecimalsService);
  private readonly control = inject(NgControl, { self: true, optional: true });
  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef);

  constructor() {
    afterNextRender(() => {
      this.show();
      // Every value the form writes into the box (loading a document, picking a product, even with
      // emitEvent false) is shown with its decimals: the control's writeValue is followed by show()
      const accessor = this.control?.valueAccessor;
      if (accessor) {
        const write = accessor.writeValue.bind(accessor);
        accessor.writeValue = (value: unknown) => { write(value); this.show(); };
      }
    });
    // The setting loaded or changed: shown again
    effect(() => {
      this.decimals.digits(this.kind());
      queueMicrotask(() => this.show());
    });
  }

  protected kind(): PriceKind {
    return this.appDecimals() || 'sell';
  }

  onChange(): void {
    const raw = this.el.nativeElement.value;
    if (raw === '' || raw === null) return;
    const rounded = this.decimals.round(Number(raw), this.kind());
    if (Number(raw) !== rounded && this.control?.control) {
      this.control.control.setValue(rounded);
    }
    this.show();
  }

  // The box with all the decimals, e.g. 150.000 (empty stays empty; not while it is being typed in)
  show(): void {
    const box = this.el.nativeElement;
    if (box.value === '' || document.activeElement === box) return;
    const n = Number(box.value);
    if (!isFinite(n)) return;
    const text = this.decimals.round(n, this.kind()).toFixed(this.decimals.digits(this.kind()));
    if (box.value !== text) box.value = text;
  }
}
