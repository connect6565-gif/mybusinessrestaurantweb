import { Component, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { TouchField } from '../../shared/components/touch/touch-field';
import { TouchService } from '../../shared/components/touch/touch-service';
import { WhatsAppService } from '../../core/services/whatsapp/whatsapp-service';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { PosBase } from './pos-base';
import { PosMember } from './pos-member';
import { PosPayment } from './pos-payment';

// The order side of every POS design: till and date, held orders, customer, the sale just saved (its change),
// [the cart, projected by the design that shows it here], totals and order discount, and the actions with Pay.
//   <app-pos-checkout [pos]="this"> ...cart... </app-pos-checkout>
@Component({
  selector: 'app-pos-checkout',
  imports: [CommonModule, ReactiveFormsModule, TranslocoDirective, TouchField, PricePipe, PosMember, PosPayment],
  templateUrl: './pos-checkout.html',
})
export class PosCheckout {
  readonly pos = input.required<PosBase>();
  protected readonly touch = inject(TouchService);
  protected readonly whatsApp = inject(WhatsAppService);
  readonly showHeld = signal(false);

  sendWhatsApp(id: number): void {
    this.whatsApp.send({ kind: 'ORDER', id, code: 'POS-' + id });
  }
}
