import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Budget, BudgetOptions, BudgetService } from '../../../core/services/finance/budgetservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { CostCenterStatus } from '../../../shared/interfaces/costcenter';
import { BudgetAccount, matchBudgetRows, monthsOf, readAmount, spreadEvenly } from '../../../shared/utils/budget';
import { saveBlob } from '../../../shared/utils/line-import';
import { toFils } from '../../../shared/utils/voucher-import';

// Accounting > Budgets: the list, and one budget (a financial year and a cost center, or general) as a table of the
// revenue and expense accounts by month. A year's amount is spread evenly over the months. Amounts are in fils here.
@Component({
  selector: 'app-budgets',
  imports: [ToolbarBack, TranslocoDirective, DecimalPipe, DatePipe],
  templateUrl: './budgets.html',
})
export class Budgets implements OnInit {
  private readonly notice = inject(NoticeService);
  private readonly service = inject(BudgetService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  budgets = signal<Budget[]>([]);
  options = signal<BudgetOptions>({ years: [], costCenters: [], accounts: [] });
  isLoading = signal(false);
  isBusy = signal(false);

  // ---- The open budget ----
  isOpen = signal(false);
  budgetId = signal(0);                     // 0 = a new one
  yearId = signal<number | null>(null);
  costCenterId = signal<number | null>(null);
  notes = signal('');
  amounts = signal<Record<number, number[]>>({});
  changed = signal(false);
  search = signal('');
  onlyWithAmounts = signal(false);

  readonly year = computed(() => this.options().years.find(y => y.financialYearId === this.yearId()) ?? null);
  readonly months = computed(() => { const y = this.year(); return y ? monthsOf(y.dateFrom, y.dateTo) : []; });
  // Active cost centers, and the one the budget has
  readonly costCenters = computed(() => this.options().costCenters
    .filter(c => c.costCenterStatusId !== CostCenterStatus.Inactive || c.costCenterId === this.costCenterId()));

  readonly blocks = computed(() => {
    const term = this.search().trim().toLowerCase(), amounts = this.amounts(), only = this.onlyWithAmounts();
    return (['R', 'C', 'E'] as const).map(key => {
      const all = this.options().accounts.filter(a => a.block === key);
      return {
        key, count: all.length, totals: this.sum(all, amounts),
        rows: all.filter(a => (!only || !!amounts[a.accountId]?.some(v => v !== 0)) &&
          (!term || `${a.accountCode} ${a.accountNameEn} ${a.accountNameAr}`.toLowerCase().includes(term))),
      };
    }).filter(b => b.count > 0);
  });
  // Revenue less cost of sales and expenses, by month
  readonly net = computed(() => this.months().map((_, i) =>
    this.blocks().reduce((s, b) => s + (b.key === 'R' ? 1 : -1) * b.totals[i], 0)));

  ngOnInit(): void {
    this.load();
    this.service.options().subscribe({ next: (o) => this.options.set(o), error: (err) => this.showError(err) });
  }

  private load(): void {
    this.isLoading.set(true);
    this.service.list().subscribe({
      next: (list) => { this.isLoading.set(false); this.budgets.set(list ?? []); },
      error: (err) => { this.isLoading.set(false); this.showError(err); }
    });
  }

  // ---- Open / close ----

  async newBudget(): Promise<void> {
    if (!(await this.mayLeave())) return;
    if (this.options().years.length === 0) {
      this.notice.say(this.t('noYears'), 'warning');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const years = this.options().years;
    const year = years.find(y => y.dateFrom.slice(0, 10) <= today && y.dateTo.slice(0, 10) >= today) ?? years[0];
    this.show(0, year.financialYearId, null, '', {});
  }

  async openBudget(b: Budget): Promise<void> {
    if (this.isBusy() || !(await this.mayLeave())) return;
    this.isBusy.set(true);
    this.service.get(b.budgetId).subscribe({
      next: (full) => { this.isBusy.set(false); this.showBudget(full); },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  async closeBudget(): Promise<void> {
    if (!(await this.mayLeave())) return;
    this.isOpen.set(false);
    this.changed.set(false);
    this.load();
  }

  private showBudget(b: Budget): void {
    const months = monthsOf(b.dateFrom, b.dateTo);
    const amounts: Record<number, number[]> = {};
    for (const l of b.lines ?? []) {
      const at = months.indexOf(l.monthStart.slice(0, 7));
      if (at >= 0) (amounts[l.accountId] ??= months.map(() => 0))[at] = toFils(l.amount);
    }
    this.show(b.budgetId, b.financialYearId, b.costCenterId, b.notes ?? '', amounts);
  }

  private show(id: number, yearId: number, costCenterId: number | null, notes: string, amounts: Record<number, number[]>): void {
    this.budgetId.set(id);
    this.yearId.set(yearId);
    this.costCenterId.set(costCenterId);
    this.notes.set(notes);
    this.amounts.set(amounts);
    this.search.set('');
    this.onlyWithAmounts.set(false);
    this.changed.set(false);
    this.isOpen.set(true);
  }

  private async mayLeave(): Promise<boolean> {
    return !this.isOpen() || !this.changed() || await this.notice.ask(this.t('leave'), { danger: true });
  }

  // Another year: the amounts keep their place (first month to first month)
  setYear(id: number): void {
    this.yearId.set(id);
    const n = this.months().length, moved: Record<number, number[]> = {};
    for (const [account, list] of Object.entries(this.amounts())) moved[Number(account)] = Array.from({ length: n }, (_, i) => list[i] ?? 0);
    this.amounts.set(moved);
    this.changed.set(true);
  }

  setCostCenter(value: string): void {
    this.costCenterId.set(value ? Number(value) : null);
    this.changed.set(true);
  }

  // ---- Amounts ----

  amount(accountId: number, month: number): number {
    return this.amounts()[accountId]?.[month] ?? 0;
  }

  rowTotal(accountId: number): number {
    return (this.amounts()[accountId] ?? []).reduce((s, v) => s + v, 0);
  }

  total(list: number[]): number {
    return list.reduce((s, v) => s + v, 0);
  }

  // Shown in a box: nothing for 0
  text(fils: number): string {
    return fils === 0 ? '' : (fils / 1000).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  }

  // month -1: the year's total, spread evenly
  setAmount(accountId: number, month: number, input: HTMLInputElement): void {
    const before = month < 0 ? this.rowTotal(accountId) : this.amount(accountId, month);
    const read = readAmount(input.value, this.why);
    if (read.problem) {
      input.value = this.text(before);
      this.notice.say(read.problem, 'warning');
      return;
    }
    input.value = this.text(read.fils);
    if (read.fils === before) return;
    const n = this.months().length;
    const row = month < 0 ? spreadEvenly(read.fils, n) : Array.from({ length: n }, (_, i) => i === month ? read.fils : this.amount(accountId, i));
    this.amounts.update(a => ({ ...a, [accountId]: row }));
    this.changed.set(true);
  }

  private sum(accounts: BudgetAccount[], amounts: Record<number, number[]>): number[] {
    return this.months().map((_, i) => accounts.reduce((s, a) => s + (amounts[a.accountId]?.[i] ?? 0), 0));
  }

  // ---- Save / delete ----

  save(): void {
    const year = this.year();
    if (this.isBusy() || !this.isOpen()) return;
    if (!year) {
      this.notice.say(this.t('yearRequired'), 'warning');
      return;
    }
    const months = this.months();
    const lines = Object.entries(this.amounts()).flatMap(([id, list]) => list
      .map((v, i) => ({ accountId: Number(id), monthStart: `${months[i]}-01`, amount: v / 1000 })).filter(l => l.amount !== 0));
    if (lines.length === 0) {
      this.notice.say(this.t('noAmounts'), 'warning');
      return;
    }
    this.isBusy.set(true);
    this.service.save(this.budgetId(), { financialYearId: year.financialYearId, costCenterId: this.costCenterId(), notes: this.notes().trim() || null, lines }).subscribe({
      next: (saved) => {
        this.isBusy.set(false);
        this.budgetId.set(saved.budgetId);
        this.changed.set(false);
        this.load();
        this.notice.say(this.t('saved', { name: this.title(saved) }), 'success');
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  async remove(b: Budget): Promise<void> {
    if (!(await this.notice.ask(this.t('confirmDelete', { name: this.title(b) }), { danger: true }))) return;
    this.service.delete(b.budgetId).subscribe({ next: () => this.load(), error: (err) => this.showError(err) });
  }

  // ---- Excel ----

  downloadExcel(): void {
    const year = this.year();
    if (!year) return;
    const lang = this.language.current() === 'ar' ? 'ar' : 'en';
    if (this.changed() && this.budgetId()) this.notice.say(this.t('excelSavedOnly'), 'warning');
    this.service.excel(year.financialYearId, this.budgetId(), lang).subscribe({
      next: (blob) => saveBlob(blob, `budget-${year.yearName.replace(/[^\p{L}\p{N}-]+/gu, '-')}.xlsx`),
      error: (err) => this.showError(err)
    });
  }

  importExcel(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.year()) return;
    this.isBusy.set(true);
    this.service.importRead(file).subscribe({
      next: async (res) => {
        this.isBusy.set(false);
        const read = matchBudgetRows(res.rows ?? [], this.options().accounts, this.months(), this.why);
        if (read.headerProblem) return this.notice.say(read.headerProblem, 'error');
        const shown = read.problems.slice(0, 10).map(p => this.t('row', { n: p.rowNo }) + ' ' + p.problem);
        if (read.problems.length > shown.length) shown.push(this.t('moreProblems', { n: read.problems.length - shown.length }));
        if (read.amounts.size === 0) return this.notice.say([this.t('nothing'), ...shown].join('\n'), 'warning');
        if (shown.length && !(await this.notice.ask([this.t('partial', { n: read.amounts.size }), ...shown].join('\n')))) return;
        this.amounts.update(a => ({ ...a, ...Object.fromEntries(read.amounts) }));
        this.changed.set(true);
        this.notice.say(this.t('imported', { n: read.amounts.size }), 'success');
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  // ---- Texts ----

  pick(en: string | null | undefined, ar: string | null | undefined): string {
    return (this.language.current() === 'ar' ? ar || en : en || ar) ?? '';
  }

  title(b: Budget): string {
    return `${b.yearName} - ${this.pick(b.costCenterNameEn, b.costCenterNameAr) || this.t('general')}`;
  }

  private t(key: string, params?: object): string {
    return this.transloco.translate('budgets.' + key, params);
  }

  // The amount messages are the voucher import's
  private readonly why = (key: string, params?: object): string =>
    this.transloco.translate((['badAmount', 'comma', 'decimals'].includes(key) ? 'voucher.import.' : 'budgets.import.') + key, params);

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
