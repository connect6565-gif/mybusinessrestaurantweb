import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AttendanceService } from '../../../core/services/attendance/attendanceservice';
import { TaImportCheck } from '../../../shared/interfaces/attendance';
import { Pager } from '../../../shared/components/pager/pager';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { saveBlob } from '../../../shared/utils/line-import';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Time attendance > Import from the device: the punch log exported from a fingerprint / face device (Excel, CSV,
// or the device's text log such as attlog.dat) is read and matched to the employees (their device number, else
// their employee code) at once; nothing is saved until Import. Punches already there are skipped, so the same log
// can be imported again. Optionally the days of the log are processed into the daily attendance right after.
@Component({
  selector: 'app-attendance-import',
  imports: [ToolbarBack, CommonModule, RouterLink, TranslocoDirective, Pager],
  templateUrl: './import.html',
})
export class AttendanceImportPage {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AttendanceService);
  private readonly transloco = inject(TranslocoService);

  // The template in English or Arabic headings
  downloadTemplate(lang: 'en' | 'ar'): void {
    this.service.importTemplate(lang).subscribe({
      next: (blob) => saveBlob(blob, lang === 'ar' ? 'punches-import-ar.xlsx' : 'punches-import.xlsx'),
      error: (err) => this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error')
    });
  }

  readonly accept = '.xlsx,.csv,.txt,.dat,.log';
  file = signal<File | null>(null);
  dragging = signal(false);
  busy = signal<'check' | 'import' | null>(null);
  result = signal<TaImportCheck | null>(null);
  process = signal(true);
  onlyProblems = signal(false);
  page = signal(1);
  pageSize = signal(50);

  readonly filtered = computed(() => (this.result()?.sample ?? []).filter(r => !this.onlyProblems() || r.problem));
  readonly rows = computed(() => this.filtered().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly canImport = computed(() => !!this.file() && !!this.result() && !this.result()!.result && this.result()!.matched > 0 && !this.busy());

  private lang(): string {
    return this.transloco.getActiveLang() === 'ar' ? 'ar' : 'en';
  }

  onFile(input: HTMLInputElement): void {
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (f) this.setFile(f);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const f = event.dataTransfer?.files?.[0];
    if (f) this.setFile(f);
  }

  private setFile(f: File): void {
    const ext = f.name.toLowerCase().split('.').pop() ?? '';
    if (!['xlsx', 'csv', 'txt', 'dat', 'log'].includes(ext)) {
      this.notice.say(this.transloco.translate(ext === 'xls' ? 'productImport.messages.oldXls' : 'attendance.import.wrongType'), 'warning');
      return;
    }
    this.file.set(f);
    this.result.set(null);
    this.check();
  }

  clearFile(): void {
    this.file.set(null);
    this.result.set(null);
  }

  check(): void {
    const f = this.file();
    if (!f) return;
    this.busy.set('check');
    this.service.importLog(f, this.lang(), false, false).subscribe({
      next: (r) => { this.busy.set(null); this.result.set(r); this.page.set(1); this.onlyProblems.set(r.problems > 0); },
      error: (err) => { this.busy.set(null); this.result.set(null); this.showError(err); }
    });
  }

  async runImport(): Promise<void> {
    const f = this.file();
    const r = this.result();
    if (!f || !r || !this.canImport()) return;
    const ok = await this.notice.confirm({
      kind: 'info',
      title: this.transloco.translate('attendance.import.confirmTitle', { count: r.matched }),
      items: [
        ...(r.problems ? [this.transloco.translate('attendance.import.confirmProblems', { count: r.problems })] : []),
        ...(this.process() ? [this.transloco.translate('attendance.import.confirmProcess')] : []),
      ],
      okText: this.transloco.translate('attendance.import.import'),
    });
    if (!ok) return;
    this.busy.set('import');
    this.service.importLog(f, this.lang(), true, this.process()).subscribe({
      next: (res) => {
        this.busy.set(null);
        this.result.set(res);
        this.notice.say(this.transloco.translate('attendance.import.done', { inserted: res.result?.inserted ?? 0, skipped: res.result?.skipped ?? 0 }), 'success');
      },
      error: (err) => { this.busy.set(null); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
