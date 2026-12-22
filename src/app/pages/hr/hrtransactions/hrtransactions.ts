import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrTransactionService } from '../../../core/services/hr/hrtransactionservice';
import { LicenseService } from '../../../core/services/license/licenseservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { HrAccountOption, HrEmployeeOption, HrPayItem } from '../../../shared/interfaces/hr';
import { HrTx, HrTxAction, HrTxKind, HrTxSave, HrTxSettings } from '../../../shared/interfaces/hr-transactions';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { Pager } from '../../../shared/components/pager/pager';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { showApiProblems, showProblems } from '../../../shared/utils/form-problems';

// The form (one shape for the 4 kinds; each uses its own fields)
interface TxForm {
  id: number;
  code: string;
  statusId: number;
  employeeId: number | null;
  txDate: string;
  notes: string;
  payItemId: number | null;
  amount: number | null;
  installment: number | null;
  startDate: string;
  paidFromAccountId: number | null;
  newSalary: number | null;
}

// Human Resources > Salary adjustments (/hr/adjustments), Loans & advances (/hr/loans),
// Salary changes (/hr/salarychanges); route data kind. The list with filters, a form in a dialog (new / a draft),
// approve / back to draft / cancel beside each row. Approved rows are paid by the next payroll calculated
// (a salary change sets the employee's salary on its date; a loan's voucher is posted from Accounting Post).
@Component({
  selector: 'app-hr-transactions',
  imports: [ToolbarBack, Pager, DateInput, SearchSelect, SearchOptionsPipe, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './hrtransactions.html',
})
export class HrTransactions implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly hr = inject(Hrservice);
  private readonly service = inject(HrTransactionService);
  private readonly transloco = inject(TranslocoService);
  private readonly license = inject(LicenseService);

  readonly kind = inject(ActivatedRoute).snapshot.data['kind'] as HrTxKind;
  readonly hasAccounting = computed(() => this.license.hasModule('accounting'));

  employees = signal<HrEmployeeOption[]>([]);
  payItems = signal<HrPayItem[]>([]);
  accounts = signal<HrAccountOption[]>([]);
  settings = signal<HrTxSettings | null>(null);
  // Pay items an adjustment can use: active, not the loan installment
  readonly adjustItems = computed(() => this.payItems().filter(p => p.isActive && p.id !== this.settings()?.loanPayItemId));

  // Filters
  dateFrom = signal(`${new Date().getFullYear()}-01-01`);
  dateTo = signal(`${new Date().getFullYear()}-12-31`);
  employeeId = signal<number | null>(null);
  statusId = signal<number | null>(null);

  list = signal<HrTx[]>([]);
  loading = signal(false);
  busyId = signal<number | null>(null);
  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly draftCount = computed(() => this.list().filter(x => x.statusId === 1).length);

  // The dialog (null: closed); viewing: an approved / cancelled row (read only); bad: fields outlined in red
  form = signal<TxForm | null>(null);
  viewing = signal<HrTx | null>(null);
  saving = signal(false);
  bad = signal<Set<string>>(new Set());

  constructor() {
    // The accounts of "Paid from", once the license says accounting is on (it can load after the page)
    effect(() => {
      if (this.kind === 'loans' && this.hasAccounting()) this.hr.accountOptions().subscribe({ next: l => this.accounts.set(l ?? []), error: () => {} });
    });
  }

  ngOnInit(): void {
    this.hr.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
    if (this.kind === 'adjustments') this.hr.payItems().subscribe({ next: l => this.payItems.set(l ?? []), error: () => {} });
    this.service.settings().subscribe({ next: s => this.settings.set(s), error: () => {} });
    this.search();
  }

  search(): void {
    this.loading.set(true);
    this.service.search(this.kind, {
      dateFrom: this.dateFrom() || null, dateTo: this.dateTo() || null, employeeId: this.employeeId(), statusId: this.statusId(),
    }).subscribe({
      next: (l) => { this.list.set(l ?? []); this.page.set(1); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  // ---- The dialog ----
  openNew(): void {
    const d = today();
    this.viewing.set(null);
    this.bad.set(new Set());
    this.form.set({
      id: 0, code: '', statusId: 1, employeeId: this.employeeId(), txDate: d, notes: '', payItemId: null,
      amount: null, installment: null, startDate: firstOfNextMonth(), paidFromAccountId: null, newSalary: null,
    });
  }

  open(x: HrTx): void {
    this.bad.set(new Set());
    if (x.statusId !== 1 || this.kind === 'loans') {
      // A loan opens with its installments (also a draft: read the row again)
      this.busyId.set(x.id);
      this.service.get(this.kind, x.id).subscribe({
        next: (r) => { this.busyId.set(null); this.showRow(r); },
        error: (err) => { this.busyId.set(null); this.showError(err); }
      });
      return;
    }
    this.showRow(x);
  }

  private showRow(x: HrTx): void {
    if (x.statusId !== 1) { this.form.set(null); this.viewing.set(x); return; }
    this.viewing.set(this.kind === 'loans' ? x : null);
    this.form.set({
      id: x.id, code: x.code, statusId: x.statusId, employeeId: x.employeeId, txDate: day(x.txDate), notes: x.notes ?? '',
      payItemId: x.payItemId ?? null, amount: x.amount ?? null,
      installment: x.installment ?? null, startDate: day(x.startDate), paidFromAccountId: x.paidFromAccountId ?? null,
      newSalary: x.newSalary ?? null,
    });
  }

  close(): void {
    this.form.set(null);
    this.viewing.set(null);
  }

  patch(p: Partial<TxForm>): void {
    this.form.update(f => f ? { ...f, ...p } : f);
    const b = new Set(this.bad());
    Object.keys(p).forEach(k => b.delete(k));
    this.bad.set(b);
  }

  num(v: string): number | null {
    const n = parseFloat(v);
    return isNaN(n) ? null : n;
  }

  // Every problem at once (the fields are outlined in red)
  private problems(f: TxForm): string[] {
    const t = (k: string) => this.transloco.translate(k);
    const out: string[] = [];
    const bad = new Set<string>();
    const need = (ok: boolean, field: string, key: string) => { if (!ok) { out.push(t(key)); bad.add(field); } };
    need(!!f.employeeId, 'employeeId', 'hrTx.problems.employee');
    need(!!f.txDate, 'txDate', 'hrTx.problems.date');
    switch (this.kind) {
      case 'adjustments':
        need(!!f.payItemId, 'payItemId', 'hrTx.problems.payItem');
        need(f.amount !== null && f.amount > 0, 'amount', 'hrTx.problems.amount');
        break;
      case 'loans':
        need(f.amount !== null && f.amount > 0, 'amount', 'hrTx.problems.amount');
        need(f.installment !== null && f.installment > 0 && (f.amount === null || f.installment <= f.amount), 'installment', 'hrTx.problems.installment');
        need(!!f.startDate && (!f.txDate || f.startDate >= f.txDate), 'startDate', 'hrTx.problems.startDate');
        if (!this.settings()?.loanPayItemId) out.push(t('hrTx.problems.noLoanItem'));
        break;
      case 'salarychanges':
        need(f.newSalary !== null && f.newSalary > 0, 'newSalary', 'hrTx.problems.newSalary');
        break;
    }
    this.bad.set(bad);
    return out;
  }

  invalid(field: string): boolean {
    return this.bad().has(field);
  }

  save(): void {
    const f = this.form();
    if (!f || this.saving()) return;
    const problems = this.problems(f);
    if (problems.length) { showProblems(this.notice, this.transloco, problems); return; }
    const dto: HrTxSave = { employeeId: f.employeeId!, txDate: f.txDate, notes: f.notes.trim() || null };
    if (this.kind === 'adjustments') Object.assign(dto, { payItemId: f.payItemId, amount: f.amount });
    if (this.kind === 'loans') Object.assign(dto, { amount: f.amount, installment: f.installment, startDate: f.startDate, paidFromAccountId: f.paidFromAccountId });
    if (this.kind === 'salarychanges') Object.assign(dto, { newSalary: f.newSalary });
    this.saving.set(true);
    this.service.save(this.kind, f.id, dto).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.upsert(r);
        this.close();
        this.notice.say(this.transloco.translate('hrTx.saved', { code: r.code }), 'success');
      },
      error: (err) => { this.saving.set(false); this.showError(err); }
    });
  }

  // ---- Row actions ----
  async act(x: HrTx, action: HrTxAction): Promise<void> {
    const key = `hrTx.confirm.${action}${action === 'approve' ? '.' + this.kind : ''}`;
    const ok = await this.notice.ask(this.transloco.translate(key, { code: x.code, name: x.employeeName }), { danger: action === 'cancel' });
    if (!ok) return;
    this.busyId.set(x.id);
    this.service.action(this.kind, x.id, action).subscribe({
      next: (r) => {
        this.busyId.set(null);
        this.upsert(r);
        if (this.viewing()?.id === r.id) this.viewing.set(r);
        if (action === 'approve' && this.kind === 'loans' && this.hasAccounting()) this.notice.say(this.transloco.translate('hrTx.loanPosted', { code: r.code }), 'success');
      },
      error: (err) => { this.busyId.set(null); this.showError(err); }
    });
  }

  private upsert(r: HrTx): void {
    this.list.update(l => l.some(x => x.id === r.id) ? l.map(x => x.id === r.id ? r : x) : [r, ...l]);
  }

  // Paid by a payroll (or in effect / paid off): no going back
  locked(x: HrTx): boolean {
    if (this.kind === 'loans') return (x.recovered ?? 0) > 0;
    if (this.kind === 'salarychanges') return false;   // the API says when a payroll already paid the new salary
    return !!x.payrollRunId;
  }

  statusLabel(x: HrTx): string {
    if (x.statusId === 2) {
      if (this.kind === 'loans' && (x.balance ?? 0) <= 0) return 'hrTx.status.paidOff';
      if (this.kind === 'salarychanges') return x.appliedAt ? 'hrTx.status.inEffect' : 'hrTx.status.later';
      if (this.kind !== 'loans' && x.payrollRunId) return 'hrTx.status.paid';
    }
    return 'hrTx.status.' + x.statusId;
  }

  statusClass(x: HrTx): string {
    return x.statusId === 2 ? 'bg-emerald-100 text-emerald-800' : x.statusId === 1 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700';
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
function today(): string { return iso(new Date()); }
function firstOfNextMonth(): string { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth() + 1, 1)); }
function day(v: string | null | undefined): string { return v ? v.substring(0, 10) : ''; }
