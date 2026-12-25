import { Component, inject, OnInit, signal, computed, HostListener, ElementRef, viewChild } from '@angular/core';
import { LicenseService } from '../../core/services/license/licenseservice';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { NgTemplateOutlet } from '@angular/common';
import { UserStateService } from '../../core/services/auth/user-state-service';
import { CompanyStateService } from '../../core/services/company/company-state-service';
import { Permission } from '../../core/security/permissions';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AppLanguage, LanguageService } from '../../core/i18n/languageservice';
import { ChangePassword } from '../change-password/change-password';
import { StockAlertsBell } from '../stock-alerts-bell/stock-alerts-bell';
import { apiFileUrl } from '../../shared/utils/api-file-url';


type MenuKey = 'products' | 'purchasing' | 'inventory' | 'sales' | 'accounting' | 'hr' | 'attendance' | 'assets' | 'reports' | 'administration';
type MenuState = MenuKey | 'user' | null;

// One page of a menu: shown when the user's roles allow its permission. section: a heading shown above it
// (when a page of that section is shown)
// module: shown only when that module is licensed too (a page of a core permission that is about one module)
export interface MenuItem { route: string; label: string; permission: string | string[]; section?: string; module?: string; }   // a list: any one of them
export interface Menu { key: MenuKey; label: string; items: MenuItem[]; nested?: boolean; }

// The menus of the bar, by what the user is doing (Administration is the gear at the end of the bar).
// The Roles screen groups the permissions the same way (AppPermissions.Groups in the API). The home page's
// shortcuts are chosen from these pages too (pages/start/shortcut-catalogue.ts).
export const MENUS: Menu[] = [
  {
    key: 'products', label: 'nav.products', items: [
      { route: '/category', label: 'nav.categories', permission: Permission.Categories },
      { route: '/brandlist', label: 'nav.brands', permission: Permission.Brands },
      { route: '/products', label: 'nav.products', permission: Permission.Products },
      { route: '/unittypes', label: 'nav.unitTypes', permission: Permission.Products },
      { route: '/barcodelabels', label: 'nav.barcodeLabels', permission: Permission.BarcodeLabels },
      { route: '/productimport', label: 'nav.importProducts', permission: Permission.Products },
      { route: '/productexport', label: 'nav.exportProducts', permission: Permission.Products },
      { route: '/productlookups', label: 'nav.productLookups', permission: Permission.Products },
      { route: '/products/settings', label: 'nav.productSettings', permission: Permission.Settings, module: 'products' },
      { route: '/pricelevels', label: 'nav.priceLevels', permission: Permission.Products, section: 'nav.pricing' },
      { route: '/wholesaleprices', label: 'nav.wholesalePrices', permission: Permission.Products, section: 'nav.pricing' },
      { route: '/locationprices', label: 'nav.locationPrices', permission: Permission.LocationPrices, section: 'nav.pricing' },
      { route: '/specialprices', label: 'nav.specialPrices', permission: Permission.SpecialPrices, section: 'nav.pricing' },
      { route: '/offers', label: 'nav.offers', permission: Permission.Offers, section: 'nav.pricing' },
    ]
  },
  {
    // Imports opens as a sub-menu beside it
    key: 'purchasing', label: 'nav.purchasing', nested: true, items: [
      { route: '/supplierlist', label: 'nav.suppliers', permission: Permission.Suppliers },
      { route: '/suppliertypes', label: 'nav.supplierTypes', permission: Permission.Suppliers },
      { route: '/purchaseorders', label: 'nav.purchaseOrder', permission: Permission.PurchaseOrder },
      { route: '/receiving', label: 'nav.receiving', permission: Permission.Receiving },
      { route: '/return', label: 'nav.return', permission: Permission.Return },
      { route: '/purchasing/settings', label: 'nav.purchasingSettings', permission: Permission.Settings, module: 'purchasing' },
      { route: '/importorders', label: 'nav.importOrders', permission: Permission.ImportOrder, section: 'nav.imports' },
      { route: '/importreceiving', label: 'nav.importReceiving', permission: Permission.ImportReceiving, section: 'nav.imports' },
      { route: '/landedcosts', label: 'nav.landedCosts', permission: Permission.LandedCosts, section: 'nav.imports' },
      { route: '/overheadtypes', label: 'nav.overheadTypes', permission: Permission.LandedCosts, section: 'nav.imports' },
    ]
  },
  {
    key: 'inventory', label: 'nav.inventory', items: [
      { route: '/transfer', label: 'nav.transfer', permission: Permission.Transfer },
      { route: '/stockadjustment', label: 'nav.stockAdjustment', permission: Permission.StockAdjustment },
      { route: '/stocktaking', label: 'nav.stocktaking', permission: Permission.Stocktaking },
      { route: '/stocktaking-devices', label: 'nav.stockCountDevices', permission: Permission.Stocktaking },
      { route: '/production', label: 'nav.production', permission: Permission.Production },
      { route: '/recipes', label: 'nav.recipes', permission: Permission.Production },
      { route: '/stock', label: 'nav.stockOnHand', permission: Permission.Stock },
      { route: '/stockalerts', label: 'nav.stockAlerts', permission: Permission.StockAlerts },
      { route: '/productledger', label: 'nav.productLedger', permission: Permission.ProductLedger },
      { route: '/seriallookup', label: 'nav.serialLookup', permission: Permission.Stock },
      { route: '/inventory/settings', label: 'nav.inventorySettings', permission: Permission.Settings, module: 'inventory' },
    ]
  },
  {
    key: 'sales', label: 'nav.sales', items: [
      { route: '/pos', label: 'nav.posTerminal', permission: Permission.Pos, section: 'nav.posSection' },
      { route: '/pos-grid', label: 'nav.posGrid', permission: Permission.Pos, section: 'nav.posSection' },
      { route: '/restaurant-pos', label: 'nav.restaurantPos', permission: Permission.Pos, section: 'nav.posSection' },
      { route: '/kitchen', label: 'nav.kitchen', permission: Permission.Kitchen, section: 'nav.posSection' },
      { route: '/orders', label: 'nav.orderList', permission: Permission.Orders, section: 'nav.posSection' },
      { route: '/salesreturns', label: 'nav.salesReturns', permission: Permission.SalesReturns, section: 'nav.posSection' },
      { route: '/xread', label: 'nav.xRead', permission: Permission.XRead, section: 'nav.posSection' },
      { route: '/zread', label: 'nav.zRead', permission: Permission.ZRead, section: 'nav.posSection' },
      { route: '/loyalty/members', label: 'nav.loyaltyMembers', permission: Permission.Loyalty, section: 'nav.posSection' },
      { route: '/loyalty/setup', label: 'nav.loyaltySetup', permission: Permission.LoyaltySetup, section: 'nav.posSection' },
      { route: '/restaurant/setup', label: 'nav.restaurantSetup', permission: Permission.RestaurantSetup, section: 'nav.posSection' },
      { route: '/salesinvoices', label: 'nav.salesInvoices', permission: Permission.SalesInvoices, section: 'nav.invoiceSection' },
      { route: '/salesinvoicereturns', label: 'nav.salesInvoiceReturns', permission: Permission.SalesInvoices, section: 'nav.invoiceSection' },
      { route: '/customerreceipts', label: 'nav.customerReceipts', permission: Permission.CustomerReceipts, section: 'nav.invoiceSection' },
      { route: '/customer/list', label: 'nav.customers', permission: Permission.Customers, section: 'nav.invoiceSection' },
      { route: '/salesreps', label: 'nav.salesReps', permission: Permission.SalesInvoices, section: 'nav.invoiceSection' },
      { route: '/sales/settings', label: 'nav.salesSettings', permission: Permission.Settings, section: 'nav.settingsSection', module: 'sales' },
      { route: '/shop/settings', label: 'nav.shopSettings', permission: Permission.Settings, section: 'nav.settingsSection', module: 'shop' },
      { route: '/shopbanners', label: 'nav.shopBanners', permission: Permission.Settings, section: 'nav.settingsSection', module: 'shop' },
    ]
  },
  {
    // The daily work first; the set-up pages in the Settings sub-menu
    key: 'accounting', label: 'nav.accounting', nested: true, items: [
      { route: '/voucher', label: 'nav.journalVouchers', permission: Permission.Voucher },
      { route: '/receiptvoucher', label: 'nav.receiptVouchers', permission: Permission.ReceiptVouchers },
      { route: '/paymentvoucher', label: 'nav.paymentVouchers', permission: Permission.PaymentVouchers },
      { route: '/accountingpost', label: 'nav.accountingPost', permission: Permission.AccountingPost },
      { route: '/budgets', label: 'nav.budgets', permission: Permission.Budgets },
      { route: '/accounts', label: 'nav.accounts', permission: Permission.Accounts, section: 'nav.accountingSettings' },
      { route: '/accountlevels', label: 'nav.accountLevels', permission: Permission.Accounts, section: 'nav.accountingSettings' },
      { route: '/accounttypes', label: 'nav.accountTypes', permission: Permission.Accounts, section: 'nav.accountingSettings' },
      { route: '/costcenters', label: 'nav.costCenters', permission: Permission.CostCenters, section: 'nav.accountingSettings' },
      { route: '/vouchertypes', label: 'nav.voucherTypes', permission: Permission.Voucher, section: 'nav.accountingSettings' },
      { route: '/chequelayouts', label: 'nav.chequeLayouts', permission: Permission.PaymentVouchers, section: 'nav.accountingSettings' },
      { route: '/accounting/settings', label: 'nav.paymentSettings', permission: Permission.Settings, section: 'nav.accountingSettings', module: 'accounting' },
    ]
  },
  {
    // A long menu: its sections open as sub-menus beside it
    key: 'hr', label: 'nav.hr', nested: true, items: [
      { route: '/hr/employees', label: 'nav.hrEmployees', permission: Permission.HrEmployees },
      { route: '/hr/orgchart', label: 'nav.hrOrgChart', permission: [Permission.HrEmployees, Permission.HrSetup] },
      { route: '/hr/leaves', label: 'nav.hrLeaves', permission: Permission.HrLeaves, section: 'nav.hrLeavesSection' },
      { route: '/hr/sickleaves', label: 'nav.hrSickLeaves', permission: Permission.HrLeaves, section: 'nav.hrLeavesSection' },
      { route: '/hr/leavebalances', label: 'nav.hrLeaveBalances', permission: Permission.HrLeaves, section: 'nav.hrLeavesSection' },
      { route: '/hr/overtime', label: 'nav.hrOvertime', permission: Permission.HrPayroll, section: 'nav.hrPayrollSection' },
      { route: '/hr/adjustments', label: 'nav.hrAdjustments', permission: Permission.HrPayroll, section: 'nav.hrPayrollSection' },
      { route: '/hr/loans', label: 'nav.hrLoans', permission: Permission.HrPayroll, section: 'nav.hrPayrollSection' },
      { route: '/hr/salarychanges', label: 'nav.hrSalaryChanges', permission: Permission.HrPayroll, section: 'nav.hrPayrollSection' },
      { route: '/hr/payroll', label: 'nav.hrPayroll', permission: Permission.HrPayroll, section: 'nav.hrPayrollSection' },
      { route: '/hr/endofservice', label: 'nav.hrEndOfService', permission: Permission.HrPayroll, section: 'nav.hrPayrollSection' },
      { route: '/hr/settings', label: 'nav.hrSettings', permission: Permission.HrPayroll, section: 'nav.hrPayrollSection' },
      { route: '/hr/setup/jobs', label: 'nav.hrJobs', permission: Permission.HrSetup, section: 'nav.hrSetupSection' },
      { route: '/hr/setup/educationlevels', label: 'nav.hrEducationLevels', permission: Permission.HrSetup, section: 'nav.hrSetupSection' },
      { route: '/hr/setup/documenttypes', label: 'nav.hrDocumentTypes', permission: Permission.HrSetup, section: 'nav.hrSetupSection' },
      { route: '/hr/setup/banks', label: 'nav.hrBanks', permission: Permission.HrSetup, section: 'nav.hrSetupSection' },
      { route: '/hr/setup/leavetypes', label: 'nav.hrLeaveTypes', permission: Permission.HrSetup, section: 'nav.hrSetupSection' },
      { route: '/hr/setup/payitems', label: 'nav.hrPayItems', permission: Permission.HrSetup, section: 'nav.hrSetupSection' },
      { route: '/hr/setup/adjustmentreasons', label: 'nav.hrAdjustmentReasons', permission: Permission.HrSetup, section: 'nav.hrSetupSection' },
      { route: '/hr/setup/salarycycles', label: 'nav.hrSalaryCycles', permission: Permission.HrSetup, section: 'nav.hrSetupSection' },
    ]
  },
  {
    key: 'attendance', label: 'nav.attendance', items: [
      { route: '/attendance/clock', label: 'nav.attendanceClock', permission: Permission.AttendanceClock },
      { route: '/attendance/daily', label: 'nav.attendanceDaily', permission: Permission.HrAttendance },
      { route: '/attendance/process', label: 'nav.attendanceProcess', permission: Permission.HrAttendance },
      { route: '/attendance/punches', label: 'nav.attendancePunches', permission: Permission.AttendancePunches, section: 'nav.attendancePunchesSection' },
      { route: '/attendance/import', label: 'nav.attendanceImport', permission: Permission.AttendancePunches, section: 'nav.attendancePunchesSection' },
      { route: '/attendance/shifts', label: 'nav.attendanceShifts', permission: Permission.AttendanceSetup, section: 'nav.attendanceSetupSection' },
      { route: '/attendance/schedules', label: 'nav.attendanceSchedules', permission: Permission.AttendanceSetup, section: 'nav.attendanceSetupSection' },
      { route: '/attendance/holidays', label: 'nav.attendanceHolidays', permission: Permission.AttendanceSetup, section: 'nav.attendanceSetupSection' },
    ]
  },
  {
    key: 'assets', label: 'nav.assets', items: [
      { route: '/assets', label: 'nav.assetRegister', permission: Permission.Assets },
      { route: '/asset/new', label: 'nav.assetNew', permission: Permission.Assets },
      { route: '/assetdepreciation', label: 'nav.assetDepreciation', permission: Permission.AssetDepreciation },
      { route: '/assetsetup', label: 'nav.assetSetup', permission: Permission.AssetSetup },
    ]
  },
  {
    key: 'reports', label: 'nav.reports', items: [
      { route: '/reports/inventory', label: 'reports.groups.inventory', permission: Permission.InventoryReports },
      { route: '/reports/sales', label: 'reports.groups.sales', permission: Permission.SalesReports },
      { route: '/reports/accounting', label: 'reports.groups.accounting', permission: Permission.AccountingReports },
      { route: '/reports/management', label: 'reports.groups.management', permission: Permission.ManagementReports },
      { route: '/reports/hr', label: 'reports.groups.hr', permission: Permission.HrReports },
      { route: '/reports/attendance', label: 'reports.groups.attendance', permission: Permission.AttendanceReports },
      { route: '/reports/assets', label: 'reports.groups.assets', permission: Permission.AssetReports },
    ]
  },
  {
    key: 'administration', label: 'nav.administration', items: [
      { route: '/company', label: 'nav.companyInfo', permission: Permission.Company },
      { route: '/locations', label: 'nav.locations', permission: Permission.Locations },
      { route: '/posterminals', label: 'nav.posTerminals', permission: Permission.PosTerminals },
      { route: '/settings', label: 'nav.settings', permission: Permission.Settings },
      { route: '/financialperiods', label: 'nav.financialPeriods', permission: Permission.FinancialPeriods },
      { route: '/countries', label: 'nav.countries', permission: Permission.Settings },
      { route: '/currencies', label: 'nav.currencies', permission: Permission.Settings },
      { route: '/users', label: 'nav.users', permission: Permission.Users },
      { route: '/roles', label: 'nav.roles', permission: Permission.Users },
      { route: '/license', label: 'nav.license', permission: Permission.Settings },
    ]
  },
];

// The icon of each menu (Font Awesome solid), on the bar, in the phone panel and in the page search
export const MENU_ICONS: Record<string, string> = {
  products: 'fa-box', purchasing: 'fa-cart-shopping', inventory: 'fa-warehouse', sales: 'fa-cash-register',
  appointments: 'fa-calendar-check', accounting: 'fa-scale-balanced', hr: 'fa-user-tie', attendance: 'fa-clock',
  assets: 'fa-building', reports: 'fa-chart-line', administration: 'fa-gear',
};

// A page the search box can open: every page of the menus the user may open
interface PageHit { route: string; label: string; menuLabel: string; icon: string; }

// A row of an open menu: a page, or the heading of a section
interface MenuRow { route?: string; label: string; heading: boolean; }

// A row of a nested menu: a page, or a section whose pages open beside it (a section with one page is that page)
interface MenuEntry { label: string; route?: string; children?: { route: string; label: string }[]; }

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, RouterLinkActive, NgTemplateOutlet, TranslocoDirective, ChangePassword, StockAlertsBell],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class Navbar implements OnInit {
  public userStateService = inject(UserStateService);
  private readonly license = inject(LicenseService);
  private elRef = inject(ElementRef);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  readonly language = inject(LanguageService);


  activeMenu = signal<MenuState>(null);
  // User menu > Change password (a dialog over the page)
  showChangePassword = signal(false);
  isLoggedIn = computed(() => this.userStateService.isLoggedIn());

  readonly company = inject(CompanyStateService);
  // Logo URL that failed to load (e.g. file removed); the company name is shown instead
  readonly failedLogo = signal<string | null>(null);

  // The signed-in user's picture (Users screen); the default icon when there is none or it does not load
  readonly failedPicture = signal<string | null>(null);
  readonly userPicture = computed(() => {
    const url = apiFileUrl(this.userStateService.currentUser()?.userImageUrl);
    return url && url !== this.failedPicture() ? url : null;
  });

  // The menus with the pages the user's roles allow (a menu with none is not shown; the route guard and
  // the API check the permission too); a section heading comes before its first page
  // A page's permission, or any one of a list of them
  private canOpen(permission: string | string[]): boolean {
    return Array.isArray(permission) ? this.userStateService.hasAnyPermission(permission) : this.userStateService.hasPermission(permission);
  }

  readonly menus = computed(() => MENUS.map(menu => {
    const rows: MenuRow[] = [];
    let section: string | undefined;
    for (const item of menu.items.filter(i => this.canOpen(i.permission) && this.license.hasModule(i.module))) {
      if (item.section && item.section !== section) rows.push({ label: item.section, heading: true });
      section = item.section;
      rows.push({ route: item.route, label: item.label, heading: false });
    }
    // Nested menu: the pages without a section, then one entry per section
    const entries: MenuEntry[] = [];
    if (menu.nested) {
      for (const item of menu.items.filter(i => this.canOpen(i.permission) && this.license.hasModule(i.module))) {
        if (!item.section) {
          entries.push({ label: item.label, route: item.route });
          continue;
        }
        let entry = entries.find(e => e.children && e.label === item.section);
        if (!entry) {
          entry = { label: item.section, children: [] };
          entries.push(entry);
        }
        entry.children!.push({ route: item.route, label: item.label });
      }
    }
    const flat = entries.map(e => e.children?.length === 1 ? { label: e.children[0].label, route: e.children[0].route } : e);
    return { key: menu.key, label: menu.label, icon: MENU_ICONS[menu.key] ?? 'fa-folder', rows, nested: !!menu.nested, entries: flat };
  }).filter(menu => menu.rows.length > 0));

  // The section of a nested menu whose pages are open beside it
  openSubmenu = signal<string | null>(null);

  readonly mainMenus = computed(() => this.menus().filter(m => m.key !== 'administration'));
  readonly adminMenu = computed(() => this.menus().find(m => m.key === 'administration') ?? null);

  // The page shown now (without ?query or #hash), and the menu it belongs to: that menu is marked on the bar.
  // The longest matching page wins (/asset/new before /assets), so a page's own sub-pages count too.
  private readonly url = toSignal(this.router.events.pipe(
    filter(e => e instanceof NavigationEnd), map(() => this.router.url)), { initialValue: this.router.url });
  readonly currentMenu = computed<MenuKey | null>(() => {
    const path = this.url().split(/[?#]/)[0];
    let best: { key: MenuKey; length: number } | null = null;
    for (const menu of this.menus()) {
      for (const row of menu.rows) {
        if (!row.route || !(path === row.route || path.startsWith(row.route + '/'))) continue;
        if (!best || row.route.length > best.length) best = { key: menu.key, length: row.route.length };
      }
    }
    return best?.key ?? null;
  });

  // ---- Page search (Ctrl+K or /): finds a page of the menus by its name or its menu's name, in the current language
  readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('searchBox');
  readonly query = signal('');
  readonly searchOpen = signal(false);
  readonly highlighted = signal(0);
  private readonly pages = computed<PageHit[]>(() => {
    this.language.current(); // the names change with the language
    const pages: PageHit[] = [];
    for (const menu of this.menus()) {
      const menuLabel = this.transloco.translate(menu.label);
      for (const row of menu.rows) {
        if (row.route && !pages.some(p => p.route === row.route)) {
          pages.push({ route: row.route, label: this.transloco.translate(row.label), menuLabel, icon: menu.icon });
        }
      }
    }
    return pages;
  });
  readonly hits = computed<PageHit[]>(() => {
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return this.pages()
      .map(p => ({ p, name: p.label.toLowerCase(), all: (p.label + ' ' + p.menuLabel).toLowerCase() }))
      .filter(x => words.every(w => x.all.includes(w)))
      // pages whose own name starts with the text first, then those whose name has it, then the rest (by menu)
      .map(x => ({ p: x.p, score: x.name.startsWith(words[0]) ? 0 : x.name.includes(words[0]) ? 1 : 2 }))
      .sort((a, b) => a.score - b.score)
      .slice(0, 8)
      .map(x => x.p);
  });

  onSearchInput(value: string): void {
    this.query.set(value);
    this.highlighted.set(0);
    this.searchOpen.set(true);
    this.activeMenu.set(null);
  }

  onSearchKey(event: KeyboardEvent): void {
    const hits = this.hits();
    if (event.key === 'ArrowDown' && hits.length) {
      event.preventDefault();
      this.highlighted.update(i => (i + 1) % hits.length);
    } else if (event.key === 'ArrowUp' && hits.length) {
      event.preventDefault();
      this.highlighted.update(i => (i - 1 + hits.length) % hits.length);
    } else if (event.key === 'Enter' && hits.length) {
      event.preventDefault();
      this.openPage(hits[Math.min(this.highlighted(), hits.length - 1)]);
    } else if (event.key === 'Escape') {
      this.clearSearch();
      (event.target as HTMLElement).blur();
    }
  }

  openPage(hit: PageHit): void {
    this.router.navigateByUrl(hit.route);
    this.clearSearch();
    this.closeMobile();
    (document.activeElement as HTMLElement | null)?.blur();
  }

  clearSearch(): void {
    this.query.set('');
    this.searchOpen.set(false);
    this.highlighted.set(0);
  }

  // Ctrl+K (Cmd+K on a Mac), or / outside a text box, puts the cursor in the page search (on a phone the
  // search is in the menu panel, which opens first)
  @HostListener('document:keydown', ['$event'])
  onShortcut(event: KeyboardEvent): void {
    if (!this.userStateService.isLoggedIn() || !this.mainMenus().length) return;
    const target = event.target as HTMLElement | null;
    const typing = !!target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable);
    if (!(((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') || (event.key === '/' && !typing))) return;
    event.preventDefault();
    let box = this.searchBox()?.nativeElement;
    if (box && !box.offsetParent) box = undefined; // hidden on a phone
    if (!box) {
      this.activeMenu.set(null);
      this.mobileOpen.set(true);
      setTimeout(() => (this.elRef.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#nav-search-mobile')?.focus());
      return;
    }
    box.focus();
    box.select();
  }

  // The user's name beside the picture
  readonly userName = computed(() => {
    const u = this.userStateService.currentUser();
    return u?.fullName || u?.username || '';
  });

  ngOnInit(): void {
    this.company.ensureLoaded();
  }

  toggleMenu(menu: MenuState) {
    this.openSubmenu.set(null);
    this.searchOpen.set(false);
    this.mobileOpen.set(false);
    this.activeMenu.update(current => current === menu ? null : menu);
  }

  // Narrow screens (below md, 768px): the menus are not in the bar; the menu button opens them in a panel under it,
  // one section per menu (a tap opens it), and the language switch too
  readonly mobileOpen = signal(false);
  readonly mobileMenu = signal<string | null>(null);

  toggleMobile(): void {
    this.activeMenu.set(null);
    this.searchOpen.set(false);
    // the panel opens on the menu of the page shown now
    if (!this.mobileOpen()) this.mobileMenu.set(this.currentMenu());
    this.mobileOpen.update(open => !open);
  }

  closeMobile(): void {
    this.mobileOpen.set(false);
    this.mobileMenu.set(null);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (!this.elRef.nativeElement.contains(event.target)) {
      this.activeMenu.set(null); // Close whatever is open
      this.mobileOpen.set(false);
      this.searchOpen.set(false);
    }
  }

  changeLanguage(lang: AppLanguage): void {
    this.language.setLanguage(lang);
  }

  signOut(): void {
    this.userStateService.clearUser();
  }



}
