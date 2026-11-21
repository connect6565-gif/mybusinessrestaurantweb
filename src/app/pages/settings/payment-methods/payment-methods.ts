import { Component, inject, OnInit, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { environment } from '../../../core/environments/environment';
import { NoticeService } from '../../../core/services/notice/notice-service';

// A payment method (api/paymentmethods; Database/StoredProcedures/SP_PaymentMethods.sql)
export interface PaymentMethodRow {
  paymentMethodId: number;     // 0: new
  nameEn: string | null;
  nameAr: string | null;
  isPosEnabled: boolean;       // offered at the till (web and desktop / Android POS)
  posSortOrder: number;
  isShopEnabled?: boolean;
  isVoucherEnabled?: boolean;
  isSystem?: boolean;          // Cash, CashOnDelivery, Loyalty points, Insurance: their names stay
  used?: number;               // sales, returns, invoices, receipts and vouchers paid by it
}

// Settings > Payment methods: the methods the till offers (Cash, KNET, Visa, Mastercard ...), their names and order.
// Add a method for any other card or wallet; every method but Cash, Loyalty points and Insurance is a card payment
// (card sales in accounting, its own line on the X / Z reads). A used method is switched off, not deleted.
@Component({
  selector: 'app-payment-methods',
  imports: [TranslocoDirective],
  templateUrl: './payment-methods.html',
  host: { class: 'block' },
})
export class PaymentMethodsPanel implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly http = inject(HttpClient);
  private readonly transloco = inject(TranslocoService);
  private readonly url = `${environment.baseUrl}/api/paymentmethods`;

  readonly methods = signal<PaymentMethodRow[]>([]);
  readonly isSaving = signal(false);
  private nextNewId = -1;   // new rows until saved (sent as 0)

  ngOnInit(): void {
    this.http.get<PaymentMethodRow[]>(this.url).subscribe({
      next: (l) => this.methods.set(l ?? []),
      error: (e) => this.showError(e)
    });
  }

  add(): void {
    const order = Math.max(0, ...this.methods().map(m => m.posSortOrder)) + 1;
    this.methods.update(l => [...l, { paymentMethodId: this.nextNewId--, nameEn: '', nameAr: '', isPosEnabled: true, posSortOrder: order, used: 0 }]);
  }

  set<K extends 'nameEn' | 'nameAr' | 'isPosEnabled' | 'posSortOrder'>(id: number, field: K, value: PaymentMethodRow[K]): void {
    this.methods.update(l => l.map(m => m.paymentMethodId === id ? { ...m, [field]: value } : m));
  }

  isCod(m: PaymentMethodRow): boolean {
    return m.nameEn === 'CashOnDelivery';
  }

  save(): void {
    const list = this.methods();
    const problems: string[] = [];
    if (list.some(m => !(m.nameEn ?? '').trim())) problems.push(this.transloco.translate('settings.paymentMethods.nameRequired'));
    const names = list.map(m => (m.nameEn ?? '').trim().toLowerCase()).filter(n => n);
    const twice = names.find((n, i) => names.indexOf(n) !== i);
    if (twice) problems.push(this.transloco.translate('settings.paymentMethods.twice', { name: twice }));
    if (!list.some(m => m.isPosEnabled)) problems.push(this.transloco.translate('settings.paymentMethods.noneAtPos'));
    if (problems.length) { this.notice.warning(this.transloco.translate('settings.paymentMethods.checkTitle'), null, problems); return; }
    this.isSaving.set(true);
    this.http.post<PaymentMethodRow[]>(this.url, list.map(m => ({ ...m, paymentMethodId: Math.max(0, m.paymentMethodId) }))).subscribe({
      next: (l) => {
        this.isSaving.set(false);
        this.methods.set(l ?? []);
        this.notice.say(this.transloco.translate('settings.paymentMethods.saved'), 'success');
      },
      error: (e) => { this.isSaving.set(false); this.showError(e); }
    });
  }

  async remove(m: PaymentMethodRow): Promise<void> {
    if (m.paymentMethodId < 0) {
      this.methods.update(l => l.filter(x => x.paymentMethodId !== m.paymentMethodId));
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('settings.paymentMethods.confirmDelete', { name: m.nameEn }), { danger: true }))) return;
    this.http.delete<PaymentMethodRow[]>(`${this.url}/${m.paymentMethodId}`).subscribe({
      // rows added and not saved yet stay
      next: (l) => this.methods.set([...(l ?? []), ...this.methods().filter(x => x.paymentMethodId < 0)]),
      error: (e) => this.showError(e)
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
