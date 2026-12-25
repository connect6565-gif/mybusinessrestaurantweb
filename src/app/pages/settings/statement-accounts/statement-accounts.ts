import { Component, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { StatementAccount, StatementAccountService, StatementGroup } from '../../../core/services/finance/statementaccountservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';

// Accounting > Settings > Financial statements: the accounts of cash, cost of sales, depreciation, investing and financing.
// An account takes everything under it. Each group is saved on its own, as soon as it changes.
@Component({
  selector: 'app-statement-accounts',
  imports: [TranslocoDirective, SearchSelect],
  templateUrl: './statement-accounts.html',
  host: { class: 'block' },
})
export class StatementAccountsPanel implements OnInit {
  private readonly notice = inject(NoticeService);
  private readonly service = inject(StatementAccountService);
  private readonly transloco = inject(TranslocoService);

  // The natures each group takes: 1 assets, 2 liabilities, 4 revenue, 5 expenses
  private static readonly NATURES: Record<string, number[]> = { Cash: [1], Depreciation: [1], Investing: [1], Financing: [2], CostOfSales: [4, 5] };

  groups = signal<StatementGroup[]>([]);
  busy = signal(false);
  private accounts: StatementAccount[] = [];
  readonly options = signal<Record<string, SearchOption[] | undefined>>({});

  ngOnInit(): void {
    const fail = (err: any) => this.showError(err);
    this.service.list().subscribe({ next: (list) => this.apply(list), error: fail });
    this.service.options().subscribe({ next: (list) => { this.accounts = list ?? []; this.fillOptions(); }, error: fail });
  }

  name(a: StatementAccount): string {
    return (this.transloco.getActiveLang() === 'ar' ? a.accountNameAr || a.accountNameEn : a.accountNameEn || a.accountNameAr) ?? '';
  }

  add(group: StatementGroup, id: number | null): void {
    if (!id || this.busy()) return;
    this.send(this.service.save(group.section, [...group.accounts.map(a => a.accountId), id]));
  }

  remove(group: StatementGroup, id: number): void {
    if (this.busy()) return;
    this.send(this.service.save(group.section, group.accounts.map(a => a.accountId).filter(a => a !== id)));
  }

  suggest(group: StatementGroup): void {
    this.send(this.service.useSuggestion(group.section));
  }

  private send(request: ReturnType<StatementAccountService['list']>): void {
    this.busy.set(true);
    request.subscribe({
      next: (list) => { this.busy.set(false); this.apply(list); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private apply(list: StatementGroup[]): void {
    this.groups.set(list ?? []);
    this.fillOptions();
  }

  private fillOptions(): void {
    const options: Record<string, SearchOption[]> = {};
    for (const g of this.groups()) {
      const chosen = new Set(g.accounts.map(a => a.accountId));
      options[g.section] = this.accounts
        .filter(a => StatementAccountsPanel.NATURES[g.section]?.includes(a.accountNatureId ?? 0) && !chosen.has(a.accountId))
        .map(a => ({ id: a.accountId, label: `${a.accountCode ?? ''} - ${this.name(a)}`, searchText: `${a.accountNameEn ?? ''} ${a.accountNameAr ?? ''}` }));
    }
    this.options.set(options);
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
