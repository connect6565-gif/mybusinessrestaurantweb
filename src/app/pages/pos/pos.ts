import { PosCustomerAccountView } from './pos-customer-account';
import { PosCheckout } from './pos-checkout';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';
import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { TouchField } from '../../shared/components/touch/touch-field';
import { TouchPad } from '../../shared/components/touch/touch-pad';
import { PosTerminalGate } from '../../shared/components/pos-terminal-gate/pos-terminal-gate';
import { PosBase } from './pos-base';
import { PricePipe } from '../../shared/pipes/price.pipe';

// Sales > POS: the list design (search and barcode). The sale logic is in PosBase, shared with
// the picture design (PosGrid).
@Component({
  selector: 'app-pos',
  imports: [ToolbarBack, PricePipe, CommonModule, ReactiveFormsModule, TranslocoDirective, PosTerminalGate, TouchField, TouchPad, PosCheckout, PosCustomerAccountView],
  templateUrl: './pos.html',
  styleUrl: './pos.css',
})
export class Pos extends PosBase {
}
