import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AttendanceService } from '../../../core/services/attendance/attendanceservice';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrEmployeeOption, HrLookup } from '../../../shared/interfaces/hr';
import { TaPunch, TaPunchSource } from '../../../shared/interfaces/attendance';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { DepartmentPathsPipe } from '../../../shared/utils/department-paths';
import { CodeSearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { Pager } from '../../../shared/components/pager/pager';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

interface PunchForm { employeeId: number | null; date: string; time: string; direction: 'I' | 'O' | null; notes: string; }

// Time attendance > Punches: the clock punches of a range of days (from the device, the clock page or typed by HR).
// HR adds a forgotten punch or deletes a wrong one; then the days are processed into the daily attendance.
// /attendance/punches?date=&employeeId= opens one employee's day (from the daily sheet).
@Component({
  selector: 'app-attendance-punches',
  imports: [ToolbarBack, CommonModule, RouterLink, TranslocoDirective, DateInput, SearchSelect, CodeSearchOptionsPipe, DepartmentPathsPipe, Pager],
  templateUrl: './punches.html',
})
export class AttendancePunchesPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AttendanceService);
  private readonly hr = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);

  departments = signal<HrLookup[]>([]);
  employees = signal<HrEmployeeOption[]>([]);
  dateFrom = signal(today());
  dateTo = signal(today());
  departmentId = signal<number | null>(null);
  employeeId = signal<number | null>(null);
  source = signal<TaPunchSource | null>(null);

  list = signal<TaPunch[]>([]);
  loading = signal(false);
  busy = signal(false);
  page = signal(1);
  pageSize = signal(50);
  form = signal<PunchForm | null>(null);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly activeEmployees = computed(() => this.employees().filter(e => e.statusId !== 3));

  ngOnInit(): void {
    this.hr.lookups('departments').subscribe({ next: l => this.departments.set(l ?? []), error: () => {} });
    this.hr.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
    const q = this.route.snapshot.queryParamMap;
    if (q.get('date')) { this.dateFrom.set(q.get('date')!); this.dateTo.set(q.get('date')!); }
    if (q.get('employeeId')) this.employeeId.set(Number(q.get('employeeId')) || null);
    this.search();
  }

  search(): void {
    if (!this.dateFrom() || !this.dateTo() || this.dateFrom() > this.dateTo()) {
      this.notice.say(this.transloco.translate('attendance.process.dateOrder'), 'warning');
      return;
    }
    this.loading.set(true);
    this.service.punches({ dateFrom: this.dateFrom(), dateTo: this.dateTo(), departmentId: this.departmentId(), employeeId: this.employeeId(), source: this.source() })
      .subscribe({
        next: (l) => { this.list.set(l ?? []); this.page.set(1); this.loading.set(false); },
        error: (err) => { this.loading.set(false); this.showError(err); }
      });
  }

  openAdd(): void {
    this.form.set({ employeeId: this.employeeId(), date: this.dateTo() || today(), time: '', direction: null, notes: '' });
  }

  patchForm(change: Partial<PunchForm>): void {
    this.form.update(f => f ? { ...f, ...change } : f);
  }

  submit(): void {
    const f = this.form();
    if (!f) return;
    const problems: string[] = [];
    if (!f.employeeId) problems.push(this.transloco.translate('attendance.punches.chooseEmployee'));
    if (!f.date || !f.time) problems.push(this.transloco.translate('attendance.punches.timeRequired'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('attendance.checkTitle'), null, problems);
      return;
    }
    this.busy.set(true);
    this.service.addPunch({ employeeId: f.employeeId!, punchTime: `${f.date}T${f.time}`, direction: f.direction, notes: f.notes.trim() || null }).subscribe({
      next: () => { this.busy.set(false); this.form.set(null); this.notice.say(this.transloco.translate('attendance.punches.added'), 'success'); this.search(); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  async remove(p: TaPunch): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('attendance.punches.confirmDelete', { name: p.employeeName, time: p.punchTime.substring(0, 16).replace('T', ' ') }), { danger: true }))) return;
    this.busy.set(true);
    this.service.deletePunch(p.punchId).subscribe({
      next: () => { this.busy.set(false); this.list.update(l => l.filter(x => x.punchId !== p.punchId)); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  sourceClass(s: TaPunchSource): string {
    return s === 'DEVICE' ? 'bg-blue-50 text-blue-700' : s === 'WEB' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-800';
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
