import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { ShiftScope } from '../shift-scope';
import { ShiftScopePicker } from '../shift-scope-picker';
import { ShiftReadView } from '../shift-read-view';
import { ZReportListItem } from '../../../shared/interfaces/shift-read';
import { PricePipe } from '../../../shared/pipes/price.pipe';

// Sales > Z Read (zread permission): closes the open sales of a location - of one user there, or of
// all users - with the next Z number of the location; the totals are kept.
// Before closing, the screen shows what the Z will close (an X of the same scope).
@Component({
  selector: 'app-zread',
  imports: [PricePipe, CommonModule, TranslocoDirective, ShiftScopePicker, ShiftReadView],
  templateUrl: './zread.html',
})
export class Zread extends ShiftScope {
  countedCash = signal('');
  isClosing = signal(false);

  // History of the location: the chosen user's Zs, or all / whole-location only when "all users"
  history = signal<ZReportListItem[]>([]);
  historyLoading = signal(false);
  locationOnly = signal(false);

  protected scopeChanged(): void {
    this.countedCash.set('');
    if (this.locationId()) {
      this.loadX();
      this.loadHistory();
    } else {
      this.history.set([]);
    }
  }

  // The read on screen is a preview until it has a Z number
  isPreview(): boolean {
    return !this.read()?.zReportId;
  }

  backToPreview(): void {
    this.loadX();
  }

  // Closes the scope's open sales. The counted cash is optional.
  async closeZ(): Promise<void> {
    const id = this.locationId();
    if (!id || this.isClosing()) return;
    const text = this.countedCash().trim();
    const counted = text === '' ? null : Number(text);
    if (counted !== null && (!isFinite(counted) || counted < 0)) {
      this.notice.say(this.transloco.translate('shiftRead.messages.invalidCash'), 'warning');
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('shiftRead.messages.confirmZ', { location: this.scopeName() })))) return;

    this.isClosing.set(true);
    this.service.zClose(id, this.cashierId(), counted, this.terminalId()).subscribe({
      next: (z) => {
        this.isClosing.set(false);
        this.countedCash.set('');
        this.read.set(z);
        this.loadCashiers();   // open sales per user changed
        this.loadHistory();
        this.print(z);         // the Z is printed straight away
      },
      error: (err) => {
        this.isClosing.set(false);
        this.showError(err);
      }
    });
  }

  setLocationOnly(value: boolean): void {
    this.locationOnly.set(value);
    this.loadHistory();
  }

  loadHistory(): void {
    const id = this.locationId();
    if (!id) return;
    this.historyLoading.set(true);
    this.service.zList({
      locationId: id,
      cashierId: this.cashierId(),
      terminalId: this.terminalId(),
      locationOnly: !this.cashierId() && !this.terminalId() && this.locationOnly()
    }).subscribe({
      next: (list) => {
        this.historyLoading.set(false);
        this.history.set(list);
      },
      error: (err) => {
        this.historyLoading.set(false);
        console.error('Failed to load Z reads', err);
      }
    });
  }

  viewZ(item: ZReportListItem): void {
    this.service.zGet(item.zReportId).subscribe({
      next: (z) => this.read.set(z),
      error: (err) => this.showError(err)
    });
  }
}
