import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { FinancialPeriod, FinancialPeriodService, FinancialYear, GenerateResult } from '../../../core/services/finance/financialperiodservice';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { YearClosingService } from '../../../core/services/finance/yearclosingservice';
import { Permission } from '../../../core/security/permissions';
import { YearClosing } from './year-closing/year-closing';

import { NoticeService } from '../../../core/services/notice/notice-service';
// Administration > Financial periods: the date ranges users may work in. Receiving, supplier returns, transfers,
// stock adjustments, production, vouchers, POS / shop sales and sales returns can be created, changed, posted
// or cancelled only when their date is in an open period. The database enforces it for every screen and device.
@Component({
  selector: 'app-financialperiods',
  imports: [DateInput, TranslocoDirective, DatePipe, DecimalPipe, YearClosing],
  templateUrl: './financialperiods.html',
})
export class Financialperiods implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(FinancialPeriodService);
  private readonly transloco = inject(TranslocoService);

  periods = signal<FinancialPeriod[]>([]);
  loading = signal(false);
  busy = signal(false);
  year = signal(new Date().getFullYear());
  newPeriod = signal<FinancialPeriod>(this.empty());

  // The list shows one year at a time (0 = every year) and, if asked, only the open or the closed periods
  filterYear = signal<number>(new Date().getFullYear());

  // Add the months: of a calendar year, or from a date to a date (a fiscal year such as 01-07-2027 .. 30-06-2028)
  addMode = signal<'year' | 'range'>('year');
  rangeFrom = signal('');
  rangeTo = signal('');

  // Master periods (financial years): each "Add months" makes one, with a required and unique name.
  // Every period belongs to one (a new period chooses it) and lies inside its dates.
  // The name is suggested (the year, or "2027-2028" from the dates) until the user types one.
  masters = signal<FinancialYear[]>([]);
  masterName = signal(String(new Date().getFullYear()));
  private masterNameTyped = false;
  filterMaster = signal<number | 'all'>('all');
  renameText = signal('');
  readonly selectedMaster = computed(() => {
    const id = this.filterMaster();
    return typeof id === 'number' ? this.masters().find(m => m.financialYearId === id) ?? null : null;
  });

  setMasterName(value: string): void {
    this.masterName.set(value);
    this.masterNameTyped = value.trim().length > 0;
  }

  // A suggestion from the year or the dates, unless the user typed a name
  suggestMasterName(): void {
    if (this.masterNameTyped) return;
    if (this.addMode() === 'year') { this.masterName.set(String(this.year())); return; }
    const from = day(this.rangeFrom()).substring(0, 4), to = day(this.rangeTo()).substring(0, 4);
    this.masterName.set(from && to ? (from === to ? from : `${from}-${to}`) : '');
  }

  setFilterMaster(value: string): void {
    const v = value === 'all' ? value : Number(value);
    this.filterMaster.set(v);
    if (typeof v === 'number') {
      this.filterYear.set(0);   // a master can cover two years
      this.newPeriod.update(p => ({ ...p, financialYearId: v }));
      this.renameText.set(this.masters().find(m => m.financialYearId === v)?.yearName ?? '');
    }
  }

  // The name is required and must not be used by another master period (the database checks it too)
  private masterNameProblem(name: string, exceptId = 0): string | null {
    if (!name) return 'periods.messages.masterRequired';
    const key = name.toLocaleLowerCase();
    return this.masters().some(m => m.financialYearId !== exceptId && m.yearName.trim().toLocaleLowerCase() === key)
      ? 'periods.messages.masterExists' : null;
  }

  renameMaster(): void {
    const m = this.selectedMaster();
    if (!m) return;
    const name = this.renameText().trim();
    const problem = this.masterNameProblem(name, m.financialYearId);
    if (problem) { this.notice.say(this.transloco.translate(problem, { name }), 'warning'); return; }
    this.run(this.service.renameYear(m.financialYearId, name), (res) => {
      this.masters.set(res.years);
      this.periods.set(this.normalize(res.periods));
      this.notice.say(this.transloco.translate('periods.messages.masterRenamed', { name }), 'success');
    });
  }

  async deleteMaster(): Promise<void> {
    const m = this.selectedMaster();
    if (!m) return;
    if (!(await this.notice.ask(this.transloco.translate('periods.messages.confirmDeleteMaster', { name: m.yearName, n: m.periods }), { danger: true }))) return;
    this.run(this.service.deleteYear(m.financialYearId), (res) => {
      this.masters.set(res.years);
      this.periods.set(this.normalize(res.periods));
      this.filterMaster.set('all');
      this.newPeriod.update(p => ({ ...p, financialYearId: this.defaultMaster() }));
      this.notice.say(this.transloco.translate('periods.messages.masterDeleted', { name: m.yearName }), 'success');
    });
  }

  // Year-end closing: it makes a journal voucher, so it needs that permission too (also: accounting is licensed)
  private readonly closingService = inject(YearClosingService);
  readonly canCloseYear = inject(UserStateService).hasPermission(Permission.Voucher);
  closingYear = signal<FinancialYear | null>(null);

  // The months of a closed year stay closed until the closing is undone
  isYearClosed(id: number | null | undefined): boolean {
    return this.masters().some(m => m.financialYearId === id && !!m.closedAt);
  }

  yearClosed(): void {
    this.closingYear.set(null);
    this.reload();
  }

  async reopenYear(m: FinancialYear): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate(m.closingVoucherCode ? 'periods.closing.confirmUndo' : 'periods.closing.confirmUndoEmpty',
      { name: m.yearName, code: m.closingVoucherCode }), { danger: true }))) return;
    this.run(this.closingService.reopen(m.financialYearId), () => {
      this.notice.say(this.transloco.translate('periods.closing.undone', { name: m.yearName }), 'success');
      this.reload();
    });
  }

  private reload(): void {
    this.service.list().subscribe({ next: (list) => this.periods.set(this.normalize(list)), error: (err) => this.showError(err) });
    this.loadMasters();
    this.service.refreshStatus();
  }

  private loadMasters(): void {
    this.service.years().subscribe({
      next: (list) => {
        this.masters.set(list ?? []);
        const id = this.newPeriod().financialYearId;
        if (!id || !this.masters().some(m => m.financialYearId === id))
          this.newPeriod.update(p => ({ ...p, financialYearId: this.defaultMaster() }));
      },
      error: (err) => this.showError(err),
    });
  }

  // For a new period: the master period of today, else the newest one
  private defaultMaster(): number | null {
    const list = this.masters();
    return (list.find(m => day(m.dateFrom) <= this.today && day(m.dateTo) >= this.today) ?? list[0])?.financialYearId ?? null;
  }

  // After "Add months": show the new master period
  private generated(res: GenerateResult, name: string): void {
    this.periods.set(this.normalize(res.periods));
    this.loadMasters();
    this.filterYear.set(0);
    this.filterMaster.set(res.financialYearId);
    this.newPeriod.update(p => ({ ...p, financialYearId: res.financialYearId }));
    this.renameText.set(name);
    this.masterNameTyped = false;
    this.notice.say(this.transloco.translate('periods.messages.masterGenerated', { name, n: res.added, linked: res.linked }), 'success');
  }
  filterStatus = signal<'all' | 'open' | 'closed'>('all');

  // The years that have periods, and the current one
  readonly years = computed(() => {
    const set = new Set<number>([new Date().getFullYear()]);
    for (const p of this.periods()) {
      const from = Number(day(p.dateFrom).substring(0, 4)), to = Number(day(p.dateTo).substring(0, 4));
      for (let y = from; y && y <= to && y - from < 50; y++) set.add(y);
    }
    return [...set].sort((a, b) => b - a);
  });

  // A period is in the year when any of its days is
  readonly shown = computed(() => {
    const year = this.filterYear(), status = this.filterStatus(), master = this.filterMaster();
    return this.periods().filter(p =>
      (!year || (day(p.dateFrom) <= `${year}-12-31` && day(p.dateTo) >= `${year}-01-01`)) &&
      (status === 'all' || (status === 'open') === p.isOpen) &&
      (master === 'all' || p.financialYearId === master));
  });

  readonly today = toIso(new Date());
  // Is today in an open period? (else nothing dated today can be saved: POS sales included)
  readonly todayOpen = computed(() => {
    const list = this.periods();
    return list.some(p => p.isOpen && day(p.dateFrom) <= this.today && this.today <= day(p.dateTo));
  });

  ngOnInit(): void {
    this.loading.set(true);
    this.service.list().subscribe({
      next: (list) => { this.periods.set(this.normalize(list)); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
    this.loadMasters();
  }

  day(value: string): string {
    return day(value);
  }

  isCurrent(p: FinancialPeriod): boolean {
    return day(p.dateFrom) <= this.today && this.today <= day(p.dateTo);
  }

  setField(id: number, field: 'periodName' | 'dateFrom' | 'dateTo' | 'notes', value: string): void {
    this.periods.update(list => list.map(p => p.periodId === id ? { ...p, [field]: value } : p));
  }

  setNew(field: 'periodName' | 'dateFrom' | 'dateTo' | 'notes', value: string): void {
    this.newPeriod.update(p => ({ ...p, [field]: value }));
  }

  setNewMaster(value: string): void {
    this.newPeriod.update(p => ({ ...p, financialYearId: Number(value) || null }));
  }

  save(p: FinancialPeriod): void {
    if (!p.periodName?.trim() || !p.dateFrom || !p.dateTo) {
      this.notice.say(this.transloco.translate('periods.messages.required'), 'warning');
      return;
    }
    if (!p.financialYearId) {
      this.notice.say(this.transloco.translate('periods.messages.masterChoose'), 'warning');
      return;
    }
    this.run(this.service.save({ ...p, dateFrom: day(p.dateFrom), dateTo: day(p.dateTo) }), (list) => {
      this.periods.set(this.normalize(list));
      this.loadMasters();
      if (!p.periodId) this.newPeriod.set({ ...this.empty(), financialYearId: p.financialYearId });
    });
  }

  async toggle(p: FinancialPeriod): Promise<void> {
    if (p.isOpen && (p.savedDocuments ?? 0) > 0) {
      this.notice.say(this.transloco.translate('periods.messages.hasSaved', { name: p.periodName, n: p.savedDocuments }), 'warning');
      return;
    }
    const key = p.isOpen ? 'periods.messages.confirmClose' : 'periods.messages.confirmOpen';
    if (!(await this.notice.ask(this.transloco.translate(key, { name: p.periodName, from: day(p.dateFrom), to: day(p.dateTo) })))) return;
    this.run(this.service.setOpen(p.periodId, !p.isOpen), (list) => this.periods.set(this.normalize(list)));
  }

  async remove(p: FinancialPeriod): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('periods.messages.confirmDelete', { name: p.periodName }), { danger: true }))) return;
    this.run(this.service.delete(p.periodId), (list) => this.periods.set(this.normalize(list)));
  }

  generateYear(): void {
    const year = Number(this.year());
    if (!(year >= 2000 && year <= 2100)) return;
    const name = this.masterName().trim();
    const problem = this.masterNameProblem(name);
    if (problem) { this.notice.say(this.transloco.translate(problem, { name }), 'warning'); return; }
    this.run(this.service.generateYear(year, name), (res) => this.generated(res, name));
  }

  generateRange(): void {
    const from = day(this.rangeFrom()), to = day(this.rangeTo());
    if (!from || !to) {
      this.notice.say(this.transloco.translate('periods.messages.rangeRequired'), 'warning');
      return;
    }
    if (to < from) {
      this.notice.say(this.transloco.translate('periods.messages.rangeOrder'), 'warning');
      return;
    }
    const name = this.masterName().trim();
    const problem = this.masterNameProblem(name);
    if (problem) { this.notice.say(this.transloco.translate(problem, { name }), 'warning'); return; }
    this.run(this.service.generateRange(name, from, to), (res) => this.generated(res, name));
  }

  private normalize(list: FinancialPeriod[]): FinancialPeriod[] {
    return (list ?? []).map(p => ({ ...p, dateFrom: day(p.dateFrom), dateTo: day(p.dateTo) }));
  }

  private empty(): FinancialPeriod {
    return { periodId: 0, periodName: '', dateFrom: '', dateTo: '', isOpen: true, notes: '' };
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    this.busy.set(true);
    request.subscribe({
      next: (result) => { this.busy.set(false); done(result); this.service.refreshStatus(); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

// 'yyyy-MM-dd' of an API date ('2026-10-01T00:00:00' -> '2026-10-01')
function day(value: string): string {
  return (value ?? '').substring(0, 10);
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
