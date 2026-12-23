import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { LicenseService } from '../../../core/services/license/licenseservice';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrAccountOption, HrLeaveType, HrLookup, HrLookupKind, HrPayItem, HrSalaryCycle } from '../../../shared/interfaces/hr';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { CodeSearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';

import { NoticeService } from '../../../core/services/notice/notice-service';
// The departments are on the organization chart (/hr/orgchart)
export type HrSetupTab = Exclude<HrLookupKind, 'departments'> | 'leavetypes' | 'payitems' | 'adjustmentreasons' | 'salarycycles';
export const HR_SETUP_TABS: HrSetupTab[] = ['jobs', 'educationlevels', 'documenttypes', 'banks', 'leavetypes', 'payitems', 'adjustmentreasons', 'salarycycles'];

// A row of any of the lists (the extra fields belong to leave types, allowances / deductions and salary cycles)
type SetupRow = HrLookup & Partial<HrLeaveType> & Partial<HrPayItem> & Partial<HrSalaryCycle>;

// Human Resources > setup lists, one tab each (/hr/setup/<tab>): jobs, education levels, document
// types, leave types, allowances and deductions, adjustment reasons, salary cycles. Edited in the table: the first row adds one.
@Component({
  selector: 'app-hrsetup',
  imports: [SearchSelect, CodeSearchOptionsPipe, RouterLink, TranslocoDirective],
  templateUrl: './hrsetup.html',
})
export class HrSetup implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  // Payroll and end of service post a journal voucher only with the accounting module
  private readonly license = inject(LicenseService);
  readonly posts = computed(() => this.license.hasModule('accounting'));
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userState = inject(UserStateService);

  readonly tabs = HR_SETUP_TABS;
  readonly canEdit = this.userState.hasPermission(Permission.HrSetup);

  tab = signal<HrSetupTab>('jobs');
  rows = signal<SetupRow[]>([]);
  newRow = signal<SetupRow>(this.blank('jobs'));
  search = signal('');
  busy = signal(false);
  loading = signal(false);
  accounts = signal<HrAccountOption[]>([]);

  readonly visibleRows = computed(() => {
    const q = this.search().trim().toLowerCase();
    if (!q) return this.rows();
    return this.rows().filter(r => `${r.code ?? ''} ${r.nameEn ?? ''} ${r.nameAr ?? ''}`.toLowerCase().includes(q));
  });

  // The adding row first (with the permission), then the rows found
  readonly tableRows = computed(() => this.canEdit ? [this.newRow(), ...this.visibleRows()] : this.visibleRows());

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const tab = (p.get('tab') ?? 'jobs') as HrSetupTab;
      if (!this.tabs.includes(tab)) {
        this.router.navigate(['/hr/setup', 'jobs'], { replaceUrl: true });
        return;
      }
      this.tab.set(tab);
      this.newRow.set(this.blank(tab));
      this.search.set('');
      this.load();
    });
    // Accounts of the allowances / deductions (only with the payroll permission, which posts them)
    if (this.userState.hasPermission(Permission.HrPayroll)) {
      this.service.accountOptions().subscribe({ next: list => this.accounts.set(list ?? []), error: () => {} });
    }
  }

  private blank(tab: HrSetupTab): SetupRow {
    const row: SetupRow = { id: 0, code: '', nameEn: '', nameAr: '', isActive: true };
    if (tab === 'leavetypes') Object.assign(row, { accrual: 'YEARLY', daysPerYear: 0, payPercent: 100, isSick: false, isAnnual: false, gender: null });
    if (tab === 'payitems') Object.assign(row, { kind: 'A', accountId: null, inIndemnity: true });
    if (tab === 'adjustmentreasons') Object.assign(row, { kind: 'A', accountId: null, inIndemnity: false });
    if (tab === 'salarycycles') Object.assign(row, { frequency: 'MONTHLY', payDay: null });
    return row;
  }

  private list(): Observable<SetupRow[]> {
    switch (this.tab()) {
      case 'leavetypes': return this.service.leaveTypes();
      case 'payitems': return this.service.payItems();
      case 'adjustmentreasons': return this.service.adjustmentReasons();
      case 'salarycycles': return this.service.salaryCycles();
      default: return this.service.lookups(this.tab() as HrLookupKind);
    }
  }

  load(): void {
    this.loading.set(true);
    this.list().subscribe({
      next: (list) => { this.rows.set(list ?? []); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  set(id: number, field: keyof SetupRow, value: unknown): void {
    if (id === 0) {
      this.newRow.update(r => ({ ...r, [field]: value }));
      return;
    }
    this.rows.update(list => list.map(r => r.id === id ? { ...r, [field]: value } : r));
  }

  save(row: SetupRow): void {
    let request: Observable<SetupRow[]>;
    switch (this.tab()) {
      case 'leavetypes': request = this.service.saveLeaveType(row as HrLeaveType); break;
      case 'payitems': request = this.service.savePayItem(row as HrPayItem); break;
      case 'adjustmentreasons': request = this.service.saveAdjustmentReason(row as HrPayItem); break;
      case 'salarycycles': request = this.service.saveSalaryCycle(row as HrSalaryCycle); break;
      default: request = this.service.saveLookup(this.tab() as HrLookupKind, row);
    }
    this.run(request, row.id === 0);
  }

  async remove(row: SetupRow): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('hr.setup.confirmDelete', { name: row.nameEn || row.nameAr || row.code }), { danger: true }))) return;
    let request: Observable<SetupRow[]>;
    switch (this.tab()) {
      case 'leavetypes': request = this.service.deleteLeaveType(row.id); break;
      case 'payitems': request = this.service.deletePayItem(row.id); break;
      case 'adjustmentreasons': request = this.service.deleteAdjustmentReason(row.id); break;
      case 'salarycycles': request = this.service.deleteSalaryCycle(row.id); break;
      default: request = this.service.deleteLookup(this.tab() as HrLookupKind, row.id);
    }
    this.run(request, false);
  }

  private run(request: Observable<SetupRow[]>, clearNew: boolean): void {
    this.busy.set(true);
    request.subscribe({
      next: (list) => {
        this.busy.set(false);
        this.rows.set(list ?? []);
        if (clearNew) this.newRow.set(this.blank(this.tab()));
      },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
