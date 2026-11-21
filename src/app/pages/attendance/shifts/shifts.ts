import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { AttendanceService } from '../../../core/services/attendance/attendanceservice';
import { TaShift } from '../../../shared/interfaces/attendance';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Time attendance > Shifts: the working hours (an end at or before the start ends the next day: a night shift),
// the break, the grace minutes before late / early leave count, the least overtime counted and the weekly days
// off. Edited in the table (the first row adds one). The default shift is worked by employees without a schedule.
@Component({
  selector: 'app-attendance-shifts',
  imports: [TranslocoDirective],
  templateUrl: './shifts.html',
})
export class AttendanceShiftsPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AttendanceService);
  private readonly transloco = inject(TranslocoService);

  readonly weekDays = [1, 2, 3, 4, 5, 6, 7];     // ISO: Monday ... Sunday
  rows = signal<TaShift[]>([]);
  newRow = signal<TaShift>(this.blank());
  busy = signal(false);
  loading = signal(false);
  readonly tableRows = computed(() => [this.newRow(), ...this.rows()]);

  ngOnInit(): void {
    this.load();
  }

  private blank(): TaShift {
    return { shiftId: 0, code: '', nameEn: '', nameAr: '', startTime: '08:00', endTime: '17:00', breakMinutes: 60, lateGraceMinutes: 10,
      earlyGraceMinutes: 0, overtimeMinMinutes: 30, daysOff: '5,6', isActive: true };
  }

  load(): void {
    this.loading.set(true);
    this.service.shifts().subscribe({
      next: (l) => { this.rows.set(l ?? []); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  set(id: number, field: keyof TaShift, value: unknown): void {
    if (id === 0) {
      this.newRow.update(r => ({ ...r, [field]: value }));
      return;
    }
    this.rows.update(list => list.map(r => r.shiftId === id ? { ...r, [field]: value } : r));
  }

  isOff(r: TaShift, day: number): boolean {
    return (r.daysOff ?? '').split(',').includes(String(day));
  }

  toggleDay(r: TaShift, day: number): void {
    const days = new Set((r.daysOff ?? '').split(',').filter(x => x));
    if (days.has(String(day))) days.delete(String(day)); else days.add(String(day));
    this.set(r.shiftId, 'daysOff', [...days].sort().join(','));
  }

  // The length of the shift (a night shift ends the next day), less the break
  hours(r: TaShift): string {
    if (!r.startTime || !r.endTime) return '';
    const m = (t: string) => Number(t.substring(0, 2)) * 60 + Number(t.substring(3, 5));
    let len = m(r.endTime) - m(r.startTime);
    if (len <= 0) len += 1440;
    len -= r.breakMinutes || 0;
    return `${Math.floor(len / 60)}:${String(len % 60).padStart(2, '0')}`;
  }

  isNight(r: TaShift): boolean {
    return !!r.startTime && !!r.endTime && r.endTime <= r.startTime;
  }

  save(row: TaShift): void {
    const problems: string[] = [];
    if (!row.nameEn?.trim() && !row.nameAr?.trim()) problems.push(this.transloco.translate('attendance.shifts.nameRequired'));
    if (!row.startTime || !row.endTime || row.startTime === row.endTime) problems.push(this.transloco.translate('attendance.shifts.timesRequired'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('attendance.checkTitle'), null, problems);
      return;
    }
    this.run(this.service.saveShift(row), row.shiftId === 0);
  }

  async remove(row: TaShift): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('attendance.shifts.confirmDelete', { name: row.nameEn || row.nameAr || row.code }), { danger: true }))) return;
    this.run(this.service.deleteShift(row.shiftId), false);
  }

  makeDefault(row: TaShift): void {
    this.run(this.service.setDefaultShift(row.shiftId), false);
  }

  private run(request: Observable<TaShift[]>, clearNew: boolean): void {
    this.busy.set(true);
    request.subscribe({
      next: (list) => {
        this.busy.set(false);
        this.rows.set(list ?? []);
        if (clearNew) this.newRow.set(this.blank());
        this.notice.say(this.transloco.translate('attendance.saved'), 'success');
      },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
