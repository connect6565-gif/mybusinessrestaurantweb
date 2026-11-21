import { Component, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrAccountOption, HrSettings } from '../../../shared/interfaces/hr';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { CodeSearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { HrEosPlanPanel } from './eos-plan/eos-plan';
type AccountKey = 'salaryExpenseAccountId' | 'allowanceAccountId' | 'deductionAccountId' | 'salaryPayableAccountId'
  | 'eosExpenseAccountId' | 'eosPayableAccountId';

// Human Resources > HR settings: the payroll rules (days a month for the daily wage, hours a day, overtime rate) and
// the accounts payroll and end of service post to.
@Component({
  selector: 'app-hr-settings',
  imports: [ToolbarBack, SearchSelect, CodeSearchOptionsPipe, TranslocoDirective, HrEosPlanPanel],
  templateUrl: './hrsettings.html',
})
export class HrSettingsPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);

  readonly accountKeys: AccountKey[] = ['salaryExpenseAccountId', 'allowanceAccountId', 'deductionAccountId', 'salaryPayableAccountId',
    'eosExpenseAccountId', 'eosPayableAccountId'];
  settings = signal<HrSettings | null>(null);
  accounts = signal<HrAccountOption[]>([]);
  isSaving = signal(false);

  ngOnInit(): void {
    this.service.settings().subscribe({ next: s => this.settings.set(s), error: err => this.showError(err) });
    this.service.accountOptions().subscribe({ next: l => this.accounts.set(l ?? []), error: () => {} });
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
    this.isSaving.set(true);
    this.service.saveSettings(s).subscribe({
      next: (r) => { this.isSaving.set(false); this.settings.set(r); this.notice.say(this.transloco.translate('hr.settings.saved'), 'success'); },
      error: (err) => { this.isSaving.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
