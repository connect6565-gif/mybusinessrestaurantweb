import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable, Subscription } from 'rxjs';
import {
  InvoicePrice, InvoiceReturn, InvoiceReturnPreview, InvoiceReturnSave, InvoiceReturnSource, InvoiceReturnSourceLine, ReceiptMethod, RefundType,
  SalesInvoiceService
} from '../../../core/services/sales/salesinvoiceservice';
import { Customerservice } from '../../../core/services/customer/customerservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { Productservice } from '../../../core/services/product/productservice';
import { ILocation } from '../../../shared/interfaces/location';
import { entryLocations } from '../../../shared/utils/entry-locations';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { ProductDto } from '../../../shared/dto/product-dto';
import { Decimals } from '../../../shared/directives/decimals';
import { PriceInputPipe } from '../../../shared/pipes/price-input.pipe';
import { DecimalsService } from '../../../core/services/settings/decimals-service';
import { LanguageService } from '../../../core/i18n/languageservice';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { openPdf } from '../../../shared/utils/open-pdf';
import { DateInput, formatDate } from '../../../shared/components/date-input/date-input';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Sales > Sales invoice returns > a return:
//   /salesinvoicereturn/new[?invoiceId=|?free=1]   a new return (of that invoice / without one)   /salesinvoicereturn/:id
// From an invoice: items of a posted sales invoice that come back: pick the invoice, enter what comes back of each
// line (never more than is left after its other returns). What it gives back is worked out by the server (the line
// after its discount, its share of the invoice discount, the tax) and shown as you type. On credit the invoice owes less.
// Without an invoice: the customer, the location and the items (typed or scanned, with their price and discount);
// on credit the amount goes on the customer's account; the stock comes back at the location's average cost.
// In cash the money is paid back with a payment method. Saved -> Posted: only then does the stock come back.
@Component({
  selector: 'app-salesinvoicereturn',
  imports: [PricePipe, PriceInputPipe, Decimals, SearchOptionsPipe, DateInput, CommonModule, FormsModule, RouterLink, TranslocoDirective, SearchSelect],
  templateUrl: './salesinvoicereturn.html',
})
export class SalesInvoiceReturnPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(SalesInvoiceService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly customerService = inject(Customerservice);
  private readonly locationService = inject(LocationService);
  private readonly productService = inject(Productservice);
  private readonly decimals = inject(DecimalsService);

  // ---- Without an invoice: the customer, the location and the items ----
  customerOptions = signal<SearchOption[]>([]);
  locations = signal<ILocation[]>([]);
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
  withoutInvoice = signal(false);
  customerId = signal<number | null>(null);
  locationId = signal<number | null>(null);
  freeLines = signal<FreeLine[]>([emptyFreeLine()]);
  readonly entryLocationList = computed(() => entryLocations(this.locations(), this.locationId()));

  invoiceOptions = signal<SearchOption[]>([]);
  methods = signal<ReceiptMethod[]>([]);

  // ---- The return (null = a new one) ----
  ret = signal<InvoiceReturn | null>(null);
  loading = signal(false);
  invoiceId = signal<number | null>(null);
  source = signal<InvoiceReturnSource | null>(null);
  returnDate = signal(isoDate(0));
  refundType = signal<RefundType>('CREDIT');
  paymentMethodId = signal<number | null>(null);
  paymentReference = signal('');
  reason = signal('');
  qty = signal<Record<number, number>>({});              // invoice line -> quantity that comes back
  preview = signal<InvoiceReturnPreview | null>(null);
  previewError = signal('');
  previewing = signal(false);
  busy = signal(false);
  private saved = signal('');
  private previewSub?: Subscription;

  readonly status = computed(() => this.ret()?.statusId ?? 1);
  readonly readOnly = computed(() => this.status() !== 1);
  readonly isNew = computed(() => !this.ret());
  readonly lines = computed(() => this.source()?.lines ?? []);
  readonly filled = computed(() => this.lines()
    .map(l => ({ invoiceSerialNumber: l.invoiceSerialNumber, quantity: round3(Number(this.qty()[l.invoiceSerialNumber]) || 0) }))
    .filter(l => l.quantity > 0));
  // Without an invoice: the rows with a product (the preview answers by their place in this list)
  readonly freeFilled = computed(() => this.freeLines().filter(l => l.itemId !== null));
  readonly lineCount = computed(() => this.withoutInvoice() ? this.freeFilled().length : this.filled().length);
  readonly anyLeft = computed(() => this.lines().some(l => l.leftQuantity > 0));
  readonly pieces = computed(() => round3(this.filled().reduce((s, l) => s + l.quantity, 0)));
  readonly isDirty = computed(() => !this.readOnly() && this.snapshot() !== this.saved());
  readonly needsReference = computed(() => {
    const m = this.methods().find(x => x.paymentMethodId === this.paymentMethodId());
    return m?.nameEn === 'BankTransfer' || m?.nameEn === 'Cheque';
  });
  // A posted / cancelled return shows the amounts it kept
  readonly totals = computed(() => {
    const r = this.ret();
    if (r && this.readOnly()) return { subTotal: r.subTotal, discountAmount: r.discountAmount, taxAmount: r.taxAmount, totalAmount: r.totalAmount };
    return this.preview();
  });
  readonly taxAdded = computed(() => (this.ret()?.taxIncluded ?? this.source()?.taxIncluded) === false);
  readonly customerName = computed(() => this.customerOptions().find(c => c.id === this.customerId())?.label ?? this.ret()?.customerName ?? '');
  readonly locationName = computed(() => this.locations().find(l => l.locationId === this.locationId())?.locationName ?? this.ret()?.locationName ?? '');

  ngOnInit(): void {
    this.service.receiptMethods().subscribe({
      next: (list) => {
        // the money cannot be paid back in loyalty points (the database refuses it)
        this.methods.set((list ?? []).filter(m => m.nameEn !== 'Loyalty points'));
        if (this.isNew() && !this.paymentMethodId()) {
          const untouched = !this.isDirty();
          this.paymentMethodId.set(this.defaultMethod());
          if (untouched) this.saved.set(this.snapshot());   // a default is not a change
        }
      },
      error: (e) => this.showError(e)
    });
    this.service.searchInvoices({ statusId: 2 }).subscribe({
      next: (list) => this.invoiceOptions.set((list ?? []).map(i => ({
        id: i.invoiceId,
        label: `${i.invoiceCode} · ${i.customerName ?? ''} · ${formatDate(i.invoiceDate)} · ${i.totalAmount.toFixed(3)}`,
        searchText: i.customerReference ?? ''
      }))),
      error: (e) => this.showError(e)
    });
    this.customerService.customerGetAll().subscribe({
      next: (list) => this.customerOptions.set((list ?? [])
        .filter(c => c.customerStatusId === 1)
        .map(c => ({ id: c.customerId, label: c.customerName, searchText: c.phone ?? '' }))),
      error: (e) => this.showError(e)
    });
    this.productService.productGetAll().subscribe({
      next: (list) => this.products.set((list ?? []).filter(p => p.isActive !== false)),
      error: (e) => this.showError(e)
    });
    this.locationService.getAssigned().subscribe({
      next: (list) => {
        this.locations.set(list ?? []);
        this.defaultLocation();
      },
      error: (e) => this.showError(e)
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.open(id);
      else this.reset(Number(this.route.snapshot.queryParamMap.get('invoiceId')) || null,
                      this.route.snapshot.queryParamMap.get('free') === '1');
    });
  }

  private defaultMethod(): number | null {
    return this.methods().find(m => m.nameEn === 'Cash')?.paymentMethodId ?? this.methods()[0]?.paymentMethodId ?? null;
  }

  // A new return without an invoice: the user's only location
  private defaultLocation(): void {
    const leaves = entryLocations(this.locations());
    if (this.isNew() && !this.locationId() && leaves.length === 1) {
      const dirty = this.isDirty();
      this.locationId.set(leaves[0].locationId);
      if (!dirty) this.saved.set(this.snapshot());
    }
  }

  private snapshot(): string {
    return JSON.stringify([this.withoutInvoice(), this.invoiceId(), this.customerId(), this.locationId(), this.returnDate(), this.refundType(),
      this.refundType() === 'CASH' ? this.paymentMethodId() : null, this.paymentReference().trim(), this.reason().trim(),
      this.withoutInvoice() ? this.freeLinesInput() : this.filled()]);
  }

  private reset(invoiceId: number | null, free = false): void {
    this.withoutInvoice.set(free && !invoiceId);
    this.customerId.set(null);
    this.locationId.set(null);
    this.freeLines.set([emptyFreeLine()]);
    this.ret.set(null);
    this.source.set(null);
    this.qty.set({});
    this.preview.set(null);
    this.previewError.set('');
    this.returnDate.set(isoDate(0));
    this.refundType.set('CREDIT');
    this.paymentMethodId.set(this.defaultMethod());
    this.paymentReference.set('');
    this.reason.set('');
    if (this.withoutInvoice()) this.refundType.set('CASH');   // most returns without an invoice are paid back
    this.invoiceId.set(invoiceId);
    this.defaultLocation();
    this.saved.set(this.snapshot());
    if (invoiceId) this.loadSource(true);
  }

  // The switch at the top of a new return: from an invoice / without one
  setWithoutInvoice(free: boolean): void {
    if (!this.isNew() || free === this.withoutInvoice()) return;
    const untouched = !this.isDirty();
    this.withoutInvoice.set(free);
    this.preview.set(null);
    this.previewError.set('');
    if (free) {
      this.invoiceId.set(null);
      this.source.set(null);
      this.qty.set({});
      this.refundType.set('CASH');
      if (!this.paymentMethodId()) this.paymentMethodId.set(this.defaultMethod());
      this.defaultLocation();
    } else {
      this.freeLines.set([emptyFreeLine()]);
      this.refundType.set('CREDIT');
    }
    if (untouched) this.saved.set(this.snapshot());   // nothing entered yet: switching is not a change
  }

  private open(id: number): void {
    this.loading.set(true);
    this.service.getInvoiceReturn(id).subscribe({
      next: (r) => { this.loading.set(false); this.load(r); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  private load(r: InvoiceReturn): void {
    this.ret.set(r);
    this.withoutInvoice.set(!r.invoiceId);
    this.invoiceId.set(r.invoiceId);
    this.customerId.set(r.customerId);
    this.locationId.set(r.locationId);
    if (!r.invoiceId) {
      // the saved items; their units (prices, other units) load behind
      const lines = r.lines.map(l => ({
        key: nextKey++, itemId: l.itemId, productName: l.productName, unitId: l.unitId, quantity: l.quantity, unitPrice: l.unitPrice,
        discountAmount: l.discountAmount || null,
        units: [{ productId: l.itemId, productName: l.productName, unitId: l.unitId, unitName: l.unitName, factor: l.factor, barcode: l.barcode,
                  unitSell: l.unitPrice, levelPrice: null, price: l.unitPrice, onHandBase: 0, isKilogram: l.isKilogram }]
      }));
      this.freeLines.set(r.statusId === 1 ? [...lines, emptyFreeLine()] : lines);
      if (r.statusId === 1) for (const l of lines) this.loadUnits(l);
    } else {
      this.freeLines.set([emptyFreeLine()]);
    }
    this.returnDate.set(r.returnDate.substring(0, 10));
    this.refundType.set(r.refundType);
    this.paymentMethodId.set(r.paymentMethodId ?? this.defaultMethod());
    this.paymentReference.set(r.paymentReference ?? '');
    this.reason.set(r.reason ?? '');
    const q: Record<number, number> = {};
    for (const l of r.lines) if (l.invoiceSerialNumber) q[l.invoiceSerialNumber] = round3((q[l.invoiceSerialNumber] ?? 0) + l.quantity);
    this.qty.set(q);
    this.preview.set(r.statusId === 1 ? { subTotal: r.subTotal, discountAmount: r.discountAmount, taxAmount: r.taxAmount, totalAmount: r.totalAmount,
      lines: r.lines.map((l, i) => ({ lineNo: i + 1, invoiceSerialNumber: l.invoiceSerialNumber, quantity: l.quantity, gross: round3(l.quantity * l.unitPrice), lineTotal: l.lineTotal, taxAmount: l.taxAmount })) } : null);
    this.previewError.set('');
    this.saved.set(this.snapshot());
    this.loadSource(false);
  }

  // The invoice with what can still come back of each line (a saved return's own quantities count as left)
  private loadSource(isNewInvoice: boolean): void {
    const id = this.invoiceId();
    if (!id) { this.source.set(null); return; }
    this.service.invoiceReturnSource(id, this.ret()?.returnId ?? null).subscribe({
      next: (s) => {
        // the quantities count only once the invoice lines are here: loading them is not a change
        const untouched = !this.isDirty();
        this.source.set(s);
        if (untouched) this.saved.set(this.snapshot());
        if (!this.invoiceOptions().some(o => o.id === s.invoiceId))
          this.invoiceOptions.update(list => [{ id: s.invoiceId, label: `${s.invoiceCode} · ${s.customerName ?? ''} · ${formatDate(s.invoiceDate)} · ${s.totalAmount.toFixed(3)}` }, ...list]);
        if (isNewInvoice && s.statusId !== 2) {
          this.notice.say(this.transloco.translate('invoiceReturn.messages.notPosted', { code: s.invoiceCode }), 'warning');
        } else if (isNewInvoice && s.paymentType === 'CASH') {
          // a cash invoice owes nothing: its returns are paid back
          this.refundType.set('CASH');
          this.saved.set(this.snapshot());
        }
      },
      error: (e) => { this.source.set(null); this.showError(e); }
    });
  }

  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || this.notice.confirm({
      title: this.transloco.translate('invoiceReturn.messages.discardTitle'),
      message: this.transloco.translate('invoiceReturn.messages.discardChanges'),
      okText: this.transloco.translate('invoiceReturn.messages.discardOk'),
    });
  }

  // ---- Toolbar ----
  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate(['/salesinvoicereturns']);
  }

  async newReturn(): Promise<void> {
    if (!(await this.canLeave())) return;
    const snap = this.route.snapshot;
    if (snap.paramMap.get('id') || snap.queryParamMap.get('invoiceId') || snap.queryParamMap.get('free')) this.router.navigate(['/salesinvoicereturn/new']);
    else this.reset(null);
  }

  // ---- Without an invoice: the rows ----
  private freeLinesInput() {
    return this.freeFilled().map(l => ({ itemId: l.itemId, unitId: l.unitId, quantity: l.quantity, unitPrice: l.unitPrice,
                                         discountAmount: l.discountAmount ?? 0 }));
  }

  onCustomerChange(id: number | null): void {
    if (id === this.customerId()) return;
    this.customerId.set(id);
    this.refreshPreview();
  }

  onLocationChange(id: number | null): void {
    if (id === this.locationId()) return;
    this.locationId.set(id);
    this.refreshPreview();
  }

  unitOf(l: FreeLine): InvoicePrice | undefined {
    return l.units.find(u => u.unitId === l.unitId);
  }

  displayName(l: FreeLine): string {
    if (l.itemId === null) return '';
    const u = this.unitOf(l);
    return u?.barcode ? `${u.barcode} - ${l.productName ?? ''}` : (l.productName ?? '');
  }

  // Typing in a row: the suggestions follow; a suggestion picked ("barcode - name") sets the product
  onRowInput(l: FreeLine, input: HTMLInputElement): void {
    const value = input.value;
    this.rowQuery.set(value);
    if (!value.trim()) {
      this.freeLines.update(list => list.map(x => x.key === l.key ? { ...emptyFreeLine(), key: l.key } : x));
      this.refreshPreview();
      return;
    }
    const p = this.products().find(x => `${x.unitBarcode} - ${x.productName}` === value);
    if (p) this.setProduct(l, p.productId, p.unitBarcode);
  }

  // Enter in a row: a scanned barcode (any unit's) or a product code sets the product
  onRowEnter(l: FreeLine, input: HTMLInputElement): void {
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

  // The product of a row: its units at the customer's price; the unit of the scanned barcode first
  private setProduct(l: FreeLine, productId: number, barcode?: string | null): void {
    this.service.invoicePrices(productId, this.customerId(), this.locationId()).subscribe({
      next: (units) => {
        if (!units.length) {
          this.notice.say(this.transloco.translate('salesInvoice.messages.noUnits'), 'warning');
          return;
        }
        const unit = units.find(u => !!barcode && u.barcode === barcode) ?? units[0];
        this.freeLines.update(list => list.map(x => x.key !== l.key ? x : {
          ...x, itemId: productId, productName: unit.productName, units, unitId: unit.unitId,
          quantity: x.itemId === productId ? x.quantity : 1, unitPrice: unit.price, discountAmount: x.itemId === productId ? x.discountAmount : null
        }));
        this.rowQuery.set('');
        const list = this.freeLines();
        if (list[list.length - 1]?.key === l.key) this.freeLines.update(x => [...x, emptyFreeLine()]);
        this.refreshPreview();
      },
      error: (e) => this.showError(e)
    });
  }

  private loadUnits(line: FreeLine): void {
    if (line.itemId === null) return;
    this.service.invoicePrices(line.itemId, this.customerId(), this.locationId()).subscribe({
      next: (units) => this.freeLines.update(list => list.map(l => l.key !== line.key || !units.length ? l : { ...l, units })),
    });
  }

  setFreeLine(line: FreeLine, field: 'unitId' | 'quantity' | 'unitPrice' | 'discountAmount', raw: any): void {
    this.freeLines.update(list => list.map(l => {
      if (l.key !== line.key) return l;
      const next = { ...l };
      if (field === 'unitId') {
        const unit = l.units.find(u => u.unitId === Number(raw));
        if (unit) { next.unitId = unit.unitId; next.unitPrice = unit.price; }
      } else if (field === 'quantity') {
        const n = Math.max(0, Number(String(raw).replace(',', '.')) || 0);
        next.quantity = this.unitOf(l)?.isKilogram ? round3(n) : Math.floor(n);
      } else if (field === 'unitPrice') {
        next.unitPrice = Math.max(0, this.decimals.round(Number(raw) || 0, 'sell'));
      } else {
        next.discountAmount = raw === '' || raw === null ? null : Math.max(0, round3(Number(raw) || 0));
      }
      return next;
    }));
    this.refreshPreview();
  }

  removeFreeLine(line: FreeLine): void {
    this.freeLines.update(list => {
      const left = list.filter(l => l.key !== line.key);
      return left.length ? left : [emptyFreeLine()];
    });
    this.refreshPreview();
  }

  freeRefundOf(line: FreeLine): number | null {
    const i = this.freeFilled().findIndex(l => l.key === line.key);
    if (i < 0) return null;
    const p = this.preview()?.lines.find(x => x.lineNo === i + 1);
    return p ? p.lineTotal : null;
  }

  // ---- The invoice and the quantities ----
  onInvoiceChange(id: number | null): void {
    if (id === this.invoiceId() || !this.isNew()) return;
    this.invoiceId.set(id);
    this.qty.set({});
    this.preview.set(null);
    this.previewError.set('');
    this.refundType.set('CREDIT');
    this.loadSource(true);
  }

  setQty(line: InvoiceReturnSourceLine, raw: string): void {
    let value = Math.max(0, round3(Number(raw) || 0));
    if (!line.isKilogram) value = Math.floor(value);
    value = Math.min(value, line.leftQuantity);
    this.qty.update(q => ({ ...q, [line.invoiceSerialNumber]: value }));
    this.refreshPreview();
  }

  returnAll(): void {
    const q: Record<number, number> = {};
    for (const l of this.lines()) if (l.leftQuantity > 0) q[l.invoiceSerialNumber] = l.leftQuantity;
    this.qty.set(q);
    this.refreshPreview();
  }

  clearQty(): void {
    this.qty.set({});
    this.refreshPreview();
  }

  refundOf(line: InvoiceReturnSourceLine): number | null {
    const p = this.preview()?.lines.find(x => x.invoiceSerialNumber === line.invoiceSerialNumber);
    return p ? p.lineTotal : null;
  }

  savedLineOf(serial: number) {
    return this.ret()?.lines.find(l => l.invoiceSerialNumber === serial);
  }

  setRefundType(type: RefundType): void {
    this.refundType.set(type);
    if (type === 'CASH' && !this.paymentMethodId()) this.paymentMethodId.set(this.defaultMethod());
  }

  // What the quantities give back, from the server (a quantity over what is left shows its message here)
  private refreshPreview(): void {
    this.previewSub?.unsubscribe();
    const ready = this.withoutInvoice()
      ? this.freeFilled().length > 0 && !!this.customerId() && !!this.locationId()
      : this.filled().length > 0 && !!this.invoiceId();
    if (!ready) {
      this.preview.set(null);
      this.previewError.set('');
      this.previewing.set(false);
      return;
    }
    this.previewing.set(true);
    this.previewSub = this.service.previewInvoiceReturn(this.ret()?.returnId ?? 0, this.dto()).subscribe({
      next: (p) => { this.previewing.set(false); this.preview.set(p); this.previewError.set(''); },
      error: (e) => {
        this.previewing.set(false);
        this.preview.set(null);
        this.previewError.set(e?.error?.message || this.transloco.translate('messages.unexpectedError'));
      }
    });
  }

  private dto(): InvoiceReturnSave {
    const cash = this.refundType() === 'CASH';
    const free = this.withoutInvoice();
    return {
      returnDate: this.returnDate() || null,
      invoiceId: free ? null : this.invoiceId()!,
      customerId: free ? this.customerId() : null,
      locationId: free ? this.locationId() : null,
      refundType: this.refundType(),
      paymentMethodId: cash ? this.paymentMethodId() : null,
      paymentReference: cash ? this.paymentReference().trim() || null : null,
      reason: this.reason().trim() || null,
      lines: free ? this.freeLinesInput() : this.filled()
    };
  }

  save(): void {
    if (this.readOnly()) return;
    const problems: string[] = [];
    if (this.withoutInvoice()) {
      if (!this.customerId()) problems.push(this.transloco.translate('invoiceReturn.messages.chooseCustomer'));
      if (!this.locationId()) problems.push(this.transloco.translate('invoiceReturn.messages.chooseLocation'));
      if (!this.freeFilled().length) problems.push(this.transloco.translate('invoiceReturn.messages.addItem'));
      else if (this.freeFilled().some(l => !(l.quantity > 0))) problems.push(this.transloco.translate('invoiceReturn.messages.enterQuantity'));
    }
    else if (!this.invoiceId()) problems.push(this.transloco.translate('invoiceReturn.messages.chooseInvoice'));
    else if (!this.filled().length) problems.push(this.transloco.translate('invoiceReturn.messages.enterQuantity'));
    if (this.refundType() === 'CASH' && !this.paymentMethodId()) problems.push(this.transloco.translate('salesInvoice.messages.choosePaymentMethod'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('invoiceReturn.messages.checkTitle'), null, problems);
      return;
    }
    const id = this.ret()?.returnId ?? 0;
    this.run(this.service.saveInvoiceReturn(id, this.dto()), (r) => {
      this.load(r);
      this.notice.say(this.transloco.translate('invoiceReturn.messages.saved', { code: r.returnCode }), 'success');
      if (id === 0) this.router.navigate(['/salesinvoicereturn', r.returnId], { replaceUrl: true });
    });
  }

  async act(action: 'post' | 'unpost' | 'cancel'): Promise<void> {
    const r = this.ret();
    if (!r) return;
    if (action === 'post' && this.isDirty()) {
      this.notice.say(this.transloco.translate('invoiceReturn.messages.saveBeforePost'), 'warning');
      return;
    }
    const ok = await this.notice.ask(
      this.transloco.translate(`invoiceReturn.messages.confirm_${action}`, { code: r.returnCode, amount: r.totalAmount.toFixed(3) }),
      { danger: action !== 'post' });
    if (!ok) return;
    this.run(this.service.invoiceReturnAction(r.returnId, action), (updated) => this.load(updated));
  }

  print(): void {
    const id = this.ret()?.returnId;
    if (!id) return;
    openPdf(this.service.printInvoiceReturn(id, this.language.current()), (err) => this.showError(err), this.transloco);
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

// Without an invoice: one row being edited (itemId null = the empty row to type in)
interface FreeLine {
  key: number;
  itemId: number | null;
  productName: string | null;
  units: InvoicePrice[];
  unitId: number;
  quantity: number;
  unitPrice: number;
  discountAmount: number | null;
}

let nextKey = 1;

function emptyFreeLine(): FreeLine {
  return { key: nextKey++, itemId: null, productName: null, units: [], unitId: 0, quantity: 1, unitPrice: 0, discountAmount: null };
}

function isoDate(addDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
