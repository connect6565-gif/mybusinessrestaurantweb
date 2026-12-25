import { MENUS } from '../../layout/navbar/navbar';
import { Permission } from '../../core/security/permissions';

// The pages a user can put on the home page (every page of the navbar menus, and a few that are reached from a
// page rather than a menu), with an icon each. Home page > Customize; saved per user (api/homeshortcuts).
export interface ShortcutPage {
  route: string;
  label: string;          // i18n key
  icon: string;           // Font Awesome solid icon
  permission: string | string[];   // a list: any one of them
  module?: string;        // also needs this module (MenuItem.module)
  group: string;          // i18n key of its menu
}

// Icons of the pages; a page without one takes its menu's icon
const ICONS: Record<string, string> = {
  '/pos': 'fa-cash-register', '/pos-grid': 'fa-table-cells', '/restaurant-pos': 'fa-utensils', '/kitchen': 'fa-fire-burner',
  '/restaurant/setup': 'fa-chair', '/orders': 'fa-receipt', '/salesinvoices': 'fa-file-invoice-dollar',
  '/customerreceipts': 'fa-hand-holding-dollar', '/salesreturns': 'fa-rotate-left', '/xread': 'fa-file-lines', '/zread': 'fa-lock',
  '/customer/list': 'fa-users', '/loyalty/members': 'fa-id-card', '/loyalty/setup': 'fa-award',
  '/purchaseorders': 'fa-file-signature', '/receiving': 'fa-truck-ramp-box', '/return': 'fa-truck-arrow-right',
  '/supplierlist': 'fa-truck-field', '/suppliertypes': 'fa-list', '/importorders': 'fa-ship', '/importreceiving': 'fa-anchor',
  '/landedcosts': 'fa-coins', '/overheadtypes': 'fa-list-check',
  '/transfer': 'fa-right-left', '/stockadjustment': 'fa-scale-balanced', '/stocktaking': 'fa-clipboard-check',
  '/stocktaking-devices': 'fa-mobile-screen', '/production': 'fa-industry', '/recipes': 'fa-book-open', '/stock': 'fa-boxes-stacked',
  '/stockalerts': 'fa-bell', '/productledger': 'fa-book', '/seriallookup': 'fa-barcode',
  '/category': 'fa-sitemap', '/brandlist': 'fa-copyright', '/products': 'fa-box', '/productlookups': 'fa-list-ul', '/specialprices': 'fa-tags',
  '/voucher': 'fa-book', '/receiptvoucher': 'fa-file-import', '/paymentvoucher': 'fa-file-export', '/accountingpost': 'fa-paper-plane', '/budgets': 'fa-scale-balanced',
  '/accounts': 'fa-folder-tree', '/accounttypes': 'fa-tags', '/costcenters': 'fa-diagram-project', '/financialperiods': 'fa-calendar-days',
  '/hr/employees': 'fa-id-badge', '/hr/orgchart': 'fa-sitemap', '/hr/leaves': 'fa-plane-departure', '/hr/payroll': 'fa-money-check-dollar', '/hr/overtime': 'fa-business-time', '/hr/adjustments': 'fa-scale-balanced', '/hr/loans': 'fa-hand-holding-dollar', '/hr/salarychanges': 'fa-arrow-trend-up',
  '/attendance/clock': 'fa-fingerprint', '/attendance/daily': 'fa-calendar-check',
  '/assets': 'fa-building', '/assetdepreciation': 'fa-arrow-trend-down',
  '/reports/inventory': 'fa-chart-column', '/reports/sales': 'fa-chart-line', '/reports/accounting': 'fa-chart-pie',
  '/reports/management': 'fa-chart-area', '/reports/hr': 'fa-chart-bar', '/reports/attendance': 'fa-chart-gantt', '/reports/assets': 'fa-chart-simple',
  '/company': 'fa-building-user', '/locations': 'fa-location-dot', '/posterminals': 'fa-display', '/settings': 'fa-gear', '/users': 'fa-user-shield',
  '/products/settings': 'fa-scale-balanced', '/purchasing/settings': 'fa-truck-ramp-box', '/inventory/settings': 'fa-bell', '/sales/settings': 'fa-credit-card', '/shop/settings': 'fa-globe', '/accounting/settings': 'fa-money-check',
};
const MENU_ICONS: Record<string, string> = {
  products: 'fa-box', purchasing: 'fa-cart-shopping', inventory: 'fa-warehouse', sales: 'fa-cash-register', accounting: 'fa-book',
  hr: 'fa-id-badge', attendance: 'fa-clock', assets: 'fa-building', reports: 'fa-chart-line', administration: 'fa-gear',
};

// Pages that are not in a menu
const EXTRA: ShortcutPage[] = [
  { route: '/specialprices', label: 'nav.specialPrices', icon: 'fa-tags', permission: Permission.SpecialPrices, group: 'nav.sales' },
];

export const SHORTCUT_PAGES: ShortcutPage[] = (() => {
  const list: ShortcutPage[] = [];
  for (const menu of MENUS) {
    for (const item of menu.items) {
      if (list.some(p => p.route === item.route)) continue;
      list.push({ route: item.route, label: item.label, permission: item.permission, module: item.module, group: menu.label,
                  icon: ICONS[item.route] ?? MENU_ICONS[menu.key] ?? 'fa-circle' });
    }
  }
  for (const extra of EXTRA) if (!list.some(p => p.route === extra.route)) list.push(extra);
  return list;
})();

// The shortcuts of a user who never chose them
export const DEFAULT_SHORTCUTS: string[] = [
  '/pos', '/restaurant-pos', '/kitchen', '/orders', '/salesinvoices', '/customerreceipts', '/salesreturns', '/xread', '/zread', '/purchaseorders', '/receiving',
  '/transfer', '/stock', '/products', '/specialprices', '/customer/list', '/voucher', '/reports/sales',
];
