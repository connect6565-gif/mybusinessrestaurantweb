import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { WhatsAppService } from '../../../core/services/whatsapp/whatsapp-service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Subject, debounceTime, switchMap, of, catchError } from 'rxjs';
import { Salesreturnservice } from '../../../core/services/sales/salesreturnservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { printPdf } from '../../../shared/utils/print-pdf';
import { openPdf } from '../../../shared/utils/open-pdf';
import { SalesReturn, SalesReturnOrder, SalesReturnOrderLine } from '../../../shared/interfaces/sales-return';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';

interface RefundLine {
  paymentMethodId: number;
  name: string | null;
  isCash: boolean;
  maxRefund: number | null;   // null = no limit (cash)
  amount: number;
}

// One row of what comes back: an item of the sale, typed or scanned in the row ("barcode - name"), as the lines
// of the other documents. orderDetailId null = an empty row.
interface ReturnRow {
  key: number;
  orderDetailId: number | null;
  quantity: number;
}

let nextKey = 1;

// Sales > Sales returns > a return:
//   /salesreturn/new (?orderId=)   find the sale (receipt number), the items that come back a row each, the refund
//   /salesreturn/:id               a saved return (read only: print, cancel)
// The refund is worked out by the API (preview while choosing, again when saving): each line's price after its
// discount and its share of the order discount; a card refunds at most what it paid. The items go back into the
// location's stock; the return is on the X / Z read, in the reports and is posted to accounting on its own.
@Component({
  selector: 'app-salesreturn',
  imports: [PricePipe, CommonModule, TranslocoDirective],
  templateUrl: './salesreturn.html',
})
export class SalesReturnPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  protected readonly whatsApp = inject(WhatsAppService);   // Send on WhatsApp (shared/components/whatsapp-host)
  private readonly service = inject(Salesreturnservice);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  // ---- A saved return (view) ----
  saved = signal<SalesReturn | null>(null);
  loading = signal(false);

  // ---- A new return: the sale ----
  receiptText = signal('');
  order = signal<SalesReturnOrder | null>(null);
  isFinding = signal(false);

  // What comes back (a row per item), the reason, the refund payments
  rows = signal<ReturnRow[]>([]);
  reason = signal('');
  refunds = signal<RefundLine[]>([]);
  rowQuery = signal('');

  // What the API says the chosen lines refund
  preview = signal<{ lines: Record<number, number>; subTotal: number; discountAmount: number; totalAmount: number } | null>(null);
  isPreviewing = signal(false);
  private readonly previewRequests = new Subject<void>();
  isSaving = signal(false);

  readonly isView = computed(() => !!this.saved());
  readonly filled = computed(() => this.rows().filter(r => r.orderDetailId !== null && r.quantity > 0));
  readonly chosenCount = computed(() => this.filled().reduce((s, r) => s + r.quantity, 0));
  readonly refundTotal = computed(() => this.preview()?.totalAmount ?? 0);
  readonly refundsEntered = computed(() => round3(this.refunds().reduce((s, r) => s + (Number(r.amount) || 0), 0)));
  readonly refundDifference = computed(() => round3(this.refundTotal() - this.refundsEntered()));
  readonly canEdit = computed(() => !!this.order() && !this.order()!.problem && !this.isSaving());
  readonly isDirty = computed(() => !this.isView() && this.filled().length > 0);

  // The sale's items that can still come back and are not in a row yet (the suggestions)
  readonly suggestions = computed(() => {
    const used = new Set(this.rows().map(r => r.orderDetailId));
    const q = this.rowQuery().toLowerCase().trim();
    return (this.order()?.lines ?? []).filter(l => l.availableQuantity > 0 && !used.has(l.orderDetailId)
      && (!q || (l.barcode ?? '').toLowerCase().includes(q) || (l.productName ?? '').toLowerCase().includes(q)));
  });

  constructor() {
    // The refund comes from the API, so the screen shows exactly what will be saved
    this.previewRequests.pipe(
      debounceTime(250),
      switchMap(() => {
        const order = this.order();
        const lines = this.chosenLines();
        if (!order || lines.length === 0) return of(null);
        this.isPreviewing.set(true);
        return this.service.preview({ orderId: order.orderId, reason: null, lines, refunds: [] }).pipe(
          catchError((err) => {
            this.showError(err);
            return of(null);
          })
        );
      }),
      takeUntilDestroyed()
    ).subscribe((p) => {
      this.isPreviewing.set(false);
      if (!p) {
        this.preview.set(null);
        this.prefillRefunds(0);
        return;
      }
      const lines: Record<number, number> = {};
      p.lines.forEach(l => (lines[l.orderDetailId] = l.refund));
      this.preview.set({ lines, subTotal: p.subTotal, discountAmount: p.discountAmount, totalAmount: p.totalAmount });
      this.prefillRefunds(p.totalAmount);
    });
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) {
        this.openSaved(id);
      } else {
        this.saved.set(null);
        this.setOrder(null);
        this.receiptText.set('');
        // From an order (Orders > the order > return items)
        const orderId = Number(this.route.snapshot.queryParamMap.get('orderId'));
        if (orderId) {
          this.receiptText.set('POS-' + orderId);
          this.findOrder();
        }
      }
    });
  }

  private openSaved(id: number): void {
    this.loading.set(true);
    this.service.get(id).subscribe({
      next: (ret) => { this.loading.set(false); this.saved.set(ret); this.order.set(null); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  // ---- Toolbar ----
  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || this.notice.confirm({
      title: this.transloco.translate('salesReturn.messages.discardTitle'),
      message: this.transloco.translate('salesReturn.messages.discardChanges'),
      okText: this.transloco.translate('salesReturn.messages.discardOk'),
    });
  }

  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate(['/salesreturns']);
  }

  async newReturn(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id') || this.route.snapshot.queryParamMap.get('orderId')) {
      this.router.navigate(['/salesreturn/new']);
    } else {
      this.setOrder(null);
      this.receiptText.set('');
    }
  }

  // ---- Finding the sale ----

  // "POS-12", "pos 12" or "12"
  private parseReceipt(text: string): number | null {
    const digits = text.trim().toUpperCase().replace(/^POS[-\s]*/, '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    return /^\d+$/.test(digits) ? Number(digits) : null;
  }

  async findOrder(): Promise<void> {
    const id = this.parseReceipt(this.receiptText());
    if (!id) {
      this.notice.say(this.transloco.translate('salesReturn.messages.enterReceipt'), 'warning');
      return;
    }
    if (this.order() && this.order()!.orderId !== id && !(await this.canLeave())) return;
    this.isFinding.set(true);
    this.service.order(id).subscribe({
      next: (order) => {
        this.isFinding.set(false);
        this.setOrder(order);
      },
      error: (err) => {
        this.isFinding.set(false);
        this.setOrder(null);
        if (err.status === 404) this.notice.say(this.transloco.translate('salesReturn.messages.notFound', { id }), 'warning');
        else this.showError(err);
      }
    });
  }

  private setOrder(order: SalesReturnOrder | null): void {
    this.order.set(order);
    this.rows.set(order ? [this.emptyRow()] : []);
    this.reason.set('');
    this.preview.set(null);
    this.refunds.set((order?.refundMethods ?? [])
      .filter(m => m.isCash || (m.maxRefund ?? 0) > 0)
      .map(m => ({ paymentMethodId: m.paymentMethodId, name: m.name, isCash: m.isCash, maxRefund: m.maxRefund, amount: 0 })));
  }

  // ---- The rows: what comes back ----
  private emptyRow(): ReturnRow {
    return { key: nextKey++, orderDetailId: null, quantity: 0 };
  }

  lineOf(row: ReturnRow): SalesReturnOrderLine | undefined {
    return this.order()?.lines.find(l => l.orderDetailId === row.orderDetailId);
  }

  // What a suggestion and a filled row show
  label(l: SalesReturnOrderLine): string {
    return `${l.barcode ?? ''} - ${l.productName ?? ''}${l.unitName ? ' (' + l.unitName + ')' : ''}`;
  }

  displayName(row: ReturnRow): string {
    const l = this.lineOf(row);
    return l ? this.label(l) : '';
  }

  addRow(): void {
    this.rows.update(rows => [...rows, this.emptyRow()]);
  }

  removeRow(key: number): void {
    this.rows.update(rows => {
      const left = rows.filter(r => r.key !== key);
      return left.length ? left : [this.emptyRow()];   // keep one row to type in
    });
    this.previewRequests.next();
  }

  // A suggestion picked: that item, one of it (or all of it when sold by weight)
  onRowInput(row: ReturnRow, input: HTMLInputElement): void {
    const value = input.value;
    this.rowQuery.set(value);
    if (!value.trim()) {
      this.patchRow(row.key, { orderDetailId: null, quantity: 0 });
      this.previewRequests.next();
      return;
    }
    const line = this.pickLine(row, l => this.label(l) === value);
    if (line) this.setLine(row, line);
  }

  // The sale line an item typed / scanned means. The same product can be on several lines of the sale: the first
  // one not in another row and with something left to return (else the first line that matches).
  private pickLine(row: ReturnRow, matches: (l: SalesReturnOrderLine) => boolean): SalesReturnOrderLine | undefined {
    const lines = (this.order()?.lines ?? []).filter(matches);
    const inOtherRow = (l: SalesReturnOrderLine) => this.rows().some(r => r.key !== row.key && r.orderDetailId === l.orderDetailId);
    return lines.find(l => l.availableQuantity > 0 && !inOtherRow(l)) ?? lines[0];
  }

  // Enter: a scanned barcode; an item already in a row comes back one more
  onRowEnter(row: ReturnRow, input: HTMLInputElement): void {
    const text = input.value.trim().toLowerCase();
    if (!text) return;
    const matches = (l: SalesReturnOrderLine) => (l.barcode ?? '').toLowerCase() === text || this.label(l).toLowerCase() === text;
    if (!(this.order()?.lines ?? []).some(matches)) {
      this.notice.say(this.transloco.translate('salesReturn.messages.notInSale', { barcode: input.value.trim() }), 'warning');
      return;
    }
    // Already in a row with more left to return: one more of it
    const existing = this.rows().find(r => {
      const l = r.key !== row.key ? this.lineOf(r) : undefined;
      return !!l && matches(l) && r.quantity < l.availableQuantity;
    });
    if (existing) {
      this.setQty(existing, existing.quantity + 1);
      input.value = '';
      this.rowQuery.set('');
      return;
    }
    this.setLine(row, this.pickLine(row, matches)!);
  }

  private setLine(row: ReturnRow, line: SalesReturnOrderLine): void {
    if (line.availableQuantity <= 0) {
      this.notice.say(this.transloco.translate('salesReturn.messages.nothingLeft', { name: line.productName ?? '' }), 'info');
      this.patchRow(row.key, { orderDetailId: null, quantity: 0 });
      return;
    }
    if (this.rows().some(r => r.key !== row.key && r.orderDetailId === line.orderDetailId)) {
      this.notice.say(this.transloco.translate('salesReturn.messages.alreadyAdded', { name: line.productName ?? '' }), 'info');
      this.patchRow(row.key, { orderDetailId: null, quantity: 0 });
      return;
    }
    this.patchRow(row.key, { orderDetailId: line.orderDetailId, quantity: line.isWeighed ? line.availableQuantity : 1 });
    this.rowQuery.set('');
    const rows = this.rows();
    if (rows[rows.length - 1]?.key === row.key) this.addRow();
    this.previewRequests.next();
  }

  setQty(row: ReturnRow, value: number | string, box?: HTMLInputElement): void {
    const line = this.lineOf(row);
    if (!line) return;
    // A product sold by weight comes back in kg with decimals; the others in whole units; never more than is left
    const n = Number(String(value).replace(',', '.')) || 0;
    const q = Math.max(0, Math.min(line.availableQuantity, line.isWeighed ? Math.round(n * 1000) / 1000 : Math.floor(n)));
    // the box shows what will come back (when the quantity does not change, the binding does not rewrite it)
    if (box) box.value = String(q);
    if (n > line.availableQuantity) {
      this.notice.say(this.transloco.translate('salesReturn.messages.onlyLeft', { name: line.productName ?? '', count: line.availableQuantity }), 'info');
    }
    this.patchRow(row.key, { quantity: q });
    this.previewRequests.next();
  }

  private patchRow(key: number, change: Partial<ReturnRow>): void {
    this.rows.update(rows => rows.map(r => r.key === key ? { ...r, ...change } : r));
  }

  // Everything that can still come back, a row each
  returnAll(): void {
    const lines = (this.order()?.lines ?? []).filter(l => l.availableQuantity > 0);
    this.rows.set([...lines.map(l => ({ key: nextKey++, orderDetailId: l.orderDetailId, quantity: l.availableQuantity })), this.emptyRow()]);
    this.previewRequests.next();
  }

  clearRows(): void {
    this.rows.set([this.emptyRow()]);
    this.previewRequests.next();
  }

  rowRefund(row: ReturnRow): number | null {
    return row.orderDetailId !== null && row.quantity > 0 ? (this.preview()?.lines[row.orderDetailId] ?? null) : null;
  }

  private chosenLines(): { orderDetailId: number; quantity: number }[] {
    return this.filled().map(r => ({ orderDetailId: r.orderDetailId!, quantity: r.quantity }));
  }

  // ---- Refund ----

  // As it was paid: each card its share of the refund (at most what it can still refund), the rest in cash
  private prefillRefunds(total: number): void {
    const order = this.order();
    if (!order) return;
    let left = round3(total);
    const paidTotal = order.refundMethods.reduce((s, m) => s + m.paidAmount, 0);
    const lines = this.refunds().map(r => ({ ...r, amount: 0 }));
    for (const line of lines.filter(l => !l.isCash)) {
      const method = order.refundMethods.find(m => m.paymentMethodId === line.paymentMethodId);
      if (!method || paidTotal <= 0) continue;
      const share = round3(total * method.paidAmount / paidTotal);
      line.amount = Math.min(share, line.maxRefund ?? share, left);
      left = round3(left - line.amount);
    }
    const cash = lines.find(l => l.isCash);
    if (cash) cash.amount = left;
    else if (left > 0 && lines.length) lines[0].amount = round3(lines[0].amount + left);
    this.refunds.set(lines);
  }

  setRefund(line: RefundLine, value: string): void {
    const amount = Math.max(0, round3(Number(value) || 0));
    this.refunds.update(list => list.map(r => r.paymentMethodId === line.paymentMethodId ? { ...r, amount } : r));
  }

  // The rest of the refund into this method
  fillRefund(line: RefundLine): void {
    const others = this.refunds().filter(r => r.paymentMethodId !== line.paymentMethodId).reduce((s, r) => s + r.amount, 0);
    let amount = Math.max(0, round3(this.refundTotal() - others));
    if (line.maxRefund !== null) amount = Math.min(amount, line.maxRefund);
    this.setRefund(line, String(amount));
  }

  async save(): Promise<void> {
    const order = this.order();
    if (!order || order.problem || this.isSaving()) return;
    const problems: string[] = [];
    if (this.chosenCount() === 0) problems.push(this.transloco.translate('salesReturn.messages.chooseItems'));
    else if (!this.preview() || this.isPreviewing()) problems.push(this.transloco.translate('salesReturn.messages.wait'));
    else if (Math.abs(this.refundDifference()) >= 0.0005)
      problems.push(this.transloco.translate('salesReturn.refundMismatch', { diff: this.refundDifference().toFixed(3) }));
    const over = this.refunds().find(r => r.maxRefund !== null && r.amount > r.maxRefund + 0.0005);
    if (over) problems.push(this.transloco.translate('salesReturn.messages.cardOver', { name: over.name, max: over.maxRefund!.toFixed(3) }));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('salesReturn.messages.checkTitle'), null, problems);
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('salesReturn.messages.confirmSave', {
      count: this.chosenCount(), amount: this.refundTotal().toFixed(3), order: order.orderCode
    })))) return;

    this.isSaving.set(true);
    this.service.create({
      orderId: order.orderId,
      reason: this.reason().trim() || null,
      lines: this.chosenLines(),
      refunds: this.refunds().filter(r => r.amount > 0).map(r => ({ paymentMethodId: r.paymentMethodId, amount: r.amount }))
    }).subscribe({
      next: (ret) => {
        this.isSaving.set(false);
        this.rows.set([]);   // nothing unsaved any more
        this.printReceipt(ret.salesReturnId, true);
        this.notice.say(this.transloco.translate('salesReturn.messages.saved', { code: ret.returnCode, amount: ret.totalAmount.toFixed(3) }), 'success');
        this.router.navigate(['/salesreturn', ret.salesReturnId], { replaceUrl: true });
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
        this.previewRequests.next();   // e.g. another till returned part of it meanwhile
      }
    });
  }

  // ---- A saved return ----

  // Straight to the printer after saving; a new tab otherwise
  printReceipt(id?: number, direct = false): void {
    const returnId = id ?? this.saved()?.salesReturnId;
    if (!returnId) return;
    const request = this.service.receipt(returnId, this.language.current());
    if (direct) {
      request.subscribe({ next: (blob) => printPdf(blob), error: (err) => this.showError(err) });
    } else {
      openPdf(request, (err) => this.showError(err), this.transloco);
    }
  }

  async cancelReturn(): Promise<void> {
    const ret = this.saved();
    if (!ret?.canCancel) return;
    if (!(await this.notice.ask(this.transloco.translate('salesReturn.messages.confirmCancel', { code: ret.returnCode }), { danger: true }))) return;
    this.service.cancel(ret.salesReturnId).subscribe({
      next: (updated) => this.saved.set(updated),
      error: (err) => this.showError(err)
    });
  }

  // Why a return cannot be cancelled any more
  lockReason(item: SalesReturn): string {
    if (item.statusId === 2) return this.transloco.translate('salesReturn.cancelled');
    if (item.zReportId) return this.transloco.translate('salesReturn.lockedZ');
    if (item.isPosted) return this.transloco.translate('salesReturn.lockedPosted');
    return '';
  }

  private showError(err: any): void {
    if (err?.status === 403) return; // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
