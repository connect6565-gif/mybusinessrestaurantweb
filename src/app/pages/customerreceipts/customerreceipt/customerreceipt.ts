import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import {
  CustomerCredit, CustomerReceipt, OpenInvoice, ReceiptMethod, SalesInvoiceService
} from '../../../core/services/sales/salesinvoiceservice';
import { Customerservice } from '../../../core/services/customer/customerservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { openPdf } from '../../../shared/utils/open-pdf';
import { entryLocations } from '../../../shared/utils/entry-locations';
import { ILocation } from '../../../shared/interfaces/location';
import { DateInput, formatDate } from '../../../shared/components/date-input/date-input';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';

// One row of the invoices it pays: the invoice is typed in the row (its code, or picked from the suggestions),
// as on the other documents. invoiceId null = an empty row.
interface AllocationRow {
  key: number;
  invoiceId: number | null;
  amount: number;
}

let nextKey = 1;

// Sales > Customer receipts > a receipt:
//   /customerreceipt/new   a new receipt       /customerreceipt/:id   that receipt
// Money a credit customer pays, allocated to the invoices it pays (a row per invoice; oldest due first with one
// click). The toolbar: back to the list, save, post, unpost, cancel, print, new. Saved -> Posted: only then are
// the invoices paid. The rows must add up to the amount, and no invoice can get more than it still owes.
@Component({
  selector: 'app-customerreceipt',
  imports: [PricePipe, SearchOptionsPipe, DateInput, CommonModule, FormsModule, TranslocoDirective, SearchSelect],
  templateUrl: './customerreceipt.html',
})
export class CustomerReceiptPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(SalesInvoiceService);
  private readonly customerService = inject(Customerservice);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  customerOptions = signal<SearchOption[]>([]);
  locations = signal<ILocation[]>([]);
  methods = signal<ReceiptMethod[]>([]);

  // ---- The receipt (null = a new one) ----
  receipt = signal<CustomerReceipt | null>(null);
  loading = signal(false);
  customerId = signal<number | null>(null);
  locationId = signal<number | null>(null);
  paymentMethodId = signal<number | null>(null);
  receiptDate = signal(isoDate(0));
  amount = signal<number>(0);
  reference = signal('');
  note = signal('');
  openInvoices = signal<OpenInvoice[]>([]);
  rows = signal<AllocationRow[]>([]);
  credit = signal<CustomerCredit | null>(null);
  busy = signal(false);
  private saved = signal('');

  readonly status = computed(() => this.receipt()?.statusId ?? 1);
  readonly readOnly = computed(() => this.status() !== 1);
  readonly isNew = computed(() => !this.receipt());
  readonly entryLocationList = computed(() => entryLocations(this.locations(), this.locationId()));
  readonly filled = computed(() => this.rows().filter(r => r.invoiceId !== null));
  readonly allocated = computed(() => round3(this.filled().reduce((s, r) => s + (Number(r.amount) || 0), 0)));
  readonly unallocated = computed(() => round3((Number(this.amount()) || 0) - this.allocated()));
  readonly isDirty = computed(() => !this.readOnly() && this.snapshot() !== this.saved());
  readonly needsReference = computed(() => {
    const m = this.methods().find(x => x.paymentMethodId === this.paymentMethodId());
    return m?.nameEn === 'BankTransfer' || m?.nameEn === 'Cheque';
  });

  ngOnInit(): void {
    this.customerService.customerGetAll().subscribe({
      next: (list) => this.customerOptions.set((list ?? [])
        .map(c => ({ id: c.customerId, label: c.customerName, searchText: c.phone ?? '' }))),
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
    this.service.receiptMethods().subscribe({
      next: (list) => {
        this.methods.set(list ?? []);
        if (this.isNew() && !this.paymentMethodId()) {
          this.paymentMethodId.set(this.defaultMethod());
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

  private defaultMethod(): number | null {
    return this.methods().find(m => m.nameEn === 'Cash')?.paymentMethodId ?? this.methods()[0]?.paymentMethodId ?? null;
  }

  private snapshot(): string {
    return JSON.stringify([this.customerId(), this.locationId(), this.paymentMethodId(), this.receiptDate(), Number(this.amount()) || 0,
      this.reference().trim(), this.note().trim(), this.filled().map(r => [r.invoiceId, Number(r.amount) || 0])]);
  }

  private emptyRow(): AllocationRow {
    return { key: nextKey++, invoiceId: null, amount: 0 };
  }

  private reset(): void {
    this.receipt.set(null);
    this.customerId.set(null);
    this.credit.set(null);
    this.openInvoices.set([]);
    this.rows.set([this.emptyRow()]);
    this.receiptDate.set(isoDate(0));
    this.amount.set(0);
    this.reference.set('');
    this.note.set('');
    this.paymentMethodId.set(this.defaultMethod());
    const leaves = this.entryLocationList();
    this.locationId.set(leaves.length === 1 ? leaves[0].locationId : null);
    this.saved.set(this.snapshot());
  }

  private open(id: number): void {
    this.loading.set(true);
    this.service.getReceipt(id).subscribe({
      next: (r) => { this.loading.set(false); this.load(r); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  private load(r: CustomerReceipt): void {
    this.receipt.set(r);
    this.customerId.set(r.customerId);
    this.locationId.set(r.locationId);
    this.paymentMethodId.set(r.paymentMethodId);
    this.receiptDate.set(r.receiptDate.substring(0, 10));
    this.amount.set(r.amount);
    this.reference.set(r.reference ?? '');
    this.note.set(r.note ?? '');
    const rows = r.allocations.map(a => ({ key: nextKey++, invoiceId: a.invoiceId, amount: a.amount }));
    // A saved receipt keeps a row to type the next invoice in
    this.rows.set(r.statusId === 1 ? [...rows, this.emptyRow()] : rows);
    this.saved.set(this.snapshot());
    this.loadCustomer();
  }

  // The customer's open invoices (a saved receipt's own allocations included) and where its credit stands
  private loadCustomer(): void {
    const id = this.customerId();
    if (!id) { this.openInvoices.set([]); this.credit.set(null); return; }
    if (!this.readOnly()) {
      this.service.openInvoices(id, this.receipt()?.receiptId ?? null).subscribe({
        next: (list) => this.openInvoices.set(list ?? []),
        error: (e) => this.showError(e)
      });
    } else {
      this.openInvoices.set([]);
    }
    this.service.credit(id).subscribe({ next: (c) => this.credit.set(c), error: () => this.credit.set(null) });
  }

  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || this.notice.confirm({
      title: this.transloco.translate('customerReceipt.messages.discardTitle'),
      message: this.transloco.translate('customerReceipt.messages.discardChanges'),
      okText: this.transloco.translate('customerReceipt.messages.discardOk'),
    });
  }

  // ---- Toolbar ----
  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate(['/customerreceipts']);
  }

  async newReceipt(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/customerreceipt/new']);
    else this.reset();
  }

  // ---- The receipt ----
  onCustomerChange(id: number | null): void {
    if (id === this.customerId()) return;
    this.customerId.set(id);
    this.rows.set([this.emptyRow()]);   // another customer's invoices
    this.loadCustomer();
  }

  // ---- The rows: one invoice each ----

  // What an open invoice can still take from this receipt
  canTake(inv: OpenInvoice | undefined): number {
    return inv ? round3(Math.max(0, inv.outstanding - inv.pending)) : 0;
  }

  invoiceOf(row: AllocationRow): OpenInvoice | undefined {
    return this.openInvoices().find(i => i.invoiceId === row.invoiceId);
  }

  // A posted / cancelled receipt shows what it kept
  savedAllocation(row: AllocationRow) {
    return this.receipt()?.allocations.find(a => a.invoiceId === row.invoiceId);
  }

  // "SIN0000012 · due 30-10-2026 · 150.000" - what a suggestion and a filled row show
  invoiceLabel(inv: OpenInvoice): string {
    return `${inv.invoiceCode} · ${this.transloco.translate('salesInvoice.dueDate')} ${formatDate(inv.dueDate)} · ${this.canTake(inv).toFixed(3)}`;
  }

  displayName(row: AllocationRow): string {
    if (row.invoiceId === null) return '';
    const inv = this.invoiceOf(row);
    if (inv) return this.invoiceLabel(inv);
    return this.savedAllocation(row)?.invoiceCode ?? '';
  }

  // The invoices not in a row yet
  suggestions(row: AllocationRow): OpenInvoice[] {
    const used = new Set(this.rows().filter(r => r.key !== row.key).map(r => r.invoiceId));
    return this.openInvoices().filter(i => !used.has(i.invoiceId));
  }

  addRow(): void {
    this.rows.update(rows => [...rows, this.emptyRow()]);
  }

  removeRow(key: number): void {
    this.rows.update(rows => {
      const left = rows.filter(r => r.key !== key);
      return left.length ? left : [this.emptyRow()];   // keep one row to type in
    });
  }

  // A suggestion picked: that invoice
  onRowInput(row: AllocationRow, input: HTMLInputElement): void {
    const value = input.value;
    if (!value.trim()) {
      this.patchRow(row.key, { invoiceId: null, amount: 0 });
      return;
    }
    const inv = this.openInvoices().find(i => this.invoiceLabel(i) === value);
    if (inv) this.setInvoice(row, inv);
  }

  // Enter: an invoice code typed (SIN0000012, or just 12)
  onRowEnter(row: AllocationRow, input: HTMLInputElement): void {
    const text = input.value.trim().toLowerCase();
    if (!text) return;
    const inv = this.openInvoices().find(i => i.invoiceCode.toLowerCase() === text || this.invoiceLabel(i).toLowerCase() === text)
      ?? this.openInvoices().find(i => /^\d+$/.test(text) && Number(i.invoiceCode.replace(/\D/g, '')) === Number(text));
    if (inv) {
      this.setInvoice(row, inv);
      input.value = this.invoiceLabel(inv);
    } else {
      this.notice.say(this.transloco.translate('customerReceipt.messages.invoiceNotOpen', { code: input.value.trim() }), 'warning');
    }
  }

  private setInvoice(row: AllocationRow, inv: OpenInvoice): void {
    if (this.rows().some(r => r.key !== row.key && r.invoiceId === inv.invoiceId)) {
      this.notice.say(this.transloco.translate('customerReceipt.messages.alreadyAdded', { code: inv.invoiceCode }), 'info');
      this.patchRow(row.key, { invoiceId: null, amount: 0 });
      return;
    }
    // What is left of the amount (else what the invoice still owes, when no amount is entered yet)
    const left = round3((Number(this.amount()) || 0) - this.allocated() + (Number(row.amount) || 0));
    const pays = left > 0 ? Math.min(left, this.canTake(inv)) : this.canTake(inv);
    this.patchRow(row.key, { invoiceId: inv.invoiceId, amount: pays });
    const rows = this.rows();
    if (rows[rows.length - 1]?.key === row.key) this.addRow();
  }

  setAmount(row: AllocationRow, raw: string): void {
    const inv = this.invoiceOf(row);
    const value = Math.min(this.canTake(inv), Math.max(0, round3(Number(raw) || 0)));
    this.patchRow(row.key, { amount: value });
  }

  private patchRow(key: number, change: Partial<AllocationRow>): void {
    this.rows.update(rows => rows.map(r => r.key === key ? { ...r, ...change } : r));
  }

  // The amount to the invoices, oldest due first
  allocateOldest(): void {
    let left = round3(Number(this.amount()) || 0);
    const rows: AllocationRow[] = [];
    for (const inv of this.openInvoices()) {
      if (left <= 0) break;
      const take = Math.min(left, this.canTake(inv));
      if (take > 0) {
        rows.push({ key: nextKey++, invoiceId: inv.invoiceId, amount: take });
        left = round3(left - take);
      }
    }
    this.rows.set([...rows, this.emptyRow()]);
  }

  // The amount = what all the open invoices still owe, allocated in full
  payAll(): void {
    const total = round3(this.openInvoices().reduce((s, i) => s + this.canTake(i), 0));
    this.amount.set(total);
    this.allocateOldest();
  }

  clearRows(): void {
    this.rows.set([this.emptyRow()]);
  }

  save(): void {
    if (this.readOnly()) return;
    const problems: string[] = [];
    if (!this.customerId()) problems.push(this.transloco.translate('salesInvoice.messages.chooseCustomer'));
    if (!this.locationId()) problems.push(this.transloco.translate('salesInvoice.messages.chooseLocation'));
    if (!this.paymentMethodId()) problems.push(this.transloco.translate('customerReceipt.messages.chooseMethod'));
    if (!(Number(this.amount()) > 0)) problems.push(this.transloco.translate('customerReceipt.messages.enterAmount'));
    else if (Math.abs(this.unallocated()) > 0.0005)
      problems.push(this.transloco.translate('customerReceipt.messages.notAllocated', { diff: this.unallocated().toFixed(3) }));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('customerReceipt.messages.checkTitle'), null, problems);
      return;
    }
    const id = this.receipt()?.receiptId ?? 0;
    this.run(this.service.saveReceipt(id, {
      receiptDate: this.receiptDate() || null,
      customerId: this.customerId()!,
      locationId: this.locationId()!,
      paymentMethodId: this.paymentMethodId()!,
      amount: round3(Number(this.amount())),
      reference: this.reference().trim() || null,
      note: this.note().trim() || null,
      allocations: this.filled().filter(r => r.amount > 0).map(r => ({ invoiceId: r.invoiceId!, amount: r.amount }))
    }), (r) => {
      this.load(r);
      this.notice.say(this.transloco.translate('customerReceipt.messages.saved', { code: r.receiptCode }), 'success');
      if (id === 0) this.router.navigate(['/customerreceipt', r.receiptId], { replaceUrl: true });
    });
  }

  async act(action: 'post' | 'unpost' | 'cancel'): Promise<void> {
    const r = this.receipt();
    if (!r) return;
    if (action === 'post' && this.isDirty()) {
      this.notice.say(this.transloco.translate('customerReceipt.messages.saveBeforePost'), 'warning');
      return;
    }
    const ok = await this.notice.ask(
      this.transloco.translate(`customerReceipt.messages.confirm_${action}`, { code: r.receiptCode, amount: r.amount.toFixed(3) }),
      { danger: action !== 'post' });
    if (!ok) return;
    this.run(this.service.receiptAction(r.receiptId, action), (updated) => this.load(updated));
  }

  print(): void {
    const receiptId = this.receipt()?.receiptId;
    if (!receiptId) return;
    openPdf(this.service.printReceipt(receiptId, this.language.current()), (err) => this.showError(err), this.transloco);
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
