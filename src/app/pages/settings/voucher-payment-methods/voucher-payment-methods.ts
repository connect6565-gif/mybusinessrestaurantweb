import { Component, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Voucherservice } from '../../../core/services/finance/voucherservice';
import { Accountservice } from '../../../core/services/finance/accountservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { VoucherPaymentMethod } from '../../../shared/interfaces/journal-voucher';

// Settings > Receipt & payment vouchers: the payment methods offered on receipt / payment vouchers and, for each,
// the account type of the cash / bank accounts offered (one for receipts, one for payments; empty: the cash and bank
// accounts). E.g. Cash -> Cash Fund, KNET / bank transfer -> Bank.
@Component({
  selector: 'app-voucher-payment-methods',
  imports: [TranslocoDirective],
  templateUrl: './voucher-payment-methods.html',
  host: { class: 'block' },
})
export class VoucherPaymentMethodsPanel implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly voucherService = inject(Voucherservice);
  private readonly accountService = inject(Accountservice);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  methods = signal<VoucherPaymentMethod[]>([]);
  accountTypes = signal<{ accountTypeId: number; accountTypeName: string }[]>([]);
  isSaving = signal(false);

  ngOnInit(): void {
    this.voucherService.paymentMethods().subscribe({
      next: (res) => this.methods.set(res ?? []),
      error: (err) => console.error('Failed to load the payment methods', err)
    });
    this.accountService.accountTypes().subscribe({
      next: (res) => this.accountTypes.set(res ?? []),
      error: (err) => console.error('Failed to load the account types', err)
    });
  }

  name(m: VoucherPaymentMethod): string {
    return this.language.current() === 'ar' ? (m.nameAr || m.nameEn || '') : (m.nameEn || m.nameAr || '');
  }

  set<K extends 'isVoucherEnabled' | 'receiptAccountTypeId' | 'paymentAccountTypeId' | 'voucherSortOrder' | 'isCheque'>(
    id: number, field: K, value: VoucherPaymentMethod[K]): void {
    this.methods.update(list => list.map(m => m.paymentMethodId === id ? { ...m, [field]: value } : m));
  }

  typeValue(raw: string): number | null {
    return Number(raw) || null;
  }

  save(): void {
    if (!this.methods().some(m => m.isVoucherEnabled)) {
      this.notice.say(this.transloco.translate('settings.voucherMethods.noneEnabled'), 'warning');
      return;
    }
    this.isSaving.set(true);
    this.voucherService.savePaymentMethods(this.methods()).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.methods.set(res ?? []);
        this.notice.say(this.transloco.translate('settings.messages.saved'), 'success');
      },
      error: (err) => {
        this.isSaving.set(false);
        if (err.status === 403) return;
        this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }
}
