import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable, tap } from 'rxjs';
import { AccountOption, CustomerCredit, PriceLevel, SalesInvoiceService } from '../../../core/services/sales/salesinvoiceservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
// The customer's credit (customer page, edit mode), saved with the customer by the page's Save: price level, may buy on credit,
// credit limit (empty = no limit), payment terms and its own receivable account (empty = the location's
// Receivables account). Shows what the customer owes now.
@Component({
  selector: 'app-customer-credit',
  imports: [PricePipe, CommonModule, FormsModule, TranslocoDirective, SearchSelect],
  templateUrl: './customer-credit.html',
})
export class CustomerCreditCard {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(SalesInvoiceService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  customerId = input.required<number>();

  credit = signal<CustomerCredit | null>(null);
  levels = signal<PriceLevel[]>([]);
  accounts = signal<AccountOption[]>([]);
  priceLevelId = signal<number | null>(null);
  allowCredit = signal(false);
  creditLimit = signal<number | null>(null);
  paymentTermDays = signal<number | null>(null);
  accountId = signal<number | null>(null);

  readonly accountOptions = computed<SearchOption[]>(() => {
    const ar = this.language.current() === 'ar';
    return this.accounts().map(a => {
      const name = (ar ? a.accountNameAr || a.accountNameEn : a.accountNameEn || a.accountNameAr) ?? '';
      return { id: a.accountId, label: `${a.accountCode ?? ''} - ${name}`, searchText: `${a.accountNameEn ?? ''} ${a.accountNameAr ?? ''}` };
    });
  });

  constructor() {
    this.service.priceLevels().subscribe({ next: (l) => this.levels.set(l ?? []) });
    // Only users who edit customers get the account list (the API refuses the others)
    this.service.creditAccountOptions().subscribe({ next: (l) => this.accounts.set(l ?? []), error: () => this.accounts.set([]) });
    effect(() => {
      const id = this.customerId();
      if (id) this.service.credit(id).subscribe({ next: (c) => this.set(c), error: (e) => this.showError(e) });
    });
  }

  private set(c: CustomerCredit): void {
    this.credit.set(c);
    this.priceLevelId.set(c.priceLevelId);
    this.allowCredit.set(c.allowCredit);
    this.creditLimit.set(c.creditLimit);
    this.paymentTermDays.set(c.paymentTermDays);
    this.accountId.set(c.accountId);
  }

  numberOrNull(raw: string): number | null {
    return raw === '' || raw === null ? null : Math.max(0, Number(raw) || 0);
  }

  // Saved by the customer page's Save button, after the customer itself
  saveRequest(): Observable<CustomerCredit> {
    return this.service.saveCredit(this.customerId(), {
      priceLevelId: this.priceLevelId(),
      allowCredit: this.allowCredit(),
      creditLimit: this.creditLimit(),
      paymentTermDays: this.paymentTermDays() === null ? null : Math.floor(this.paymentTermDays()!),
      accountId: this.accountId(),
    }).pipe(tap((c) => this.set(c)));
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
