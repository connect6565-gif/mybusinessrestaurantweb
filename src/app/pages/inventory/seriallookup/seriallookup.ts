import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LotService, SerialInfo } from '../../../core/services/Inventory/lotservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Inventory > Serial lookup: a serial number's product, where it is now (in stock at a location, or out) and its
// history - the documents it came in and went out with (receiving and supplier, sale and customer, transfers ...).
// An exact serial, else the serials starting with what was typed.
@Component({
  selector: 'app-seriallookup',
  imports: [ToolbarBack, TranslocoDirective, DatePipe],
  templateUrl: './seriallookup.html',
})
export class SerialLookup {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(LotService);
  private readonly transloco = inject(TranslocoService);

  readonly query = signal('');
  readonly results = signal<SerialInfo[] | null>(null);
  readonly loading = signal(false);

  search(): void {
    const serial = this.query().trim();
    if (!serial) {
      this.notice.say(this.transloco.translate('serials.enterSerial'), 'warning');
      return;
    }
    this.loading.set(true);
    this.service.lookupSerial(serial).subscribe({
      next: (list) => { this.loading.set(false); this.results.set(list ?? []); },
      error: (err) => {
        this.loading.set(false);
        if (err?.status === 403 && !err?.error?.message) return;
        this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }
}
