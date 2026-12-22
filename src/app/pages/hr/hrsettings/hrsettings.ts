import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { LicenseService } from '../../../core/services/license/licenseservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrAccountOption, HrPayItem, HrSettings } from '../../../shared/interfaces/hr';
import { HrTransactionService } from '../../../core/services/hr/hrtransactionservice';
import { HrTxSettings } from '../../../shared/interfaces/hr-transactions';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { CodeSearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { HrEosPlanPanel } from './eos-plan/eos-plan';
type AccountKey = 'salaryExpenseAccountId' | 'allowanceAccountId' | 'deductionAccountId' | 'salaryPayableAccountId'
  | 'eosExpenseAccountId' | 'eosPayableAccountId' | 'loanPaidFromAccountId';

// Human Resources > HR settings: the payroll rules (days a month for the daily wage, hours a day, overtime rate) and
// the accounts payroll and end of service post to; overtime transactions (where payroll takes overtime from, the rest day /
// holiday rates) and the deduction loan installments are paid as (api/hrtransactions/settings, saved with the rest).
@Component({
  selector: 'app-hr-settings',
  imports: [ToolbarBack, SearchSelect, CodeSearchOptionsPipe, TranslocoDirective, HrEosPlanPanel],
  templateUrl: './hrsettings.html',
})
export class HrSettingsPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  // The accounts are used by Accounting Post, with the accounting module
  private readonly license = inject(LicenseService);
  readonly posts = computed(() => this.license.hasModule('accounting'));
  private readonly transloco = inject(TranslocoService);

  readonly accountKeys: AccountKey[] = ['salaryExpenseAccountId', 'allowanceAccountId', 'deductionAccountId', 'salaryPayableAccountId',
    'eosExpenseAccountId', 'eosPayableAccountId', 'loanPaidFromAccountId'];
  settings = signal<HrSettings | null>(null);
  private readonly txService = inject(HrTransactionService);
  tx = signal<HrTxSettings | null>(null);
  payItems = signal<HrPayItem[]>([]);
  readonly deductions = computed(() => this.payItems().filter(p => p.kind === 'D' && (p.isActive || p.id === this.tx()?.loanPayItemId)));
  accounts = signal<HrAccountOption[]>([]);
  isSaving = signal(false);

  ngOnInit(): void {
    this.service.settings().subscribe({ next: s => this.settings.set(s), error: err => this.showError(err) });
    this.service.accountOptions().subscribe({ next: l => this.accounts.set(l ?? []), error: () => {} });
    this.txService.settings().subscribe({ next: s => this.tx.set(s), error: () => {} });
    this.service.payItems().subscribe({ next: l => this.payItems.set(l ?? []), error: () => {} });
  }

  patchTx(change: Partial<HrTxSettings>): void {
    this.tx.update(s => s ? { ...s, ...change } : s);
  }

  patch(change: Partial<HrSettings>): void {
    this.settings.update(s => s ? { ...s, ...change } : s);
  }

  setAccount(key: AccountKey, id: number | null): void {
    this.patch({ [key]: id } as Partial<HrSettings>);
  }

  save(): void {
    const s = this.settings();
    if (!s) return;
    const tx = this.tx();
    const problems: string[] = [];
    if (tx && !(tx.rateRest >= 1 && tx.rateRest <= 5)) problems.push(this.transloco.translate('hrTx.settings.rateRestInvalid'));
    if (tx && !(tx.rateHoliday >= 1 && tx.rateHoliday <= 5)) problems.push(this.transloco.translate('hrTx.settings.rateHolidayInvalid'));
    if (problems.length) { this.notice.warning(this.transloco.translate('formProblems.title'), null, problems); return; }
    this.isSaving.set(true);
    this.service.saveSettings(s).subscribe({
      next: (r) => {
        this.settings.set(r);
        if (!tx) { this.isSaving.set(false); this.notice.say(this.transloco.translate('hr.settings.saved'), 'success'); return; }
        this.txService.saveSettings(tx).subscribe({
          next: (x) => { this.isSaving.set(false); this.tx.set(x); this.notice.say(this.transloco.translate('hr.settings.saved'), 'success'); },
          error: (err) => { this.isSaving.set(false); this.showError(err); }
        });
      },
      error: (err) => { this.isSaving.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
