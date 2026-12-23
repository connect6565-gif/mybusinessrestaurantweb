import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { LicenseService } from '../../../core/services/license/licenseservice';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable, Subject, debounceTime, switchMap, catchError, of } from 'rxjs';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { CompanyStateService } from '../../../core/services/company/company-state-service';
import { HrEmployeeOption, HrEos, HrEosCalc, HrEosSave } from '../../../shared/interfaces/hr';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
// Human Resources > End of service > a settlement (/hr/endofservice/new?employeeId=, /hr/endofservice/:id).
// What is owed is worked out by the server (Kuwait labor law) as the employee, the last day or the reason change.
// The toolbar: back to the list, save (draft), approve (posts the voucher, terminates the employee), cancel, print, new.
@Component({
  selector: 'app-hr-eos',
  imports: [PricePipe, DateInput, SearchSelect, SearchOptionsPipe, CommonModule, TranslocoDirective],
  templateUrl: './eos.html',
})
export class HrEosPage implements OnInit {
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

  employees = signal<HrEmployeeOption[]>([]);
  readonly activeEmployees = computed(() => this.employees().filter(e => e.statusId !== 3 || e.employeeId === this.form().employeeId));

  current = signal<HrEos | null>(null);
  form = signal<HrEosSave>({ employeeId: 0, endDate: today(), reason: 'END', otherAdditions: 0, otherDeductions: 0, notes: null });
  calc = signal<HrEosCalc | null>(null);
  calcError = signal<string | null>(null);
  private saved = signal('');
  isBusy = signal(false);
  private recalc = new Subject<HrEosSave>();

  readonly isNew = computed(() => !this.current());
  readonly isDraft = computed(() => (this.current()?.statusId ?? 1) === 1);
  readonly isDirty = computed(() => this.isDraft() && JSON.stringify(this.form()) !== this.saved());
  // On a draft: what the server works out now; approved / cancelled: what was saved
  readonly figures = computed<HrEosCalc | null>(() => this.isDraft() ? this.calc() : this.current());
  readonly total = computed(() => {
    const f = this.figures();
    if (!f) return 0;
    return round3(f.indemnity - (Number(f.paidBefore) || 0) + f.leaveAmount + (Number(this.form().otherAdditions) || 0) - (Number(this.form().otherDeductions) || 0));
  });

  // The days counted in the service: those since the hire date, less unpaid leave and absences (HR settings)
  countedDays(f: HrEosCalc): number {
    return Math.max(0, round3(Number(f.serviceDays) - (Number(f.unpaidDays) || 0) - (Number(f.absenceDays) || 0)));
  }

  ngOnInit(): void {
    this.company.ensureLoaded();
    this.service.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
    this.recalc.pipe(
      debounceTime(250),
      switchMap(f => f.employeeId && f.endDate
        ? this.service.eosCalc(f).pipe(catchError(err => { this.calcError.set(err?.error?.message ?? null); return of(null); }))
        : of(null)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(c => { this.calc.set(c); if (c) this.calcError.set(null); });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.load(id);
      else this.reset(Number(this.route.snapshot.queryParamMap.get('employeeId')) || 0);
    });
  }

  private reset(employeeId: number): void {
    this.current.set(null);
    const f: HrEosSave = { employeeId, endDate: today(), reason: 'END', otherAdditions: 0, otherDeductions: 0, notes: null };
    this.form.set(f);
    this.saved.set(JSON.stringify(f));
    this.calc.set(null);
    this.recalc.next(f);
  }

  private load(id: number): void {
    this.service.eos(id).subscribe({ next: e => this.show(e), error: err => this.showError(err) });
  }

  private show(e: HrEos): void {
    this.current.set(e);
    const f: HrEosSave = {
      employeeId: e.employeeId, endDate: e.endDate.substring(0, 10), reason: e.reason,
      otherAdditions: Number(e.otherAdditions), otherDeductions: Number(e.otherDeductions), notes: e.notes,
    };
    this.form.set(f);
    this.saved.set(JSON.stringify(f));
    this.calc.set(e);
    if (e.statusId === 1) this.recalc.next(f);
  }

  patch(change: Partial<HrEosSave>): void {
    this.form.update(f => ({ ...f, ...change }));
    if ('employeeId' in change || 'endDate' in change || 'reason' in change) this.recalc.next(this.form());
  }

  // ---- Toolbar ----
  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || (await this.notice.ask(this.transloco.translate('hr.discardChanges'), { danger: true }));
  }

  async backToList(): Promise<void> {
    if ((await this.canLeave())) this.router.navigate(['/hr/endofservice']);
  }

  async newEos(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/hr/endofservice/new']);
    else this.reset(0);
  }

  save(): void {
    const f = this.form();
    if (!f.employeeId || !f.endDate) {
      this.notice.say(this.transloco.translate('hr.eos.chooseEmployee'), 'warning');
      return;
    }
    const wasNew = this.isNew();
    this.exec(this.service.saveEos(this.current()?.endOfServiceId ?? 0, { ...f, notes: f.notes?.trim() || null }), 'hr.eos.saved', wasNew);
  }

  async approve(): Promise<void> {
    const c = this.current();
    if (!c) return;
    if (!(await this.notice.ask(this.transloco.translate(this.posts() ? 'hr.eos.confirmApprove' : 'hr.eos.confirmApproveNoPost', { name: c.employeeName, total: this.total().toFixed(3) })))) return;
    this.isBusy.set(true);
    // What is on the screen is saved first
    this.service.saveEos(c.endOfServiceId, this.form()).subscribe({
      next: () => { this.isBusy.set(false); this.exec(this.service.approveEos(c.endOfServiceId), this.posts() ? 'hr.eos.approved' : 'hr.eos.approvedNoVoucher', false); },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  async cancel(): Promise<void> {
    const c = this.current();
    if (!c || !(await this.notice.ask(this.transloco.translate('hr.eos.confirmCancel', { name: c.employeeName }), { danger: true }))) return;
    this.exec(this.service.cancelEos(c.endOfServiceId), null, false);
  }

  private exec(request: Observable<HrEos>, messageKey: string | null, wasNew: boolean): void {
    this.isBusy.set(true);
    request.subscribe({
      next: (e) => {
        this.isBusy.set(false);
        this.show(e);
        if (messageKey) this.notice.say(this.transloco.translate(messageKey, { code: e.code }), 'success');
        if (wasNew) this.router.navigate(['/hr/endofservice', e.endOfServiceId], { replaceUrl: true });
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  // ---- The settlement printed ----
  print(): void {
    const c = this.current();
    const f = this.figures();
    if (!c || !f) return;
    const t = (k: string, p?: object) => this.transloco.translate(k, p);
    const rtl = document.documentElement.dir === 'rtl';
    const m = (n: number) => (Number(n) || 0).toFixed(3);
    const d = (s: string) => `${s.substring(8, 10)}-${s.substring(5, 7)}-${s.substring(0, 4)}`;
    const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
    const row = (label: string, value: string, cls = '') => `<tr class="${cls}"><td>${esc(label)}</td><td class="n">${value}</td></tr>`;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(c.code)}</title>
      <style>body{font-family:Tahoma,Arial,sans-serif;font-size:13px;padding:24px;color:#111} h1{font-size:18px;margin:0;text-align:center}
      h2{font-size:15px;text-align:center;color:#4338ca;margin:4px 0 14px} table{width:100%;border-collapse:collapse;margin-bottom:14px}
      td{padding:5px 8px;border-bottom:1px solid #eee} .n{text-align:end;font-family:monospace} .total td{font-weight:bold;font-size:15px;border-top:2px solid #333}
      footer{display:flex;justify-content:space-between;margin-top:50px} footer span{border-top:1px solid #999;padding-top:4px;width:40%;text-align:center}</style></head><body>
      <h1>${esc(this.company.name() ?? '')}</h1><h2>${esc(t('hr.eos.printTitle'))} ${esc(c.code)}</h2>
      <table>
        ${row(t('hr.employee'), esc(c.employeeCode + ' - ' + (c.employeeName ?? '')))}
        ${row(t('hr.employees.hireDate'), d(f.hireDate))}
        ${row(t('hr.eos.endDate'), d(f.endDate))}
        ${row(t('hr.eos.reason'), esc(t('hr.eos.reasons.' + f.reason)))}
        ${f.unpaidDays || f.absenceDays ? row(t('hr.eos.totalDays'), String(f.serviceDays)) : ''}
        ${f.unpaidDays ? row(t('hr.eos.unpaidDays'), '- ' + f.unpaidDays) : ''}
        ${f.absenceDays ? row(t('hr.eos.absenceDays'), '- ' + f.absenceDays) : ''}
        ${row(t(f.unpaidDays || f.absenceDays ? 'hr.eos.countedService' : 'hr.eos.service'), `${this.countedDays(f)} ${esc(t('hr.eos.daysWord'))} (${(+f.serviceYears).toFixed(2)} ${esc(t('hr.eos.yearsWord'))})`)}
        ${row(t('hr.eos.monthlyWage'), m(f.monthlyWage))}
        ${row(t('hr.eos.dailyWage'), m(f.dailyWage))}
      </table>
      <table>
        ${row(t('hr.eos.fullIndemnity'), m(f.fullIndemnity))}
        ${row(t('hr.eos.entitlement'), (+f.entitlementPercent).toFixed(2) + '%')}
        ${row(t('hr.eos.indemnity'), m(f.indemnity))}
        ${f.paidBefore ? row(t('hr.eos.paidBefore'), '- ' + m(f.paidBefore)) : ''}
        ${row(t('hr.eos.leavePay') + ` (${f.leaveDays} ${t('hr.eos.daysWord')})`, m(f.leaveAmount))}
        ${row(t('hr.payroll.otherAdditions'), m(this.form().otherAdditions))}
        ${row(t('hr.payroll.otherDeductions'), m(this.form().otherDeductions))}
        ${row(t('common.total'), m(this.total()), 'total')}
      </table>
      ${c.notes ? `<p>${esc(c.notes)}</p>` : ''}
      <footer><span>${esc(t('hr.payslip.employeeSignature'))}</span><span>${esc(t('hr.payslip.approvedBy'))}</span></footer>
      </body></html>`);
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

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
