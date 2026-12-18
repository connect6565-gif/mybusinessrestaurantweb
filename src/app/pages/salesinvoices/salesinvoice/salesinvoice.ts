import { ImportRow, matchImportRows, saveBlob } from '../../../shared/utils/line-import';
import { forkJoin } from 'rxjs';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { PosCustomerAccountView } from '../../pos/pos-customer-account';
import { WhatsAppService } from '../../../core/services/whatsapp/whatsapp-service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { CustomerCredit, InvoicePrice, PaymentType, ReceiptMethod, SalesInvoice, SalesInvoiceService, SalesRep } from '../../../core/services/sales/salesinvoiceservice';
import { Customerservice } from '../../../core/services/customer/customerservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { Productservice } from '../../../core/services/product/productservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { openPdf } from '../../../shared/utils/open-pdf';
import { entryLocations } from '../../../shared/utils/entry-locations';
import { ILocation } from '../../../shared/interfaces/location';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { Decimals } from '../../../shared/directives/decimals';
import { DecimalsService } from '../../../core/services/settings/decimals-service';
import { PriceInputPipe } from '../../../shared/pipes/price-input.pipe';
import { Settingsservice, TaxSettings } from '../../../core/services/settings/settingsservice';
import { lineTaxes } from '../../../shared/utils/tax';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ProductDto } from '../../../shared/dto/product-dto';
import { LotService } from '../../../core/services/Inventory/lotservice';
import { SerialPicker } from '../../../shared/components/serial-picker/serial-picker';

// One line being edited: the product is typed or scanned in the row ("barcode - name"), as on the other documents;
// its units (with the customer's level price and the stock) come from the API. itemId null = an empty row.
interface EditLine {
  key: number;
  itemId: number | null;
  productName: string | null;
  units: InvoicePrice[];
  unitId: number;
  quantity: number;
  unitPrice: number;
  discountPercent: number | null;
  discountAmount: number | null;
  serials?: string[];          // a product tracked by serial: the units this line takes out
}

let nextKey = 1;

// Sales > Sales invoices > an invoice:
//   /salesinvoice/new   a new invoice       /salesinvoice/:id   that invoice
// The toolbar: back to the list, save, post, unpost, cancel, print, new. Credit sales to wholesale customers:
// prices come from the customer's price level (else the unit's sell price) and can be changed per line.
// Saved -> Posted takes the stock out at its average cost. A credit invoice: the customer then owes the total
// until receipts pay it; the database blocks the sale when the customer may not buy on credit, has an overdue
// invoice or would go over the credit limit (on saving and on posting); the credit panel shows where the customer
// stands. A cash invoice skips the credit check: posting it makes a receipt for the total (its payment method),
// unposting cancels that receipt.
@Component({
  selector: 'app-salesinvoice',
  imports: [PriceInputPipe, Decimals, PricePipe, SearchOptionsPipe, DateInput, CommonModule, FormsModule, RouterLink, TranslocoDirective, SearchSelect, SerialPicker, PosCustomerAccountView],
  templateUrl: './salesinvoice.html',
})
export class SalesInvoicePage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  protected readonly whatsApp = inject(WhatsAppService);   // Send on WhatsApp (shared/components/whatsapp-host)
  private readonly service = inject(SalesInvoiceService);
  private readonly customerService = inject(Customerservice);
  private readonly locationService = inject(LocationService);
  private readonly productService = inject(Productservice);
  private readonly transloco = inject(TranslocoService);
  private readonly decimals = inject(DecimalsService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly settingsService = inject(Settingsservice);
  private readonly lotService = inject(LotService);

  // Taxes (Settings > Taxes): a saved invoice is worked out with the current settings; a posted one shows what it kept
  readonly taxSettings = signal<TaxSettings>({ enabled: false, pricesInclude: true, defaultClassId: null, taxNumber: null });

  // ---- Lookups ----
  customerOptions = signal<SearchOption[]>([]);
  locations = signal<ILocation[]>([]);
  paymentMethods = signal<ReceiptMethod[]>([]);
  salesReps = signal<SalesRep[]>([]);
  // The reps to choose from: the active ones, and the invoice's own even when it is inactive now
  readonly salesRepOptions = computed<SearchOption[]>(() => this.salesReps()
    .filter(r => r.isActive || r.salesRepId === this.salesRepId())
    .map(r => ({ id: r.salesRepId, label: r.name || r.nameEn || r.nameAr || '', searchText: [r.repCode, r.nameEn, r.nameAr, r.phone].filter(x => !!x).join(' '),
                 hint: r.repCode || undefined })));

  // Every active product, for the suggestions of the rows ("barcode - name")
  products = signal<ProductDto[]>([]);
  rowQuery = signal('');
  readonly suggestions = computed(() => {
    const q = this.rowQuery().toLowerCase().trim();
    const list = this.products();
    const found = !q ? list : list.filter(p =>
      (p.unitBarcode ?? '').toLowerCase().includes(q) ||
      (p.extraBarcodes ?? '').toLowerCase().includes(q) ||
      (p.productName ?? '').toLowerCase().includes(q) ||
      (p.productCode ?? '').toLowerCase().includes(q));
    return found.slice(0, 100);
  });

  // ---- The invoice (null = a new one) ----
  invoice = signal<SalesInvoice | null>(null);
  loading = signal(false);
  customerId = signal<number | null>(null);
  // The customer account view of the invoice's customer (app-pos-customer-account)
  readonly showCustomerAccount = signal(false);
  locationId = signal<number | null>(null);
  invoiceDate = signal(isoDate(0));
  dueDate = signal('');
  customerReference = signal('');
  note = signal('');
  discountPercent = signal<number | null>(null);
  discountAmount = signal<number | null>(null);
  paymentType = signal<PaymentType>('CREDIT');
  paymentMethodId = signal<number | null>(null);
  paymentReference = signal('');
  salesRepId = signal<number | null>(null);
  lines = signal<EditLine[]>([]);
  credit = signal<CustomerCredit | null>(null);
  busy = signal(false);
  private saved = signal('');      // the invoice as last loaded / saved (to see unsaved changes)

  readonly status = computed(() => this.invoice()?.statusId ?? 1);
  readonly readOnly = computed(() => this.status() !== 1);
  readonly isNew = computed(() => !this.invoice());
  readonly entryLocationList = computed(() => entryLocations(this.locations(), this.locationId()));
  readonly isDirty = computed(() => !this.readOnly() && this.snapshot() !== this.saved());
  readonly filled = computed(() => this.lines().filter(l => l.itemId !== null));
  readonly isCash = computed(() => this.paymentType() === 'CASH');
  // Receipts that paid a credit invoice (a cash invoice's own receipt is undone with it)
  readonly otherReceipts = computed(() => (this.invoice()?.receipts ?? []).filter(r => r.receiptId !== this.invoice()?.receiptId));
  // Its saved and posted returns (Sales > Sales invoice returns); while it has any it stays posted
  readonly openReturns = computed(() => this.invoice()?.returns ?? []);

  // Totals as the database will work them out
  readonly subTotal = computed(() => round3(this.lines().reduce((s, l) => s + this.gross(l), 0)));
  readonly lineDiscount = computed(() => round3(this.lines().reduce((s, l) => s + this.lineDisc(l), 0)));
  readonly afterLines = computed(() => round3(this.subTotal() - this.lineDiscount()));
  readonly headerDiscount = computed(() => {
    const p = Number(this.discountPercent()) || 0;
    return p > 0 ? round3(this.afterLines() * p / 100) : round3(Number(this.discountAmount()) || 0);
  });
  private readonly kept = computed(() => this.readOnly() ? this.invoice() : null);
  readonly taxOn = computed(() => this.kept() ? (this.kept()!.taxIncluded ?? null) !== null : this.taxSettings().enabled);
  readonly taxAdded = computed(() => this.kept()
    ? this.kept()!.taxIncluded === false
    : this.taxSettings().enabled && !this.taxSettings().pricesInclude);
  readonly tax = computed(() => {
    const kept = this.kept();
    if (kept) return kept.taxAmount ?? 0;
    const s = this.taxSettings();
    const taxes = lineTaxes(this.lines().map(l => ({ net: this.lineTotal(l), rate: this.unitOf(l)?.taxRate ?? 0, shareable: true })),
      this.headerDiscount(), s.pricesInclude, s.enabled);
    return round3(taxes.reduce((sum, t) => sum + t, 0));
  });
  readonly total = computed(() => round3(this.afterLines() - this.headerDiscount() + (this.taxAdded() ? this.tax() : 0)));

  // Why the credit check would refuse this invoice (null = it passes)
  readonly creditProblem = computed(() => {
    const c = this.credit();
    if (!c) return null;
    if (c.customerStatusId !== 1) return this.transloco.translate('salesInvoice.credit.inactive');
    if (this.isCash()) return null;     // paid at once: no credit needed
    if (!c.allowCredit) return this.transloco.translate('salesInvoice.credit.notAllowed');
    if (c.overdueInvoices > 0) return this.transloco.translate('salesInvoice.credit.overdue', { n: c.overdueInvoices, amount: c.overdueAmount.toFixed(3) });
    if (c.creditLimit !== null) {
      // A posted invoice already counts in the balance
      const own = this.status() === 2 ? this.invoice()?.outstanding ?? 0 : 0;
      const available = c.creditLimit - (c.balance - own);
      if (this.total() > available + 0.0005)
        return this.transloco.translate('salesInvoice.credit.overLimit', { available: Math.max(0, available).toFixed(3) });
    }
    return null;
  });

  ngOnInit(): void {
    this.lotService.trackedProducts().subscribe({
      next: (list) => this.serialIds.set(new Set((list ?? []).filter(x => x.trackSerials).map(x => x.productId))),
      error: (err) => console.error('Failed to load the tracked products', err)
    });
    this.settingsService.getTax().subscribe({
      next: (s) => this.taxSettings.set(s),
      error: (err) => console.error('Failed to load the tax settings', err)
    });
    this.customerService.customerGetAll().subscribe({
      next: (list) => this.customerOptions.set((list ?? [])
        .filter(c => c.customerStatusId === 1)
        .map(c => ({ id: c.customerId, label: c.customerName, searchText: c.phone ?? '' }))),
      error: (e) => this.showError(e)
    });
    this.service.receiptMethods().subscribe({
      next: (list) => this.paymentMethods.set(list ?? []),
      error: (e) => this.showError(e)
    });
    this.service.salesReps().subscribe({
      next: (list) => this.salesReps.set(list ?? []),
      error: (e) => this.showError(e)
    });
    this.productService.productGetAll().subscribe({
      next: (list) => this.products.set((list ?? []).filter(p => p.isActive !== false)),
      error: (e) => this.showError(e)
    });
    this.locationService.getAssigned().subscribe({
      next: (list) => {
        this.locations.set(list ?? []);
        const leaves = entryLocations(list ?? []);
        if (this.isNew() && !this.locationId() && leaves.length === 1) {
          this.locationId.set(leaves[0].locationId);
          this.saved.set(this.snapshot());
        }
      },
      error: (e) => this.showError(e)
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.open(id);
      else this.reset();
    });
  }

  // What can be changed, to see unsaved changes
  private snapshot(): string {
    return JSON.stringify([this.customerId(), this.locationId(), this.invoiceDate(), this.dueDate(), this.customerReference().trim(),
      this.note().trim(), this.discountPercent(), this.discountAmount(),
      this.paymentType(), this.paymentMethodId(), this.paymentReference().trim(), this.salesRepId(),
      this.filled().map(l => [l.itemId, l.unitId, l.quantity, l.unitPrice, l.discountPercent, l.discountAmount, l.serials ?? []])]);
  }

  private emptyLine(): EditLine {
    return { key: nextKey++, itemId: null, productName: null, units: [], unitId: 0, quantity: 1, unitPrice: 0, discountPercent: null, discountAmount: null, serials: [] };
  }

  private reset(): void {
    this.invoice.set(null);
    this.customerId.set(null);
    this.credit.set(null);
    this.invoiceDate.set(isoDate(0));
    this.dueDate.set('');
    this.customerReference.set('');
    this.note.set('');
    this.discountPercent.set(null);
    this.discountAmount.set(null);
    this.paymentType.set('CREDIT');
    this.paymentMethodId.set(null);
    this.paymentReference.set('');
    this.salesRepId.set(null);
    this.lines.set([this.emptyLine()]);
    const leaves = this.entryLocationList();
    this.locationId.set(leaves.length === 1 ? leaves[0].locationId : null);
    this.saved.set(this.snapshot());
  }

  private open(id: number): void {
    this.loading.set(true);
    this.service.getInvoice(id).subscribe({
      next: (inv) => { this.loading.set(false); this.load(inv); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  private load(inv: SalesInvoice): void {
    this.invoice.set(inv);
    this.customerId.set(inv.customerId);
    this.locationId.set(inv.locationId);
    this.invoiceDate.set(inv.invoiceDate.substring(0, 10));
    this.dueDate.set(inv.dueDate.substring(0, 10));
    this.customerReference.set(inv.customerReference ?? '');
    this.note.set(inv.note ?? '');
    this.discountPercent.set(inv.discountPercent);
    this.discountAmount.set(inv.discountPercent ? null : inv.discountAmount || null);
    this.paymentType.set(inv.paymentType === 'CASH' ? 'CASH' : 'CREDIT');
    this.paymentMethodId.set(inv.paymentMethodId ?? null);
    this.paymentReference.set(inv.paymentReference ?? '');
    this.salesRepId.set(inv.salesRepId ?? null);
    this.lines.set(inv.lines.map(l => ({
      key: nextKey++,
      itemId: l.itemId,
      productName: l.productName,
      units: [{
        productId: l.itemId, productName: l.productName, unitId: l.unitId, unitName: l.unitName, factor: l.factor,
        barcode: l.barcode, unitSell: l.unitPrice, levelPrice: null, price: l.unitPrice, onHandBase: l.onHandBase, isKilogram: l.isKilogram,
        taxRate: l.taxRate ?? 0
      }],
      unitId: l.unitId,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      discountPercent: l.discountPercent,
      discountAmount: l.discountPercent ? null : l.discountAmount || null,
      serials: [],
    })));
    this.spreadSerials(inv.serials ?? []);
    // A saved invoice keeps a row to type the next product in
    if (inv.statusId === 1) this.lines.update(list => [...list, this.emptyLine()]);
    this.saved.set(this.snapshot());
    this.loadCredit();
    // A saved invoice can still change: load every unit of its products (current prices are not applied)
    if (inv.statusId === 1) this.filled().forEach(l => this.loadUnits(l, false));
  }

  // Unsaved changes are lost on leaving: ask first
  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || this.notice.confirm({
      title: this.transloco.translate('salesInvoice.messages.discardTitle'),
      message: this.transloco.translate('salesInvoice.messages.discardChanges'),
      okText: this.transloco.translate('salesInvoice.messages.discardOk'),
    });
  }

  // ---- Toolbar ----
  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate(['/salesinvoices']);
  }

  async newInvoice(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/salesinvoice/new']);
    else this.reset();
  }

  // ---- Editing ----
  onCustomerChange(id: number | null): void {
    this.customerId.set(id);
    this.loadCredit();
    // The new customer's level prices for the lines
    if (id) this.filled().forEach(l => this.loadUnits(l, true));
  }

  // Cash: paid in cash unless another method is picked; its due date is the invoice date
  setPaymentType(type: PaymentType): void {
    this.paymentType.set(type);
    if (type === 'CASH' && !this.paymentMethodId()) {
      const cash = this.paymentMethods().find(m => (m.nameEn ?? '').toLowerCase() === 'cash') ?? this.paymentMethods()[0];
      this.paymentMethodId.set(cash?.paymentMethodId ?? null);
    }
  }

  onLocationChange(id: number | null): void {
    // The serials chosen were in stock at the other location
    if (id !== this.locationId()) this.lines.update(list => list.map(l => l.serials?.length ? { ...l, serials: [] } : l));
    this.locationId.set(id);
    this.filled().forEach(l => this.loadUnits(l, false));
  }

  private loadCredit(): void {
    const id = this.customerId();
    if (!id) { this.credit.set(null); return; }
    this.service.invoiceCredit(id).subscribe({
      next: (c) => this.credit.set(c),
      error: (e) => { this.credit.set(null); this.showError(e); }
    });
  }

  // ---- Lines imported from Excel: Barcode (or product code), Quantity, Unit price (empty: the customer's), Discount % ----
  importOpen = signal(false);
  importBusy = signal(false);
  importFileName = signal<string | null>(null);
  importRows = signal<ImportRow[]>([]);
  readonly importOk = () => this.importRows().filter(r => !r.problem);
  readonly importProblems = () => this.importRows().filter(r => !!r.problem);

  openImport(): void {
    if (this.readOnly()) return;
    // The prices are the customer's, the stock the location's: both first
    if (!this.customerId() || !this.locationId()) {
      this.notice.say(this.transloco.translate('salesInvoice.import.chooseFirst'), 'warning');
      return;
    }
    this.importRows.set([]);
    this.importFileName.set(null);
    this.importOpen.set(true);
  }

  downloadImportTemplate(lang: 'en' | 'ar'): void {
    this.service.invoiceImportTemplate(lang).subscribe({
      next: (blob) => saveBlob(blob, lang === 'ar' ? 'sales-invoice-import-ar.xlsx' : 'sales-invoice-import.xlsx'),
      error: (e) => this.showError(e)
    });
  }

  readImportFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importFileName.set(file.name);
    this.importBusy.set(true);
    this.service.invoiceImportRead(file).subscribe({
      next: (r) => {
        this.importBusy.set(false);
        this.importRows.set(matchImportRows(r.rows ?? [], this.products(), {
          withFree: false, quantityRequired: true,
          why: (key, p) => this.transloco.translate('receiving.import.' + key, p),
        }));
      },
      error: (e) => { this.importBusy.set(false); this.importRows.set([]); this.showError(e); }
    });
  }

  // The matched rows onto the invoice at the customer's prices (a price in the file is used as it is). A product
  // already on it (same unit) gets the quantity added; a fraction of a unit that is not the kilogram is not added.
  addImported(): void {
    const rows = this.importOk();
    if (rows.length === 0 || this.readOnly()) return;
    const productIds = [...new Set(rows.map(r => r.product!.productId))];
    this.importBusy.set(true);
    forkJoin(productIds.map(id => this.service.invoicePrices(id, this.customerId(), this.locationId()))).subscribe({
      next: (lists) => {
        this.importBusy.set(false);
        const unitsOf = new Map(productIds.map((id, i) => [id, lists[i] ?? []]));
        let lines = this.lines().filter(l => l.itemId !== null);
        let added = 0, merged = 0, fractions = 0;
        for (const r of rows) {
          const units = unitsOf.get(r.product!.productId) ?? [];
          const unit = units.find(u => (u.barcode ?? '').trim() === (r.product!.unitBarcode ?? '').trim())
            ?? units.find(u => u.factor === 1) ?? units[0];
          if (!unit) continue;
          if (!unit.isKilogram && r.quantity !== Math.floor(r.quantity)) { fractions++; continue; }
          const quantity = unit.isKilogram ? round3(r.quantity) : r.quantity;
          const same = lines.find(l => l.itemId === r.product!.productId && l.unitId === unit.unitId);
          if (same) {
            lines = lines.map(l => l === same ? { ...l, quantity: unit.isKilogram ? round3(l.quantity + quantity) : l.quantity + quantity } : l);
            merged++;
            continue;
          }
          lines = [...lines, {
            key: nextKey++, itemId: r.product!.productId, productName: unit.productName, units, unitId: unit.unitId, quantity,
            unitPrice: r.unitCost !== null ? Math.max(0, this.decimals.round(r.unitCost, 'sell')) : unit.price,
            discountPercent: r.discountPercent > 0 ? Math.min(100, r.discountPercent) : null, discountAmount: null
          }];
          added++;
        }
        // One empty row at the end to type in
        this.lines.set([...lines, this.emptyLine()]);
        this.importOpen.set(false);
        this.notice.say(this.transloco.translate(fractions ? 'salesInvoice.import.doneFractions' : 'salesInvoice.import.done',
          { added, merged, fractions }), fractions ? 'warning' : 'success');
      },
      error: (e) => { this.importBusy.set(false); this.showError(e); }
    });
  }

  // ---- The rows ----
  addRow(): void {
    this.lines.update(list => [...list, this.emptyLine()]);
  }

  removeLine(line: EditLine): void {
    this.lines.update(list => {
      const left = list.filter(l => l.key !== line.key);
      return left.length ? left : [this.emptyLine()];   // keep one row to type in
    });
  }

  displayName(l: EditLine): string {
    if (l.itemId === null) return '';
    const u = this.unitOf(l);
    return u?.barcode ? `${u.barcode} - ${l.productName ?? ''}` : (l.productName ?? '');
  }

  // Typing in a row: the suggestions follow; a suggestion picked ("barcode - name") sets the product
  onRowInput(l: EditLine, input: HTMLInputElement): void {
    const value = input.value;
    this.rowQuery.set(value);
    if (!value.trim()) {
      this.lines.update(list => list.map(x => x.key === l.key ? { ...this.emptyLine(), key: l.key } : x));
      return;
    }
    const p = this.products().find(x => `${x.unitBarcode} - ${x.productName}` === value);
    if (p) this.setProduct(l, p.productId, p.unitBarcode);
  }

  // Enter in a row: a scanned barcode (any unit's) or a product code sets the product
  onRowEnter(l: EditLine, input: HTMLInputElement): void {
    const text = input.value.trim();
    if (!text) return;
    const lower = text.toLowerCase();
    const p = this.products().find(x => (x.unitBarcode ?? '').toLowerCase() === lower || (x.productCode ?? '').toLowerCase() === lower);
    if (p) {
      this.setProduct(l, p.productId, p.unitBarcode);
      return;
    }
    this.productService.productGetByBarcode({ barcode: text }).subscribe({
      next: (found) => found?.productId ? this.setProduct(l, found.productId, text)
        : this.notice.say(this.transloco.translate('salesInvoice.messages.notFound', { barcode: text }), 'warning'),
      error: (err) => this.showError(err)
    });
  }

  // The product of a row: its units at the customer's prices; the unit of the scanned barcode first
  private setProduct(l: EditLine, productId: number, barcode?: string | null): void {
    this.service.invoicePrices(productId, this.customerId(), this.locationId()).subscribe({
      next: (units) => {
        if (!units.length) {
          this.notice.say(this.transloco.translate('salesInvoice.messages.noUnits'), 'warning');
          return;
        }
        const unit = units.find(u => !!barcode && u.barcode === barcode) ?? units[0];
        this.lines.update(list => list.map(x => x.key !== l.key ? x : {
          ...x, itemId: productId, productName: unit.productName, units, unitId: unit.unitId,
          quantity: x.itemId === productId ? x.quantity : 1, unitPrice: unit.price,
          serials: x.itemId === productId ? x.serials : []
        }));
        this.rowQuery.set('');
        // The last row filled: a new empty one, ready for the next product
        const list = this.lines();
        if (list[list.length - 1]?.key === l.key) this.addRow();
      },
      error: (e) => this.showError(e)
    });
  }

  // Reloads a line's units (stock at the location, the customer's prices); repricing sets the level price
  private loadUnits(line: EditLine, reprice: boolean): void {
    if (line.itemId === null) return;
    this.service.invoicePrices(line.itemId, this.customerId(), this.locationId()).subscribe({
      next: (units) => this.lines.update(list => list.map(l => {
        if (l.key !== line.key || !units.length) return l;
        const unit = units.find(u => u.unitId === l.unitId) ?? units[0];
        return { ...l, units, unitId: unit.unitId, unitPrice: reprice ? unit.price : l.unitPrice };
      })),
    });
  }

  setLine(line: EditLine, field: keyof EditLine, raw: any): void {
    this.lines.update(list => list.map(l => {
      if (l.key !== line.key) return l;
      const next = { ...l };
      if (field === 'unitId') {
        const unit = l.units.find(u => u.unitId === Number(raw));
        if (unit) { next.unitId = unit.unitId; next.unitPrice = unit.price; }
      } else if (field === 'quantity') {
        const n = Math.max(0, Number(String(raw).replace(',', '.')) || 0);
        next.quantity = this.unitOf(l)?.isKilogram ? round3(n) : Math.floor(n);
      } else if (field === 'discountPercent') {
        next.discountPercent = raw === '' || raw === null ? null : Math.min(100, Math.max(0, Number(raw) || 0));
        if (next.discountPercent) next.discountAmount = null;
      } else if (field === 'discountAmount') {
        next.discountAmount = raw === '' || raw === null ? null : Math.max(0, round3(Number(raw) || 0));
        if (next.discountAmount) next.discountPercent = null;
      } else if (field === 'unitPrice') {
        next.unitPrice = Math.max(0, this.decimals.round(Number(raw) || 0, 'sell'));   // the decimal places of Settings
      }
      return next;
    }));
  }

  setHeaderDiscount(kind: 'percent' | 'amount', raw: string): void {
    const value = raw === '' ? null : Math.max(0, Number(raw) || 0);
    if (kind === 'percent') {
      this.discountPercent.set(value === null ? null : Math.min(100, value));
      if (value) this.discountAmount.set(null);
    } else {
      this.discountAmount.set(value === null ? null : round3(value));
      if (value) this.discountPercent.set(null);
    }
  }

  unitOf(l: EditLine): InvoicePrice | undefined {
    return l.units.find(u => u.unitId === l.unitId);
  }

  gross(l: EditLine): number {
    return round3(l.quantity * l.unitPrice);
  }

  lineDisc(l: EditLine): number {
    return (l.discountPercent ?? 0) > 0 ? round3(this.gross(l) * l.discountPercent! / 100) : round3(l.discountAmount ?? 0);
  }

  lineTotal(l: EditLine): number {
    return round3(this.gross(l) - this.lineDisc(l));
  }

  // Stock at the location in the line's unit
  onHand(l: EditLine): number {
    const u = this.unitOf(l);
    return u ? Math.floor(u.onHandBase / (u.factor || 1) * 1000) / 1000 : 0;
  }

  short(l: EditLine): boolean {
    const u = this.unitOf(l);
    if (!u) return false;
    const needed = this.lines().filter(x => x.itemId === l.itemId)
      .reduce((s, x) => s + x.quantity * (this.unitOf(x)?.factor ?? 1), 0);
    return needed > u.onHandBase + 0.0005;
  }

  save(): void {
    if (this.readOnly()) return;
    const problems: string[] = [];
    if (!this.customerId()) problems.push(this.transloco.translate('salesInvoice.messages.chooseCustomer'));
    if (!this.locationId()) problems.push(this.transloco.translate('salesInvoice.messages.chooseLocation'));
    if (!this.filled().some(l => l.quantity > 0)) problems.push(this.transloco.translate('salesInvoice.messages.addItems'));
    if (this.isCash() && !this.paymentMethodId()) problems.push(this.transloco.translate('salesInvoice.messages.choosePaymentMethod'));
    const over = this.filled().find(l => this.isSerialTracked(l) && this.lineSerials(l).length > this.lineUnits(l));
    if (over) problems.push(this.transloco.translate('serials.picker.tooMany', { units: this.lineUnits(over) }) + ' (' + (over.productName ?? '') + ')');
    if (problems.length) {
      this.notice.warning(this.transloco.translate('salesInvoice.messages.checkTitle'), null, problems);
      return;
    }
    const id = this.invoice()?.invoiceId ?? 0;
    this.run(this.service.saveInvoice(id, {
      invoiceDate: this.invoiceDate() || null,
      dueDate: this.isCash() ? null : this.dueDate() || null,
      customerId: this.customerId()!,
      locationId: this.locationId()!,
      customerReference: this.customerReference().trim() || null,
      discountPercent: this.discountPercent() || null,
      discountAmount: this.discountPercent() ? null : this.discountAmount() || null,
      note: this.note().trim() || null,
      paymentType: this.paymentType(),
      paymentMethodId: this.isCash() ? this.paymentMethodId() : null,
      paymentReference: this.isCash() ? this.paymentReference().trim() || null : null,
      salesRepId: this.salesRepId(),
      lines: this.filled().filter(l => l.quantity > 0).map(l => ({
        itemId: l.itemId!, unitId: l.unitId, quantity: l.quantity, unitPrice: l.unitPrice,
        discountPercent: l.discountPercent || null, discountAmount: l.discountPercent ? null : l.discountAmount || null
      })),
      // The serials chosen (saving checks one per unit, except the units without a serial)
      serials: this.filled().filter(l => l.quantity > 0 && this.isSerialTracked(l))
        .flatMap(l => this.lineSerials(l).map(serialNo => ({ itemId: l.itemId!, serialNo })))
    }), (inv) => {
      this.load(inv);
      this.notice.say(this.transloco.translate('salesInvoice.messages.saved', { code: inv.invoiceCode }), 'success');
      // A new invoice gets its own address (back / refresh open it again)
      if (id === 0) this.router.navigate(['/salesinvoice', inv.invoiceId], { replaceUrl: true });
    });
  }

  // ---- Serials: a product tracked by serial chooses the units that leave (the button beside Remove) ----
  readonly serialIds = signal(new Set<number>());
  readonly serialPicker = signal<{ key: number; productId: number; name: string; units: number; selected: string[]; taken: string[] } | null>(null);

  isSerialTracked(l: EditLine): boolean {
    return l.itemId !== null && this.serialIds().has(l.itemId);
  }

  // The base units the line takes out: as many serials (fewer when the location has units without a serial)
  lineUnits(l: EditLine): number {
    return Math.ceil(l.quantity * (this.unitOf(l)?.factor ?? 1) - 0.0005);
  }

  lineSerials(l: EditLine): string[] {
    return l.serials ?? [];
  }

  serialsDone(l: EditLine): boolean {
    return this.lineSerials(l).length === this.lineUnits(l);
  }

  openSerials(l: EditLine): void {
    if (!this.locationId()) {
      this.notice.say(this.transloco.translate('salesInvoice.messages.chooseLocation'), 'warning');
      return;
    }
    this.serialPicker.set({
      key: l.key, productId: l.itemId!, name: this.displayName(l), units: this.lineUnits(l), selected: this.lineSerials(l),
      taken: this.lines().filter(x => x.key !== l.key && x.itemId === l.itemId).flatMap(x => this.lineSerials(x)),
    });
  }

  applySerials(serials: string[]): void {
    const p = this.serialPicker();
    if (!p) return;
    this.lines.update(list => list.map(l => l.key === p.key ? { ...l, serials } : l));
    this.serialPicker.set(null);
  }

  // The serials of a loaded invoice (per product) shared out over its lines of that product
  private spreadSerials(serials: { itemId: number; serialNo: string }[]): void {
    const pool = new Map<number, string[]>();
    for (const s of serials) pool.set(s.itemId, [...(pool.get(s.itemId) ?? []), s.serialNo]);
    this.lines.update(list => list.map(l => {
      const left = l.itemId === null ? undefined : pool.get(l.itemId);
      if (!left?.length) return l;
      const mine = left.splice(0, this.lineUnits(l));
      return { ...l, serials: mine };
    }));
  }

  async act(action: 'post' | 'unpost' | 'cancel'): Promise<void> {
    const inv = this.invoice();
    if (!inv) return;
    if (action === 'post' && this.isDirty()) {
      this.notice.say(this.transloco.translate('salesInvoice.messages.saveBeforePost'), 'warning');
      return;
    }
    const ok = await this.notice.ask(
      this.transloco.translate(`salesInvoice.messages.confirm_${action}`, { code: inv.invoiceCode, amount: inv.totalAmount.toFixed(3) }),
      { danger: action !== 'post' });
    if (!ok) return;
    this.run(this.service.invoiceAction(inv.invoiceId, action), (updated) => this.load(updated));
  }

  // A posted invoice: a new return of its items
  returnItems(): void {
    const id = this.invoice()?.invoiceId;
    if (id && this.status() === 2) this.router.navigate(['/salesinvoicereturn/new'], { queryParams: { invoiceId: id } });
  }

  print(): void {
    const invoiceId = this.invoice()?.invoiceId;
    if (!invoiceId) return;
    openPdf(this.service.printInvoice(invoiceId, this.language.current()), (err) => this.showError(err), this.transloco);
  }

  statusKey(statusId: number): string {
    return statusId === 2 ? 'posted' : statusId === 3 ? 'cancelled' : 'saved';
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    this.busy.set(true);
    request.subscribe({
      next: (result) => { this.busy.set(false); done(result); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function isoDate(addDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
