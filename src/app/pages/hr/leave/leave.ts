import { Component, computed, DestroyRef, effect, inject, OnInit, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { CompanyStateService } from '../../../core/services/company/company-state-service';
import { HrEmployeeOption, HrLeave, HrLeaveBalance, HrLeavePay, HrLeaveType } from '../../../shared/interfaces/hr';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { earnOf, paidLimit, round2, unpaidOver, wholeDays } from '../leaves/leaves';
// The request on the page
interface LeaveForm {
  employeeId: number | null;
  leaveTypeId: number | null;
  fromDate: string;
  toDate: string;
  days: number | null;
  unpaidDays: number | null;
  reason: string;
}

// Human Resources > Leaves > one request (/hr/leaves/new?employeeId=, /hr/leaves/:id; the same under /hr/sickleaves
// with route data sickOnly: only sick leave types). The toolbar: back to the list, save (pending), approve (post),
// undo the approval, reject (with a note), cancel, print, new. Only a pending request can be changed: an approved
// one is returned to pending first (undo the approval).
@Component({
  selector: 'app-hr-leave',
  imports: [DateInput, SearchSelect, SearchOptionsPipe, CommonModule, TranslocoDirective],
  templateUrl: './leave.html',
})
export class HrLeavePage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly company = inject(CompanyStateService);

  readonly sickOnly = !!this.route.snapshot.data['sickOnly'];
  private readonly listPath = this.sickOnly ? '/hr/sickleaves' : '/hr/leaves';

  employees = signal<HrEmployeeOption[]>([]);
  types = signal<HrLeaveType[]>([]);
  // the employee's gender decides the leave types for one gender (maternity leave: women)
  private readonly employeeGender = computed(() => this.employees().find(e => e.employeeId === this.form().employeeId)?.gender ?? null);
  readonly formTypes = computed(() => this.types().filter(t =>
    (t.isActive || t.id === this.form().leaveTypeId) && (!this.sickOnly || t.isSick)
    && (!t.gender || !this.employeeGender() || t.gender === this.employeeGender() || t.id === this.current()?.leaveTypeId)));
  readonly activeEmployees = computed(() => this.employees().filter(e => e.statusId !== 3 || e.employeeId === this.form().employeeId));

  current = signal<HrLeave | null>(null);
  form = signal<LeaveForm>(emptyForm(null));
  private saved = signal('');
  balance = signal<HrLeaveBalance | null>(null);
  isBusy = signal(false);
  rejectNote = signal<string | null>(null);   // the reject dialog (null: closed)

  readonly isNew = computed(() => !this.current());
  readonly statusId = computed(() => this.current()?.statusId ?? 1);
  readonly isPending = computed(() => this.statusId() === 1);
  readonly isApproved = computed(() => this.statusId() === 2);
  readonly isDirty = computed(() => this.isPending() && JSON.stringify(this.form()) !== this.saved());
  readonly calendarDays = computed(() => {
    const f = this.form();
    if (!f.fromDate || !f.toDate) return 0;
    const d = Math.round((new Date(f.toDate + 'T00:00:00').getTime() - new Date(f.fromDate + 'T00:00:00').getTime()) / 86400000) + 1;
    return d > 0 ? d : 0;
  });
  readonly requestedDays = computed(() => Number(this.form().days) || this.calendarDays());
  readonly unpaidDays = computed(() => Math.min(Number(this.form().unpaidDays) || 0, this.requestedDays()));
  readonly paidDays = computed(() => round2(this.requestedDays() - this.unpaidDays()));
  // The leave one unpaid day of this request does not earn
  private readonly earn = computed(() => this.requestedDays() > 0
    ? (Number(this.balance()?.earnPerDay) || 0) * this.calendarDays() / this.requestedDays() : 0);
  // The most paid days: the whole days of the balance, less what the unpaid days do not earn (null: no balance kept)
  readonly wholeBalance = computed(() => paidLimit(this.balance()?.balance, this.unpaidDays(), this.earn()));
  // A new request, or its dates / days / employee / type changed: the paid and unpaid days are filled in from the
  // balance (paid = up to its whole days, the rest unpaid); typing the paid or unpaid days stops it
  private autoSplit = true;

  // The pending days shown: the other pending requests + this request's paid days as on the page (not as saved)
  readonly pendingShown = computed(() => {
    const b = this.balance();
    if (!b) return 0;
    const c = this.current();
    const f = this.form();
    const savedThis = c && c.statusId === 1 && c.employeeId === f.employeeId && c.leaveTypeId === f.leaveTypeId
      ? Number(c.days) - Number(c.unpaidDays) : 0;
    return Math.max(0, round2(Number(b.pending) - savedThis + (this.isPending() ? this.paidDays() : 0)));
  });

  // The balance bar: taken and pending (this request as on the page) against the entitlement, in %
  readonly usage = computed(() => {
    const b = this.balance();
    if (!b) return null;
    const taken = Number(b.taken), pending = this.pendingShown();
    const whole = Math.max(Number(b.entitled), taken + pending, 1);
    return { taken: Math.min(100, taken / whole * 100), pending: Math.min(100, pending / whole * 100) };
  });
  // The request's split bar: the paid share of the days, in %
  readonly paidShare = computed(() => this.requestedDays() > 0 ? Math.min(100, this.paidDays() / this.requestedDays() * 100) : 0);
  // Days whose salary an approved payroll issued: the leave cannot be saved or approved
  readonly inPaidMonth = computed(() => {
    const to = this.pay()?.paidTo;
    return this.isPending() && !!to && to.substring(0, 10) >= this.form().fromDate;
  });
  readonly overBalance = computed(() => this.isPending() && this.wholeBalance() !== null && this.paidDays() > 0 && this.paidDays() > this.wholeBalance()!);

  // What the employee receives (the paid days + the days worked in the month not paid yet), as on the page
  pay = signal<HrLeavePay | null>(null);
  private payKey = '';
  private payTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const f = this.form();
      const paid = this.paidDays();
      untracked(() => this.loadPay(f.employeeId, f.leaveTypeId, f.fromDate, paid));
    });
  }

  private loadPay(employeeId: number | null, leaveTypeId: number | null, fromDate: string, paidDays: number): void {
    const key = [employeeId, leaveTypeId, fromDate, paidDays].join('|');
    if (key === this.payKey) return;
    this.payKey = key;
    clearTimeout(this.payTimer);
    if (!employeeId || !leaveTypeId || !fromDate || !(paidDays >= 0)) { this.pay.set(null); return; }
    this.payTimer = setTimeout(() => this.service.leavePay(employeeId, leaveTypeId, fromDate, paidDays).subscribe({
      next: p => { if (this.payKey === key) this.pay.set(p); },
      error: () => { if (this.payKey === key) this.pay.set(null); }
    }), 250);
  }
  readonly formType = computed(() => this.types().find(t => t.id === this.form().leaveTypeId) ?? null);

  ngOnInit(): void {
    this.company.ensureLoaded();
    this.service.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
    this.service.leaveTypes().subscribe({
      next: l => {
        this.types.set(l ?? []);
        // A new request and only one type to choose: chosen
        const choices = this.formTypes();
        if (this.isNew() && !this.form().leaveTypeId && choices.length === 1) this.patch({ leaveTypeId: choices[0].id }, true);
      },
      error: () => {}
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.load(id);
      else this.reset(Number(this.route.snapshot.queryParamMap.get('employeeId')) || null);
    });
  }

  private reset(employeeId: number | null): void {
    this.current.set(null);
    const choices = this.formTypes();
    const f = { ...emptyForm(employeeId), leaveTypeId: choices.length === 1 ? choices[0].id : null };
    this.autoSplit = true;
    this.form.set(f);
    this.saved.set(JSON.stringify(f));
    this.loadBalance();
  }

  private load(id: number): void {
    this.service.leave(id).subscribe({ next: l => this.show(l), error: err => this.showError(err) });
  }

  private show(l: HrLeave): void {
    this.current.set(l);
    const f: LeaveForm = {
      employeeId: l.employeeId, leaveTypeId: l.leaveTypeId, fromDate: l.fromDate.substring(0, 10), toDate: l.toDate.substring(0, 10),
      days: Number(l.days), unpaidDays: Number(l.unpaidDays) || null, reason: l.reason ?? '',
    };
    this.autoSplit = false;
    this.form.set(f);
    this.saved.set(JSON.stringify(f));
    this.loadBalance();
  }

  // asIs: a change made by the page itself (the saved state moves with it)
  patch(change: Partial<LeaveForm>, asIs = false): void {
    const next = { ...this.form(), ...change };
    // another employee: a leave type of the other gender is cleared
    if ('employeeId' in change && next.leaveTypeId) {
      const type = this.types().find(t => t.id === next.leaveTypeId);
      const gender = this.employees().find(e => e.employeeId === next.employeeId)?.gender;
      if (type?.gender && gender && type.gender !== gender) next.leaveTypeId = null;
    }
    // The days typed: the last day follows (from date + days - 1). The first day moved: the leave keeps its days.
    // The last day changed: the days follow the dates.
    const before = this.form();
    if ('days' in change && next.fromDate && Number(next.days) >= 1) {
      next.toDate = addDays(next.fromDate, Math.trunc(Number(next.days)) - 1);
      next.days = null;
    } else if ('fromDate' in change && next.fromDate) {
      next.toDate = addDays(next.fromDate, Math.max(1, Math.trunc(this.requestedDays())) - 1);
      next.days = null;
    } else if ('toDate' in change) next.days = null;
    if (next.fromDate && next.toDate && next.toDate < next.fromDate) next.toDate = next.fromDate;
    this.form.set(next);
    if (asIs) this.saved.set(JSON.stringify(next));
    if (['employeeId', 'leaveTypeId', 'fromDate', 'toDate', 'days'].some(k => k in change) && !('unpaidDays' in change)) this.autoSplit = true;
    if ('employeeId' in change || 'leaveTypeId' in change || next.fromDate !== before.fromDate || next.toDate !== before.toDate) this.loadBalance();
    else this.split();
  }

  // The balance the server checks: an accruing leave as earned up to its last day, a yearly one in the year it starts
  private loadBalance(): void {
    const f = this.form();
    this.balance.set(null);
    if (!f.employeeId || !f.leaveTypeId) { this.split(); return; }
    const typeId = f.leaveTypeId;
    const asOf = (this.formType()?.accrual === 'ACCRUE' ? f.toDate : f.fromDate) || today();
    this.service.leaveBalances(asOf, f.employeeId).subscribe({
      next: (list) => { this.balance.set((list ?? []).find(b => b.leaveTypeId === typeId) ?? null); this.split(); },
      error: () => this.split()
    });
  }

  // The paid days up to the whole days of the balance, the rest unpaid (a pending request filled in by the page)
  private split(): void {
    if (!this.autoSplit || !this.isPending()) return;
    const days = this.requestedDays();
    const unpaid = unpaidOver(days, 0, this.balance()?.balance, this.earn()) ?? 0;
    if ((Number(this.form().unpaidDays) || 0) !== unpaid) this.form.update(f => ({ ...f, unpaidDays: unpaid || null }));
  }

  // Typed: the paid days (the rest of the days unpaid) or the unpaid days
  setPaid(value: number): void {
    const paid = Math.max(0, Math.min(this.requestedDays(), Math.trunc(value || 0)));
    this.autoSplit = false;
    this.form.update(f => ({ ...f, unpaidDays: this.requestedDays() - paid || null }));
  }

  setUnpaid(value: number): void {
    this.autoSplit = false;
    this.form.update(f => ({ ...f, unpaidDays: value || null }));
  }

  // ---- Toolbar ----
  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || (await this.notice.ask(this.transloco.translate('hr.discardChanges'), { danger: true }));
  }

  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate([this.listPath]);
  }

  async newLeave(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate([this.listPath, 'new']);
    else this.reset(null);
  }

  save(): void {
    if (!this.validate()) return;
    const wasNew = this.isNew();
    this.exec(this.saveRequest(), 'hr.leaves.saved', wasNew);
  }

  private validate(): boolean {
    const f = this.form();
    if (!f.employeeId || !f.leaveTypeId) {
      this.notice.say(this.transloco.translate('hr.leaves.chooseEmployeeType'), 'warning');
      return false;
    }
    const unpaid = Number(f.unpaidDays) || 0;
    if (!Number.isInteger(this.requestedDays()) || !Number.isInteger(unpaid)) {
      this.notice.say(this.transloco.translate('hr.leaves.wholeDays'), 'warning');
      return false;
    }
    if (unpaid < 0 || unpaid > this.requestedDays()) {
      this.notice.say(this.transloco.translate('hr.leaves.unpaidTooMany', { n: this.requestedDays() }), 'warning');
      return false;
    }
    const whole = this.wholeBalance();
    if (whole !== null && this.paidDays() > 0 && this.paidDays() > whole) {
      this.notice.say(this.transloco.translate('hr.leaves.paidOverBalance', { paid: this.paidDays(), whole, balance: this.balance()?.balance }), 'warning');
      return false;
    }
    return true;
  }

  private saveRequest(): Observable<HrLeave> {
    const f = this.form();
    return this.service.saveLeave(this.current()?.leaveRequestId ?? 0, {
      employeeId: f.employeeId!, leaveTypeId: f.leaveTypeId!, fromDate: f.fromDate, toDate: f.toDate,
      days: f.days ? Number(f.days) : null, unpaidDays: f.unpaidDays ? Number(f.unpaidDays) : null, reason: f.reason.trim() || null,
    });
  }

  // Approve (post): what is on the page is saved first (a new request too)
  async approve(): Promise<void> {
    if (!this.validate()) return;
    const f = this.form();
    const name = this.employees().find(e => e.employeeId === f.employeeId)?.name ?? '';
    const wasNew = this.isNew();
    const before = this.isDirty() || wasNew ? this.saveRequest() : null;
    // Saved first; then asked (with the balance the server counts): more paid days than the balance, the days over it unpaid
    const decide = async (l: HrLeave) => {
      const unpaid = unpaidOver(Number(l.days), Number(l.unpaidDays), l.balance, earnOf(l));
      const question = unpaid === null
        ? this.transloco.translate('hr.leaves.confirmApprove', { name, days: Number(l.days) })
        : this.transloco.translate('hr.leaves.confirmApproveSplit', { name, days: Number(l.days), balance: wholeDays(l.balance), paid: round2(l.days - unpaid), unpaid });
      if (!(await this.notice.ask(question))) {
        if (wasNew) this.router.navigate([this.listPath, l.leaveRequestId], { replaceUrl: true });
        return;
      }
      this.exec(this.service.decideLeave(l.leaveRequestId, true, null, unpaid), 'hr.leaves.approved', wasNew);
    };
    if (!before) { decide(this.current()!); return; }
    this.isBusy.set(true);
    before.subscribe({
      next: (l) => { this.isBusy.set(false); this.show(l); decide(l); },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  async unapprove(): Promise<void> {
    const c = this.current();
    if (!c || !(await this.notice.ask(this.transloco.translate('hr.leaves.confirmUnapprove', { name: c.employeeName, days: c.days })))) return;
    this.exec(this.service.unapproveLeave(c.leaveRequestId), 'hr.leaves.unapproved', false);
  }

  openReject(): void {
    if (this.current() && !this.isDirty()) { this.rejectNote.set(''); return; }
    if (this.current()) this.notice.say(this.transloco.translate('hr.leaves.saveFirst'), 'warning');
  }

  reject(): void {
    const c = this.current();
    const note = this.rejectNote();
    if (!c || note === null) return;
    this.rejectNote.set(null);
    this.exec(this.service.decideLeave(c.leaveRequestId, false, note.trim() || null), null, false);
  }

  async cancel(): Promise<void> {
    const c = this.current();
    if (!c || !(await this.notice.ask(this.transloco.translate('hr.leaves.confirmCancel', { name: c.employeeName }), { danger: true }))) return;
    this.exec(this.service.cancelLeave(c.leaveRequestId), null, false);
  }

  private exec(request: Observable<HrLeave>, messageKey: string | null, wasNew: boolean): void {
    this.isBusy.set(true);
    request.subscribe({
      next: (l) => {
        this.isBusy.set(false);
        this.show(l);
        if (messageKey) this.notice.say(this.transloco.translate(messageKey, { id: l.leaveRequestId }), 'success');
        if (wasNew) this.router.navigate([this.listPath, l.leaveRequestId], { replaceUrl: true });
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  // ---- The request printed ----
  print(): void {
    const c = this.current();
    if (!c) return;
    const t = (k: string, p?: object) => this.transloco.translate(k, p);
    const rtl = document.documentElement.dir === 'rtl';
    const d = (s: string | null) => s ? `${s.substring(8, 10)}-${s.substring(5, 7)}-${s.substring(0, 4)}` : '';
    const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
    const row = (label: string, value: string) => `<tr><td>${esc(label)}</td><td>${value}</td></tr>`;
    const b = this.balance();
    const pay = this.pay();
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(t(this.sickOnly ? 'hr.leaves.sickPrintTitle' : 'hr.leaves.printTitle'))} ${c.leaveRequestId}</title>
      <style>body{font-family:Tahoma,Arial,sans-serif;font-size:13px;padding:24px;color:#111} h1{font-size:18px;margin:0;text-align:center}
      h2{font-size:15px;text-align:center;color:#4338ca;margin:4px 0 14px} table{width:100%;border-collapse:collapse;margin-bottom:14px}
      td{padding:6px 8px;border-bottom:1px solid #eee} td:first-child{width:35%;color:#555}
      footer{display:flex;justify-content:space-between;margin-top:60px} footer span{border-top:1px solid #999;padding-top:4px;width:40%;text-align:center}</style></head><body>
      <h1>${esc(this.company.name() ?? '')}</h1><h2>${esc(t(this.sickOnly ? 'hr.leaves.sickPrintTitle' : 'hr.leaves.printTitle'))} #${c.leaveRequestId}</h2>
      <table>
        ${row(t('hr.employee'), esc(c.employeeCode + ' - ' + (c.employeeName ?? '')))}
        ${row(t('hr.leaveType'), esc(c.typeName) + (c.payPercent < 100 ? ` (${esc(t('hr.leaves.paidPercent', { p: c.payPercent }))})` : ''))}
        ${row(t('hr.leaves.from'), d(c.fromDate))}
        ${row(t('hr.leaves.to'), d(c.toDate))}
        ${row(t('hr.leaves.days'), String(Number(c.days)))}
        ${Number(c.unpaidDays) > 0 ? row(t('hr.leaves.unpaidDays'), String(Number(c.unpaidDays))) : ''}
        ${row(t('hr.leaves.reason'), esc(c.reason))}
        ${row(t('common.status'), esc(t('hr.leaveStatus.' + c.statusId)))}
        ${c.decidedByName ? row(t('hr.leaves.decidedBy'), esc(c.decidedByName) + ' · ' + d(c.decidedAt)) : ''}
        ${c.decisionNote ? row(t('common.note'), esc(c.decisionNote)) : ''}
        ${b ? row(t('hr.leaves.balanceNow'), (+b.balance).toFixed(2)) : ''}
        ${pay ? row(t('hr.leaves.pay.leaveAmount', { days: Number(pay.paidDays), daily: (+pay.dailyWage).toFixed(3), p: Number(pay.payPercent) }), (+pay.leaveAmount).toFixed(3)) : ''}
        ${pay && pay.workedDays > 0 ? row(t('hr.leaves.pay.worked', { days: pay.workedDays, from: d(pay.workFrom), to: d(pay.workTo) }), (+pay.workedAmount).toFixed(3)) : ''}
        ${pay ? row(t('hr.leaves.pay.total'), '<b>' + (+pay.totalAmount).toFixed(3) + '</b>') : ''}
      </table>
      <footer><span>${esc(t('hr.payslip.employeeSignature'))}</span><span>${esc(t('hr.payslip.approvedBy'))}</span></footer>
      </body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 1 ? 'bg-amber-100 text-amber-800'
      : statusId === 3 ? 'bg-red-100 text-red-700' : 'bg-gray-200 text-gray-600';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function emptyForm(employeeId: number | null): LeaveForm {
  return { employeeId, leaveTypeId: null, fromDate: today(), toDate: today(), days: null, unpaidDays: null, reason: '' };
}

// yyyy-MM-dd + n days
function addDays(day: string, n: number): string {
  const d = new Date(day + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
