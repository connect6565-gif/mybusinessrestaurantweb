import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrTransactionService } from '../../../core/services/hr/hrtransactionservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { HrEmployeeOption } from '../../../shared/interfaces/hr';
import { HrOvertime, HrTxAction, HrTxSettings } from '../../../shared/interfaces/hr-transactions';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { Pager } from '../../../shared/components/pager/pager';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { showApiProblems } from '../../../shared/utils/form-problems';
import { minutesToHhmm } from '../../../shared/utils/hhmm';

// Human Resources > Overtime (/hr/overtime): the overtime documents with their totals. A document (/hr/overtime/new,
// /hr/overtime/:id) has the lines of one or more employees; approve / back to draft / cancel here or on the document.
@Component({
  selector: 'app-hr-overtimes',
  imports: [ToolbarBack, Pager, DateInput, SearchSelect, SearchOptionsPipe, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './overtimes.html',
})
export class HrOvertimes implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly hr = inject(Hrservice);
  private readonly service = inject(HrTransactionService);
  private readonly transloco = inject(TranslocoService);

  readonly hhmm = minutesToHhmm;
  employees = signal<HrEmployeeOption[]>([]);
  settings = signal<HrTxSettings | null>(null);

  // Filters (the document date)
  dateFrom = signal(`${new Date().getFullYear()}-01-01`);
  dateTo = signal(`${new Date().getFullYear()}-12-31`);
  employeeId = signal<number | null>(null);
  statusId = signal<number | null>(null);

  list = signal<HrOvertime[]>([]);
  loading = signal(false);
  busyId = signal<number | null>(null);
  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly draftCount = computed(() => this.list().filter(x => x.statusId === 1).length);

  ngOnInit(): void {
    this.hr.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
    this.service.settings().subscribe({ next: s => this.settings.set(s), error: () => {} });
    this.search();
  }

  search(): void {
    this.loading.set(true);
    this.service.overtimeSearch({
      dateFrom: this.dateFrom() || null, dateTo: this.dateTo() || null, employeeId: this.employeeId(), statusId: this.statusId(),
    }).subscribe({
      next: (l) => { this.list.set(l ?? []); this.page.set(1); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  async act(x: HrOvertime, action: HrTxAction): Promise<void> {
    const ok = await this.notice.ask(this.transloco.translate('hrOt.confirm.' + action, { code: x.code, n: x.lineCount }), { danger: action === 'cancel' });
    if (!ok) return;
    this.busyId.set(x.id);
    this.service.overtimeAction(x.id, action).subscribe({
      next: (r) => { this.busyId.set(null); this.list.update(l => l.map(y => y.id === r.id ? r : y)); },
      error: (err) => { this.busyId.set(null); this.showError(err); }
    });
  }

  statusLabel(x: HrOvertime): string {
    if (x.statusId === 2 && x.paidLines > 0) return x.paidLines >= x.lineCount ? 'hrOt.status.paid' : 'hrOt.status.partlyPaid';
    return 'hrTx.status.' + x.statusId;
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 1 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    if (showApiProblems(this.notice, this.transloco, err)) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
