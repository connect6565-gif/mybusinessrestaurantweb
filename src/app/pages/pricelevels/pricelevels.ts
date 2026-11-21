import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { PriceLevel, SalesInvoiceService } from '../../core/services/sales/salesinvoiceservice';

import { NoticeService } from '../../core/services/notice/notice-service';
const EMPTY: PriceLevel = { priceLevelId: 0, priceLevelNameAr: '', priceLevelNameEn: '', isActive: true, sortOrder: 0 };

// Management > Price Lists: the wholesale price lists (e.g. Wholesale A / B; the PriceLevels table). Each customer
// is given one (customer page > Credit); Management > Wholesale Prices sets the prices of a list. A product without
// a price on the customer's list is sold at the unit's normal sell price.
@Component({
  selector: 'app-pricelevels',
  imports: [TranslocoDirective, RouterLink],
  templateUrl: './pricelevels.html',
})
export class Pricelevels implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(SalesInvoiceService);
  private readonly transloco = inject(TranslocoService);

  levels = signal<PriceLevel[]>([]);
  newLevel = signal<PriceLevel>({ ...EMPTY });
  busy = signal(false);

  ngOnInit(): void {
    this.service.priceLevels().subscribe({ next: (l) => this.levels.set(l ?? []), error: (e) => this.showError(e) });
  }

  set(id: number, field: keyof PriceLevel, value: any): void {
    this.levels.update(list => list.map(l => l.priceLevelId === id ? { ...l, [field]: value } : l));
  }

  setNew(field: keyof PriceLevel, value: any): void {
    this.newLevel.update(l => ({ ...l, [field]: value }));
  }

  save(l: PriceLevel): void {
    this.run(this.service.savePriceLevel({ ...l, sortOrder: Number(l.sortOrder) || 0 }), (list) => {
      this.levels.set(list);
      if (!l.priceLevelId) this.newLevel.set({ ...EMPTY });
    });
  }

  async remove(l: PriceLevel): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('priceLevels.confirmDelete', { name: l.priceLevelName }), { danger: true }))) return;
    this.run(this.service.deletePriceLevel(l.priceLevelId), (list) => this.levels.set(list));
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    this.busy.set(true);
    request.subscribe({
      next: (result) => { this.busy.set(false); done(result); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
