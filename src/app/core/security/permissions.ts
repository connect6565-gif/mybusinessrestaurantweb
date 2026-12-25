// Page permission keys. They must match the API (MyBusiness.Application/Security/AppPermissions.cs):
// a role is given a set of these, and a user may open a page when one of their roles has its key.
// The Admin role has them all.
export const Permission = {
  // Management
  Company: 'company',
  Settings: 'settings',
  Users: 'users',            // users and roles
  Categories: 'categories',
  Products: 'products',
  Brands: 'brands',
  Customers: 'customers',
  Suppliers: 'suppliers',
  Locations: 'locations',
  PosTerminals: 'posterminals',       // POS terminals; registering a PC / device as one
  LocationPrices: 'locationprices',   // sell and purchase prices per location
  SpecialPrices: 'specialprices',     // promotion prices for the POS / online shop
  Offers: 'offers',                   // POS offers: buy X get Y, mix & match, multi-buy
  Loyalty: 'loyalty',                 // loyalty members: enrol, card, tier, points by hand
  LoyaltySetup: 'loyaltysetup',       // loyalty settings and the membership tiers
  // Inventory
  PurchaseOrder: 'purchaseorder',
  Receiving: 'receiving',
  Return: 'return',
  LandedCosts: 'landedcosts',         // landed costs (freight, customs ... of receivings) and cost overhead types
  ImportOrder: 'importorder',         // Purchasing > Imports: import orders (same documents as the purchase orders, IsImport)
  ImportReceiving: 'importreceiving', // Purchasing > Imports: import receivings
  Transfer: 'transfer',
  StockAdjustment: 'stockadjustment',
  Production: 'production',
  Stocktaking: 'stocktaking',         // stock count sessions, committees, PDA devices           // recipes and production / repacking batches
  Stock: 'stock',
  ProductLedger: 'productledger',
  StockAlerts: 'stockalerts',        // low / out / negative / over stock, lots expiring (and the navbar bell)
  Budgets: 'budgets',
  AccountingPost: 'accountingpost',   // post inventory / POS transactions to accounting
  BarcodeLabels: 'barcodelabels',     // print barcode labels of products
  // Sales
  Pos: 'pos',
  Orders: 'orders',
  XRead: 'xread',            // till X read (interim, changes nothing)
  ZRead: 'zread',            // till Z read (closes the period)
  SalesReturns: 'salesreturns',   // customer returns of POS sales
  SalesInvoices: 'salesinvoices',         // credit sales invoices to wholesale customers
  CustomerReceipts: 'customerreceipts',   // money received from customers, allocated to invoices
  // Restaurant (the restaurant POS itself sells with Pos)
  Kitchen: 'kitchen',                     // the kitchen screen: tickets to prepare, ready, served
  RestaurantSetup: 'restaurantsetup',     // tables, modifiers, menu settings, service charge
  // Accounting
  Accounts: 'accounts',
  Voucher: 'voucher',                     // journal vouchers and voucher types
  ReceiptVouchers: 'receiptvouchers',     // receipt vouchers
  PaymentVouchers: 'paymentvouchers',     // payment vouchers
  CostCenters: 'costcenters',
  FinancialPeriods: 'financialperiods',   // open / close the dates users may work in
  // Human Resources
  HrEmployees: 'hremployees',    // employee files (personal data, salary)
  HrLeaves: 'hrleaves',          // leave requests, approval, balances
  HrPayroll: 'hrpayroll',        // payroll runs, end of service, HR settings (posts to accounting)
  HrSetup: 'hrsetup',            // departments, jobs, leave types, allowances / deductions, salary cycles ...
  // Time attendance
  HrAttendance: 'hrattendance',            // daily attendance and processing the punches (key kept from HR)
  AttendancePunches: 'attendancepunches',  // punches typed by HR, device log import
  AttendanceSetup: 'attendancesetup',      // shifts, schedules, device numbers, holidays
  AttendanceClock: 'attendanceclock',      // clock in / out for oneself
  // Fixed assets
  Assets: 'assets',                        // the register: assets, transfers, disposals (posts to accounting)
  AssetDepreciation: 'assetdepreciation',  // monthly depreciation runs (posts to accounting)
  AssetSetup: 'assetsetup',                // asset categories and settings
  // Reports (one permission per group of reports)
  InventoryReports: 'inventoryreports',
  SalesReports: 'salesreports',
  AccountingReports: 'accountingreports',
  ManagementReports: 'managementreports',
  HrReports: 'hrreports',               // human resources reports
  AssetReports: 'assetreports',         // fixed assets reports
  AttendanceReports: 'attendancereports', // time attendance reports
} as const;

export type PermissionKey = typeof Permission[keyof typeof Permission];
