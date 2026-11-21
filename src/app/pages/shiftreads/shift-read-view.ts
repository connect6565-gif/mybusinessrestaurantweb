import { Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { ShiftRead } from '../../shared/interfaces/shift-read';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

// One X or Z read on screen (totals, payments, cashiers). `preview`: an X shown on the Z screen
// as "what the Z will close".
@Component({
  selector: 'app-shift-read-view',
  imports: [ToolbarBack, PricePipe, CommonModule, TranslocoDirective],
  templateUrl: './shift-read-view.html',
})
export class ShiftReadView {
  readonly read = input.required<ShiftRead>();
  readonly preview = input(false);
  readonly print = output<void>();
}
