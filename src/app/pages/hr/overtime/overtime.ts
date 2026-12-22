import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrTransactionService } from '../../../core/services/hr/hrtransactionservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { HrEmployeeOption, HrLookup } from '../../../shared/interfaces/hr';
import { HrOvertime, HrOvertimeSave, HrTxAction, HrTxSettings } from '../../../shared/interfaces/hr-transactions';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { departmentPathOptions, departmentTreeIds } from '../../../shared/utils/department-paths';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { showApiProblems, showProblems } from '../../../shared/utils/form-problems';
import { hhmmToMinutes, minutesToHhmm } from '../../../shared/utils/hhmm';
import { HhmmMask } from '../../../shared/directives/hhmm-mask';
import { saveBlob } from '../../../shared/utils/line-import';
import { matchOvertimeRows, OvertimeImportRow } from '../../../shared/utils/overtime-import';

// The 3 kinds of overtime of a line: working day, weekly rest day, public holiday
export type OtKind = 'working' | 'rest' | 'holiday';
const MAX_MINUTES = 744 * 60;   // 31 days x 24 hours
const ZERO = '00:00';

// A line of the form: the times as typed (hh:mm); the rates / amount / payroll as saved
interface OtLine {
  key: number;
  employeeId: number | null;
  working: string;
  rest: string;
  holiday: string;
  notes: string;
  rates: { working: number; rest: number; holiday: number } | null;
  amount: number | null;
  payrollRunId: number | null;
  payrollCode: string | null;
}

// Human Resources > Overtime > a document (/hr/overtime/new, /hr/overtime/:id): the date, notes and a line per
// employee with the period's overtime on working days, rest days and public holidays (hh:mm) and its amount.
// The toolbar: new, save, approve, back to draft, cancel, back. A draft can be changed; the payroll whose period ends
// on or after the date pays the lines of an approved document (a paid line locks the document).
@Component({
  selector: 'app-hr-overtime',
  imports: [HhmmMask, DateInput, SearchSelect, SearchOptionsPipe, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './overtime.html',
})
export class HrOvertimePage implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly hr = inject(Hrservice);
  private readonly service = inject(HrTransactionService);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly kinds: OtKind[] = ['working', 'rest', 'holiday'];
  readonly hhmm = minutesToHhmm;

  employees = signal<HrEmployeeOption[]>([]);
  settings = signal<HrTxSettings | null>(null);
  hourly = signal<Map<number, number>>(new Map());
  readonly activeEmployees = computed(() => this.employees().filter(e => e.statusId === 1));
  departmentList = signal<HrLookup[]>([]);
  // The departments with active employees, in them or under them, as paths ("Management › Accounting")
  readonly departments = computed(() => {
    const used = new Set(this.activeEmployees().map(e => e.departmentId));
    return departmentPathOptions(this.departmentList())
      .filter(o => [...departmentTreeIds(this.departmentList(), Number(o.id))].some(id => used.has(id)));
  });

  doc = signal<HrOvertime | null>(null);
  overtimeDate = signal(monthEnd());
  notes = signal('');
  lines = signal<OtLine[]>([]);
  private nextKey = 1;
  private saved = signal('');
  busy = signal(false);
  bad = signal<Set<string>>(new Set());   // 'date', 'lines', `${key}.employee` / `.working` / `.rest` / `.holiday`

  readonly isNew = computed(() => !this.doc());
  readonly isDraft = computed(() => (this.doc()?.statusId ?? 1) === 1);
  readonly paid = computed(() => (this.doc()?.paidLines ?? 0) > 0);
  readonly isDirty = computed(() => this.isDraft() && this.snapshot() !== this.saved());
  readonly totals = computed(() => {
    const t = { employees: 0, working: 0, rest: 0, holiday: 0, total: 0, amount: 0 };
    for (const l of this.lines()) {
      if (l.employeeId) t.employees++;
      for (const k of this.kinds) t[k] += this.minutes(l, k) ?? 0;
      t.total += this.lineMinutes(l);
      t.amount += this.lineAmount(l) ?? 0;
    }
    return t;
  });

  ngOnInit(): void {
    this.hr.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
    this.hr.lookups('departments').subscribe({ next: l => this.departmentList.set(l ?? []), error: () => {} });
    this.service.settings().subscribe({ next: s => this.settings.set(s), error: () => {} });
    this.service.overtimeHourly().subscribe({ next: l => this.hourly.set(new Map((l ?? []).map(x => [x.employeeId, x.hourly]))), error: () => {} });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.load(id);
      else this.reset();
    });
  }

  private snapshot(): string {
    return JSON.stringify({
      d: this.overtimeDate(), n: this.notes().trim(),
      l: this.lines().map(x => [x.employeeId, this.minutes(x, 'working'), this.minutes(x, 'rest'), this.minutes(x, 'holiday'), x.notes.trim()]),
    });
  }

  private reset(): void {
    this.doc.set(null);
    this.overtimeDate.set(monthEnd());
    this.notes.set('');
    this.lines.set([]);
    this.bad.set(new Set());
    this.addLine();
    this.saved.set(this.snapshot());
  }

  private load(id: number): void {
    this.busy.set(true);
    this.service.overtimeGet(id).subscribe({
      next: (d) => { this.busy.set(false); this.show(d); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private show(d: HrOvertime): void {
    this.doc.set(d);
    this.overtimeDate.set(day(d.overtimeDate));
    this.notes.set(d.notes ?? '');
    this.lines.set((d.lines ?? []).map(l => ({
      key: this.nextKey++, employeeId: l.employeeId,
      working: minutesToHhmm(l.minutesWorking), rest: minutesToHhmm(l.minutesRest), holiday: minutesToHhmm(l.minutesHoliday), notes: l.notes ?? '',
      rates: { working: l.rateWorking, rest: l.rateRest, holiday: l.rateHoliday },
      amount: l.amount, payrollRunId: l.payrollRunId, payrollCode: l.payrollCode,
    })));
    this.bad.set(new Set());
    this.saved.set(this.snapshot());
  }

  // ---- Lines ----
  private blank(employeeId: number | null): OtLine {
    return { key: this.nextKey++, employeeId, working: ZERO, rest: ZERO, holiday: ZERO, notes: '', rates: null, amount: null, payrollRunId: null, payrollCode: null };
  }

  addLine(): void {
    this.lines.update(l => [...l, this.blank(null)]);
    this.clearBad('lines');
  }

  // A line for each active employee of a department not on the document yet
  addDepartment(departmentId: number | null): void {
    if (!departmentId) return;
    const last = this.lines()[this.lines().length - 1];
    if (last && !this.isUsed(last)) this.lines.update(l => l.slice(0, -1));   // an empty last line is replaced
    const taken = new Set(this.lines().map(l => l.employeeId));
    const ids = departmentTreeIds(this.departmentList(), departmentId);   // with the departments under it
    const add = this.activeEmployees().filter(e => ids.has(e.departmentId ?? 0) && !taken.has(e.employeeId));
    this.lines.update(l => [...l, ...add.map(e => this.blank(e.employeeId))]);
    if (!add.length) this.notice.say(this.transloco.translate('hrOt.departmentNone'), 'info');
    this.clearBad('lines');
  }

  removeLine(key: number): void {
    this.lines.update(l => l.filter(x => x.key !== key));
  }

  setLine(key: number, p: Partial<OtLine>): void {
    this.lines.update(l => l.map(x => x.key === key ? { ...x, ...p } : x));
    const b = new Set(this.bad());
    for (const k of Object.keys(p)) b.delete(key + '.' + (k === 'employeeId' ? 'employee' : k));
    this.bad.set(b);
  }

  setTime(key: number, kind: OtKind, value: string): void {
    this.setLine(key, { [kind]: value } as Partial<OtLine>);
  }

  // A time box showing more than 59 minutes (e.g. 02:75): red while it is typed
  badTime(l: OtLine, kind: OtKind): boolean {
    return this.minutes(l, kind) === null;
  }

  // The minutes of a kind (null: not a time), of the line, and its amount (hourly wage today x minutes / 60 x rate)
  minutes(l: OtLine, kind: OtKind): number | null {
    return hhmmToMinutes(l[kind]);
  }

  lineMinutes(l: OtLine): number {
    return this.kinds.reduce((s, k) => s + (this.minutes(l, k) ?? 0), 0);
  }

  lineAmount(l: OtLine): number | null {
    if (!this.isDraft()) return l.amount;
    const hourly = l.employeeId ? this.hourly().get(l.employeeId) : undefined;
    if (hourly === undefined) return null;
    const sum = this.kinds.reduce((s, k) => s + (this.minutes(l, k) ?? 0) * this.rateOf(k, l), 0);
    return Math.round(sum / 60 * hourly * 1000) / 1000;
  }

  // The rate of a kind: as saved on an approved / cancelled line, else the settings
  rateOf(kind: OtKind, l?: OtLine): number {
    if (l?.rates && !this.isDraft()) return l.rates[kind];
    const s = this.settings();
    if (!s) return 0;
    return kind === 'holiday' ? s.rateHoliday : kind === 'rest' ? s.rateRest : s.rateWorking;
  }

  // ---- Lines imported from Excel: employee code, working days, rest days, public holidays, note ----
  importOpen = signal(false);
  importBusy = signal(false);
  importFileName = signal<string | null>(null);
  importRows = signal<OvertimeImportRow[]>([]);
  readonly importOk = computed(() => this.importRows().filter(r => !r.problem));
  readonly importProblems = computed(() => this.importRows().filter(r => !!r.problem));

  openImport(): void {
    if (!this.isDraft()) return;
    this.importRows.set([]);
    this.importFileName.set(null);
    this.importOpen.set(true);
  }

  downloadImportTemplate(lang: 'en' | 'ar'): void {
    this.service.overtimeImportTemplate(lang).subscribe({
      next: (blob) => saveBlob(blob, lang === 'ar' ? 'overtime-import-ar.xlsx' : 'overtime-import.xlsx'),
      error: (err) => this.showError(err)
    });
  }

  readImportFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importFileName.set(file.name);
    this.importRows.set([]);
    this.importBusy.set(true);
    this.service.overtimeImportRead(file).subscribe({
      next: (r) => {
        this.importBusy.set(false);
        this.importRows.set(matchOvertimeRows(r.rows ?? [], this.employees(), MAX_MINUTES,
          (key, p) => this.transloco.translate('hrOt.import.' + key, p)));
        if (!this.importRows().length) this.notice.say(this.transloco.translate('hrOt.import.nothing'), 'warning');
      },
      error: (err) => { this.importBusy.set(false); this.showError(err); }
    });
  }

  // On the document already: the file's times take the place of the line's
  onDocument(employeeId: number | undefined): boolean {
    return !!employeeId && this.lines().some(l => l.employeeId === employeeId);
  }

  addImported(): void {
    const rows = this.importOk();
    if (!rows.length || !this.isDraft()) return;
    let added = 0, replaced = 0;
    const lines = this.lines().filter(l => this.isUsed(l));
    for (const r of rows) {
      const id = r.employee!.employeeId;
      const times = { working: minutesToHhmm(r.working), rest: minutesToHhmm(r.rest), holiday: minutesToHhmm(r.holiday) };
      const at = lines.findIndex(l => l.employeeId === id);
      if (at >= 0) { lines[at] = { ...lines[at], ...times, notes: r.note || lines[at].notes }; replaced++; }
      else { lines.push({ ...this.blank(id), ...times, notes: r.note }); added++; }
    }
    this.lines.set(lines);
    this.bad.set(new Set());
    this.importOpen.set(false);
    this.notice.say(this.transloco.translate('hrOt.import.done', { added, replaced }), 'success');
  }

  setDate(value: string): void {
    this.overtimeDate.set(value);
    this.clearBad('date');
  }

  employeeLabel(id: number | null): string {
    const e = this.employees().find(x => x.employeeId === id);
    return e ? `${e.employeeCode} ${e.name ?? ''}`.trim() : '';
  }

  invalid(field: string): boolean {
    return this.bad().has(field);
  }

  private clearBad(field: string): void {
    if (!this.bad().has(field)) return;
    const b = new Set(this.bad());
    b.delete(field);
    this.bad.set(b);
  }

  // ---- Toolbar ----
  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || (await this.notice.ask(this.transloco.translate('hr.discardChanges'), { danger: true }));
  }

  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate(['/hr/overtime']);
  }

  async newDoc(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/hr/overtime/new']);
    else this.reset();
  }

  // The lines that count (empty rows are left out)
  private used(): OtLine[] {
    return this.lines().filter(l => this.isUsed(l));
  }

  private isUsed(l: OtLine): boolean {
    return !!l.employeeId || this.kinds.some(k => this.minutes(l, k) !== 0) || !!l.notes.trim();
  }

  // Every problem at once (the fields are outlined in red)
  private problems(): string[] {
    const t = (k: string, p?: object) => this.transloco.translate(k, p);
    const out: string[] = [];
    const bad = new Set<string>();
    if (!this.overtimeDate()) { out.push(t('hrOt.problems.date')); bad.add('date'); }
    const lines = this.used();
    if (!lines.length) { out.push(t('hrOt.problems.noLines')); bad.add('lines'); }
    const seen = new Set<number>();
    lines.forEach((l, i) => {
      const n = i + 1;
      if (!l.employeeId) { out.push(t('hrOt.problems.employee', { n })); bad.add(l.key + '.employee'); }
      else if (seen.has(l.employeeId)) { out.push(t('hrOt.problems.twice', { n })); bad.add(l.key + '.employee'); }
      if (l.employeeId) seen.add(l.employeeId);
      const wrong = this.kinds.filter(k => { const m = this.minutes(l, k); return m === null || m > MAX_MINUTES; });
      if (wrong.length) { out.push(t('hrOt.problems.time', { n })); wrong.forEach(k => bad.add(l.key + '.' + k)); }
      else if (this.lineMinutes(l) === 0) { out.push(t('hrOt.problems.hours', { n })); this.kinds.forEach(k => bad.add(l.key + '.' + k)); }
    });
    this.bad.set(bad);
    return out;
  }

  save(): void {
    if (!this.isDraft() || this.busy()) return;
    const problems = this.problems();
    if (problems.length) { showProblems(this.notice, this.transloco, problems); return; }
    const dto: HrOvertimeSave = {
      overtimeDate: this.overtimeDate(),
      notes: this.notes().trim() || null,
      lines: this.used().map(l => ({
        employeeId: l.employeeId, minutesWorking: this.minutes(l, 'working') ?? 0, minutesRest: this.minutes(l, 'rest') ?? 0,
        minutesHoliday: this.minutes(l, 'holiday') ?? 0, notes: l.notes.trim() || null,
      })),
    };
    const isNew = this.isNew();
    this.busy.set(true);
    this.service.overtimeSave(this.doc()?.id ?? 0, dto).subscribe({
      next: (d) => {
        this.busy.set(false);
        this.show(d);
        this.notice.say(this.transloco.translate('hrTx.saved', { code: d.code }), 'success');
        if (isNew) this.router.navigate(['/hr/overtime', d.id], { replaceUrl: true });
      },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  async act(action: HrTxAction): Promise<void> {
    const d = this.doc();
    if (!d || this.busy()) return;
    if (this.isDirty()) { this.notice.say(this.transloco.translate('hrOt.saveFirst'), 'warning'); return; }
    const ok = await this.notice.ask(this.transloco.translate('hrOt.confirm.' + action, { code: d.code, n: d.lineCount }), { danger: action === 'cancel' });
    if (!ok) return;
    this.busy.set(true);
    this.service.overtimeAction(d.id, action).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.show(r);
        if (action === 'approve') this.notice.say(this.transloco.translate('hrOt.approved', { code: r.code }), 'success');
      },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  statusLabel(): string {
    const d = this.doc();
    if (!d) return 'hrOt.new';
    if (d.statusId === 2 && d.paidLines > 0) return d.paidLines >= d.lineCount ? 'hrOt.status.paid' : 'hrOt.status.partlyPaid';
    return 'hrTx.status.' + d.statusId;
  }

  statusClass(): string {
    const s = this.doc()?.statusId ?? 0;
    return s === 2 ? 'bg-emerald-100 text-emerald-800' : s === 1 ? 'bg-amber-100 text-amber-800' : s === 3 ? 'bg-red-100 text-red-700' : 'text-amber-700 bg-amber-50 border border-amber-200';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    if (showApiProblems(this.notice, this.transloco, err)) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// The last day of this month: a month's overtime is paid by that month's payroll
function monthEnd(): string { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
function day(v: string | null | undefined): string { return v ? v.substring(0, 10) : ''; }
