import { Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ShiftScope } from '../shift-scope';
import { ShiftScopePicker } from '../shift-scope-picker';
import { ShiftReadView } from '../shift-read-view';

// Sales > X Read: the sales not in a Z yet, of a location and optionally one user there.
// Changes nothing (xread or zread permission).
@Component({
  selector: 'app-xread',
  imports: [TranslocoDirective, ShiftScopePicker, ShiftReadView],
  templateUrl: './xread.html',
})
export class Xread extends ShiftScope {
  protected scopeChanged(): void {
    if (this.locationId()) this.loadX();
  }
}
