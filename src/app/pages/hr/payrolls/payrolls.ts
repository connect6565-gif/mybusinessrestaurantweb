import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrPayroll, HrPayrollListItem, HrSalaryCycle } from '../../../shared/interfaces/hr';
import { Pager } from '../../../shared/components/pager/pager';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
// Human Resources > Payroll: the payroll runs, a page at a time, with open / approve / cancel beside each.
// + opens a new run (/hr/payroll/new).
@Component({
  selector: 'app-hr-payrolls',
  imports: [ToolbarBack, PricePipe, Pager, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './payrolls.html',
})
export class HrPayrolls implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);

  readonly years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() + 1 - i);
  cycles = signal<HrSalaryCycle[]>([]);
  year = signal<number | null>(new Date().getFullYear());
  cycleId = signal<number | null>(null);
  statusId = signal<number | null>(null);

  runs = signal<HrPayrollListItem[]>([]);
  loading = signal(false);
  busyId = signal<number | null>(null);
  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.runs().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  ngOnInit(): void {
    this.service.salaryCycles().subscribe({ next: l => this.cycles.set(l ?? []), error: () => {} });
    this.search();
  }

  search(): void {
    this.loading.set(true);
    this.service.payrolls(this.year(), this.cycleId(), this.statusId()).subscribe({
      next: (list) => { this.runs.set(list ?? []); this.page.set(1); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  async approve(r: HrPayrollListItem): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('hr.payroll.confirmApprove', { code: r.payrollCode, net: r.totalNet })))) return;
    this.run(r, this.service.approvePayroll(r.payrollRunId));
  }

  async cancel(r: HrPayrollListItem): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('hr.payroll.confirmCancel', { code: r.payrollCode }), { danger: true }))) return;
    this.run(r, this.service.cancelPayroll(r.payrollRunId));
  }

  private run(r: HrPayrollListItem, request: Observable<HrPayroll>): void {
    this.busyId.set(r.payrollRunId);
    request.subscribe({
      next: (p) => {
        this.busyId.set(null);
        this.runs.update(list => list.map(x => x.payrollRunId === p.payrollRunId ? { ...x, ...p, employees: p.lines.length } : x));
      },
      error: (err) => { this.busyId.set(null); this.showError(err); }
    });
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 3 ? 'bg-gray-200 text-gray-600' : 'bg-amber-100 text-amber-800';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
