import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AttendanceService } from '../../../core/services/attendance/attendanceservice';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrEmployeeOption, HrLookup } from '../../../shared/interfaces/hr';
import { TaProcessResult } from '../../../shared/interfaces/attendance';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { DepartmentPathsPipe, departmentTreeIds } from '../../../shared/utils/department-paths';
import { CodeSearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Time attendance > Process attendance: the punches, shifts, holidays and leaves of a range of days (at most 62)
// worked out into the daily attendance. Rows typed or changed on the sheet are kept unless "overwrite" is ticked;
// days in an approved payroll never change.
@Component({
  selector: 'app-attendance-process',
  imports: [CommonModule, RouterLink, TranslocoDirective, DateInput, SearchSelect, CodeSearchOptionsPipe, DepartmentPathsPipe],
  templateUrl: './process.html',
})
export class AttendanceProcessPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AttendanceService);
  private readonly hr = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);

  departments = signal<HrLookup[]>([]);
  employees = signal<HrEmployeeOption[]>([]);
  dateFrom = signal(firstOfMonth());
  dateTo = signal(today());
  departmentId = signal<number | null>(null);
  employeeId = signal<number | null>(null);
  overwrite = signal(false);
  busy = signal(false);
  result = signal<TaProcessResult | null>(null);

  readonly shownEmployees = computed(() => {
    const id = this.departmentId();
    if (!id) return this.employees();
    const ids = departmentTreeIds(this.departments(), id);   // with the ones under it
    return this.employees().filter(e => ids.has(e.departmentId ?? 0));
  });

  ngOnInit(): void {
    this.hr.lookups('departments').subscribe({ next: l => this.departments.set(l ?? []), error: () => {} });
    this.hr.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
  }

  async run(): Promise<void> {
    const problems: string[] = [];
    if (!this.dateFrom() || !this.dateTo()) problems.push(this.transloco.translate('attendance.process.datesRequired'));
    else if (this.dateFrom() > this.dateTo()) problems.push(this.transloco.translate('attendance.process.dateOrder'));
    else if (daysBetween(this.dateFrom(), this.dateTo()) > 61) problems.push(this.transloco.translate('attendance.process.tooLong'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('attendance.checkTitle'), null, problems);
      return;
    }
    if (this.overwrite() && !(await this.notice.ask(this.transloco.translate('attendance.process.confirmOverwrite'), { danger: true }))) return;
    this.busy.set(true);
    this.result.set(null);
    this.service.process({ dateFrom: this.dateFrom(), dateTo: this.dateTo(), departmentId: this.departmentId(), employeeId: this.employeeId(), overwrite: this.overwrite() })
      .subscribe({
        next: (r) => { this.busy.set(false); this.result.set(r); this.notice.say(this.transloco.translate('attendance.process.done', r), 'success'); },
        error: (err) => { this.busy.set(false); this.showError(err); }
      });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function today(): string { return iso(new Date()); }
function firstOfMonth(): string { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth(), 1)); }
function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000);
}
