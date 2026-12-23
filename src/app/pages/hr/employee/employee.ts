import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { ProductLookupService } from '../../../core/services/product/productlookupservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';
import {
  HrDocument, HrEducation, HrEmployee, HrEmployeeOption, HrLeaveBalance, HrLeaveDays, HrLeaveType, HrLookup, HrPayItem, HrSalaryCycle, HrUserOption
} from '../../../shared/interfaces/hr';
import { ILocation } from '../../../shared/interfaces/location';
import { Country } from '../../../shared/interfaces/product-lookups';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { DepartmentPathsPipe } from '../../../shared/utils/department-paths';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { leafLocations } from '../../../shared/utils/entry-locations';
export type EmployeeTab = 'personal' | 'job' | 'pay' | 'education' | 'documents' | 'leave';

// Human Resources > an employee (/hr/employee = new, /hr/employee/:id). The toolbar: back to the list, save,
// delete, end of service, new. Tabs: personal data, job, salary with allowances / deductions, education,
// documents (with their expiry), leave (opening balances and the balances now).
@Component({
  selector: 'app-hr-employee',
  imports: [PricePipe, DateInput, SearchSelect, SearchOptionsPipe, DepartmentPathsPipe, CommonModule, TranslocoDirective],
  templateUrl: './employee.html',
})
export class HrEmployeePage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  private readonly locationService = inject(LocationService);
  private readonly lookupService = inject(ProductLookupService);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userState = inject(UserStateService);

  readonly tabs: EmployeeTab[] = ['personal', 'job', 'pay', 'education', 'documents', 'leave'];
  readonly canPayroll = this.userState.hasPermission(Permission.HrPayroll);
  tab = signal<EmployeeTab>('personal');

  emp = signal<HrEmployee>(this.blank());
  saved = signal('');
  isSaving = signal(false);
  loading = signal(false);

  // Lists of the dropdowns
  departments = signal<HrLookup[]>([]);
  jobs = signal<HrLookup[]>([]);
  educationLevels = signal<HrLookup[]>([]);
  documentTypes = signal<HrLookup[]>([]);
  banks = signal<HrLookup[]>([]);
  leaveTypes = signal<HrLeaveType[]>([]);
  payItems = signal<HrPayItem[]>([]);
  cycles = signal<HrSalaryCycle[]>([]);
  countries = signal<Country[]>([]);
  locations = signal<ILocation[]>([]);
  employees = signal<HrEmployeeOption[]>([]);
  users = signal<HrUserOption[]>([]);
  balances = signal<HrLeaveBalance[]>([]);

  readonly isNew = computed(() => !this.emp().employeeId);
  readonly isDirty = computed(() => this.snapshot(this.emp()) !== this.saved());
  readonly managers = computed(() => this.employees().filter(e => e.employeeId !== this.emp().employeeId && e.statusId !== 3));
  // A user linked to another employee cannot be chosen
  readonly freeUsers = computed(() => this.users()
    .filter(u => !u.employeeId || u.employeeId === this.emp().employeeId)
    .map(u => ({ ...u, label: (u.userFullName || u.userName || '') + (u.email ? ` (${u.email})` : '') })));
  readonly allowances = computed(() => this.emp().payItems.filter(p => this.kindOf(p.payItemId) === 'A'));
  readonly deductions = computed(() => this.emp().payItems.filter(p => this.kindOf(p.payItemId) === 'D'));
  readonly grossSalary = computed(() => round3((Number(this.emp().basicSalary) || 0) + this.allowances().reduce((s, p) => s + (Number(p.amount) || 0), 0)));
  readonly netSalary = computed(() => round3(this.grossSalary() - this.deductions().reduce((s, p) => s + (Number(p.amount) || 0), 0)));
  readonly accrueTypes = computed(() => this.leaveTypes().filter(t => t.accrual === 'ACCRUE' && t.isActive));

  ngOnInit(): void {
    this.service.lookups('departments').subscribe({ next: l => this.departments.set(l ?? []), error: () => {} });
    this.service.lookups('jobs').subscribe({ next: l => this.jobs.set(l ?? []), error: () => {} });
    this.service.lookups('educationlevels').subscribe({ next: l => this.educationLevels.set(l ?? []), error: () => {} });
    this.service.lookups('documenttypes').subscribe({ next: l => this.documentTypes.set(l ?? []), error: () => {} });
    this.service.lookups('banks').subscribe({ next: l => this.banks.set(l ?? []), error: () => {} });
    this.service.leaveTypes().subscribe({ next: l => this.leaveTypes.set(l ?? []), error: () => {} });
    this.service.payItems().subscribe({ next: l => this.payItems.set(l ?? []), error: () => {} });
    this.service.salaryCycles().subscribe({
      next: l => {
        this.cycles.set(l ?? []);
        // A new employee: the only active cycle
        const active = (l ?? []).filter(c => c.isActive);
        if (this.isNew() && !this.emp().salaryCycleId && active.length === 1) this.patch({ salaryCycleId: active[0].id }, true);
      },
      error: () => {}
    });
    this.service.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
    this.service.userOptions().subscribe({ next: l => this.users.set(l ?? []), error: () => {} });
    this.lookupService.countries().subscribe({ next: l => this.countries.set(l ?? []), error: () => {} });
    this.locationService.getAll().subscribe({ next: l => this.locations.set(leafLocations(l)), error: () => {} });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.load(id);
      else this.reset();
    });
  }

  private blank(): HrEmployee {
    return {
      employeeId: 0, employeeCode: '', nameEn: '', nameAr: '', gender: null, birthDate: null, nationalityId: null, maritalStatus: null,
      civilId: '', passportNo: '', phone: '', email: '', address: '', hireDate: today(), departmentId: null, jobId: null,
      locationId: null, managerId: null, userId: null, salaryCycleId: null, basicSalary: 0, paymentMethod: 'BANK', bankId: null, bankName: '',
      iban: '', statusId: 1, terminationDate: null, terminationReason: '', notes: '', unpaidDaysBefore: 0, indemnityPaid: 0, indemnityPaidDate: null,
      education: [], documents: [], payItems: [], openingBalances: [],
    };
  }

  private snapshot(e: HrEmployee): string {
    const { createdAt, createdByName, updatedAt, updatedByName, managerName, endOfServiceId, ...rest } = e;
    return JSON.stringify(rest);
  }

  private reset(): void {
    const e = this.blank();
    const active = this.cycles().filter(c => c.isActive);
    if (active.length === 1) e.salaryCycleId = active[0].id;
    this.emp.set(e);
    this.saved.set(this.snapshot(e));
    this.balances.set([]);
    this.tab.set('personal');
  }

  private load(id: number): void {
    this.loading.set(true);
    this.service.employee(id).subscribe({
      next: (e) => { this.loading.set(false); this.show(e); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  private show(e: HrEmployee): void {
    const shown: HrEmployee = {
      ...e,
      hireDate: (e.hireDate ?? '').substring(0, 10),
      birthDate: e.birthDate ? e.birthDate.substring(0, 10) : null,
      terminationDate: e.terminationDate ? e.terminationDate.substring(0, 10) : null,
      indemnityPaidDate: e.indemnityPaidDate ? e.indemnityPaidDate.substring(0, 10) : null,
      openingBalances: e.openingBalances.map(b => ({ ...b, asOfDate: b.asOfDate?.substring(0, 10) ?? null })),
      documents: e.documents.map(d => ({ ...d, issueDate: d.issueDate?.substring(0, 10) ?? null, expiryDate: d.expiryDate?.substring(0, 10) ?? null })),
    };
    this.emp.set(shown);
    this.saved.set(this.snapshot(shown));
    this.service.leaveBalances(today(), e.employeeId).subscribe({ next: l => this.balances.set(l ?? []), error: () => {} });
  }

  // ---- Editing ----
  patch(change: Partial<HrEmployee>, keepSaved = false): void {
    this.emp.update(e => ({ ...e, ...change }));
    if (keepSaved) this.saved.set(this.snapshot(this.emp()));
  }

  kindOf(payItemId: number): 'A' | 'D' | null {
    return this.payItems().find(p => p.id === payItemId)?.kind ?? null;
  }

  // Allowances / deductions: one row each, picked from the list
  addPayItem(kind: 'A' | 'D'): void {
    const used = new Set(this.emp().payItems.map(p => p.payItemId));
    const next = this.payItems().find(p => p.kind === kind && p.isActive && !used.has(p.id));
    if (!next) {
      this.notice.say(this.transloco.translate('hr.employeePage.noMoreItems'), 'warning');
      return;
    }
    this.patch({ payItems: [...this.emp().payItems, { payItemId: next.id, amount: 0 }] });
  }

  setPayItem(index: number, change: { payItemId?: number; amount?: number }): void {
    this.patch({ payItems: this.emp().payItems.map((p, i) => i === index ? { ...p, ...change } : p) });
  }

  removePayItem(payItemId: number): void {
    this.patch({ payItems: this.emp().payItems.filter(p => p.payItemId !== payItemId) });
  }

  payItemsOf(kind: 'A' | 'D'): HrPayItem[] {
    return this.payItems().filter(p => p.kind === kind);
  }

  indexOf(payItemId: number): number {
    return this.emp().payItems.findIndex(p => p.payItemId === payItemId);
  }

  addEducation(): void {
    this.patch({ education: [...this.emp().education, { educationLevelId: null, institution: '', major: '', graduationYear: null, grade: '' }] });
  }

  setEducation(index: number, change: Partial<HrEducation>): void {
    this.patch({ education: this.emp().education.map((x, i) => i === index ? { ...x, ...change } : x) });
  }

  removeEducation(index: number): void {
    this.patch({ education: this.emp().education.filter((_, i) => i !== index) });
  }

  addDocument(): void {
    this.patch({ documents: [...this.emp().documents, { documentTypeId: null, documentNumber: '', issueDate: null, expiryDate: null, notes: '' }] });
  }

  setDocument(index: number, change: Partial<HrDocument>): void {
    this.patch({ documents: this.emp().documents.map((x, i) => i === index ? { ...x, ...change } : x) });
  }

  removeDocument(index: number): void {
    this.patch({ documents: this.emp().documents.filter((_, i) => i !== index) });
  }

  // Days left before a document expires (below zero: expired); null without an expiry date
  daysLeft(expiry: string | null): number | null {
    if (!expiry) return null;
    const ms = new Date(expiry + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime();
    return Math.round(ms / 86400000);
  }

  // The leave days left when the system started: the days and the date they were counted (one row a leave type).
  // A row without a date is the older way: its days are added to what is earned from the hire date.
  opening(leaveTypeId: number): HrLeaveDays | null {
    return this.emp().openingBalances.find(b => b.leaveTypeId === leaveTypeId) ?? null;
  }

  setOpening(leaveTypeId: number, change: { days?: number; asOfDate?: string | null }): void {
    const row = this.opening(leaveTypeId);
    if (!row && !change.days && !change.asOfDate) return;
    const next: HrLeaveDays = { ...(row ?? { leaveTypeId, days: 0, asOfDate: today() }), ...change };
    this.patch({ openingBalances: row
      ? this.emp().openingBalances.map(b => b.leaveTypeId === leaveTypeId ? next : b)
      : [...this.emp().openingBalances, next] });
  }

  clearOpening(leaveTypeId: number): void {
    this.patch({ openingBalances: this.emp().openingBalances.filter(b => b.leaveTypeId !== leaveTypeId) });
  }

  // ---- Toolbar ----
  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || (await this.notice.ask(this.transloco.translate('hr.discardChanges'), { danger: true }));
  }

  async backToList(): Promise<void> {
    if ((await this.canLeave())) this.router.navigate(['/hr/employees']);
  }

  async newEmployee(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/hr/employee']);
    else this.reset();
  }

  async endOfService(): Promise<void> {
    const e = this.emp();
    if (!e.employeeId || !(await this.canLeave())) return;
    if (e.endOfServiceId) this.router.navigate(['/hr/endofservice', e.endOfServiceId]);
    else this.router.navigate(['/hr/endofservice/new'], { queryParams: { employeeId: e.employeeId } });
  }

  save(): void {
    const e = this.emp();
    if (!(e.nameEn?.trim() || e.nameAr?.trim())) {
      this.tab.set('personal');
      this.notice.say(this.transloco.translate('hr.employeePage.nameRequired'), 'warning');
      return;
    }
    if (!e.hireDate) {
      this.tab.set('job');
      this.notice.say(this.transloco.translate('hr.employeePage.hireDateRequired'), 'warning');
      return;
    }
    if (e.payItems.some(p => !(Number(p.amount) > 0))) {
      this.tab.set('pay');
      this.notice.say(this.transloco.translate('hr.employeePage.amountsRequired'), 'warning');
      return;
    }
    const before = this.beforeSystemProblem(e);
    if (before) {
      this.tab.set('leave');
      this.notice.say(this.transloco.translate('hr.employeePage.' + before), 'warning');
      return;
    }
    const wasNew = !e.employeeId;
    this.isSaving.set(true);
    this.service.saveEmployee({
      ...e,
      birthDate: e.birthDate || null,
      terminationDate: e.statusId === 3 ? (e.terminationDate || null) : null,
      basicSalary: Number(e.basicSalary) || 0,
      unpaidDaysBefore: Number(e.unpaidDaysBefore) || 0,
      indemnityPaid: Number(e.indemnityPaid) || 0,
      indemnityPaidDate: Number(e.indemnityPaid) > 0 ? (e.indemnityPaidDate || null) : null,
      payItems: e.payItems.map(p => ({ payItemId: p.payItemId, amount: Number(p.amount) || 0 })),
    }).subscribe({
      next: (r) => {
        this.isSaving.set(false);
        this.show(r);
        this.notice.say(this.transloco.translate('hr.employeePage.saved', { code: r.employeeCode }), 'success');
        if (wasNew) this.router.navigate(['/hr/employee', r.employeeId], { replaceUrl: true });
      },
      error: (err) => { this.isSaving.set(false); this.showError(err); }
    });
  }

  // What was brought from before the system: the text of the first problem, or null
  private beforeSystemProblem(e: HrEmployee): string | null {
    if (e.openingBalances.some(b => b.asOfDate && b.asOfDate < e.hireDate)) return 'openingDateBeforeHire';
    if (Number(e.unpaidDaysBefore) < 0 || Number(e.indemnityPaid) < 0) return 'beforeNegative';
    if (Number(e.indemnityPaid) > 0 && !e.indemnityPaidDate) return 'indemnityDateRequired';
    return null;
  }

  async remove(): Promise<void> {
    const e = this.emp();
    if (!e.employeeId) return;
    if (!(await this.notice.ask(this.transloco.translate('hr.employees.confirmDelete', { name: e.nameEn || e.nameAr }), { danger: true }))) return;
    this.service.deleteEmployee(e.employeeId).subscribe({
      next: () => this.router.navigate(['/hr/employees']),
      error: (err) => this.showError(err)
    });
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
