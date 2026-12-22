import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AttendanceService } from '../../../core/services/attendance/attendanceservice';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrLookup } from '../../../shared/interfaces/hr';
import { TaScheduleHistory, TaScheduleRow, TaShift } from '../../../shared/interfaces/attendance';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { DepartmentPathsPipe } from '../../../shared/utils/department-paths';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Time attendance > Schedules: the shift each employee works on a day (none chosen = the default shift) and their
// number on the attendance device. Tick employees, choose a shift and the first day: from then on they work it
// (later schedules are replaced). The clock icon shows an employee's schedule history.
@Component({
  selector: 'app-attendance-schedules',
  imports: [CommonModule, TranslocoDirective, DateInput, SearchSelect, DepartmentPathsPipe],
  templateUrl: './schedules.html',
})
export class AttendanceSchedulesPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AttendanceService);
  private readonly hr = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);

  departments = signal<HrLookup[]>([]);
  shifts = signal<TaShift[]>([]);
  date = signal(today());
  departmentId = signal<number | null>(null);
  search = signal('');
  rows = signal<TaScheduleRow[]>([]);
  selected = signal<Set<number>>(new Set());
  loading = signal(false);
  busy = signal(false);

  // Assigning
  assignShiftId = signal<number | null>(null);
  assignFrom = signal(today());

  // Device numbers being typed
  devices = signal<Record<number, string>>({});
  history = signal<{ row: TaScheduleRow; list: TaScheduleHistory[] } | null>(null);

  readonly activeShifts = computed(() => this.shifts().filter(s => s.isActive));
  readonly visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    return !q ? this.rows() : this.rows().filter(r => `${r.employeeCode} ${r.employeeName ?? ''} ${r.deviceUserId ?? ''} ${r.shiftName ?? ''}`.toLowerCase().includes(q));
  });
  readonly allTicked = computed(() => this.visible().length > 0 && this.visible().every(r => this.selected().has(r.employeeId)));

  ngOnInit(): void {
    this.hr.lookups('departments').subscribe({ next: l => this.departments.set(l ?? []), error: () => {} });
    this.service.shifts().subscribe({ next: l => this.shifts.set(l ?? []), error: () => {} });
    this.load();
  }

  load(): void {
    if (!this.date()) return;
    this.loading.set(true);
    this.service.schedules(this.date(), this.departmentId()).subscribe({
      next: (l) => {
        this.rows.set(l ?? []);
        this.devices.set(Object.fromEntries((l ?? []).map(r => [r.employeeId, r.deviceUserId ?? ''])));
        this.selected.set(new Set());
        this.loading.set(false);
      },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  tick(id: number, on: boolean): void {
    this.selected.update(s => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  }

  tickAll(on: boolean): void {
    this.selected.set(on ? new Set(this.visible().map(r => r.employeeId)) : new Set());
  }

  async assign(): Promise<void> {
    const ids = [...this.selected()];
    const problems: string[] = [];
    if (!ids.length) problems.push(this.transloco.translate('attendance.schedules.chooseEmployees'));
    if (!this.assignFrom()) problems.push(this.transloco.translate('attendance.schedules.fromRequired'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('attendance.checkTitle'), null, problems);
      return;
    }
    const shift = this.shifts().find(s => s.shiftId === this.assignShiftId());
    if (!(await this.notice.ask(this.transloco.translate('attendance.schedules.confirmAssign', {
      count: ids.length, shift: shift?.name ?? this.transloco.translate('attendance.schedules.defaultShift'), from: dmy(this.assignFrom())
    })))) return;
    this.busy.set(true);
    this.service.assign(this.assignShiftId(), this.assignFrom(), ids).subscribe({
      next: () => { this.busy.set(false); this.notice.say(this.transloco.translate('attendance.saved'), 'success'); this.load(); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  setDevice(id: number, value: string): void {
    this.devices.update(d => ({ ...d, [id]: value }));
  }

  saveDevice(r: TaScheduleRow): void {
    const value = (this.devices()[r.employeeId] ?? '').trim();
    if (value === (r.deviceUserId ?? '')) return;
    this.service.saveDeviceUser(r.employeeId, value || null).subscribe({
      next: () => {
        this.rows.update(l => l.map(x => x.employeeId === r.employeeId ? { ...x, deviceUserId: value || null } : x));
        this.notice.say(this.transloco.translate('attendance.saved'), 'success');
      },
      error: (err) => { this.setDevice(r.employeeId, r.deviceUserId ?? ''); this.showError(err); }
    });
  }

  openHistory(r: TaScheduleRow): void {
    this.service.scheduleHistory(r.employeeId).subscribe({
      next: (list) => this.history.set({ row: r, list: list ?? [] }),
      error: (err) => this.showError(err)
    });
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
function dmy(iso: string): string {
  return `${iso.substring(8, 10)}-${iso.substring(5, 7)}-${iso.substring(0, 4)}`;
}
