import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Accountingpostservice } from '../../../core/services/accounting/accountingpostservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { LicenseService } from '../../../core/services/license/licenseservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';
import { ILocation } from '../../../shared/interfaces/location';
import { AcctPendingItem, AcctPostResult, AcctTransactionType } from '../../../shared/interfaces/accounting-integration';
import { MultiSelect, MultiSelectOption } from '../../../shared/components/multi-select/multi-select';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { leafLocations } from '../../../shared/utils/entry-locations';
// Till sales and sales returns are posted through their Z read (ZRD); POS is the online orders
// JV / RV / PV: journal, receipt and payment vouchers saved but not posted yet (posting one = its own Post button).
const ALL_TYPES: AcctTransactionType[] = ['RCV', 'LCV', 'RTN', 'TRF', 'ADJ', 'ZRD', 'POS', 'SIN', 'SIR', 'CRC', 'LPT', 'PRL', 'EOS', 'LON', 'JV', 'RV', 'PV'];
// Approved in Human Resources (their accounts: HR settings); offered with the HR module
const HR_TYPES: AcctTransactionType[] = ['PRL', 'EOS', 'LON'];

// Inventory > Accounting Post: posted documents and POS sales that are not in accounting yet.
// Load them, tick the ones to post (all ready ones by default), post: one journal voucher each.
@Component({
  selector: 'app-accountingpost',
  imports: [SearchSelect, SearchOptionsPipe, DateInput, MultiSelect, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './accountingpost.html',
})
export class Accountingpost implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Accountingpostservice);
  private readonly locationService = inject(LocationService);
  private readonly userState = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);

  private readonly license = inject(LicenseService);
  // Without the HR module its types are left out. Computed: the license loads after the page when it is opened directly
  readonly allTypes = computed(() => !this.license.info() || this.license.hasModule('hr') ? ALL_TYPES : ALL_TYPES.filter(x => !HR_TYPES.includes(x)));
  // The transaction types in the dropdown (labels: acctPost.types.<type>)
  readonly typeOptions = computed<MultiSelectOption[]>(() => this.allTypes().map(id => ({ id })));
  readonly typeList = computed(() => this.allTypes().filter(x => this.types().has(x)));
  // The location accounts are set on the Locations screen
  readonly canEditLocations = computed(() => this.userState.hasPermission(Permission.Locations));

  // The accounts of payroll, end of service and loans are set in HR settings
  readonly canEditHrAccounts = this.userState.hasPermission(Permission.HrPayroll);

  // ---- Filters ----
  dateFrom = signal(firstOfMonth());
  dateTo = signal(today());
  locationId = signal<number | null>(null);
  types = signal<Set<AcctTransactionType>>(new Set(ALL_TYPES));
  locations = signal<ILocation[]>([]);

  // ---- Pending list ----
  items = signal<AcctPendingItem[]>([]);
  loaded = signal(false);
  isLoading = signal(false);
  isPosting = signal(false);
  selected = signal<Set<string>>(new Set());
  results = signal<Map<string, AcctPostResult>>(new Map());

  readonly readyItems = computed(() => this.items().filter(i => !i.problem && !this.results().get(this.key(i))?.success));
  readonly selectedItems = computed(() => this.items().filter(i => this.selected().has(this.key(i))));
  readonly selectedTotal = computed(() => this.selectedItems().reduce((sum, i) => sum + i.amount, 0));
  readonly problemCount = computed(() => this.items().filter(i => !!i.problem).length);
  readonly postedCount = computed(() => [...this.results().values()].filter(r => r.success).length);
  readonly failedCount = computed(() => [...this.results().values()].filter(r => !r.success).length);
  readonly allReadySelected = computed(() =>
    this.readyItems().length > 0 && this.readyItems().every(i => this.selected().has(this.key(i))));

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (list) => this.locations.set(leafLocations(list)),
      error: (err) => console.error('Failed to load locations', err)
    });
  }

  key(item: { transactionType: string; transactionId: number; kind: string }): string {
    return `${item.transactionType}-${item.transactionId}-${item.kind}`;
  }

  isHr(item: AcctPendingItem): boolean {
    return HR_TYPES.includes(item.transactionType);
  }

  setTypes(ids: (string | number)[]): void {
    this.types.set(new Set(ids as AcctTransactionType[]));
  }

  load(): void {
    if (this.dateFrom() && this.dateTo() && this.dateFrom() > this.dateTo()) {
      this.notice.say(this.transloco.translate('acctPost.messages.dateOrder'), 'warning');
      return;
    }
    if (this.typeList().length === 0) {
      this.notice.say(this.transloco.translate('acctPost.messages.chooseType'), 'warning');
      return;
    }
    this.isLoading.set(true);
    this.service.pending({
      dateFrom: this.dateFrom() || null,
      dateTo: this.dateTo() || null,
      locationId: this.locationId(),
      types: this.typeList()
    }).subscribe({
      next: (items) => {
        this.isLoading.set(false);
        this.loaded.set(true);
        this.items.set(items);
        this.results.set(new Map());
        // Everything that can be posted is ticked
        this.selected.set(new Set(items.filter(i => !i.problem).map(i => this.key(i))));
      },
      error: (err) => {
        this.isLoading.set(false);
        this.showError(err);
      }
    });
  }

  toggle(item: AcctPendingItem, on: boolean): void {
    const next = new Set(this.selected());
    if (on) next.add(this.key(item)); else next.delete(this.key(item));
    this.selected.set(next);
  }

  toggleAll(on: boolean): void {
    this.selected.set(on ? new Set(this.readyItems().map(i => this.key(i))) : new Set());
  }

  canSelect(item: AcctPendingItem): boolean {
    return !item.problem && !this.results().get(this.key(item))?.success;
  }

  async post(): Promise<void> {
    const items = this.selectedItems().filter(i => this.canSelect(i));
    if (items.length === 0 || this.isPosting()) return;
    if (!(await this.notice.ask(this.transloco.translate('acctPost.messages.confirmPost', { count: items.length })))) return;

    this.isPosting.set(true);
    this.service.post(items.map(i => ({ transactionType: i.transactionType, transactionId: i.transactionId, kind: i.kind }))).subscribe({
      next: (results) => {
        this.isPosting.set(false);
        const map = new Map(this.results());
        for (const r of results) map.set(this.key(r), r);
        this.results.set(map);
        // Posted ones cannot be ticked again
        const next = new Set(this.selected());
        results.filter(r => r.success).forEach(r => next.delete(this.key(r)));
        this.selected.set(next);
      },
      error: (err) => {
        this.isPosting.set(false);
        this.showError(err);
      }
    });
  }

  result(item: AcctPendingItem): AcctPostResult | undefined {
    return this.results().get(this.key(item));
  }

  private showError(err: any): void {
    if (err.status === 403) return; // already reported by the interceptor
    this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function firstOfMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
}
