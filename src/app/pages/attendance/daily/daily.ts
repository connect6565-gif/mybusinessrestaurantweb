import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { AttendanceService } from '../../../core/services/attendance/attendanceservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { HrAttendanceRow, HrAttendanceSummary, HrLookup } from '../../../shared/interfaces/hr';
import { ILocation } from '../../../shared/interfaces/location';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { DepartmentPathsPipe } from '../../../shared/utils/department-paths';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { leafLocations } from '../../../shared/utils/entry-locations';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Time attendance > Daily attendance (moved from Human Resources): the sheet of one day (every employee employed
// that day, by department / location): present, absent (deducted in payroll), late, day off, the times, late minutes
// and overtime hours, with the shift, punches, early leave and hours worked worked out from the punches.
// "Process this day" works the punches out again (rows changed by hand are kept). A row changed here becomes
// manual. Days in an approved payroll are locked. The summary tab adds up a period.
@Component({
  selector: 'app-daily-attendance',
  imports: [ToolbarBack, DateInput, SearchSelect, SearchOptionsPipe, DepartmentPathsPipe, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './daily.html',
})
export class DailyAttendancePage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  private readonly ta = inject(AttendanceService);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);

  readonly statuses = [1, 2, 3, 4];
  tab = signal<'sheet' | 'summary'>('sheet');

  departments = signal<HrLookup[]>([]);
  locations = signal<ILocation[]>([]);
  workDate = signal(today());
  departmentId = signal<number | null>(null);
  locationId = signal<number | null>(null);

  rows = signal<HrAttendanceRow[]>([]);
  private saved = signal('');
  loading = signal(false);
  isSaving = signal(false);
  readonly isDirty = computed(() => JSON.stringify(this.rows()) !== this.saved());
  readonly isFuture = computed(() => this.workDate() > today());
  readonly holiday = computed(() => this.rows().find(r => r.holidayName)?.holidayName ?? null);
  readonly counts = computed(() => {
    const c: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const r of this.rows()) if (r.statusId) c[r.statusId]++;
    return c;
  });

  // Summary
  sumFrom = signal(firstOfMonth());
  sumTo = signal(today());
  summary = signal<HrAttendanceSummary[]>([]);

  ngOnInit(): void {
    this.service.lookups('departments').subscribe({ next: l => this.departments.set(l ?? []), error: () => {} });
    this.locationService.getAll().subscribe({ next: l => this.locations.set(leafLocations(l)), error: () => {} });
    this.load();
  }

  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || (await this.notice.ask(this.transloco.translate('hr.discardChanges'), { danger: true }));
  }

  // A filter or the day changed: the sheet of that day (unsaved changes asked first)
  async change(apply: () => void): Promise<void> {
    if (!(await this.canLeave())) return;
    apply();
    this.load();
  }

  shiftDay(days: number): void {
    const d = new Date(this.workDate() + 'T00:00:00');
    d.setDate(d.getDate() + days);
    this.change(() => this.workDate.set(iso(d)));
  }

  load(): void {
    if (!this.workDate()) return;
    this.loading.set(true);
    this.service.attendanceSheet(this.workDate(), this.departmentId(), this.locationId()).subscribe({
      next: (list) => {
        const rows = (list ?? []).map(r => ({ ...r, overtimeHours: Number(r.overtimeHours) || 0, lateMinutes: Number(r.lateMinutes) || 0 }));
        this.rows.set(rows);
        this.saved.set(JSON.stringify(rows));
        this.loading.set(false);
      },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  set(employeeId: number, change: Partial<HrAttendanceRow>): void {
    this.rows.update(list => list.map(r => r.employeeId === employeeId ? { ...r, ...change } : r));
  }

  // Clicking the chosen status again clears it
  setStatus(r: HrAttendanceRow, statusId: number): void {
    this.set(r.employeeId, { statusId: r.statusId === statusId ? null : statusId });
  }

  // Everyone without a status and not on leave: present
  allPresent(): void {
    this.rows.update(list => list.map(r => !r.statusId && !r.leaveName && !r.isLocked ? { ...r, statusId: 1 } : r));
  }

  save(): void {
    if (this.isFuture()) {
      this.notice.say(this.transloco.translate('hr.attendance.futureDay'), 'warning');
      return;
    }
    this.isSaving.set(true);
    this.service.saveAttendance(this.workDate(), this.rows().filter(r => !r.isLocked)).subscribe({
      next: () => { this.isSaving.set(false); this.notice.say(this.transloco.translate('attendance.daily.saved'), 'success'); this.load(); },
      error: (err) => { this.isSaving.set(false); this.showError(err); }
    });
  }

  // The punches of the day worked out into the sheet (rows changed by hand are kept)
  async processDay(): Promise<void> {
    if (this.isFuture()) {
      this.notice.say(this.transloco.translate('hr.attendance.futureDay'), 'warning');
      return;
    }
    if (this.isDirty()) {
      this.notice.say(this.transloco.translate('attendance.daily.saveFirst'), 'warning');
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('attendance.daily.confirmProcess')))) return;
    this.isSaving.set(true);
    this.ta.process({ dateFrom: this.workDate(), dateTo: this.workDate(), departmentId: this.departmentId(), employeeId: null, overwrite: false }).subscribe({
      next: (r) => {
        this.isSaving.set(false);
        this.notice.say(this.transloco.translate('attendance.process.done', r), 'success');
        this.load();
      },
      error: (err) => { this.isSaving.set(false); this.showError(err); }
    });
  }

  loadSummary(): void {
    this.service.attendanceSummary(this.sumFrom(), this.sumTo(), this.departmentId()).subscribe({
      next: (list) => this.summary.set(list ?? []),
      error: (err) => this.showError(err)
    });
  }

  hours(minutes: number | null | undefined): string {
    if (minutes == null) return '';
    return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
  }

  statusClass(statusId: number, selected: boolean): string {
    if (!selected) return 'bg-white text-gray-500 border-gray-300 hover:bg-gray-50';
    return statusId === 1 ? 'bg-green-600 text-white border-green-600' : statusId === 2 ? 'bg-red-600 text-white border-red-600'
      : statusId === 3 ? 'bg-amber-500 text-white border-amber-500' : 'bg-gray-500 text-white border-gray-500';
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function today(): string {
  return iso(new Date());
}

function firstOfMonth(): string {
  const d = new Date();
  return iso(new Date(d.getFullYear(), d.getMonth(), 1));
}
