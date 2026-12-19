import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable, Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { Stockcountservice } from '../../../core/services/Inventory/stockcountservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { Categoryservice } from '../../../core/services/category/categoryservice';
import { Productservice } from '../../../core/services/product/productservice';
import { ILocation } from '../../../shared/interfaces/location';
import { ProductDto } from '../../../shared/dto/product-dto';
import { ProductUnitDto } from '../../../shared/dto/product-unit-dto';
import {
  MemberRole, StockCountCommittee, StockCountDevice, StockCountEntry, StockCountListItem, StockCountMember, StockCountPendingDoc, StockCountReviewLine, StockCountSession,
  StockCountUser
} from '../../../shared/interfaces/stock-count';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { CompanyStateService } from '../../../core/services/company/company-state-service';
import { saveBlob } from '../../../shared/utils/line-import';
type Tab = 'setup' | 'committees' | 'zones' | 'counts' | 'review';
type ReviewFilter = 'all' | 'diff' | 'matched' | 'uncounted';

// A row of the Excel file of counts: checked here, then counted by the server (its answer per row)
interface CountImportRow {
  rowNo: number;
  barcode: string;
  quantity: number;
  zoneCode: string;
  zoneId: number | null;
  entryGuid: string;             // from the file's content: the same file sent again is not counted twice
  problem: string | null;        // found here (not sent)
  status: 'OK' | 'DUPLICATE' | 'REJECTED' | null;   // the server's answer
  message: string | null;
}

const COUNT_COLUMNS = {
  code: ['barcode', 'unit barcode', 'code', 'sku', 'الباركود', 'باركود', 'الكود'],
  quantity: ['quantity', 'qty', 'counted', 'count', 'الكمية', 'كمية', 'العدد', 'المعدود'],
  zone: ['zone', 'zone code', 'area', 'shelf', 'location', 'المنطقة', 'رمز المنطقة', 'الرف', 'الموقع'],
};

// A UUID made from a text (FNV-1a with four seeds): the same row of the same file always gives the same one
function uuidFrom(text: string): string {
  const part = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(16).padStart(8, '0');
  };
  const hex = part(0x811c9dc5) + part(0x01000193) + part(0x9e3779b9) + part(0x85ebca6b);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// Edit one count of the Counts tab: its unit, quantity and zone
interface EntryForm {
  entry: StockCountEntry;
  units: ProductUnitDto[];
  unitId: number | null;
  quantity: number;
  zoneId: number | null;
}

interface CommitteeEdit {
  committeeId: number;          // 0 = new
  committeeName: string;
  notes: string;
  members: StockCountMember[];
}

// Inventory > Stocktaking: a count of one location (optionally one category) on a stocktaking date. Saved, it is
// counting at once: add its committees and zones, and PDAs (or this page) send counts, each of a PDA and a committee -
// no snapshot yet. When counting is done, take the snapshot: refused while documents dated on or before the stocktaking date are not posted
// (they are listed); it is the stock of the end of that date, compared with the counts. Post (approve): the differences
// are posted as a stock adjustment and the count is closed. A location has one saved count at a time. Counts started before 2026-10-26 (no stocktaking date) keep the old way: the
// snapshot of when counting started plus what moved until each count. The list is in the toolbar's search.
type Stage = 'counting' | 'snapshot' | 'approved';
@Component({
  selector: 'app-stocktaking',
  imports: [ToolbarBack, PricePipe, SearchSelect, SearchOptionsPipe, DateInput, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './stocktaking.html',
})
export class Stocktaking implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Stockcountservice);
  private readonly locationService = inject(LocationService);
  private readonly categoryService = inject(Categoryservice);
  private readonly productService = inject(Productservice);
  private readonly transloco = inject(TranslocoService);
  private readonly userState = inject(UserStateService);
  private readonly company = inject(CompanyStateService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly roles: MemberRole[] = ['HEAD', 'COUNTER', 'AUDITOR'];
  readonly statuses = [1, 2, 3, 4, 5];

  locations = signal<ILocation[]>([]);
  readonly leafLocations = computed(() => this.locations().filter(l => l.isLeaf !== false));
  categories = signal<{ id: number; name: string }[]>([]);
  users = signal<StockCountUser[]>([]);
  // The stocktaking devices (PDAs); a count is of one of them, approved for the count's location
  devices = signal<StockCountDevice[]>([]);
  readonly sessionDevices = computed(() => {
    const loc = this.session()?.locationId;
    return this.devices().filter(d => d.isActive && (!d.locationId || d.locationId === loc));
  });

  // ---- List ----
  dateFrom = signal(isoDate(-90));
  dateTo = signal(isoDate(0));
  filterLocationId = signal<number | null>(null);
  filterStatusId = signal<number | null>(null);
  listSearch = signal('');
  sessions = signal<StockCountListItem[]>([]);
  listLoading = signal(false);
  searchOpen = signal(false);

  // ---- One count ----
  session = signal<StockCountSession | null>(null);
  creating = signal(false);
  tab = signal<Tab>('setup');
  isBusy = signal(false);

  title = signal('');
  locationId = signal<number | null>(null);
  categoryId = signal<number | null>(null);
  isBlind = signal(true);
  uncountedAsZero = signal(false);
  notes = signal('');
  countDate = signal(isoDate(0));           // the stocktaking date
  // The documents the snapshot waits for (the window that lists them)
  pendingDocs = signal<StockCountPendingDoc[] | null>(null);

  readonly statusId = computed(() => this.session()?.statusId ?? 1);
  readonly isDraft = computed(() => this.statusId() === 1);
  readonly isCounting = computed(() => this.statusId() === 2);
  readonly isClosed = computed(() => this.statusId() === 3);
  // Counting (3 = finished: counts of before 2026-10-26) - the snapshot and the posting can be done
  readonly isOpen = computed(() => this.statusId() === 2 || this.statusId() === 3);
  readonly canEditTeams = computed(() => this.statusId() === 1 || this.statusId() === 2);
  // a committee's counts cleared for a new count: while counting or in review
  readonly canClearCounts = computed(() => this.statusId() === 2 || this.statusId() === 3);
  // The new way (a stocktaking date, the snapshot after counting); a new count always
  readonly isNewWay = computed(() => !this.session() || !!this.session()!.countDate);
  readonly hasSnapshot = computed(() => !!this.session()?.snapshotAt);
  readonly canSave = computed(() => !this.session() || this.statusId() <= 2);
  // The location and category: until the first count
  readonly canChangeScope = computed(() => {
    const s = this.session();
    return !s || (s.statusId <= 2 && s.progress.entries === 0 && s.progress.voidEntries === 0);
  });
  readonly canApprove = computed(() => this.isOpen() && (this.hasSnapshot() || !this.isNewWay()));
  // Blind: the counters do not see the system quantity until the snapshot (the old way: while counting)
  readonly hideExpected = computed(() => !!this.session()?.isBlind && this.isCounting() && !this.hasSnapshot());
  // The steps of the count (the old way has no snapshot step)
  readonly stages = computed(() => {
    const s = this.session();
    const keys: Stage[] = this.isNewWay() ? ['counting', 'snapshot', 'approved'] : ['counting', 'approved'];
    const at: Stage = s?.statusId === 4 ? 'approved' : this.isNewWay() && s?.snapshotAt ? 'snapshot' : 'counting';
    const reached = keys.indexOf(at);
    return keys.map((key, i) => ({ key, done: i < reached || (s?.statusId === 4 && i === reached), current: i === reached && s?.statusId !== 4 }));
  });
  readonly progressPercent = computed(() => {
    const p = this.session()?.progress;
    return p && p.products > 0 ? Math.min(100, Math.round(p.countedProducts * 100 / p.products)) : 0;
  });

  // Committees
  committeeEdit = signal<CommitteeEdit | null>(null);
  newMemberId = signal('');
  newMemberRole = signal<MemberRole>('COUNTER');

  // Zones
  newZoneCode = signal('');
  newZoneName = signal('');
  newZoneCommitteeId = signal<number | null>(null);

  // Counts
  entries = signal<StockCountEntry[]>([]);
  entriesLoading = signal(false);
  entryZoneFilter = signal<number | null>(null);
  entryCommitteeFilter = signal<number | null>(null);
  // The list narrowed to a product: its name or barcode (typed in any order: "milk 1l")
  entrySearch = signal('');
  readonly visibleEntries = computed(() => {
    const words = this.entrySearch().trim().toLowerCase().split(/\s+/).filter(w => w);
    if (words.length === 0) return this.entries();
    return this.entries().filter(e => {
      const text = `${e.productName ?? ''} ${e.barcode ?? ''}`.toLowerCase();
      return words.every(w => text.includes(w));
    });
  });
  // Counts can be edited / deleted while counting or in review; ticked ones are deleted together
  readonly canChangeEntries = computed(() => this.isCounting() || this.isClosed());
  selectedEntries = signal<ReadonlySet<number>>(new Set());
  readonly allEntriesSelected = computed(() => {
    const list = this.visibleEntries();
    return list.length > 0 && list.every(e => this.selectedEntries().has(e.entryId));
  });
  manualBarcode = signal('');
  manualQty = signal<number>(1);
  manualZoneId = signal<number | null>(null);
  manualDeviceId = signal<number | null>(null);
  // The committee the typed counts are for (its zones, and the zones of no committee, can be chosen). An admin
  // chooses any committee; another user counts for their own committee of this count (the API checks it).
  manualCommitteeId = signal<number | null>(null);
  readonly isAdmin = computed(() => this.userState.currentUser()?.isAdmin === true);
  readonly myCommittee = computed(() => {
    const me = this.userState.currentUser()?.userId;
    return (this.session()?.committees ?? []).find(c => c.members.some(m => m.userId === me)) ?? null;
  });
  // The committees in the dropdown: every one for an admin, else the user's own
  readonly committeeChoices = computed(() => this.isAdmin() ? (this.session()?.committees ?? []) : (this.myCommittee() ? [this.myCommittee()!] : []));
  readonly manualZones = computed(() => (this.session()?.zones ?? [])
    .filter(z => !z.isClosed && (!this.manualCommitteeId() || !z.committeeId || z.committeeId === this.manualCommitteeId())));
  productResults = signal<ProductDto[]>([]);
  private readonly productSearch = new Subject<string>();
  // The product of the barcode typed / scanned, its units, and the unit counted (the barcode's own by default)
  manualProductId = signal<number | null>(null);
  manualProductName = signal<string | null>(null);
  manualUnits = signal<ProductUnitDto[]>([]);
  manualUnitId = signal<number | null>(null);
  readonly manualUnit = computed(() => this.manualUnits().find(u => u.unitId === this.manualUnitId()) ?? null);
  entryForm = signal<EntryForm | null>(null);
  readonly entryFormUnit = computed(() => {
    const f = this.entryForm();
    return f?.units.find(u => u.unitId === f.unitId) ?? null;
  });

  // Review
  review = signal<StockCountReviewLine[]>([]);
  reviewLoading = signal(false);
  reviewFilter = signal<ReviewFilter>('all');
  readonly reviewFilters: ReviewFilter[] = ['all', 'diff', 'matched', 'uncounted'];
  private matches(l: StockCountReviewLine, f: ReviewFilter): boolean {
    switch (f) {
      case 'diff': return (l.difference ?? 0) !== 0;
      case 'matched': return l.countedQty !== null && (l.difference ?? 0) === 0;
      case 'uncounted': return l.countedQty === null;
      default: return true;
    }
  }
  // Narrowed to a product by its name or barcode (words in any order); the filter buttons count within it
  reviewSearch = signal('');
  private readonly searchedReview = computed(() => {
    const words = this.reviewSearch().trim().toLowerCase().split(/\s+/).filter(w => w);
    if (words.length === 0) return this.review();
    return this.review().filter(l => {
      const text = `${l.productName ?? ''} ${l.barcode ?? ''}`.toLowerCase();
      return words.every(w => text.includes(w));
    });
  });
  readonly visibleReview = computed(() => this.searchedReview().filter(l => this.matches(l, this.reviewFilter())));
  // How many products each filter shows (on its button)
  readonly reviewFilterCounts = computed(() => {
    const lines = this.searchedReview();
    const counts = {} as Record<ReviewFilter, number>;
    for (const f of this.reviewFilters) counts[f] = lines.filter(l => this.matches(l, f)).length;
    return counts;
  });
  readonly reviewTotals = computed(() => this.totalsOf(this.review()));

  ngOnInit(): void {
    this.company.ensureLoaded();
    this.locationService.getAssigned().subscribe({
      next: (list) => this.locations.set(list ?? []),
      error: (err) => console.error('Failed to load locations', err)
    });
    this.categoryService.getAll().subscribe({
      next: (list) => this.categories.set((list ?? []).map(c => ({ id: c.categoryId, name: c.categoryName }))
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))),
      error: (err) => console.error('Failed to load categories', err)
    });
    this.service.users().subscribe({
      next: (list) => this.users.set(list ?? []),
      error: (err) => console.error('Failed to load users', err)
    });
    this.service.devices().subscribe({
      next: (list) => { this.devices.set(list ?? []); this.lockCommittee(); },
      error: (err) => console.error('Failed to load the PDAs', err)
    });
    this.productSearch.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(v => v.trim().length > 1
        ? this.productService.productGetByName({ searchTerm: v.trim() }).pipe(catchError(() => of([])))
        : of([])),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(list => this.productResults.set((list ?? []).filter(p => !!p.unitBarcode).slice(0, 20)));

    // ?id= opens a count; else a new one (the counts are in the toolbar's search)
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = Number(params.get('id'));
      if (id > 0) this.load(id);
      else this.startNew();
    });
  }

  // ---- List ----
  search(): void {
    this.listLoading.set(true);
    this.service.search({
      dateFrom: this.dateFrom() || null, dateTo: this.dateTo() || null,
      locationId: this.filterLocationId(), statusId: this.filterStatusId(), search: this.listSearch().trim() || null
    }).subscribe({
      next: (list) => { this.sessions.set(list ?? []); this.listLoading.set(false); },
      error: (err) => { this.listLoading.set(false); this.showError(err); }
    });
  }

  openSearch(): void {
    this.searchOpen.set(true);
    this.search();
  }

  open(id: number): void {
    this.searchOpen.set(false);
    this.router.navigate([], { queryParams: { id } });
  }

  newCount(): void {
    if (this.route.snapshot.queryParamMap.get('id')) this.router.navigate([], { queryParams: {} });
    else this.startNew();
  }

  private startNew(): void {
    this.session.set(null);
    this.creating.set(true);
    this.tab.set('setup');
    this.title.set('');
    this.locationId.set(this.leafLocations().length === 1 ? this.leafLocations()[0].locationId : null);
    this.categoryId.set(null);
    this.isBlind.set(true);
    this.uncountedAsZero.set(false);
    this.notes.set('');
    this.countDate.set(isoDate(0));
    this.entries.set([]);
    this.review.set([]);
  }

  private load(id: number): void {
    this.service.get(id).subscribe({
      next: (s) => {
        this.creating.set(false);
        this.show(s);
        if (this.tab() === 'counts') this.loadEntries();
        if (this.tab() === 'review') this.loadReview();
      },
      error: (err) => { this.showError(err); this.newCount(); }
    });
  }

  private show(s: StockCountSession): void {
    this.session.set(s);
    this.lockCommittee();
    this.title.set(s.title ?? '');
    this.locationId.set(s.locationId);
    this.categoryId.set(s.categoryId);
    this.isBlind.set(s.isBlind);
    this.uncountedAsZero.set(s.uncountedAsZero);
    this.notes.set(s.notes ?? '');
    this.countDate.set(s.countDate ? s.countDate.substring(0, 10) : '');
  }

  setTab(tab: Tab): void {
    this.tab.set(tab);
    if (tab === 'counts') this.loadEntries();
    if (tab === 'review') this.loadReview();
  }

  refresh(): void {
    const s = this.session();
    if (s) this.load(s.sessionId);
  }

  // ---- Setup ----
  saveSetup(): void {
    const locationId = this.locationId();
    if (!locationId) { this.notice.say(this.transloco.translate('stockCount.messages.chooseLocation'), 'warning'); return; }
    if (this.isNewWay() && !this.countDate()) { this.notice.say(this.transloco.translate('stockCount.messages.countDate'), 'warning'); return; }
    const dto = {
      title: this.title().trim() || null, locationId, categoryId: this.categoryId(),
      isBlind: this.isBlind(), uncountedAsZero: this.uncountedAsZero(), notes: this.notes().trim() || null,
      countDate: this.isNewWay() ? this.countDate() : null
    };
    const s = this.session();
    // A new count is counting once saved: its committees come next
    this.run(s ? this.service.update(s.sessionId, dto) : this.service.create(dto), (saved) => {
      if (!s) { this.tab.set('committees'); this.router.navigate([], { queryParams: { id: saved.sessionId } }); }
    });
  }

  // ---- Printing: the variance report (the review) and the counts list ----
  printMenu = signal(false);

  // The review as printed: every product, expected / counted / difference, its value; gain, loss, net; signatures
  printReview(): void {
    const s = this.session();
    this.printMenu.set(false);
    if (!s || s.statusId === 1) return;
    const go = (lines: StockCountReviewLine[]) => this.openPrint(this.transloco.translate('stockCount.print.varianceTitle'), s, this.reviewHtml(lines));
    if (this.review().length > 0) { go(this.review()); return; }
    this.service.review(s.sessionId).subscribe({ next: (list) => { this.review.set(list ?? []); go(list ?? []); }, error: (err) => this.showError(err) });
  }

  // The counts as on the Counts tab (its filters and search); every count when the tab was not opened.
  // committeeId: the counts of one committee only, its members and zones in the heading.
  printCounts(committeeId?: number): void {
    const s = this.session();
    this.printMenu.set(false);
    if (!s || s.statusId === 1) return;
    const committee = committeeId ? s.committees.find(c => c.committeeId === committeeId) ?? null : null;
    const title = this.transloco.translate('stockCount.print.countsTitle');
    const go = (list: StockCountEntry[]) => this.openPrint(title, s, (committee ? this.committeeHtml(s, committee) : '') + this.countsHtml(list));
    if (committee) {
      this.service.entries(s.sessionId, { committeeId: committee.committeeId }).subscribe({ next: (list) => go(list ?? []), error: (err) => this.showError(err) });
      return;
    }
    if (this.tab() === 'counts') { go(this.visibleEntries()); return; }
    this.service.entries(s.sessionId).subscribe({ next: (list) => go(list ?? []), error: (err) => this.showError(err) });
  }

  // A committee in the printout: its name, members (with their roles) and zones
  private committeeHtml(s: StockCountSession, c: StockCountCommittee): string {
    const t = (k: string, p?: object) => this.transloco.translate(k, p);
    const members = c.members.map(m => `${esc(m.userName ?? '')} (${esc(this.roleLabel(m.memberRole))})`).join(', ');
    const zones = s.zones.filter(z => z.committeeId === c.committeeId).map(z => esc(z.zoneCode ?? '')).join(', ');
    return `<div class="info committee"><div><span>${esc(t('stockCount.committee'))}</span><b>${esc(this.committeeLabel(c.committeeNo, c.committeeName))}</b></div>
      <div style="grid-column:span 2"><span>${esc(t('stockCount.print.members'))}</span>${members || '—'}</div>
      <div style="grid-column:span 3"><span>${esc(t('stockCount.print.zones'))}</span>${zones || '—'}</div></div>`;
  }

  private reviewHtml(lines: StockCountReviewLine[]): string {
    const t = (k: string, p?: object) => this.transloco.translate(k, p);
    const q = (n: number | null) => n === null || n === undefined ? '' : (+n).toLocaleString('en-US', { maximumFractionDigits: 3 });
    const m = (n: number) => (+n || 0).toFixed(3);
    const sum = this.totalsOf(lines);
    const newWay = this.isNewWay();
    const rows = lines.map((l, i) => `<tr${l.countedQty === null ? ' class="muted"' : (l.difference ?? 0) !== 0 ? ' class="diff"' : ''}>
        <td class="n">${i + 1}</td><td>${esc(l.productName)}<div class="sub">${esc(l.barcode ?? '')}</div></td><td>${esc(l.unitName)}</td>
        <td class="n">${l.expectedQty === null ? '' : q(l.snapshotQty)}</td>${newWay ? '' : `<td class="n">${q(l.moves)}</td>`}<td class="n">${q(l.expectedQty)}</td>
        <td class="n">${l.countedQty === null ? esc(t('stockCount.print.notCounted')) : q(l.countedQty)}</td>
        <td class="n">${q(l.difference)}</td><td class="n">${m(l.unitCost)}</td><td class="n">${m(l.differenceValue)}</td></tr>`).join('');
    return `<table class="grid"><thead><tr><th class="n">#</th><th>${esc(t('lines.product'))}</th><th>${esc(t('lines.unit'))}</th>
        <th class="n">${esc(t('stockCount.snapshot'))}</th>${newWay ? '' : `<th class="n">${esc(t('stockCount.moves'))}</th>`}<th class="n">${esc(t('stockCount.expected'))}</th>
        <th class="n">${esc(t('stockCount.countedQty'))}</th><th class="n">${esc(t('stockCount.difference'))}</th><th class="n">${esc(t('lines.cost'))}</th>
        <th class="n">${esc(t('stockCount.differenceValue'))}</th></tr></thead><tbody>${rows}</tbody></table>
      <table class="totals">
        <tr><td>${esc(t('stockCount.print.products'))}</td><td class="n">${sum.lines}</td><td>${esc(t('stockCount.print.counted'))}</td><td class="n">${sum.counted}</td>
            <td>${esc(t('stockCount.withDifference'))}</td><td class="n">${sum.withDifference}</td></tr>
        <tr><td>${esc(t('stockCount.gain'))}</td><td class="n">${m(sum.gain)}</td><td>${esc(t('stockCount.loss'))}</td><td class="n">${m(sum.loss)}</td>
            <td><b>${esc(t('stockCount.net'))}</b></td><td class="n"><b>${m(sum.net)}</b></td></tr>
      </table>
      <footer><span>${esc(t('stockCount.print.signHead'))}</span><span>${esc(t('stockCount.print.signAuditor'))}</span><span>${esc(t('stockCount.print.signApproval'))}</span></footer>`;
  }

  private countsHtml(list: StockCountEntry[]): string {
    const t = (k: string, p?: object) => this.transloco.translate(k, p);
    const q = (n: number | null) => n === null || n === undefined ? '' : (+n).toLocaleString('en-US', { maximumFractionDigits: 3 });
    const when = (d: string) => d ? `${d.substring(8, 10)}-${d.substring(5, 7)}-${d.substring(0, 4)} ${d.substring(11, 16)}` : '';
    const rows = list.map(e => `<tr${e.isVoid ? ' class="muted void"' : ''}>
        <td class="n">${esc(e.serialNo ?? '')}</td><td>${when(e.countedAt)}</td><td>${esc(e.productName)}<div class="sub">${esc(e.barcode ?? '')}</div></td>
        <td>${esc(e.unitName)}</td><td class="n">× ${q(e.factor)}</td><td class="n">${q(e.quantity)}</td><td class="n">${q(e.baseQty)}</td>
        <td>${esc(e.zoneCode ?? '')}</td><td>${esc(e.committeeName ? this.committeeLabel(e.committeeNo, e.committeeName) : '')}</td><td>${esc(e.userName ?? '')}${e.deviceName ? ' · ' + esc(e.deviceName) : ''}</td></tr>`).join('');
    const live = list.filter(e => !e.isVoid);
    return `<table class="grid"><thead><tr><th class="n">#</th><th>${esc(t('stockCount.countedAt'))}</th><th>${esc(t('lines.product'))}</th>
        <th>${esc(t('lines.unit'))}</th><th class="n">${esc(t('stockCount.factor'))}</th><th class="n">${esc(t('common.quantity'))}</th>
        <th class="n">${esc(t('stockCount.baseQty'))}</th><th>${esc(t('stockCount.zone'))}</th><th>${esc(t('stockCount.committee'))}</th>
        <th>${esc(t('stockCount.by'))}</th></tr></thead><tbody>${rows}</tbody></table>
      <table class="totals"><tr><td>${esc(t('stockCount.print.countsCount'))}</td><td class="n">${live.length}</td>
        <td>${esc(t('stockCount.print.productsCounted'))}</td><td class="n">${new Set(live.map(e => e.productId)).size}</td></tr></table>`;
  }

  private totalsOf(lines: StockCountReviewLine[]) {
    return {
      lines: lines.length,
      counted: lines.filter(l => l.countedQty !== null).length,
      withDifference: lines.filter(l => (l.difference ?? 0) !== 0).length,
      gain: round3(lines.reduce((s, l) => s + Math.max(0, l.differenceValue), 0)),
      loss: round3(lines.reduce((s, l) => s + Math.min(0, l.differenceValue), 0)),
      net: round3(lines.reduce((s, l) => s + l.differenceValue, 0)),
    };
  }

  // The printout: the company, the title, the stock count's details, the body; the browser's print dialog
  private openPrint(title: string, s: StockCountSession, body: string): void {
    const t = (k: string, p?: object) => this.transloco.translate(k, p);
    const rtl = document.documentElement.dir === 'rtl';
    const when = (d: string | null) => d ? `${d.substring(8, 10)}-${d.substring(5, 7)}-${d.substring(0, 4)} ${d.substring(11, 16)}` : '—';
    const w = window.open('', '_blank');
    if (!w) return;
    const info = [
      [t('stockCount.print.code'), esc(s.sessionCode) + (s.title ? ' — ' + esc(s.title) : '')],
      [t('common.location'), esc(s.locationName ?? '')],
      [t('stockCount.print.category'), esc(s.categoryName ?? t('stockCount.print.allCategories'))],
      [t('common.status'), esc(t('stockCount.status.' + s.statusId))],
      ...(s.countDate ? [[t('stockCount.countDate'), when(s.countDate).substring(0, 10)]] : []),
      [t('stockCount.snapshot'), when(s.snapshotAt)],
      [t('stockCount.print.closedAt'), when(s.closedAt)],
    ].map(([k, v]) => `<div><span>${esc(k)}</span>${v}</div>`).join('');
    w.document.write(`<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(title)} ${esc(s.sessionCode)}</title>
      <style>
        body{font-family:Tahoma,Arial,sans-serif;font-size:11px;padding:18px;color:#111}
        h1{font-size:16px;margin:0;text-align:center} h2{font-size:14px;text-align:center;color:#4338ca;margin:4px 0 10px}
        .info{display:grid;grid-template-columns:repeat(3,1fr);gap:4px 16px;margin-bottom:10px;border:1px solid #ddd;padding:6px;border-radius:6px}
        .info span{color:#666;margin-inline-end:6px}
        table{width:100%;border-collapse:collapse} .grid th,.grid td{border:1px solid #ccc;padding:3px 5px;vertical-align:top}
        .grid th{background:#f3f4f6;font-size:10px} .n{text-align:end;white-space:nowrap} .sub{color:#888;font-size:9px;direction:ltr}
        tr.diff td{background:#fff7ed} tr.muted td{color:#888} tr.void td{text-decoration:line-through}
        .totals{margin-top:8px} .totals td{padding:4px 6px;border-bottom:1px solid #eee}
        footer{display:flex;justify-content:space-between;gap:20px;margin-top:40px} footer span{flex:1;border-top:1px solid #999;padding-top:4px;text-align:center}
        @media print{thead{display:table-header-group} tr{page-break-inside:avoid}}
      </style></head><body>
      <h1>${esc(this.company.name() ?? '')}</h1><h2>${esc(title)}</h2>
      <div class="info">${info}</div>
      ${body}
      <p style="color:#888;font-size:9px;margin-top:10px">${esc(t('stockCount.print.printedAt', { date: when(new Date().toISOString()) }))}</p>
      </body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  async act(action: 'open' | 'close' | 'reopen' | 'cancel' | 'approve'): Promise<void> {
    const s = this.session();
    if (!s) return;
    const key = action === 'open' && s.countDate ? 'openDate' : action;
    if (!(await this.notice.ask(this.transloco.translate('stockCount.confirm.' + key, { code: s.sessionCode })))) return;
    this.run(this.service.action(s.sessionId, action), () => {
      if (action === 'approve') this.setTab('review');
    });
  }

  // Counting finished: first the documents dated on or before the stocktaking date that are not posted (listed in
  // a window: post or cancel them, then check again); none, the snapshot of the stock of that date is taken.
  takeSnapshot(): void {
    const s = this.session();
    if (!s || !this.isOpen()) return;
    this.isBusy.set(true);
    this.service.pending(s.sessionId).subscribe({
      next: async (docs) => {
        this.isBusy.set(false);
        if ((docs ?? []).length > 0) { this.pendingDocs.set(docs); return; }
        this.pendingDocs.set(null);
        const date = (s.countDate ?? '').substring(0, 10).split('-').reverse().join('-');
        if (!(await this.notice.ask(this.transloco.translate(s.snapshotAt ? 'stockCount.confirm.resnapshot' : 'stockCount.confirm.snapshot', { code: s.sessionCode, date })))) return;
        this.run(this.service.action(s.sessionId, 'snapshot'), () => this.setTab('review'));
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  // ---- Committees ----
  editCommittee(committeeId: number): void {
    const c = this.session()?.committees.find(x => x.committeeId === committeeId);
    this.committeeEdit.set(c
      ? { committeeId: c.committeeId, committeeName: c.committeeName ?? '', notes: c.notes ?? '', members: c.members.map(m => ({ ...m })) }
      : { committeeId: 0, committeeName: '', notes: '', members: [] });
    this.newMemberId.set('');
    this.newMemberRole.set('COUNTER');
  }

  setCommitteeField(field: 'committeeName' | 'notes', value: string): void {
    this.committeeEdit.update(c => c ? { ...c, [field]: value } : c);
  }

  // Picking a user adds them (with the role chosen beside, a counter by default)
  pickMember(userId: string): void {
    this.newMemberId.set(userId);
    if (userId) this.addMember();
  }

  addMember(): void {
    const userId = this.newMemberId();
    const edit = this.committeeEdit();
    if (!edit) return;
    if (!userId) { this.notice.say(this.transloco.translate('formProblems.chooseUser'), 'warning'); return; }
    const role = this.newMemberRole();
    const user = this.users().find(u => u.userId === userId);
    if (edit.members.some(m => m.userId === userId)) {
      this.notice.say(this.transloco.translate('formProblems.alreadyInList', { name: user?.userName ?? '' }), 'warning');
      return;
    }
    this.changeMembers([...edit.members.map(m => role === 'HEAD' && m.memberRole === 'HEAD' ? { ...m, memberRole: 'COUNTER' as MemberRole } : m),
      { userId, userName: user?.userName ?? userId, memberRole: role }]);
    this.newMemberId.set('');
  }

  setMemberRole(userId: string, role: MemberRole): void {
    const edit = this.committeeEdit();
    if (!edit) return;
    this.changeMembers(edit.members.map(m => m.userId === userId ? { ...m, memberRole: role }
      : role === 'HEAD' && m.memberRole === 'HEAD' ? { ...m, memberRole: 'COUNTER' as MemberRole } : m));
  }

  removeMember(userId: string): void {
    const edit = this.committeeEdit();
    if (edit) this.changeMembers(edit.members.filter(m => m.userId !== userId));
  }

  // The members of a committee already saved are saved at once (a new committee: with its Save). Refused (a user
  // already in another committee ...): the list goes back to what it was.
  private changeMembers(members: StockCountMember[]): void {
    const edit = this.committeeEdit();
    if (!edit) return;
    const before = edit.members;
    this.committeeEdit.set({ ...edit, members });
    if (!edit.committeeId) return;
    const saved = this.session()?.committees.find(c => c.committeeId === edit.committeeId);
    const dto = { committeeName: (saved?.committeeName ?? edit.committeeName).trim(), notes: saved?.notes ?? null, members };
    this.isBusy.set(true);
    this.service.updateCommittee(edit.committeeId, dto).subscribe({
      next: (s) => {
        this.isBusy.set(false);
        this.show(s);
        const now = s.committees.find(c => c.committeeId === edit.committeeId);
        if (now) this.committeeEdit.update(c => c && c.committeeId === edit.committeeId ? { ...c, members: now.members.map(m => ({ ...m })) } : c);
      },
      error: (err) => {
        this.isBusy.set(false);
        this.committeeEdit.update(c => c && c.committeeId === edit.committeeId ? { ...c, members: before } : c);
        this.showError(err);
      }
    });
  }

  // Close the form; unsaved changes (the name, the note, or a new committee's members) are confirmed first
  async closeCommittee(): Promise<void> {
    const edit = this.committeeEdit();
    if (!edit) return;
    const saved = this.session()?.committees.find(c => c.committeeId === edit.committeeId);
    const changed = saved
      ? edit.committeeName.trim() !== (saved.committeeName ?? '').trim() || edit.notes.trim() !== (saved.notes ?? '').trim()
      : !!edit.committeeName.trim() || !!edit.notes.trim() || edit.members.length > 0;
    if (changed && !(await this.notice.ask(this.transloco.translate('stockCount.messages.discardCommittee')))) return;
    this.committeeEdit.set(null);
  }

  // Users already in another committee of this count
  isInOtherCommittee(userId: string): boolean {
    const editing = this.committeeEdit()?.committeeId ?? 0;
    return !!this.session()?.committees.some(c => c.committeeId !== editing && c.members.some(m => m.userId === userId));
  }

  saveCommittee(): void {
    const s = this.session();
    const edit = this.committeeEdit();
    if (!s || !edit) return;
    if (!edit.committeeName.trim()) { this.notice.say(this.transloco.translate('stockCount.messages.committeeName'), 'warning'); return; }
    // A user still waiting in the "add" row goes in too
    const pending = this.newMemberId();
    const user = pending && !edit.members.some(m => m.userId === pending) ? this.users().find(u => u.userId === pending) : undefined;
    const members = user ? [...edit.members, { userId: user.userId, userName: user.userName ?? user.userId, memberRole: this.newMemberRole() }] : edit.members;
    this.newMemberId.set('');
    const dto = { committeeName: edit.committeeName.trim(), notes: edit.notes.trim() || null, members };
    this.run(edit.committeeId ? this.service.updateCommittee(edit.committeeId, dto) : this.service.addCommittee(s.sessionId, dto),
      () => this.committeeEdit.set(null));
  }

  async deleteCommittee(committeeId: number, name: string | null): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('stockCount.confirm.deleteCommittee', { name }), { danger: true }))) return;
    this.run(this.service.deleteCommittee(committeeId));
  }

  // The committee counts again from the start: all its counts are removed for good (its numbers start at 1 again).
  // The PDAs keep their records, so Send again on a PDA can bring back what it counted.
  async clearCommitteeCounts(committeeId: number, no: number | null | undefined, name: string | null | undefined, n: number): Promise<void> {
    const label = this.committeeLabel(no, name);
    if (!(await this.notice.ask(this.transloco.translate('stockCount.confirm.clearCounts', { name: label, n }), { danger: true }))) return;
    this.isBusy.set(true);
    this.service.resetCommittee(committeeId).subscribe({
      next: (r) => {
        this.isBusy.set(false);
        this.show(r.session);
        this.notice.say(this.transloco.translate('stockCount.messages.countsCleared', { name: label, n: r.removed }), 'success');
        this.afterEntriesChanged();
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  roleLabel(role: string): string {
    return this.transloco.translate('stockCount.roles.' + role);
  }

  // ---- Zones ----
  addZone(): void {
    const s = this.session();
    if (!s) return;
    if (!this.newZoneCode().trim()) { this.notice.say(this.transloco.translate('stockCount.messages.zoneCode'), 'warning'); return; }
    this.run(this.service.addZone(s.sessionId, {
      zoneCode: this.newZoneCode().trim(), zoneName: this.newZoneName().trim() || null, committeeId: this.newZoneCommitteeId()
    }), () => { this.newZoneCode.set(''); this.newZoneName.set(''); });
  }

  setZoneCommittee(zoneId: number, value: string): void {
    const z = this.session()?.zones.find(x => x.zoneId === zoneId);
    if (!z) return;
    this.run(this.service.updateZone(zoneId, { zoneCode: z.zoneCode, zoneName: z.zoneName, committeeId: Number(value) || null }));
  }

  renameZone(zoneId: number, field: 'zoneCode' | 'zoneName', value: string): void {
    const z = this.session()?.zones.find(x => x.zoneId === zoneId);
    if (!z || (z[field] ?? '') === value.trim()) return;
    this.run(this.service.updateZone(zoneId, {
      zoneCode: field === 'zoneCode' ? value.trim() : z.zoneCode,
      zoneName: field === 'zoneName' ? (value.trim() || null) : z.zoneName,
      committeeId: z.committeeId
    }));
  }

  setZoneClosed(zoneId: number, closed: boolean): void {
    this.run(this.service.setZoneClosed(zoneId, closed));
  }

  async deleteZone(zoneId: number, code: string | null): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('stockCount.confirm.deleteZone', { code }), { danger: true }))) return;
    this.run(this.service.deleteZone(zoneId));
  }

  // ---- Counts ----
  loadEntries(): void {
    const s = this.session();
    if (!s) return;
    this.entriesLoading.set(true);
    this.service.entries(s.sessionId, { zoneId: this.entryZoneFilter(), committeeId: this.entryCommitteeFilter() }).subscribe({
      next: (list) => { this.entries.set(list ?? []); this.entriesLoading.set(false); },
      error: (err) => { this.entriesLoading.set(false); this.showError(err); }
    });
  }

  searchProduct(text: string): void {
    this.manualBarcode.set(text);
    this.clearManualProduct();
    this.productSearch.next(text);
  }

  pickProduct(p: ProductDto, next: (HTMLElement | null)[] = []): void {
    this.manualBarcode.set(p.unitBarcode);
    this.productResults.set([]);
    this.loadUnits(p.productId, p.productName, p.unitBarcode, () => this.focusNext(next));
  }

  // Enter moves to the next field that can take it (a unit list with one unit, or a committee fixed for the user, is
  // passed over)
  focusNext(fields: (HTMLElement | null)[]): void {
    const el = fields.find(f => !!f && !(f as HTMLInputElement | HTMLSelectElement).disabled);
    if (!el) return;
    setTimeout(() => { el.focus(); if (el instanceof HTMLInputElement) el.select(); });
  }

  // A committee as shown: its number in the stock count and its name ("1 · Main store")
  committeeLabel(no: number | null | undefined, name: string | null | undefined): string {
    return no ? `${no} · ${name ?? ''}` : (name ?? '');
  }

  // The page of a document still to post, opened on it (in a new tab)
  docLink(d: StockCountPendingDoc): { path: (string | number)[]; query: Record<string, number> | null } {
    switch (d.docType) {
      case 'PRD': return { path: ['/production', d.docId], query: null };
      case 'SIN': return { path: ['/salesinvoice', d.docId], query: null };
      case 'SIR': return { path: ['/salesinvoicereturn', d.docId], query: null };
      case 'IRC': return { path: ['/importreceiving'], query: { id: d.docId } };
      case 'RTN': return { path: ['/return'], query: { id: d.docId } };
      case 'TRF': return { path: ['/transfer'], query: { id: d.docId } };
      case 'ADJ': return { path: ['/stockadjustment'], query: { id: d.docId } };
      default: return { path: ['/receiving'], query: { id: d.docId } };
    }
  }

  deviceLabel(d: StockCountDevice): string {
    return d.deviceName || d.deviceKey || String(d.deviceId);
  }

  private clearManualProduct(): void {
    this.manualProductId.set(null);
    this.manualProductName.set(null);
    this.manualUnits.set([]);
    this.manualUnitId.set(null);
  }

  // The units of the product; the unit of the barcode is selected (its factor shows beside it)
  private loadUnits(productId: number, name: string | null, barcode: string, then?: () => void): void {
    this.productService.getProductUnits(productId).subscribe({
      next: (units) => {
        if (this.manualBarcode().trim() !== barcode.trim()) return;   // typed on meanwhile
        const list = [...(units ?? [])].sort((a, b) => a.unitFactor - b.unitFactor);
        const own = list.find(u => (u.unitBarcode ?? '').trim() === barcode.trim()) ?? list.find(u => u.unitFactor === 1) ?? list[0];
        this.manualProductId.set(productId);
        this.manualProductName.set(name);
        this.manualUnits.set(list);
        this.manualUnitId.set(own?.unitId ?? null);
        then?.();
      },
      error: (err) => this.showError(err)
    });
  }

  unitLabel(u: ProductUnitDto): string {
    const name = this.transloco.getActiveLang() === 'ar' ? (u.unitNameAr || u.unitTypeName) : u.unitTypeName;
    return u.unitBarcode ? `${name} · ${u.unitBarcode}` : name;
  }

  // Keyboard flow of a typed count: barcode -Enter-> its product and unit, quantity (selected) -Enter-> zone
  // -Enter-> added, back to the barcode for the next one (the zone stays chosen)
  // Enter on the barcode: its product and units (the barcode's unit chosen), then the unit (or the quantity)
  toProduct(next: (HTMLElement | null)[]): void {
    const barcode = this.manualBarcode().trim();
    if (!barcode) return;
    this.productResults.set([]);
    const focusQty = () => this.focusNext(next);
    if (this.manualProductId()) { focusQty(); return; }
    this.productService.productGetByBarcode({ barcode, locationId: this.session()?.locationId ?? null }).subscribe({
      next: (p) => {
        if (!p?.productId) {
          this.notice.say(this.transloco.translate('stockCount.messages.notFound', { barcode }), 'warning');
          return;
        }
        this.loadUnits(p.productId, p.productName, barcode, focusQty);
      },
      error: () => this.notice.say(this.transloco.translate('stockCount.messages.notFound', { barcode }), 'warning')
    });
  }

  // A count typed in here (a supervisor, or counting without a PDA)
  // ---- Counts imported from Excel: Barcode, Quantity, Zone (optional); sent as counts, the server's answer per row ----
  importOpen = signal(false);
  importBusy = signal(false);
  importFileName = signal<string | null>(null);
  importRows = signal<CountImportRow[]>([]);
  importZoneId = signal<number | null>(null);   // for the rows with no zone
  importCommitteeId = signal<number | null>(null);   // the committee of the counts (their zone's committee wins)
  importDeviceId = signal<number | null>(null);      // the PDA the counts were made on
  importSent = signal(false);
  readonly importReady = computed(() => this.importRows().filter(r => !r.problem && !r.status));
  readonly importCounts = computed(() => {
    const rows = this.importRows();
    return {
      ready: rows.filter(r => !r.problem && !r.status).length,
      problems: rows.filter(r => !!r.problem).length,
      ok: rows.filter(r => r.status === 'OK').length,
      duplicate: rows.filter(r => r.status === 'DUPLICATE').length,
      rejected: rows.filter(r => r.status === 'REJECTED').length,
    };
  });

  openImport(): void {
    if (!this.isCounting()) return;
    this.importRows.set([]);
    this.importFileName.set(null);
    this.importSent.set(false);
    this.importZoneId.set(this.manualZoneId());
    this.importCommitteeId.set(this.manualCommitteeId());
    this.importOpen.set(true);
  }

  downloadImportTemplate(lang: 'en' | 'ar'): void {
    this.service.importTemplate(lang).subscribe({
      next: (blob) => saveBlob(blob, lang === 'ar' ? 'stocktaking-import-ar.xlsx' : 'stocktaking-import.xlsx'),
      error: (err) => this.showError(err)
    });
  }

  readImportFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importFileName.set(file.name);
    this.importSent.set(false);
    this.importBusy.set(true);
    this.service.importRead(file).subscribe({
      next: (r) => { this.importBusy.set(false); this.importRows.set(this.checkImport(r.rows ?? [])); },
      error: (err) => { this.importBusy.set(false); this.importRows.set([]); this.showError(err); }
    });
  }

  // The rows checked here: a barcode, a quantity of 0 or more (whole units are checked by the server), a zone of this
  // count that is open. The server checks the rest (the product, whether it is in this count, the unit).
  private checkImport(sheet: string[][]): CountImportRow[] {
    const s = this.session();
    const zones = s?.zones ?? [];
    const norm = (v: string) => (v ?? '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
    const header = (sheet[0] ?? []).map(norm);
    const find = (names: string[]) => header.findIndex(h => names.includes(h));
    const hasHeader = find(COUNT_COLUMNS.code) >= 0 || find(COUNT_COLUMNS.quantity) >= 0;
    const col = hasHeader ? { code: find(COUNT_COLUMNS.code), quantity: find(COUNT_COLUMNS.quantity), zone: find(COUNT_COLUMNS.zone) } : { code: 0, quantity: 1, zone: 2 };
    const why = (key: string, p?: object) => this.transloco.translate('stockCount.import.' + key, p);
    // The file's content: the same rows sent again give the same ids (the server keeps one)
    const fileKey = `${s?.sessionId}|` + JSON.stringify(sheet);
    const list: CountImportRow[] = [];
    sheet.slice(hasHeader ? 1 : 0).forEach((cells, i) => {
      const rowNo = i + (hasHeader ? 2 : 1);
      const barcode = (col.code >= 0 ? cells[col.code] ?? '' : '').toString().trim();
      const qtyText = (col.quantity >= 0 ? cells[col.quantity] ?? '' : '').toString().trim().replace(',', '.');
      const zoneCode = (col.zone >= 0 ? cells[col.zone] ?? '' : '').toString().trim();
      if (!barcode && !qtyText) return;
      const quantity = qtyText === '' ? NaN : Number(qtyText);
      const zone = zoneCode ? zones.find(z => (z.zoneCode ?? '').trim().toLowerCase() === zoneCode.toLowerCase()) : null;
      let problem: string | null = null;
      if (!barcode) problem = why('noBarcode');
      else if (!isFinite(quantity) || quantity < 0) problem = why('badQuantity');
      else if (zoneCode && !zone) problem = why('unknownZone', { zone: zoneCode });
      else if (zone?.isClosed) problem = why('closedZone', { zone: zone.zoneCode });
      list.push({ rowNo, barcode, quantity: isFinite(quantity) ? quantity : 0, zoneCode, zoneId: zone?.zoneId ?? null,
        entryGuid: uuidFrom(`${fileKey}|${rowNo}`), problem, status: null, message: null });
    });
    return list;
  }

  // The ready rows sent as counts, 500 at a time; each row gets the server's answer (counted, sent before, refused)
  sendImport(): void {
    const s = this.session();
    const rows = this.importReady();
    if (!s || rows.length === 0 || this.importBusy()) return;
    if (!this.importDeviceId()) { this.notice.say(this.transloco.translate('stockCount.messages.device'), 'warning'); return; }
    if (!this.importCommitteeId()) { this.notice.say(this.transloco.translate('stockCount.messages.committee'), 'warning'); return; }
    const defaultZone = this.importZoneId();
    const chunks: CountImportRow[][] = [];
    for (let i = 0; i < rows.length; i += 500) chunks.push(rows.slice(i, i + 500));
    this.importBusy.set(true);
    const answers = new Map<string, { status: CountImportRow['status']; message: string | null }>();
    const next = (k: number) => {
      if (k >= chunks.length) {
        this.importBusy.set(false);
        this.importSent.set(true);
        this.importRows.update(list => list.map(r => answers.has(r.entryGuid) ? { ...r, ...answers.get(r.entryGuid)! } : r));
        const c = this.importCounts();
        this.notice.say(this.transloco.translate('stockCount.import.done', { ok: c.ok, duplicate: c.duplicate, rejected: c.rejected }), c.rejected ? 'warning' : 'success');
        this.loadEntries();
        this.service.get(s.sessionId).subscribe({ next: (x) => this.session.set(x) });
        return;
      }
      this.service.addEntries(s.sessionId, chunks[k].map(r => ({
        entryGuid: r.entryGuid, zoneId: r.zoneId ?? defaultZone, barcode: r.barcode, quantity: r.quantity
      })), this.importCommitteeId(), this.importDeviceId()).subscribe({
        next: (results) => {
          for (const x of results ?? []) answers.set(x.entryGuid.toLowerCase(), { status: x.status, message: x.message });
          // The ids sent are lower case; the server may answer in upper case
          for (const r of chunks[k]) { const a = answers.get(r.entryGuid.toLowerCase()); if (a) answers.set(r.entryGuid, a); }
          next(k + 1);
        },
        error: (err) => {
          this.importBusy.set(false);
          this.importRows.update(list => list.map(r => answers.has(r.entryGuid) ? { ...r, ...answers.get(r.entryGuid)! } : r));
          this.showError(err);
        }
      });
    };
    next(0);
  }

  addManual(next?: HTMLInputElement): void {
    const s = this.session();
    const barcode = this.manualBarcode().trim();
    const quantity = Number(this.manualQty());
    if (!s || !barcode) { this.notice.say(this.transloco.translate('stockCount.messages.barcode'), 'warning'); return; }
    if (!(quantity >= 0)) { this.notice.say(this.transloco.translate('stockCount.messages.quantity'), 'warning'); return; }
    if (!this.manualDeviceId()) { this.notice.say(this.transloco.translate('stockCount.messages.device'), 'warning'); return; }
    if (!this.manualCommitteeId()) { this.notice.say(this.transloco.translate('stockCount.messages.committee'), 'warning'); return; }
    this.isBusy.set(true);
    // The unit chosen (the barcode's own, or another unit of the product); else the server reads the barcode
    const productId = this.manualProductId();
    const unitId = this.manualUnitId();
    // The barcode always goes with the count (the server keeps it when it is the unit's, else takes the unit's own)
    const entry = productId && unitId ? { zoneId: this.manualZoneId(), productId, unitId, barcode, quantity } : { zoneId: this.manualZoneId(), barcode, quantity };
    this.service.addEntries(s.sessionId, [entry], this.manualCommitteeId(), this.manualDeviceId()).subscribe({
      next: (results) => {
        this.isBusy.set(false);
        const r = results?.[0];
        if (r?.status === 'REJECTED') { this.notice.say(r.message, 'warning'); next?.focus(); return; }
        this.manualBarcode.set('');
        this.manualQty.set(1);
        this.productResults.set([]);
        this.clearManualProduct();
        if (next) setTimeout(() => { next.value = ''; next.focus(); });
        this.loadEntries();
        this.service.get(s.sessionId).subscribe({ next: (x) => this.session.set(x) });
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  // ---- Edit / delete counts ----
  searchEntries(text: string): void {
    this.entrySearch.set(text);
    this.selectedEntries.set(new Set());   // only rows in view stay ticked
  }

  toggleEntry(entryId: number, on: boolean): void {
    const s = new Set(this.selectedEntries());
    if (on) s.add(entryId); else s.delete(entryId);
    this.selectedEntries.set(s);
  }

  toggleAllEntries(on: boolean): void {
    this.selectedEntries.set(on ? new Set(this.visibleEntries().map(e => e.entryId)) : new Set());
  }

  async deleteEntry(e: StockCountEntry): Promise<void> {
    const ok = await this.notice.ask(this.transloco.translate('stockCount.messages.confirmDelete', { product: e.productName, qty: e.quantity, unit: e.unitName ?? '' }), { danger: true, okText: this.transloco.translate('common.delete') });
    if (!ok) return;
    this.runDelete(this.service.deleteEntry(e.entryId));
  }

  async deleteSelectedEntries(): Promise<void> {
    const s = this.session();
    const ids = this.visibleEntries().filter(e => this.selectedEntries().has(e.entryId)).map(e => e.entryId);
    if (!s || ids.length === 0) return;
    const ok = await this.notice.ask(this.transloco.translate('stockCount.messages.confirmDeleteMany', { n: ids.length }), { danger: true, okText: this.transloco.translate('common.delete') });
    if (!ok) return;
    this.runDelete(this.service.deleteEntries(s.sessionId, ids));
  }

  private runDelete(call: Observable<{ deleted: number }>): void {
    this.isBusy.set(true);
    call.subscribe({
      next: (r) => {
        this.isBusy.set(false);
        this.notice.say(this.transloco.translate('stockCount.messages.deleted', { n: r?.deleted ?? 0 }), 'success');
        this.afterEntriesChanged();
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  private afterEntriesChanged(): void {
    this.selectedEntries.set(new Set());
    this.loadEntries();
    if (this.tab() === 'review') this.loadReview();
  }

  // Choosing the committee: a zone of another committee no longer fits
  // A user who is not an admin: their committee, fixed
  private lockCommittee(): void {
    // Only one committee / one PDA of the location: chosen already (Enter goes straight through)
    const devices = this.sessionDevices();
    if (!this.manualDeviceId() && devices.length === 1) this.manualDeviceId.set(devices[0].deviceId);
    if (!this.importDeviceId() && devices.length === 1) this.importDeviceId.set(devices[0].deviceId);
    if (this.isAdmin()) {
      const committees = this.session()?.committees ?? [];
      if (!this.manualCommitteeId() && committees.length === 1) this.manualCommitteeId.set(committees[0].committeeId);
      if (!this.importCommitteeId() && committees.length === 1) this.importCommitteeId.set(committees[0].committeeId);
      return;
    }
    const own = this.myCommittee()?.committeeId ?? null;
    this.manualCommitteeId.set(own);
    this.importCommitteeId.set(own);
  }

  setManualCommittee(id: number | null): void {
    if (!this.isAdmin()) return;
    this.manualCommitteeId.set(id);
    const zone = this.session()?.zones.find(z => z.zoneId === this.manualZoneId());
    if (zone?.committeeId && id && zone.committeeId !== id) this.manualZoneId.set(null);
  }

  editEntry(e: StockCountEntry): void {
    this.entryForm.set({ entry: e, units: [], unitId: e.unitId, quantity: e.quantity, zoneId: e.zoneId });
    this.productService.getProductUnits(e.productId).subscribe({
      next: (units) => {
        const list = [...(units ?? [])].sort((a, b) => a.unitFactor - b.unitFactor);
        // The unit counted (by id; before the database update the list has no unit id: by its factor)
        const own = list.find(u => u.unitId === e.unitId) ?? list.find(u => u.unitFactor === e.factor) ?? list[0];
        this.patchEntryForm({ units: list, unitId: own?.unitId ?? null });
      },
      error: (err) => this.showError(err)
    });
  }

  patchEntryForm(patch: Partial<EntryForm>): void {
    const f = this.entryForm();
    if (f) this.entryForm.set({ ...f, ...patch });
  }

  // The zones a count can move to: the open ones, and the one it is in now
  entryZones(f: EntryForm) {
    return (this.session()?.zones ?? []).filter(z => !z.isClosed || z.zoneId === f.entry.zoneId);
  }

  saveEntryForm(): void {
    const f = this.entryForm();
    if (!f || this.isBusy()) return;
    if (!f.unitId) { this.notice.say(this.transloco.translate('stockCount.messages.chooseUnit')); return; }
    if (!(f.quantity >= 0)) { this.notice.say(this.transloco.translate('stockCount.messages.quantity')); return; }
    this.isBusy.set(true);
    this.service.editEntry(f.entry.entryId, { unitId: f.unitId, quantity: f.quantity, zoneId: f.zoneId }).subscribe({
      next: () => {
        this.isBusy.set(false);
        this.entryForm.set(null);
        this.notice.say(this.transloco.translate('stockCount.messages.edited'), 'success');
        this.afterEntriesChanged();
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  // ---- Review ----
  loadReview(): void {
    const s = this.session();
    if (!s || s.statusId === 1) { this.review.set([]); return; }
    this.reviewLoading.set(true);
    this.service.review(s.sessionId).subscribe({
      next: (list) => { this.review.set(list ?? []); this.reviewLoading.set(false); },
      error: (err) => { this.reviewLoading.set(false); this.showError(err); }
    });
  }

  // Recount one product: its counts in the Counts tab
  showProductCounts(productId: number): void {
    const s = this.session();
    if (!s) return;
    this.tab.set('counts');
    this.entriesLoading.set(true);
    this.service.entries(s.sessionId, { productId }).subscribe({
      next: (list) => { this.entries.set(list ?? []); this.entriesLoading.set(false); },
      error: (err) => { this.entriesLoading.set(false); this.showError(err); }
    });
  }

  statusClass(statusId: number): string {
    switch (statusId) {
      case 1: return 'bg-gray-100 text-gray-700';
      case 2: return 'bg-blue-100 text-blue-800';
      case 3: return 'bg-amber-100 text-amber-800';
      case 4: return 'bg-emerald-100 text-emerald-800';
      default: return 'bg-red-100 text-red-700';
    }
  }

  private run(request: Observable<StockCountSession>, after?: (s: StockCountSession) => void): void {
    this.isBusy.set(true);
    request.subscribe({
      next: (s) => {
        this.isBusy.set(false);
        this.show(s);
        if (this.tab() === 'review') this.loadReview();
        after?.(s);
      },
      error: (err) => { this.isBusy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function isoDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

// Text into the printout's HTML
function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
}
