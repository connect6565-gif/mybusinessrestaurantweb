import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { forkJoin } from 'rxjs';
import { LandedCostService } from '../../../core/services/purchasing/landedcostservice';
import {
  ALLOCATION_METHODS, AllocationMethod, CostOverheadType, Currency, LandedCost, LandedCostCharge, LandedCostLine,
  LandedCostPostedItem, LandedCostReceiving, LandedCostStatus,
} from '../../../shared/interfaces/landed-cost';
import { lineKey, round3, spreadCharges } from '../../../shared/utils/landed-cost-spread';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { LanguageService } from '../../../core/i18n/languageservice';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// A cost row being edited (key: its line number on the page)
interface ChargeRow extends LandedCostCharge {
  key: number;
}

// Purchasing > Landed cost: the freight, customs, insurance ... of one or more posted receivings (e.g. one shipment),
// spread over their lines - by value, quantity, equally, or typed per line. The spread shows as the costs are typed
// (the same rules as the API). Posting raises the average cost of what is still in stock and puts the share of what
// has already gone (sold, used, moved) in cost of sales; Accounting post books it (Dr inventory / cost of sales,
// Cr each cost's account). Saved (1) can be changed; Posted (2) can be unposted while not in accounting and while
// those items' stock has not moved since; Cancelled (3) is final.
@Component({
  selector: 'app-landedcost',
  imports: [ToolbarBack, CommonModule, RouterLink, TranslocoDirective, DateInput, PricePipe],
  templateUrl: './landedcost.html',
})
export class LandedCostPage implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(LandedCostService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly methods = ALLOCATION_METHODS;
  readonly Status = LandedCostStatus;

  // ---- The document ----
  readonly id = signal(0);
  readonly code = signal('');
  readonly date = signal(isoDate(new Date()));
  readonly statusId = signal<number>(LandedCostStatus.Saved);
  readonly notes = signal('');
  readonly isPostedToAccounting = signal(false);
  readonly receivings = signal<LandedCostReceiving[]>([]);
  readonly lines = signal<LandedCostLine[]>([]);
  readonly charges = signal<ChargeRow[]>([]);
  readonly manual = signal(new Map<number, Map<string, number>>());   // MANUAL charges: chargeKey -> line -> amount
  readonly postedItems = signal<LandedCostPostedItem[]>([]);
  readonly stockAmount = signal<number | null>(null);
  readonly cogsAmount = signal<number | null>(null);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly loading = signal(false);
  private nextKey = 1;

  // ---- Lists ----
  readonly types = signal<CostOverheadType[]>([]);
  readonly currencies = signal<Currency[]>([]);
  readonly base = computed(() => this.currencies().find(c => c.isBase) ?? null);

  // ---- Receivings picker ----
  readonly pickerOpen = signal(false);
  readonly pickerSearch = signal('');
  readonly pickerList = signal<LandedCostReceiving[]>([]);
  readonly pickerChosen = signal(new Set<number>());
  readonly pickerLoading = signal(false);

  readonly editable = computed(() => this.statusId() === LandedCostStatus.Saved);
  // The purchase order of the receivings, when they all have the same one
  readonly poId = computed(() => {
    const ids = [...new Set(this.receivings().map(r => r.poId).filter(x => !!x))];
    return ids.length === 1 && this.receivings().every(r => r.poId === ids[0]) ? ids[0] : null;
  });
  readonly poCode = computed(() => this.receivings().find(r => r.poId === this.poId())?.poCode ?? null);

  // Each cost's local amount and how it is spread now
  readonly localAmounts = computed(() => new Map(this.charges().map(c => [c.key, this.localAmount(c)])));
  readonly spread = computed(() => spreadCharges(this.lines(),
    this.charges().map(c => ({ chargeLineNo: c.key, amount: this.localAmounts().get(c.key) ?? 0, method: (c.allocationMethod ?? 'VALUE') as AllocationMethod })),
    this.manual()));
  readonly total = computed(() => round3([...this.localAmounts().values()].reduce((s, a) => s + a, 0)));
  readonly linesValue = computed(() => round3(this.lines().reduce((s, l) => s + l.lineValue, 0)));

  ngOnInit(): void {
    forkJoin({
      types: this.service.overheadTypes(),
      currencies: this.service.allCurrencies(),
    }).subscribe({
      next: (r) => { this.types.set(r.types ?? []); this.currencies.set(r.currencies ?? []); },
      error: (e) => this.showError(e)
    });
    this.route.paramMap.subscribe(p => {
      const id = Number(p.get('id')) || 0;
      if (id) this.loadDoc(id); else this.reset();
    });
  }

  // ---------------- Loading ----------------
  private reset(): void {
    this.id.set(0); this.code.set(''); this.date.set(isoDate(new Date())); this.statusId.set(LandedCostStatus.Saved);
    this.notes.set(''); this.isPostedToAccounting.set(false); this.receivings.set([]); this.lines.set([]);
    this.charges.set([]); this.manual.set(new Map()); this.postedItems.set([]); this.stockAmount.set(null); this.cogsAmount.set(null);
    this.dirty.set(false);
    this.addCharge();
    this.dirty.set(false);
  }

  private loadDoc(id: number): void {
    this.loading.set(true);
    this.service.get(id).subscribe({
      next: (d) => { this.loading.set(false); this.apply(d); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  private apply(d: LandedCost): void {
    this.id.set(d.landedCostId);
    this.code.set(d.landedCostCode);
    this.date.set(String(d.landedCostDate).substring(0, 10));
    this.statusId.set(d.statusId);
    this.notes.set(d.notes ?? '');
    this.isPostedToAccounting.set(d.isPostedToAccounting);
    this.receivings.set(d.receivings ?? []);
    this.lines.set(d.lines ?? []);
    this.charges.set((d.charges ?? []).map(c => ({ ...c, key: c.chargeLineNo })));
    this.nextKey = Math.max(0, ...(d.charges ?? []).map(c => c.chargeLineNo)) + 1;
    // The typed shares of the MANUAL costs
    const manual = new Map<number, Map<string, number>>();
    for (const c of d.charges ?? []) {
      if (c.allocationMethod !== 'MANUAL') continue;
      const m = new Map<string, number>();
      for (const l of d.lines ?? []) {
        const s = l.shares.find(x => x.chargeLineNo === c.chargeLineNo);
        if (s) m.set(lineKey(l.receivingId, l.serialNumber), s.amount);
      }
      manual.set(c.chargeLineNo, m);
    }
    this.manual.set(manual);
    this.postedItems.set(d.postedItems ?? []);
    this.stockAmount.set(d.stockAmount);
    this.cogsAmount.set(d.cogsAmount);
    this.dirty.set(false);
  }

  // ---------------- Receivings ----------------
  openPicker(): void {
    if (!this.editable()) return;
    this.pickerChosen.set(new Set());
    this.pickerOpen.set(true);
    this.searchPicker();
  }

  searchPicker(): void {
    this.pickerLoading.set(true);
    this.service.receivingOptions(null, null, this.pickerSearch().trim() || null).subscribe({
      next: (l) => {
        this.pickerLoading.set(false);
        const taken = new Set(this.receivings().map(r => r.receivingId));
        this.pickerList.set((l ?? []).filter(r => !taken.has(r.receivingId)));
      },
      error: (e) => { this.pickerLoading.set(false); this.showError(e); }
    });
  }

  togglePick(id: number, on: boolean): void {
    this.pickerChosen.update(s => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  }

  addPicked(): void {
    const picked = this.pickerList().filter(r => this.pickerChosen().has(r.receivingId));
    if (!picked.length) { this.pickerOpen.set(false); return; }
    this.receivings.update(list => [...list, ...picked]);
    this.pickerOpen.set(false);
    this.dirty.set(true);
    this.reloadLines();
  }

  removeReceiving(r: LandedCostReceiving): void {
    if (!this.editable()) return;
    this.receivings.update(list => list.filter(x => x.receivingId !== r.receivingId));
    this.dirty.set(true);
    this.reloadLines();
  }

  private reloadLines(): void {
    const ids = this.receivings().map(r => r.receivingId);
    if (!ids.length) { this.lines.set([]); return; }
    this.service.lines(ids).subscribe({ next: (l) => this.lines.set(l ?? []), error: (e) => this.showError(e) });
  }

  receivingCode(id: number): string {
    return this.receivings().find(r => r.receivingId === id)?.receivingCode ?? '';
  }

  // ---------------- Costs ----------------
  addCharge(): void {
    if (!this.editable()) return;
    this.charges.update(list => [...list, {
      key: this.nextKey++, chargeLineNo: 0, overheadTypeId: null, reference: null, currencyId: null, foreignAmount: 0,
      exchangeRate: 1, allocationMethod: null, creditAccountId: null, notes: null,
    }]);
    this.dirty.set(true);
  }

  removeCharge(c: ChargeRow): void {
    this.charges.update(list => list.filter(x => x.key !== c.key));
    this.manual.update(m => { const n = new Map(m); n.delete(c.key); return n; });
    this.dirty.set(true);
  }

  setCharge<K extends keyof ChargeRow>(c: ChargeRow, field: K, value: ChargeRow[K]): void {
    this.charges.update(list => list.map(x => {
      if (x.key !== c.key) return x;
      const row = { ...x, [field]: value };
      // A type brings its spreading method; a currency its rate
      if (field === 'overheadTypeId') row.allocationMethod = this.types().find(t => t.overheadTypeId === value)?.allocationMethod ?? row.allocationMethod ?? 'VALUE';
      if (field === 'currencyId') {
        const cur = this.currencies().find(k => k.currencyId === value);
        row.currencyId = cur && !cur.isBase ? cur.currencyId : null;
        row.exchangeRate = cur && !cur.isBase ? cur.exchangeRate : 1;
      }
      return row;
    }));
    this.dirty.set(true);
  }

  isForeign(c: ChargeRow): boolean {
    const cur = this.currencies().find(k => k.currencyId === c.currencyId);
    return !!cur && !cur.isBase;
  }

  localAmount(c: ChargeRow): number {
    const rate = this.isForeign(c) ? (Number(c.exchangeRate) || 0) : 1;
    return round3((Number(c.foreignAmount) || 0) * rate);
  }

  // Each cost is credited to its overhead type's account (Purchasing > Cost overhead types)
  hasTypeAccount(c: ChargeRow): boolean {
    return !!this.types().find(x => x.overheadTypeId === c.overheadTypeId)?.accountId;
  }

  typeAccount(c: ChargeRow): string {
    const t = this.types().find(x => x.overheadTypeId === c.overheadTypeId);
    return t?.accountId ? `${t.accountCode ?? ''} - ${t.accountName ?? ''}` : this.transloco.translate('landedCost.noTypeAccount');
  }

  typeLabel(t: CostOverheadType): string {
    return (this.language.current() === 'ar' ? (t.nameAr || t.nameEn) : (t.nameEn || t.nameAr)) ?? '';
  }

  chargeTypeName(c: ChargeRow): string {
    const ty = this.types().find(x => x.overheadTypeId === c.overheadTypeId);
    return ty ? this.typeLabel(ty) : (c.typeName ?? this.transloco.translate('landedCost.chooseType'));
  }

  currencyLabel(c: Currency): string {
    return c.currencyCode;
  }

  // ---------------- The spread ----------------
  share(c: ChargeRow, l: LandedCostLine): number {
    return this.spread().get(c.key)?.get(lineKey(l.receivingId, l.serialNumber)) ?? 0;
  }

  setManual(c: ChargeRow, l: LandedCostLine, raw: string): void {
    const value = Math.max(0, Number(raw) || 0);
    this.manual.update(m => {
      const n = new Map(m);
      const lines = new Map(n.get(c.key) ?? []);
      lines.set(lineKey(l.receivingId, l.serialNumber), value);
      n.set(c.key, lines);
      return n;
    });
    this.dirty.set(true);
  }

  lineTotal(l: LandedCostLine): number {
    return round3(this.charges().reduce((s, c) => s + this.share(c, l), 0));
  }

  chargeSpreadTotal(c: ChargeRow): number {
    return round3(this.lines().reduce((s, l) => s + this.share(c, l), 0));
  }

  // How much the landed cost adds to each unit of the line
  perUnit(l: LandedCostLine): number {
    return l.baseQty > 0 ? this.lineTotal(l) / l.baseQty : 0;
  }

  // ---------------- Toolbar ----------------
  private async canLeave(): Promise<boolean> {
    return !(this.editable() && this.dirty()) || this.notice.confirm({
      title: this.transloco.translate('landedCost.messages.discardTitle'),
      message: this.transloco.translate('landedCost.messages.discardChanges'),
      okText: this.transloco.translate('landedCost.messages.discardOk'),
    });
  }

  async newDoc(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.id()) this.router.navigate(['/landedcost/new']); else this.reset();
  }

  private validate(): string | null {
    if (!this.date()) return 'landedCost.messages.dateRequired';
    if (!this.receivings().length) return 'landedCost.messages.receivingsRequired';
    const rows = this.charges();
    if (!rows.length) return 'landedCost.messages.chargesRequired';
    if (rows.some(c => !c.overheadTypeId)) return 'landedCost.messages.typeRequired';
    if (rows.some(c => !(Number(c.foreignAmount) > 0))) return 'landedCost.messages.amountRequired';
    if (rows.some(c => this.isForeign(c) && !(Number(c.exchangeRate) > 0))) return 'landedCost.messages.rateRequired';
    return null;
  }

  save(): void {
    if (!this.editable()) return;
    const problem = this.validate();
    if (problem) { this.notice.say(this.transloco.translate(problem), 'warning'); return; }
    // The costs typed by hand must add up
    for (const c of this.charges()) {
      if (c.allocationMethod !== 'MANUAL') continue;
      const spread = this.chargeSpreadTotal(c), amount = this.localAmounts().get(c.key) ?? 0;
      if (Math.abs(spread - amount) > 0.0005) {
        this.notice.say(this.transloco.translate('landedCost.messages.manualMismatch',
          { type: this.types().find(t => t.overheadTypeId === c.overheadTypeId)?.name ?? '', spread, amount }), 'warning');
        return;
      }
    }
    const manual = this.charges().filter(c => c.allocationMethod === 'MANUAL').flatMap(c =>
      this.lines().map(l => ({ chargeLineNo: c.key, receivingId: l.receivingId, serialNumber: l.serialNumber, amount: this.share(c, l) }))
        .filter(x => x.amount > 0));
    this.busy.set(true);
    this.service.save(this.id(), {
      landedCostDate: this.date(),
      poId: this.poId(),
      notes: this.notes().trim() || null,
      receivingIds: this.receivings().map(r => r.receivingId),
      charges: this.charges().map(c => ({ ...c, chargeLineNo: c.key, creditAccountId: null, exchangeRate: this.isForeign(c) ? Number(c.exchangeRate) : 1 })),
      manual,
    }).subscribe({
      next: (d) => {
        this.busy.set(false);
        const isNew = !this.id();
        this.apply(d);
        this.notice.say(this.transloco.translate(isNew ? 'landedCost.messages.saved' : 'landedCost.messages.updated', { code: d.landedCostCode }), 'success');
        if (isNew) this.router.navigate(['/landedcost', d.landedCostId], { replaceUrl: true });
      },
      error: (e) => { this.busy.set(false); this.showError(e); }
    });
  }

  async post(): Promise<void> {
    if (!this.id() || !this.editable()) return;
    if (this.dirty()) { this.notice.say(this.transloco.translate('landedCost.messages.saveFirst'), 'warning'); return; }
    if (!(await this.notice.ask(this.transloco.translate('landedCost.messages.confirmPost')))) return;
    this.act(this.service.post(this.id()), 'landedCost.messages.posted');
  }

  async unpost(): Promise<void> {
    if (this.statusId() !== LandedCostStatus.Posted) return;
    if (!(await this.notice.ask(this.transloco.translate('landedCost.messages.confirmUnpost'), { danger: true }))) return;
    this.act(this.service.unpost(this.id()), 'landedCost.messages.unposted');
  }

  async cancel(): Promise<void> {
    if (!this.id() || !this.editable()) return;
    if (!(await this.notice.ask(this.transloco.translate('landedCost.messages.confirmCancel'), { danger: true }))) return;
    this.act(this.service.cancel(this.id()), 'landedCost.messages.cancelled');
  }

  private act(request: ReturnType<LandedCostService['post']>, message: string): void {
    this.busy.set(true);
    request.subscribe({
      next: (d) => { this.busy.set(false); this.apply(d); this.notice.say(this.transloco.translate(message), 'success'); },
      error: (e) => { this.busy.set(false); this.showError(e); }
    });
  }

  statusKey(): string {
    return this.statusId() === 2 ? 'posted' : this.statusId() === 3 ? 'cancelled' : 'saved';
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
