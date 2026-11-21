import { unitBarcodeOfExtra } from './extra-barcodes';
import { ProductDto } from '../dto/product-dto';

// Document lines imported from Excel (receiving, purchase order, supplier return, transfer, stock adjustment): the rows
// of the file (api .../import/read)
// matched to the page's products, by unit barcode, else product code (its base unit). One barcode on several rows
// is added up into one line.

export interface ImportRow {
  rowNo: number;                 // the row in the file (several rows of one barcode: the first)
  code: string;                  // barcode, or product code
  product: ProductDto | null;
  quantity: number;
  freeQuantity: number;
  unitCost: number | null;       // empty or 0: the product's purchase price (the location's, else the unit's)
  discountPercent: number;
  rows: number;                  // rows of the file added up into it
  problem: string | null;
}

export interface ImportOptions {
  withFree: boolean;                                   // a Free quantity column (receiving)
  withCost?: boolean;                                  // a Unit cost column (default yes; a transfer: no, the product's cost)
  quantityRequired: boolean;                           // the quantity must be above 0 (a purchase order)
  refuse?: (product: ProductDto) => string | null;     // the page's own rule (receiving: the product types)
  why: (key: string, params?: object) => string;       // the message of a problem (key under its import texts)
}

// The columns, by their header (English / Arabic); a file without a header row: in the template's order
const COLUMNS: Record<'code' | 'quantity' | 'free' | 'cost' | 'discount', string[]> = {
  code: ['barcode', 'unit barcode', 'product code', 'code', 'sku', 'الباركود', 'باركود', 'كود المنتج', 'رمز المنتج', 'الكود'],
  quantity: ['quantity', 'qty', 'الكمية', 'كمية'],
  free: ['free quantity', 'free', 'free qty', 'الكمية المجانية', 'مجاني', 'المجاني'],
  cost: ['unit cost', 'cost', 'purchase price', 'تكلفة الوحدة', 'التكلفة', 'سعر الشراء',
    'unit price', 'price', 'sell price', 'سعر الوحدة', 'السعر', 'سعر البيع'],   // a sales invoice: its unit price
  discount: ['discount %', 'discount', 'discount percent', 'نسبة الخصم %', 'نسبة الخصم', 'الخصم', 'الخصم %'],
};

export function matchImportRows(sheet: string[][], products: ProductDto[], opt: ImportOptions): ImportRow[] {
  const norm = (s: string) => (s ?? '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
  const header = (sheet[0] ?? []).map(norm);
  const find = (names: string[]) => header.findIndex(h => names.includes(h));
  const hasHeader = find(COLUMNS.code) >= 0 || find(COLUMNS.quantity) >= 0;
  const withCost = opt.withCost !== false;
  // No header row: the template's order (code, quantity, [free,] [cost,] discount)
  let next = 2;
  const position = { code: 0, quantity: 1, free: opt.withFree ? next++ : -1, cost: withCost ? next++ : -1, discount: next };
  const col = hasHeader
    ? { code: find(COLUMNS.code), quantity: find(COLUMNS.quantity), free: opt.withFree ? find(COLUMNS.free) : -1,
        cost: withCost ? find(COLUMNS.cost) : -1, discount: find(COLUMNS.discount) }
    : position;
  const num = (text: string | undefined): number | null => {
    const v = (text ?? '').toString().trim().replace(',', '.').replace('%', '');
    if (v === '') return null;
    const n = Number(v);
    return isFinite(n) ? n : NaN;
  };

  const byKey = new Map<string, ImportRow>();
  const list: ImportRow[] = [];
  sheet.slice(hasHeader ? 1 : 0).forEach((cells, i) => {
    const rowNo = i + (hasHeader ? 2 : 1);
    const code = (col.code >= 0 ? cells[col.code] ?? '' : '').toString().trim();
    const qty = num(col.quantity >= 0 ? cells[col.quantity] : undefined);
    const free = num(col.free >= 0 ? cells[col.free] : undefined);
    const cost = num(col.cost >= 0 ? cells[col.cost] : undefined);
    const disc = num(col.discount >= 0 ? cells[col.discount] : undefined);
    if (!code && qty === null) return;   // an empty row

    const product = code ? (products.find(p => (p.unitBarcode ?? '').trim() === code)
      ?? products.find(p => (p.productCode ?? '').trim() === code && (p.unitFactor ?? 1) === 1)
      ?? products.find(p => (p.productCode ?? '').trim() === code) ?? null) : null;
    let problem: string | null;
    if (!code) problem = opt.why('noCode');
    else if (!product) problem = opt.why('notFound', { code });
    else if (Number.isNaN(qty) || (qty ?? 0) < 0 || Number.isNaN(free) || (free ?? 0) < 0) problem = opt.why('badQuantity');
    else if (opt.quantityRequired ? (qty ?? 0) <= 0 : (qty ?? 0) + (free ?? 0) <= 0) problem = opt.why('noQuantity');
    else if (Number.isNaN(cost) || (cost !== null && cost < 0)) problem = opt.why('badCost');
    else if (Number.isNaN(disc) || (disc ?? 0) < 0 || (disc ?? 0) > 100) problem = opt.why('badDiscount');
    else problem = opt.refuse?.(product) ?? null;

    const key = product && !problem ? `${product.productId}|${product.unitBarcode}` : '';
    const same = key ? byKey.get(key) : undefined;
    if (same) {
      same.quantity += qty ?? 0;
      same.freeQuantity += free ?? 0;
      same.rows++;
      return;
    }
    const row: ImportRow = {
      rowNo, code, product, quantity: qty && qty > 0 ? qty : 0, freeQuantity: free && free > 0 ? free : 0,
      unitCost: cost !== null && !Number.isNaN(cost) && cost > 0 ? cost : null, discountPercent: disc && disc > 0 ? disc : 0, rows: 1, problem
    };
    if (key) byKey.set(key, row);
    list.push(row);
  });
  return list;
}

// ---- Stock adjustment lines: Barcode, Actual quantity, System quantity (empty: the location's stock), Note ----
export interface AdjustImportRow {
  rowNo: number;
  code: string;
  product: ProductDto | null;
  actual: number;                // counted (rows of one barcode added up: counted in several places)
  system: number | null;         // empty: what the location has (filled when the lines are added)
  note: string;
  rows: number;
  problem: string | null;
}

const ADJUST_COLUMNS: Record<'code' | 'actual' | 'system' | 'note', string[]> = {
  code: COLUMNS.code,
  actual: ['actual quantity', 'actual', 'actual qty', 'counted', 'counted quantity', 'quantity', 'qty',
    'الكمية الفعلية', 'الفعلية', 'الكمية المعدودة', 'المعدود', 'الكمية'],
  system: ['system quantity', 'system', 'system qty', 'on hand', 'book quantity', 'كمية النظام', 'الكمية في النظام', 'الرصيد', 'النظام'],
  note: ['note', 'notes', 'reason', 'remark', 'ملاحظة', 'ملاحظات', 'السبب'],
};

export function matchAdjustmentRows(sheet: string[][], products: ProductDto[], why: ImportOptions['why']): AdjustImportRow[] {
  const norm = (s: string) => (s ?? '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
  const header = (sheet[0] ?? []).map(norm);
  const find = (names: string[]) => header.findIndex(h => names.includes(h));
  const hasHeader = find(ADJUST_COLUMNS.code) >= 0 || find(ADJUST_COLUMNS.actual) >= 0;
  // No header row: the template's order (code, actual, system, note)
  const col = hasHeader
    ? { code: find(ADJUST_COLUMNS.code), actual: find(ADJUST_COLUMNS.actual), system: find(ADJUST_COLUMNS.system), note: find(ADJUST_COLUMNS.note) }
    : { code: 0, actual: 1, system: 2, note: 3 };
  const num = (text: string | undefined): number | null => {
    const v = (text ?? '').toString().trim().replace(',', '.');
    if (v === '') return null;
    const n = Number(v);
    return isFinite(n) ? n : NaN;
  };
  const byKey = new Map<string, AdjustImportRow>();
  const list: AdjustImportRow[] = [];
  sheet.slice(hasHeader ? 1 : 0).forEach((cells, i) => {
    const rowNo = i + (hasHeader ? 2 : 1);
    const code = (col.code >= 0 ? cells[col.code] ?? '' : '').toString().trim();
    const actual = num(col.actual >= 0 ? cells[col.actual] : undefined);
    const system = num(col.system >= 0 ? cells[col.system] : undefined);
    const note = (col.note >= 0 ? cells[col.note] ?? '' : '').toString().trim().slice(0, 300);
    if (!code && actual === null) return;
    const product = findProduct(products, code);
    let problem: string | null = null;
    if (!code) problem = why('noCode');
    else if (!product) problem = why('notFound', { code });
    else if (actual === null) problem = why('noActual');
    else if (Number.isNaN(actual) || actual < 0 || Number.isNaN(system) || (system ?? 0) < 0) problem = why('badQuantity');

    const key = product && !problem ? `${product.productId}|${product.unitBarcode}` : '';
    const same = key ? byKey.get(key) : undefined;
    if (same) {
      same.actual += actual ?? 0;
      if (same.system === null && system !== null) same.system = system;
      if (note && !same.note) same.note = note;
      same.rows++;
      return;
    }
    const row: AdjustImportRow = { rowNo, code, product, actual: actual && actual > 0 ? actual : 0,
      system: system !== null && !Number.isNaN(system) ? system : null, note, rows: 1, problem };
    if (key) byKey.set(key, row);
    list.push(row);
  });
  return list;
}

// By unit barcode, else an extra barcode (the product in that unit), else product code (its base unit)
function findProduct(products: ProductDto[], code: string): ProductDto | null {
  if (!code) return null;
  const byExtra = (): ProductDto | null => {
    for (const p of products) {
      const unit = unitBarcodeOfExtra(p.extraBarcodes, code);
      if (unit) return { ...p, unitBarcode: unit };
    }
    return null;
  };
  return products.find(p => (p.unitBarcode ?? '').trim() === code)
    ?? byExtra()
    ?? products.find(p => (p.productCode ?? '').trim() === code && (p.unitFactor ?? 1) === 1)
    ?? products.find(p => (p.productCode ?? '').trim() === code) ?? null;
}

// The template from the API saved as a file
export function saveBlob(blob: Blob, fileName: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
