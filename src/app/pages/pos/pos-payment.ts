import { afterNextRender, Component, effect, ElementRef, inject, input, untracked, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { TouchField } from '../../shared/components/touch/touch-field';
import { TouchService } from '../../shared/components/touch/touch-service';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { PosBase } from './pos-base';

// The payment dialog of every POS design (Pay / F9): the methods, the amount handed over, quick cash notes, the
// payments taken, what is left or the change, and Save once the total is covered. Saving closes it (PosBase.saveOrder).
//   @if (payOpen()) { <app-pos-payment [pos]="this" /> }
@Component({
  selector: 'app-pos-payment',
  imports: [CommonModule, TranslocoDirective, TouchField, PricePipe],
  templateUrl: './pos-payment.html',
})
export class PosPayment {
  readonly pos = input.required<PosBase>();
  protected readonly touch = inject(TouchService);
  private readonly amountInput = viewChild<ElementRef<HTMLInputElement>>('amount');

  constructor() {
    afterNextRender(() => this.amountInput()?.nativeElement.focus());
    // The cart was emptied (cleared, saved, a new order): nothing left to pay
    effect(() => {
      if (this.pos().cartItems().length === 0) untracked(() => this.close());
    });
  }

  close(): void {
    this.pos().payOpen.set(false);
  }

  pick(methodId: number): void {
    this.pos().selectPayMethod(methodId);
    setTimeout(() => this.amountInput()?.nativeElement.focus());
  }

  // Enter: the amount typed is paid; with nothing left to pay, the order is saved
  enter(): void {
    const p = this.pos();
    if (p.isFullyPaid()) p.saveOrder(); else p.addPayment();
  }
}
