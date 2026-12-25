import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DecimalPipe, DatePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Subject, debounceTime, distinctUntilChanged, filter, switchMap, catchError, of } from 'rxjs';
import { Reportservice } from '../../core/services/reports/reportservice';
import { LanguageService } from '../../core/i18n/languageservice';
import { LocationService } from '../../core/services/location/locationservice';
import { Supplierservice } from '../../core/services/supplier/supplierservice';
import { Customerservice } from '../../core/services/customer/customerservice';
import { Categoryservice } from '../../core/services/category/categoryservice';
import { Brandservice } from '../../core/services/brand/brandservice';
import { Costcenterservice } from '../../core/services/finance/costcenterservice';
import { Accountservice } from '../../core/services/finance/accountservice';
import { Hrservice } from '../../core/services/hr/hrservice';
import { AssetService } from '../../core/services/asset/assetservice';
import { Productservice } from '../../core/services/product/productservice';
import { CompanyStateService } from '../../core/services/company/company-state-service';
import { ReportHeader } from '../../shared/components/ui/report-header/report-header';
import { ReportColumn, ReportFilterKey, ReportGroup, ReportInfo, ReportResult } from '../../shared/interfaces/report';
import { DateInput } from '../../shared/components/date-input/date-input';
import { SearchSelect } from '../../shared/components/search-select/search-select';
import { departmentPathOptions } from '../../shared/utils/department-paths';
import { CodeSearchOptionsPipe, SearchOptionsPipe } from '../../shared/components/search-select/search-options.pipe';

import { NoticeService } from '../../core/services/notice/notice-service';
import { leafLocations } from '../../shared/utils/entry-locations';
import { leafAccounts } from '../../shared/utils/leaf-accounts';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';
interface Option {
  id: number;
  name: string;
  code?: string;      // shown before the name in the dropdown and searchable (suppliers)
  search?: string;    // more text to search (e.g. the name in the other language)
}

// One page per report group (inventory, sales, accounting, management): pick a report,
// set its filters, run it, then print it or export it to CSV.
@Component({
  selector: 'app-reports',
  imports: [ToolbarBack, DateInput, SearchSelect, SearchOptionsPipe, CodeSearchOptionsPipe, CommonModule, TranslocoDirective, ReportHeader],
  providers: [DecimalPipe, DatePipe],
  templateUrl: './reports.html',
})
export class Reports implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reportService = inject(Reportservice);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly decimal = inject(DecimalPipe);
  private readonly datePipe = inject(DatePipe);
  private readonly locationService = inject(LocationService);
  private readonly supplierService = inject(Supplierservice);
  private readonly customerService = inject(Customerservice);
  private readonly categoryService = inject(Categoryservice);
  private readonly brandService = inject(Brandservice);
  private readonly accountService = inject(Accountservice);
  private readonly costCenterService = inject(Costcenterservice);
  private readonly hrService = inject(Hrservice);
  private readonly assetService = inject(AssetService);
  private readonly productService = inject(Productservice);
  readonly company = inject(CompanyStateService);

  group = signal<ReportGroup>('inventory');
  reports = signal<ReportInfo[]>([]);
  selectedKey = signal<string | null>(null);
  readonly selected = computed(() => this.reports().find(r => r.key === this.selectedKey()) ?? null);
  catalogLoaded = signal(false);

  // ---- Filters ----
  dateFrom = signal(firstOfMonth());
  dateTo = signal(today());
  locationId = signal<number | null>(null);
  supplierId = signal<number | null>(null);
  customerId = signal<number | null>(null);
  categoryId = signal<number | null>(null);
  brandId = signal<number | null>(null);
  accountId = signal<number | null>(null);
  costCenterId = signal<number | null>(null);
  departmentId = signal<number | null>(null);
  employeeId = signal<number | null>(null);
  leaveTypeId = signal<number | null>(null);
  assetCategoryId = signal<number | null>(null);
  productId = signal<number | null>(null);
  productText = signal('');

  // Dropdown lists, loaded the first time a report needs them
  locations = signal<Option[]>([]);
  suppliers = signal<Option[]>([]);
  customers = signal<Option[]>([]);
  categories = signal<Option[]>([]);
  brands = signal<Option[]>([]);
  accounts = signal<Option[]>([]);
  costCenters = signal<Option[]>([]);
  departments = signal<Option[]>([]);
  employees = signal<Option[]>([]);
  leaveTypes = signal<Option[]>([]);
  assetCategories = signal<Option[]>([]);
  productOptions = signal<Option[]>([]);
  private readonly loadedLists = new Set<ReportFilterKey>();
  private readonly productSearch = new Subject<string>();

  // ---- Result ----
  result = signal<ReportResult | null>(null);
  isRunning = signal(false);
  printedAt = signal(new Date());
  sortKey = signal<string | null>(null);
  sortDesc = signal(false);

  // Financial statements: the API sends the rows in their order with RowStyle, Indent and RowLevel (level of the
  // chart of accounts), so they are not sorted; the details can be folded up to a level
  readonly isStatement = computed(() => !!this.result()?.rows.length && 'RowStyle' in this.result()!.rows[0]);
  readonly levels = computed(() => this.isStatement()
    ? [...new Set(this.result()!.rows.map(r => r['RowLevel'] as number | null).filter((l): l is number => !!l))].sort((a, b) => a - b) : []);
  maxLevel = signal<number | null>(null);

  readonly sortedRows = computed(() => {
    const result = this.result();
    if (!result) return [];
    if (this.isStatement()) {
      const max = this.maxLevel();
      return max ? result.rows.filter(r => !r['RowLevel'] || r['RowLevel'] <= max) : result.rows;
    }
    const key = this.sortKey();
    if (!key) return result.rows;
    const column = result.columns.find(c => c.key === key);
    const direction = this.sortDesc() ? -1 : 1;
    return [...result.rows].sort((a, b) => {
      const x = column ? this.sortValue(column, a) : a[key];
      const y = column ? this.sortValue(column, b) : b[key];
      if (x === y) return 0;
      if (x === null || x === undefined || x === '') return 1;     // empty values last
      if (y === null || y === undefined || y === '') return -1;
      return (x < y ? -1 : 1) * direction;
    });
  });

  // Totals row: the columns marked "total", and the margin recalculated from the totals
  // (none when the net is not positive: a margin of a loss on returns means nothing)
  readonly totals = computed<Record<string, number> | null>(() => {
    const result = this.result();
    if (!result || result.rows.length === 0) return null;
    const totals: Record<string, number> = {};
    for (const column of result.columns.filter(c => c.total)) {
      totals[column.key] = result.rows.reduce((sum, row) => sum + (Number(row[column.key]) || 0), 0);
    }
    if (result.columns.some(c => c.key === 'MarginPercent') && totals['Net'] > 0) {
      totals['MarginPercent'] = (totals['Profit'] ?? 0) * 100 / totals['Net'];
    }
    return Object.keys(totals).length ? totals : null;
  });

  ngOnInit(): void {
    this.group.set(this.route.snapshot.data['reportGroup'] as ReportGroup);

    this.reportService.getCatalog().subscribe({
      next: (catalog) => {
        this.reports.set(catalog.filter(r => r.group === this.group()));
        this.catalogLoaded.set(true);
        const wanted = this.route.snapshot.queryParamMap.get('r');
        const first = this.reports().find(r => r.key === wanted) ?? this.reports()[0];
        if (first) this.selectReport(first.key, false);
      },
      error: (err) => {
        this.catalogLoaded.set(true);
        console.error('Failed to load reports', err);
      }
    });

    // Product filter: search by name as the user types
    this.productSearch.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      filter(text => text.trim().length >= 2),
      switchMap(text => this.productService.productGetByName({ searchTerm: text.trim() }).pipe(catchError(() => of([])))),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(products => this.productOptions.set(
      products.map(p => ({ id: p.productId, name: p.productName }))));
  }

  // ---- Report choice ----

  selectReport(key: string, updateUrl = true): void {
    if (this.selectedKey() === key) return;
    this.selectedKey.set(key);
    this.result.set(null);
    this.sortKey.set(null);
    this.loadListsFor(this.selected());
    if (updateUrl) {
      this.router.navigate([], { relativeTo: this.route, queryParams: { r: key }, replaceUrl: true });
    }
  }

  uses(filter: ReportFilterKey): boolean {
    return this.selected()?.filters.includes(filter) ?? false;
  }

  isRequired(filter: ReportFilterKey): boolean {
    return this.selected()?.required.includes(filter) ?? false;
  }

  private loadListsFor(report: ReportInfo | null): void {
    if (!report) return;
    const once = (filter: ReportFilterKey, load: () => void) => {
      if (report.filters.includes(filter) && !this.loadedLists.has(filter)) {
        this.loadedLists.add(filter);
        load();
      }
    };
    const fail = (what: string) => (err: any) => console.error(`Failed to load ${what}`, err);

    once('location', () => this.locationService.getAssigned().subscribe({
      next: (list) => this.locations.set(leafLocations(list).map(l => ({ id: l.locationId, name: l.locationName }))),
      error: fail('locations')
    }));
    once('supplier', () => this.supplierService.getSuppliers().subscribe({
      next: (list) => this.suppliers.set(sortByName(list.map(s => ({
        id: s.supplierId, name: s.supplierName, code: s.supplierCode,
        search: `${s.supplierNameEn ?? ''} ${s.supplierNameAr ?? ''}`
      })))),
      error: fail('suppliers')
    }));
    once('customer', () => this.customerService.customerGetAll().subscribe({
      next: (list) => this.customers.set(sortByName(list.map(c => ({ id: c.customerId, name: c.customerName })))),
      error: fail('customers')
    }));
    once('category', () => this.categoryService.getAll().subscribe({
      next: (list) => this.categories.set(sortByName(list.map(c => ({ id: c.categoryId, name: c.categoryName })))),
      error: fail('categories')
    }));
    once('brand', () => this.brandService.getAllBrands().subscribe({
      next: (list) => this.brands.set(sortByName(list.map(b => ({ id: b.brandId, name: b.brandName })))),
      error: fail('brands')
    }));
    once('account', () => this.accountService.getAll().subscribe({
      // The active last-level accounts: the entries are made on them
      next: (list) => this.accounts.set(leafAccounts(list)
        .sort((a, b) => (a.accountCode ?? '').localeCompare(b.accountCode ?? ''))
        .map(a => ({ id: a.accountId, name: `${a.accountCode ?? ''} - ${this.pick(a.accountNameEn, a.accountNameAr)}` }))),
      error: fail('accounts')
    }));
    once('costcenter', () => this.costCenterService.getAll().subscribe({
      next: (list) => this.costCenters.set(sortByName(list.map(c => ({ id: c.costCenterId, name: this.pick(c.costCenterNameEn, c.costCenterNameAr) })))),
      error: fail('cost centers')
    }));
    once('department', () => this.hrService.lookups('departments').subscribe({
      next: (list) => this.departments.set(departmentPathOptions(list).map(o => ({ id: Number(o.id), name: o.label, search: o.searchText }))),   // in tree order
      error: fail('departments')
    }));
    once('employee', () => this.hrService.employeeOptions().subscribe({
      next: (list) => this.employees.set(sortByName(list.map((e: any) => ({
        id: e.employeeId, name: e.name ?? this.pick(e.nameEn, e.nameAr), code: e.employeeCode ?? undefined
      })))),
      error: fail('employees')
    }));
    once('leavetype', () => this.hrService.leaveTypes().subscribe({
      next: (list) => this.leaveTypes.set(sortByName(list.map(l => ({ id: l.id, name: this.pick(l.nameEn, l.nameAr) })))),
      error: fail('leave types')
    }));
    once('assetcategory', () => this.assetService.categories().subscribe({
      next: (list) => this.assetCategories.set(sortByName(list.map(c => ({ id: c.categoryId, name: this.pick(c.nameEn, c.nameAr), code: c.code ?? undefined })))),
      error: fail('asset categories')
    }));
  }

  // ---- Filters ----

  numberOrNull(value: string): number | null {
    return value ? Number(value) : null;
  }

  onProductInput(text: string): void {
    this.productText.set(text);
    const match = this.productOptions().find(p => p.name === text);
    this.productId.set(match ? match.id : null);
    if (!match) this.productSearch.next(text);
  }

  clearFilters(): void {
    this.dateFrom.set(firstOfMonth());
    this.dateTo.set(today());
    this.locationId.set(null);
    this.supplierId.set(null);
    this.customerId.set(null);
    this.categoryId.set(null);
    this.brandId.set(null);
    this.accountId.set(null);
    this.costCenterId.set(null);
    this.departmentId.set(null);
    this.employeeId.set(null);
    this.leaveTypeId.set(null);
    this.assetCategoryId.set(null);
    this.productId.set(null);
    this.productText.set('');
    this.result.set(null);
  }

  // ---- Run ----

  run(): void {
    const report = this.selected();
    if (!report || this.isRunning()) return;

    if (this.isRequired('date') && (!this.dateFrom() || !this.dateTo())) {
      this.notice.say(this.transloco.translate('reports.messages.dateRequired'), 'warning');
      return;
    }
    if (this.uses('date') && this.dateFrom() && this.dateTo() && this.dateFrom() > this.dateTo()) {
      this.notice.say(this.transloco.translate('reports.messages.dateOrder'), 'warning');
      return;
    }
    if (this.isRequired('account') && !this.accountId()) {
      this.notice.say(this.transloco.translate('reports.messages.accountRequired'), 'warning');
      return;
    }
    if (this.uses('product') && this.productText().trim() && !this.productId()) {
      this.notice.say(this.transloco.translate('reports.messages.pickProduct'), 'warning');
      return;
    }

    const use = <T>(filter: ReportFilterKey, value: T): T | null => (this.uses(filter) ? value : null);
    this.isRunning.set(true);
    this.reportService.run(report.key, {
      dateFrom: use('date', this.dateFrom() || null),
      dateTo: use('date', this.dateTo() || null) ?? use('asof', this.dateTo() || null),
      locationId: use('location', this.locationId()),
      supplierId: use('supplier', this.supplierId()),
      customerId: use('customer', this.customerId()),
      categoryId: use('category', this.categoryId()),
      productId: use('product', this.productId()),
      brandId: use('brand', this.brandId()),
      accountId: use('account', this.accountId()),
      costCenterId: use('costcenter', this.costCenterId()),
      departmentId: use('department', this.departmentId()),
      employeeId: use('employee', this.employeeId()),
      leaveTypeId: use('leavetype', this.leaveTypeId()),
      assetCategoryId: use('assetcategory', this.assetCategoryId()),
    }).subscribe({
      next: (result) => {
        this.isRunning.set(false);
        this.sortKey.set(null);
        this.printedAt.set(new Date());
        this.result.set(result);
      },
      error: (err) => {
        this.isRunning.set(false);
        if (err.status === 403 && err.error?.code === 'location') return; // reported by the interceptor
        const code = err.error?.code;
        const known = ['dateRequired', 'accountRequired', 'dateOrder'];
        this.notice.say(known.includes(code)
          ? this.transloco.translate('reports.messages.' + code)
          : err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  // ---- Table ----

  sortBy(column: ReportColumn): void {
    if (this.isStatement()) return;
    if (this.sortKey() === column.key) {
      this.sortDesc.set(!this.sortDesc());
    } else {
      this.sortKey.set(column.key);
      // Numbers: biggest first
      this.sortDesc.set(['int', 'qty', 'money', 'percent'].includes(column.type));
    }
  }

  isNumeric(column: ReportColumn): boolean {
    return ['int', 'qty', 'money', 'percent'].includes(column.type);
  }

  // The Arabic or English text, falling back to the other
  pick(en: string | null | undefined, ar: string | null | undefined): string {
    return (this.language.current() === 'ar' ? (ar || en) : (en || ar)) ?? '';
  }

  rawValue(column: ReportColumn, row: Record<string, any>): any {
    return column.type === 'i18n' ? this.pick(row[column.key + 'En'], row[column.key + 'Ar']) : row[column.key];
  }

  private sortValue(column: ReportColumn, row: Record<string, any>): any {
    const value = this.rawValue(column, row);
    if (this.isNumeric(column)) return value === null || value === undefined ? null : Number(value);
    if (column.type === 'date' || column.type === 'datetime') return value ? new Date(value).getTime() : null;
    return value === null || value === undefined ? '' : String(value).toLocaleLowerCase();
  }

  // On screen and on paper
  format(column: ReportColumn, value: any): string {
    if (value === null || value === undefined || value === '') return '—';
    switch (column.type) {
      case 'int': return this.decimal.transform(value, '1.0-0') ?? '';
      case 'qty': return this.decimal.transform(value, '1.0-3') ?? '';
      case 'money': return this.decimal.transform(value, '1.3-3') ?? '';
      case 'percent': return (this.decimal.transform(value, '1.0-2') ?? '') + '%';
      case 'date': return this.datePipe.transform(value, 'dd-MM-yyyy') ?? '';
      case 'datetime': return this.datePipe.transform(value, 'dd-MM-yyyy HH:mm') ?? '';
      case 'bool': return this.transloco.translate(value ? 'reports.yes' : 'reports.no');
      default: return String(value);
    }
  }

  cell(column: ReportColumn, row: Record<string, any>): string {
    if (this.isStatement() && (row[column.key] ?? '') === '' && column.type !== 'i18n') return '';   // headings have no figures
    return this.format(column, this.rawValue(column, row));
  }

  // ---- Print / export ----

  // The chosen filters, for the printed header and the CSV
  readonly filterSummary = computed(() => {
    const parts: string[] = [];
    const name = (list: Option[], id: number | null) => list.find(o => o.id === id)?.name ?? '';
    const t = (key: string) => this.transloco.translate(key);
    if (this.uses('date')) {
      parts.push(`${t('common.dateFrom')}: ${this.dateFrom() || '—'}`, `${t('common.dateTo')}: ${this.dateTo() || '—'}`);
    }
    if (this.uses('asof')) parts.push(`${t('reports.filters.asOf')}: ${this.dateTo() || today()}`);
    if (this.uses('location')) parts.push(`${t('common.location')}: ${name(this.locations(), this.locationId()) || t('reports.all')}`);
    if (this.uses('supplier') && this.supplierId()) parts.push(`${t('reports.filters.supplier')}: ${name(this.suppliers(), this.supplierId())}`);
    if (this.uses('customer') && this.customerId()) parts.push(`${t('reports.filters.customer')}: ${name(this.customers(), this.customerId())}`);
    if (this.uses('category') && this.categoryId()) parts.push(`${t('reports.filters.category')}: ${name(this.categories(), this.categoryId())}`);
    if (this.uses('brand') && this.brandId()) parts.push(`${t('reports.filters.brand')}: ${name(this.brands(), this.brandId())}`);
    if (this.uses('costcenter') && this.costCenterId()) parts.push(`${t('reports.filters.costCenter')}: ${name(this.costCenters(), this.costCenterId())}`);
    if (this.uses('product') && this.productId()) parts.push(`${t('reports.filters.product')}: ${this.productText()}`);
    if (this.uses('account') && this.accountId()) parts.push(`${t('reports.filters.account')}: ${name(this.accounts(), this.accountId())}`);
    if (this.uses('department') && this.departmentId()) parts.push(`${t('reports.filters.department')}: ${name(this.departments(), this.departmentId())}`);
    if (this.uses('employee') && this.employeeId()) parts.push(`${t('reports.filters.employee')}: ${name(this.employees(), this.employeeId())}`);
    if (this.uses('leavetype') && this.leaveTypeId()) parts.push(`${t('reports.filters.leaveType')}: ${name(this.leaveTypes(), this.leaveTypeId())}`);
    if (this.uses('assetcategory') && this.assetCategoryId()) parts.push(`${t('reports.filters.assetCategory')}: ${name(this.assetCategories(), this.assetCategoryId())}`);
    return parts;
  });

  print(): void {
    this.printedAt.set(new Date());
    setTimeout(() => window.print()); // let the header show the new time first
  }

  // CSV that Excel opens correctly (UTF-8 with BOM, so Arabic shows); numbers without separators
  exportCsv(): void {
    const result = this.result();
    const report = this.selected();
    if (!result || !report) return;

    const escape = (value: string) => /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
    const plain = (column: ReportColumn, value: any): string => {
      if (value === null || value === undefined) return '';
      if (this.isNumeric(column)) return String(Number(value));
      if (column.type === 'date') return this.datePipe.transform(value, 'dd-MM-yyyy') ?? '';
      if (column.type === 'datetime') return this.datePipe.transform(value, 'dd-MM-yyyy HH:mm') ?? '';
      if (column.type === 'bool') return this.transloco.translate(value ? 'reports.yes' : 'reports.no');
      return String(value);
    };

    const lines: string[] = [
      ...(this.company.name() ? [escape(this.company.name())] : []),
      escape(this.transloco.translate(`reports.list.${report.key}.title`)),
      ...this.filterSummary().map(escape),
      '',
      result.columns.map(c => escape(this.transloco.translate('reports.cols.' + c.key))).join(','),
      ...this.sortedRows().map(row => result.columns.map(c => escape(
        (c.type === 'i18n' && row['Indent'] ? '    '.repeat(row['Indent']) : '') + plain(c, this.rawValue(c, row)))).join(','))
    ];
    const totals = this.totals();
    if (totals) {
      lines.push(result.columns.map((c, i) =>
        i === 0 ? escape(this.transloco.translate('reports.total'))
          : totals[c.key] !== undefined ? String(Math.round(totals[c.key] * 1000) / 1000) : '').join(','));
    }

    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.key}${this.uses('date') ? `_${this.dateFrom()}_${this.dateTo()}` : this.uses('asof') ? `_${this.dateTo() || today()}` : ''}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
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

function sortByName(list: Option[]): Option[] {
  return [...list].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
}
