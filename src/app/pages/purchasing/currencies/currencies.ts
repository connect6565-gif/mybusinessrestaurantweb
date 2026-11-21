import { Component, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { LandedCostService } from '../../../core/services/purchasing/landedcostservice';
import { Currency } from '../../../shared/interfaces/landed-cost';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Purchasing > Currencies: the currencies purchase orders, receivings and landed costs can be in. The rate is how much
// one unit is in the local currency: new documents start with it (each document keeps its own, changed there). The
// local currency (Settings) is 1 and always active; a currency used by documents is made inactive instead of deleted.
// Rows are edited in place and saved one by one.
@Component({
  selector: 'app-currencies',
  imports: [ToolbarBack, TranslocoDirective],
  templateUrl: './currencies.html',
})
export class Currencies implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(LandedCostService);
  private readonly transloco = inject(TranslocoService);

  readonly list = signal<Currency[]>([]);
  readonly draft = signal<Currency>(this.empty());
  readonly busy = signal(false);

  private empty(): Currency {
    return { currencyId: 0, currencyCode: '', nameEn: '', nameAr: '', symbol: '', decimalPlaces: 2, exchangeRate: 1, isBase: false, isActive: true };
  }

  ngOnInit(): void {
    this.service.currencies().subscribe({ next: (l) => this.list.set(l ?? []), error: (e) => this.showError(e) });
  }

  set<K extends keyof Currency>(id: number, field: K, value: Currency[K]): void {
    if (!id) { this.draft.update(c => ({ ...c, [field]: value })); return; }
    this.list.update(list => list.map(c => c.currencyId === id ? { ...c, [field]: value } : c));
  }

  save(c: Currency): void {
    if (!c.currencyCode.trim()) {
      this.notice.say(this.transloco.translate('currency.codeRequired'), 'warning');
      return;
    }
    if (!(c.nameEn ?? '').trim() && !(c.nameAr ?? '').trim()) {
      this.notice.say(this.transloco.translate('currency.nameRequired'), 'warning');
      return;
    }
    if (!c.isBase && !(Number(c.exchangeRate) > 0)) {
      this.notice.say(this.transloco.translate('currency.rateRequired'), 'warning');
      return;
    }
    this.run(this.service.saveCurrency({ ...c, exchangeRate: Number(c.exchangeRate), decimalPlaces: Number(c.decimalPlaces) || 0 }), (list) => {
      this.list.set(list);
      if (!c.currencyId) this.draft.set(this.empty());
      this.notice.say(this.transloco.translate('currency.saved'), 'success');
    });
  }

  async remove(c: Currency): Promise<void> {
    if (c.isBase || c.usedCount) return;
    if (!(await this.notice.ask(this.transloco.translate('currency.confirmDelete', { code: c.currencyCode }), { danger: true }))) return;
    this.run(this.service.deleteCurrency(c.currencyId), (list) => this.list.set(list));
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
