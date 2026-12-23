import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrEmployeeOption, HrLeave, HrLeaveType } from '../../../shared/interfaces/hr';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { Pager } from '../../../shared/components/pager/pager';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Human Resources > Leaves (/hr/leaves) and Sick leaves (/hr/sickleaves, route data sickOnly: only sick leave types):
// the requests a page at a time, with open / approve / undo the approval / reject / cancel beside each; + and the
// edit button open the request page (pages/hr/leave).
@Component({
  selector: 'app-hr-leaves',
  imports: [ToolbarBack, Pager, DateInput, SearchSelect, SearchOptionsPipe, CommonModule, TranslocoDirective],
  templateUrl: './leaves.html',
})
export class HrLeaves implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly sickOnly = !!this.route.snapshot.data['sickOnly'];

  employees = signal<HrEmployeeOption[]>([]);
  types = signal<HrLeaveType[]>([]);

  // Filters
  dateFrom = signal(`${new Date().getFullYear()}-01-01`);
  dateTo = signal(`${new Date().getFullYear()}-12-31`);
  employeeId = signal<number | null>(null);
  leaveTypeId = signal<number | null>(null);
  statusId = signal<number | null>(null);

  leaves = signal<HrLeave[]>([]);
  loading = signal(false);
  busyId = signal<number | null>(null);
  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.leaves().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly pendingCount = computed(() => this.leaves().filter(l => l.statusId === 1).length);

  // Reject: the request and the note (null: closed)
  rejecting = signal<{ leave: HrLeave; note: string } | null>(null);

  ngOnInit(): void {
    this.service.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
    this.service.leaveTypes().subscribe({ next: l => this.types.set(l ?? []), error: () => {} });
    this.search();
  }

  search(): void {
    this.loading.set(true);
    this.service.leaves({
      dateFrom: this.dateFrom() || null, dateTo: this.dateTo() || null, employeeId: this.employeeId(),
      leaveTypeId: this.leaveTypeId(), statusId: this.statusId(), sickOnly: this.sickOnly,
    }).subscribe({
      next: (list) => { this.leaves.set(list ?? []); this.page.set(1); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  // ---- Row actions ----
  async decide(l: HrLeave, approve: boolean): Promise<void> {
    if (!approve) { this.rejecting.set({ leave: l, note: '' }); return; }
    // More paid days than the balance: offer the days over it as unpaid
    const unpaid = unpaidOver(l.days, l.unpaidDays, l.balance, earnOf(l));
    const t = (k: string, p: object) => this.transloco.translate(k, p);
    const question = unpaid === null
      ? t('hr.leaves.confirmApprove', { name: l.employeeName, days: l.days })
      : t('hr.leaves.confirmApproveSplit', { name: l.employeeName, days: l.days, balance: wholeDays(l.balance), paid: round2(l.days - unpaid), unpaid });
    if (!(await this.notice.ask(question))) return;
    this.run(l, this.service.decideLeave(l.leaveRequestId, true, null, unpaid));
  }

  reject(): void {
    const r = this.rejecting();
    if (!r) return;
    this.rejecting.set(null);
    this.run(r.leave, this.service.decideLeave(r.leave.leaveRequestId, false, r.note.trim() || null));
  }

  // Undo the approval: the leave is pending again (it can be edited, approved again or cancelled)
  async unapprove(l: HrLeave): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('hr.leaves.confirmUnapprove', { name: l.employeeName, days: l.days })))) return;
    this.run(l, this.service.unapproveLeave(l.leaveRequestId));
  }

  // The request page: a new request (for the employee filtered), or one of the list
  private readonly pagePath = this.sickOnly ? '/hr/sickleaves' : '/hr/leaves';
  openNew(): void {
    this.router.navigate([this.pagePath, 'new'], { queryParams: this.employeeId() ? { employeeId: this.employeeId() } : {} });
  }

  open(l: HrLeave): void {
    this.router.navigate([this.pagePath, l.leaveRequestId]);
  }

  async cancel(l: HrLeave): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('hr.leaves.confirmCancel', { name: l.employeeName }), { danger: true }))) return;
    this.run(l, this.service.cancelLeave(l.leaveRequestId));
  }

  private run(l: HrLeave, request: ReturnType<Hrservice['cancelLeave']>): void {
    this.busyId.set(l.leaveRequestId);
    request.subscribe({
      next: (r) => {
        this.busyId.set(null);
        this.leaves.update(list => list.map(x => x.leaveRequestId === r.leaveRequestId ? r : x));
      },
      error: (err) => { this.busyId.set(null); this.showError(err); }
    });
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 1 ? 'bg-amber-100 text-amber-800'
      : statusId === 3 ? 'bg-red-100 text-red-700' : 'bg-gray-200 text-gray-600';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

// The whole days of a balance (a fraction stays until it makes a whole day; null: no balance kept)
export function wholeDays(balance: number | null | undefined): number | null {
  return balance === null || balance === undefined ? null : Math.max(0, Math.floor(Number(balance) + 1e-9));
}

// The most paid days of a leave with these unpaid days, as the server checks: the whole days of the balance at its end,
// less the leave its own unpaid days do not earn (earn: for one unpaid day; 0: they earn)
export function paidLimit(balance: number | null | undefined, unpaidDays: number, earn = 0): number | null {
  return balance === null || balance === undefined ? null : wholeDays(round2(Number(balance) - round2(unpaidDays * earn)));
}

// The leave one unpaid day of a request does not earn (its days may be fewer than the calendar days)
export function earnOf(l: { fromDate: string; toDate: string; days: number; earnPerDay: number }): number {
  const calendar = Math.round((Date.parse(l.toDate.substring(0, 10)) - Date.parse(l.fromDate.substring(0, 10))) / 86400000) + 1;
  return l.days > 0 ? (Number(l.earnPerDay) || 0) * calendar / l.days : 0;
}

// The unpaid days that let a request be approved when its paid days are more than the balance allows (null: it fits)
export function unpaidOver(days: number, unpaidDays: number, balance: number | null | undefined, earn = 0): number | null {
  const fits = (unpaid: number) => days - unpaid <= 0 || days - unpaid <= paidLimit(balance, unpaid, earn)!;
  if (balance === null || balance === undefined || fits(unpaidDays)) return null;
  let unpaid = Math.max(unpaidDays, Math.ceil(days - wholeDays(balance)!));
  while (unpaid < days && !fits(unpaid)) unpaid++;
  return Math.min(unpaid, days);
}
export function round2(n: number): number { return Math.round(n * 100) / 100; }

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
