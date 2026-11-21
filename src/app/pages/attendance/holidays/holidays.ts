import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { AttendanceService } from '../../../core/services/attendance/attendanceservice';
import { TaHoliday } from '../../../shared/interfaces/attendance';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Time attendance > Public holidays: no one is absent on them and work on them is overtime. Edited in the table
// (the first row adds one); a holiday is one day or a few (from - to).
@Component({
  selector: 'app-attendance-holidays',
  imports: [TranslocoDirective, DateInput],
  templateUrl: './holidays.html',
})
export class AttendanceHolidaysPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AttendanceService);
  private readonly transloco = inject(TranslocoService);

  readonly years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() + 1 - i);
  year = signal<number | null>(new Date().getFullYear());
  rows = signal<TaHoliday[]>([]);
  newRow = signal<TaHoliday>(this.blank());
  busy = signal(false);
  loading = signal(false);
  readonly tableRows = computed(() => [this.newRow(), ...this.rows()]);
  readonly totalDays = computed(() => this.rows().reduce((s, r) => s + (r.days ?? 0), 0));

  ngOnInit(): void {
    this.load();
  }

  private blank(): TaHoliday {
    return { holidayId: 0, nameEn: '', nameAr: '', fromDate: null, toDate: null };
  }

  load(): void {
    this.loading.set(true);
    this.service.holidays(this.year()).subscribe({
      next: (l) => { this.rows.set(l ?? []); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  set(id: number, field: keyof TaHoliday, value: unknown): void {
    if (id === 0) {
      this.newRow.update(r => ({ ...r, [field]: value }));
      return;
    }
    this.rows.update(list => list.map(r => r.holidayId === id ? { ...r, [field]: value } : r));
  }

  day(value: string | null): string {
    return value ? value.substring(0, 10) : '';
  }

  save(row: TaHoliday): void {
    const problems: string[] = [];
    if (!row.nameEn?.trim() && !row.nameAr?.trim()) problems.push(this.transloco.translate('attendance.holidays.nameRequired'));
    if (!row.fromDate) problems.push(this.transloco.translate('attendance.holidays.fromRequired'));
    else if (row.toDate && this.day(row.toDate) < this.day(row.fromDate)) problems.push(this.transloco.translate('attendance.process.dateOrder'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('attendance.checkTitle'), null, problems);
      return;
    }
    this.run(this.service.saveHoliday({ ...row, fromDate: this.day(row.fromDate), toDate: this.day(row.toDate) || this.day(row.fromDate) }), row.holidayId === 0);
  }

  async remove(row: TaHoliday): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('attendance.holidays.confirmDelete', { name: row.nameEn || row.nameAr }), { danger: true }))) return;
    this.run(this.service.deleteHoliday(row.holidayId, this.year()), false);
  }

  private run(request: Observable<TaHoliday[]>, clearNew: boolean): void {
    this.busy.set(true);
    request.subscribe({
      next: () => {
        this.busy.set(false);
        if (clearNew) this.newRow.set(this.blank());
        this.notice.say(this.transloco.translate('attendance.saved'), 'success');
        this.load();
      },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
