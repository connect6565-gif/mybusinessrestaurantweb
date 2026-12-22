import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { LicenseService } from '../../../core/services/license/licenseservice';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { CompanyStateService } from '../../../core/services/company/company-state-service';
import { HrPayroll, HrPayrollLine, HrSalaryCycle } from '../../../shared/interfaces/hr';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { MonthInput } from '../../../shared/components/month-input/month-input';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
// Human Resources > Payroll > a run (/hr/payroll/new, /hr/payroll/:id). New: the cycle, the period (a month, or the
// days of a weekly / two-weekly cycle) and the pay date; saving creates the draft and calculates it.
// The toolbar: back to the list, save (pay date, notes, other additions / deductions), calculate again, approve
// (posts the voucher), undo the approval (only when nothing was posted after it), cancel, payslips (print), new.
@Component({
  selector: 'app-hr-payroll',
  imports: [PricePipe, DateInput, MonthInput, CommonModule, TranslocoDirective],
  templateUrl: './payroll.html',
})
export class HrPayrollPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  // With the accounting module, the approved ones are posted from Accounting Post
  private readonly license = inject(LicenseService);
  readonly posts = computed(() => this.license.hasModule('accounting'));
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly company = inject(CompanyStateService);

  cycles = signal<HrSalaryCycle[]>([]);
  readonly activeCycles = computed(() => this.cycles().filter(c => c.isActive));

  run = signal<HrPayroll | null>(null);
  lines = signal<HrPayrollLine[]>([]);
  payDate = signal('');
  notes = signal('');
  private saved = signal('');
  isBusy = signal(false);
  loading = signal(false);
  search = signal('');
  expanded = signal<number | null>(null);

  // A new run
  cycleId = signal<number | null>(null);
  month = signal(thisMonth());            // yyyy-MM (monthly cycle)
  periodFrom = signal(today());           // weekly / two-weekly cycles
  readonly cycle = computed(() => this.cycles().find(c => c.id === (this.run()?.salaryCycleId ?? this.cycleId())) ?? null);
  readonly newPeriod = computed(() => {
    const c = this.cycle();
    if (!c) return null;
    if (c.frequency === 'MONTHLY') {
      const [y, m] = this.month().split('-').map(Number);
      if (!y || !m) return null;
      return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    }
    const from = this.periodFrom();
    if (!from) return null;
    const d = new Date(from + 'T00:00:00');
    d.setDate(d.getDate() + (c.frequency === 'WEEKLY' ? 6 : 13));
    return { from, to: iso(d) };
  });

  readonly isNew = computed(() => !this.run());
  readonly isDraft = computed(() => (this.run()?.statusId ?? 1) === 1);
  readonly isDirty = computed(() => !!this.run() && this.isDraft() && this.snapshot() !== this.saved());
  readonly visibleLines = computed(() => {
    const words = this.search().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return this.lines().filter(l => words.every(w => `${l.employeeCode} ${l.employeeName ?? ''} ${l.departmentName ?? ''}`.toLowerCase().includes(w)));
  });
  readonly totals = computed(() => {
    const t = { basic: 0, allowances: 0, overtime: 0, absence: 0, unpaid: 0, deductions: 0, otherAdd: 0, otherDed: 0, net: 0 };
    for (const l of this.lines()) {
      t.basic += l.basicSalary; t.allowances += l.allowances; t.overtime += l.overtimeAmount; t.absence += l.absenceAmount;
      t.unpaid += l.unpaidLeaveAmount; t.deductions += l.deductions; t.otherAdd += l.otherAdditions; t.otherDed += l.otherDeductions;
      t.net += l.netSalary;
    }
    return t;
  });

  ngOnInit(): void {
    this.company.ensureLoaded();
    this.service.salaryCycles().subscribe({
      next: (l) => {
        this.cycles.set(l ?? []);
        const active = (l ?? []).filter(c => c.isActive);
        if (!this.run() && !this.cycleId() && active.length >= 1) this.chooseCycle(active[0].id);
      },
      error: () => {}
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.load(id);
      else this.reset();
    });
  }

  private snapshot(): string {
    return JSON.stringify({ p: this.payDate(), n: this.notes().trim(), l: this.lines().map(l => [l.employeeId, l.otherAdditions, l.otherDeductions, l.notes ?? '']) });
  }

  private reset(): void {
    this.run.set(null);
    this.lines.set([]);
    this.notes.set('');
    const active = this.activeCycles();
    if (active.length) this.chooseCycle(this.cycleId() ?? active[0].id);
    this.saved.set(this.snapshot());
  }

  // A cycle chosen: the next period after the last one paid, and its pay date
  chooseCycle(id: number | null): void {
    this.cycleId.set(id);
    const c = this.cycles().find(x => x.id === id);
    if (!c) return;
    if (c.lastPeriodTo) {
      const next = new Date(c.lastPeriodTo.substring(0, 10) + 'T00:00:00');
      next.setDate(next.getDate() + 1);
      this.month.set(iso(next).substring(0, 7));
      this.periodFrom.set(iso(next));
    }
    this.suggestPayDate();
  }

  setMonth(value: string): void {
    this.month.set(value);
    this.suggestPayDate();
  }

  setPeriodFrom(value: string): void {
    this.periodFrom.set(value);
    this.suggestPayDate();
  }

  // The cycle's pay day in the month (else the last day of the period)
  private suggestPayDate(): void {
    const c = this.cycle();
    const p = this.newPeriod();
    if (!c || !p) return;
    if (c.frequency === 'MONTHLY' && c.payDay) {
      const [y, m] = this.month().split('-').map(Number);
      const last = new Date(y, m, 0).getDate();
      this.payDate.set(iso(new Date(y, m - 1, Math.min(c.payDay, last))));
    } else {
      this.payDate.set(p.to);
    }
  }

  private load(id: number): void {
    this.loading.set(true);
    this.service.payroll(id).subscribe({
      next: (p) => { this.loading.set(false); this.show(p); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  private show(p: HrPayroll): void {
    this.run.set(p);
    this.lines.set(p.lines.map(l => ({ ...l })));
    this.payDate.set(p.payDate.substring(0, 10));
    this.notes.set(p.notes ?? '');
    this.saved.set(this.snapshot());
  }

  setLine(employeeId: number, change: Partial<HrPayrollLine>): void {
    this.lines.update(list => list.map(l => {
      if (l.employeeId !== employeeId) return l;
      const n = { ...l, ...change };
      n.netSalary = round3(n.basicSalary + n.allowances + n.overtimeAmount + n.otherAdditions - n.absenceAmount
        - n.unpaidLeaveAmount - n.deductions - n.otherDeductions);
      return n;
    }));
  }

  // ---- Toolbar ----
  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || (await this.notice.ask(this.transloco.translate('hr.discardChanges'), { danger: true }));
  }

  async backToList(): Promise<void> {
    if ((await this.canLeave())) this.router.navigate(['/hr/payroll']);
  }

  async newRun(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/hr/payroll/new']);
    else this.reset();
  }

  save(): void {
    const r = this.run();
    if (!r) {
      this.create();
      return;
    }
    this.exec(this.service.adjustPayroll(r.payrollRunId, this.adjustDto()), 'hr.payroll.saved');
  }

  private adjustDto() {
    return {
      payDate: this.payDate(),
      notes: this.notes().trim() || null,
      lines: this.lines().map(l => ({ employeeId: l.employeeId, otherAdditions: Number(l.otherAdditions) || 0, otherDeductions: Number(l.otherDeductions) || 0, notes: l.notes })),
    };
  }

  private create(): void {
    const c = this.cycle();
    const p = this.newPeriod();
    if (!c || !p) { this.notice.say(this.transloco.translate('hr.payroll.chooseCycle'), 'warning'); return; }
    if (!this.payDate()) { this.notice.say(this.transloco.translate('hr.payroll.payDateRequired'), 'warning'); return; }
    this.isBusy.set(true);
    this.service.createPayroll({ salaryCycleId: c.id, periodFrom: p.from, periodTo: p.to, payDate: this.payDate(), notes: this.notes().trim() || null }).subscribe({
      next: (r) => {
        this.isBusy.set(false);
        this.show(r);
        this.router.navigate(['/hr/payroll', r.payrollRunId], { replaceUrl: true });
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  // The adjustments are saved first, then the run is calculated again from the employees, attendance and leaves
  calculate(): void {
    const r = this.run();
    if (!r) return;
    this.isBusy.set(true);
    this.service.adjustPayroll(r.payrollRunId, this.adjustDto()).subscribe({
      next: () => { this.isBusy.set(false); this.exec(this.service.calculatePayroll(r.payrollRunId), null); },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  async approve(): Promise<void> {
    const r = this.run();
    if (!r) return;
    if (!(await this.notice.ask(this.transloco.translate(this.posts() ? 'hr.payroll.confirmApprove' : 'hr.payroll.confirmApproveNoPost', { code: r.payrollCode, net: this.totals().net.toFixed(3) })))) return;
    this.isBusy.set(true);
    // What is on the screen is saved first
    this.service.adjustPayroll(r.payrollRunId, this.adjustDto()).subscribe({
      next: () => { this.isBusy.set(false); this.exec(this.service.approvePayroll(r.payrollRunId), this.posts() ? 'hr.payroll.approved' : 'hr.payroll.approvedNoVoucher'); },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  // Back to draft: the server refuses when something was posted after it. It is calculated again: tell what changed
  async unapprove(): Promise<void> {
    const r = this.run();
    if (!r || r.statusId !== 2) return;
    const before = this.totals().net.toFixed(3);
    const key = r.voucherCode ? 'hr.payroll.confirmUnapprove' : 'hr.payroll.confirmUnapproveNoVoucher';
    if (!(await this.notice.ask(this.transloco.translate(key, { code: r.payrollCode, net: before, voucher: r.voucherCode ?? '' }), { danger: true }))) return;
    const old = new Map(r.lines.map(l => [l.employeeId, round3(l.netSalary)]));
    this.isBusy.set(true);
    this.service.unapprovePayroll(r.payrollRunId).subscribe({
      next: (p) => {
        this.isBusy.set(false);
        this.show(p);
        const n = p.lines.filter(l => old.get(l.employeeId) !== round3(l.netSalary)).length
          + r.lines.filter(l => !p.lines.some(x => x.employeeId === l.employeeId)).length;
        this.notice.say(this.transloco.translate(n ? 'hr.payroll.unapprovedChanged' : 'hr.payroll.unapproved',
          { code: p.payrollCode, n, before, net: this.totals().net.toFixed(3) }), n ? 'warning' : 'success');
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  async cancel(): Promise<void> {
    const r = this.run();
    if (!r || !(await this.notice.ask(this.transloco.translate('hr.payroll.confirmCancel', { code: r.payrollCode }), { danger: true }))) return;
    this.exec(this.service.cancelPayroll(r.payrollRunId), null);
  }

  private exec(request: Observable<HrPayroll>, messageKey: string | null): void {
    this.isBusy.set(true);
    request.subscribe({
      next: (p) => {
        this.isBusy.set(false);
        this.show(p);
        if (messageKey) this.notice.say(this.transloco.translate(messageKey, { code: p.payrollCode }), 'success');
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  // ---- Payslips: one a page, printed from a new window ----
  printPayslips(): void {
    const r = this.run();
    if (!r) return;
    const t = (k: string, p?: object) => this.transloco.translate(k, p);
    const rtl = document.documentElement.dir === 'rtl';
    const m = (n: number) => (Number(n) || 0).toFixed(3);
    const d = (s: string) => `${s.substring(8, 10)}-${s.substring(5, 7)}-${s.substring(0, 4)}`;
    const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    const row = (label: string, value: string, cls = '') => `<tr class="${cls}"><td>${esc(label)}</td><td class="n">${value}</td></tr>`;
    const company = esc(this.company.name() ?? '');

    const slips = this.lines().map(l => `
      <section class="slip">
        <header><h1>${company}</h1><h2>${esc(t('hr.payslip.title'))}</h2>
          <p>${esc(r.payrollCode)} · ${d(r.periodFrom)} – ${d(r.periodTo)} · ${esc(t('hr.payroll.payDate'))}: ${d(r.payDate)}</p></header>
        <table class="info">
          ${row(t('hr.employee'), esc(l.employeeCode + ' - ' + (l.employeeName ?? '')))}
          ${row(t('hr.department'), esc(l.departmentName ?? '—'))}
          ${row(t('hr.job'), esc(l.jobName ?? '—'))}
          ${row(t('hr.payroll.daysWorked'), `${l.daysWorked} / ${l.periodDays}`)}
          ${l.paymentMethod === 'BANK' ? row(t('hr.employeePage.bankName'), esc((l.bankName ?? '') + ' ' + (l.iban ?? ''))) : row(t('hr.employeePage.paymentMethod'), esc(t('hr.employeePage.payCash')))}
        </table>
        <div class="cols">
          <table><thead><tr><th colspan="2">${esc(t('hr.payslip.earnings'))}</th></tr></thead><tbody>
            ${row(t('hr.employeePage.basicSalary'), m(l.basicSalary))}
            ${l.items.filter(i => i.kind === 'A').map(i => row(i.name ?? '', m(i.amount))).join('')}
            ${l.overtimeAmount ? row(t('hr.payroll.overtime') + ` (${l.overtimeHours} h)`, m(l.overtimeAmount)) : ''}
            ${l.otherAdditions ? row(t('hr.payroll.otherAdditions'), m(l.otherAdditions)) : ''}
            ${row(t('hr.payslip.totalEarnings'), m(l.basicSalary + l.allowances + l.overtimeAmount + l.otherAdditions), 'total')}
          </tbody></table>
          <table><thead><tr><th colspan="2">${esc(t('hr.payroll.deductions'))}</th></tr></thead><tbody>
            ${l.absenceAmount ? row(t('hr.payroll.absence') + ` (${l.absenceDays})`, m(l.absenceAmount)) : ''}
            ${l.unpaidLeaveAmount ? row(t('hr.payroll.unpaidLeave') + ` (${l.unpaidLeaveDays})`, m(l.unpaidLeaveAmount)) : ''}
            ${l.items.filter(i => i.kind === 'D').map(i => row(i.name ?? '', m(i.amount))).join('')}
            ${l.otherDeductions ? row(t('hr.payroll.otherDeductions'), m(l.otherDeductions)) : ''}
            ${row(t('hr.payslip.totalDeductions'), m(l.absenceAmount + l.unpaidLeaveAmount + l.deductions + l.otherDeductions), 'total')}
          </tbody></table>
        </div>
        <p class="net">${esc(t('hr.payroll.net'))}: <b>${m(l.netSalary)}</b></p>
        ${l.notes ? `<p class="note">${esc(l.notes)}</p>` : ''}
        <footer><span>${esc(t('hr.payslip.employeeSignature'))}</span><span>${esc(t('hr.payslip.approvedBy'))}</span></footer>
      </section>`).join('');

    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(r.payrollCode)}</title>
      <style>
        body { font-family: Tahoma, Arial, sans-serif; font-size: 12px; color: #111; margin: 0; }
        .slip { padding: 18px 24px; page-break-after: always; }
        header { text-align: center; border-bottom: 2px solid #4338ca; margin-bottom: 10px; }
        h1 { font-size: 18px; margin: 0; } h2 { font-size: 14px; margin: 4px 0; color: #4338ca; } header p { margin: 4px 0 8px; color: #555; }
        table { width: 100%; border-collapse: collapse; } td, th { padding: 4px 6px; border-bottom: 1px solid #eee; text-align: start; }
        th { background: #f3f4f6; } .n { text-align: end; font-family: monospace; } .info td:first-child { width: 30%; color: #555; }
        .cols { display: flex; gap: 16px; margin-top: 12px; } .cols table { flex: 1; } .total td { font-weight: bold; border-top: 1px solid #999; }
        .net { font-size: 16px; text-align: end; margin: 14px 0 4px; } .note { color: #555; font-style: italic; }
        footer { display: flex; justify-content: space-between; margin-top: 40px; } footer span { border-top: 1px solid #999; padding-top: 4px; width: 40%; text-align: center; }
      </style></head><body>${slips}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 3 ? 'bg-gray-200 text-gray-600' : 'bg-amber-100 text-amber-800';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function today(): string {
  return iso(new Date());
}

function thisMonth(): string {
  return today().substring(0, 7);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
