import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Voucherservice } from '../../../core/services/finance/voucherservice';
import { Accountservice } from '../../../core/services/finance/accountservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { CHEQUE_DATE_FORMATS, CHEQUE_FIELD_TYPES, ChequeField, ChequeFieldType, ChequeLayout } from '../../../shared/interfaces/journal-voucher';
import { IAccount } from '../../../shared/interfaces/iaccount';
import { leafAccounts } from '../../../shared/utils/leaf-accounts';
import { openPdf } from '../../../shared/utils/open-pdf';
import { MultiSelect, MultiSelectOption } from '../../../shared/components/multi-select/multi-select';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Accounting > Settings > Cheque layouts: the user designs each bank's cheque as the physical form is. A layout has
// the cheque's size and the fields printed on it (date, or day / month / year in boxes, payee, amount, amount in
// words, A/C payee crossing, cheque no., voucher code, description, company, currency, fixed text). The fields are
// dragged and resized on the picture of the cheque (millimetres from its top-left corner), over a scan of the real
// cheque when one is uploaded. A layout is used by the bank accounts linked to it; the other cheques use the default.
// The test print (sample data, boxes outlined) is laid over a real cheque to check the positions.
const ACCOUNT_TYPE_BANK = 1;
const PT_TO_MM = 0.3528;

interface Drag { kind: 'move' | 'size'; id: string; startX: number; startY: number; x: number; y: number; w: number; h: number; }

@Component({
  selector: 'app-chequelayouts',
  imports: [ToolbarBack, TranslocoDirective, MultiSelect],
  templateUrl: './chequelayouts.html',
})
export class ChequeLayouts implements OnInit, OnDestroy {
  protected readonly notice = inject(NoticeService);
  private readonly voucherService = inject(Voucherservice);
  private readonly accountService = inject(Accountservice);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  readonly fieldTypes = CHEQUE_FIELD_TYPES;
  readonly dateFormats = CHEQUE_DATE_FORMATS;
  readonly zooms = [3, 4, 5, 6];

  layouts = signal<ChequeLayout[]>([]);
  layout = signal<ChequeLayout | null>(null);       // the one being designed (a copy until saved)
  dirty = signal(false);
  selectedId = signal<string | null>(null);
  zoom = signal(4);                                 // screen pixels per millimetre
  showBackground = signal(true);
  backgroundUrl = signal<string | null>(null);
  isSaving = signal(false);
  testWithBackground = signal(true);

  private accounts = signal<IAccount[]>([]);
  private drag: Drag | null = null;

  readonly selected = computed(() => this.layout()?.fields.find(f => f.id === this.selectedId()) ?? null);

  // The bank accounts a layout can be used for (posting accounts of the type Bank; any posting account when none)
  readonly accountOptions = computed<MultiSelectOption[]>(() => {
    const postable = leafAccounts(this.accounts());
    const banks = postable.filter(a => Number(a.accountTypeId) === ACCOUNT_TYPE_BANK);
    const own = new Set(this.layout()?.accountIds ?? []);
    const list = (banks.length ? banks : postable).concat(this.accounts().filter(a => own.has(a.accountId) && !banks.includes(a)));
    return [...new Map(list.map(a => [a.accountId, a])).values()].map(a => ({ id: a.accountId, label: this.accountLabel(a) }));
  });

  ngOnInit(): void {
    this.accountService.getAll().subscribe({ next: (res) => this.accounts.set(res ?? []), error: () => { } });
    this.loadList(null);
  }

  ngOnDestroy(): void {
    this.setBackgroundUrl(null);
  }

  // ---- Layouts ----
  private loadList(selectId: number | null): void {
    this.voucherService.chequeLayouts().subscribe({
      next: (list) => {
        this.layouts.set(list ?? []);
        const id = selectId ?? list.find(l => l.isDefault)?.chequeLayoutId ?? list[0]?.chequeLayoutId ?? null;
        if (id) this.open(id); else this.newLayout();
      },
      error: (err) => this.showError(err)
    });
  }

  async choose(id: number): Promise<void> {
    if (this.dirty() && !(await this.notice.ask(this.transloco.translate('chequeLayouts.messages.discard')))) return;
    this.open(id);
  }

  private open(id: number): void {
    this.voucherService.chequeLayout(id).subscribe({
      next: (l) => {
        this.layout.set(this.copy(l));
        this.dirty.set(false);
        this.selectedId.set(null);
        this.loadBackground();
      },
      error: (err) => this.showError(err)
    });
  }

  async newLayout(): Promise<void> {
    if (this.dirty() && !(await this.notice.ask(this.transloco.translate('chequeLayouts.messages.discard')))) return;
    this.layout.set({
      chequeLayoutId: 0, name: '', widthMm: 175, heightMm: 80, offsetXMm: 0, offsetYMm: 0, fontSize: 11,
      isDefault: this.layouts().length === 0, isActive: true, hasBackground: false, accountIds: [],
      fields: [
        this.newField('date', 130, 8), this.newField('payee', 22, 22), this.newField('words', 22, 32),
        this.newField('amount', 135, 40),
      ],
    });
    this.dirty.set(true);
    this.selectedId.set(null);
    this.setBackgroundUrl(null);
  }

  duplicate(): void {
    const l = this.layout();
    if (!l) return;
    this.layout.set({ ...this.copy(l), chequeLayoutId: 0, name: l.name + ' (2)', isDefault: false, hasBackground: false, accountIds: [] });
    this.dirty.set(true);
    this.setBackgroundUrl(null);
  }

  save(): void {
    const l = this.layout();
    if (!l || this.isSaving()) return;
    if (!l.name.trim()) {
      this.notice.say(this.transloco.translate('chequeLayouts.messages.nameRequired'), 'warning');
      return;
    }
    this.isSaving.set(true);
    this.voucherService.saveChequeLayout(l).subscribe({
      next: (saved) => {
        this.isSaving.set(false);
        this.dirty.set(false);
        this.notice.say(this.transloco.translate('chequeLayouts.messages.saved'), 'success');
        this.loadList(saved.chequeLayoutId);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  async remove(): Promise<void> {
    const l = this.layout();
    if (!l) return;
    if (!l.chequeLayoutId) { this.dirty.set(false); this.loadList(null); return; }
    if (!(await this.notice.ask(this.transloco.translate('chequeLayouts.messages.confirmDelete', { name: l.name }), { danger: true }))) return;
    this.voucherService.deleteChequeLayout(l.chequeLayoutId).subscribe({
      next: () => { this.dirty.set(false); this.loadList(null); },
      error: (err) => this.showError(err)
    });
  }

  test(): void {
    const l = this.layout();
    if (!l) return;
    openPdf(this.voucherService.testCheque(l, this.language.current(), this.testWithBackground() && !!l.hasBackground),
      (err) => this.showError(err), this.transloco);
  }

  setLayout<K extends keyof ChequeLayout>(key: K, value: ChequeLayout[K]): void {
    this.layout.update(l => l ? { ...l, [key]: value } : l);
    this.dirty.set(true);
  }

  setLayoutNumber(key: 'widthMm' | 'heightMm' | 'offsetXMm' | 'offsetYMm' | 'fontSize', raw: string): void {
    const v = Number(raw);
    if (!Number.isNaN(v)) this.setLayout(key, v);
  }

  setAccounts(ids: (string | number)[]): void {
    this.setLayout('accountIds', ids.map(Number));
  }

  // ---- Background (a scan of the cheque) ----
  onBackgroundChosen(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const l = this.layout();
    if (!file || !l?.chequeLayoutId) return;
    this.voucherService.uploadChequeBackground(l.chequeLayoutId, file).subscribe({
      next: () => { this.setLayoutQuiet('hasBackground', true); this.loadBackground(); },
      error: (err) => this.showError(err)
    });
  }

  removeBackground(): void {
    const l = this.layout();
    if (!l?.chequeLayoutId) return;
    this.voucherService.deleteChequeBackground(l.chequeLayoutId).subscribe({
      next: () => { this.setLayoutQuiet('hasBackground', false); this.setBackgroundUrl(null); },
      error: (err) => this.showError(err)
    });
  }

  private loadBackground(): void {
    const l = this.layout();
    this.setBackgroundUrl(null);
    if (!l?.chequeLayoutId || !l.hasBackground) return;
    this.voucherService.chequeBackground(l.chequeLayoutId).subscribe({
      next: (blob) => this.setBackgroundUrl(URL.createObjectURL(blob)),
      error: () => this.setBackgroundUrl(null)
    });
  }

  private setBackgroundUrl(url: string | null): void {
    const old = this.backgroundUrl();
    if (old) URL.revokeObjectURL(old);
    this.backgroundUrl.set(url);
  }

  private setLayoutQuiet<K extends keyof ChequeLayout>(key: K, value: ChequeLayout[K]): void {
    this.layout.update(l => l ? { ...l, [key]: value } : l);
  }

  // ---- Fields ----
  addField(type: string): void {
    if (!type) return;
    const f = this.newField(type as ChequeFieldType, 5, 5);
    this.layout.update(l => l ? { ...l, fields: [...l.fields, f] } : l);
    this.selectedId.set(f.id);
    this.dirty.set(true);
  }

  removeField(): void {
    const id = this.selectedId();
    if (!id) return;
    this.layout.update(l => l ? { ...l, fields: l.fields.filter(f => f.id !== id) } : l);
    this.selectedId.set(null);
    this.dirty.set(true);
  }

  duplicateField(): void {
    const f = this.selected();
    if (!f) return;
    const copy = { ...f, id: this.nextId(), x: f.x + 3, y: f.y + 3 };
    this.layout.update(l => l ? { ...l, fields: [...l.fields, copy] } : l);
    this.selectedId.set(copy.id);
    this.dirty.set(true);
  }

  setField<K extends keyof ChequeField>(key: K, value: ChequeField[K]): void {
    const id = this.selectedId();
    this.layout.update(l => l ? { ...l, fields: l.fields.map(f => f.id === id ? this.fit({ ...f, [key]: value }, l) : f) } : l);
    this.dirty.set(true);
  }

  setFieldNumber(key: 'x' | 'y' | 'w' | 'h' | 'letterSpacing', raw: string): void {
    const v = Number(raw);
    if (!Number.isNaN(v)) this.setField(key, v);
  }

  setFieldFont(raw: string): void {
    const v = Number(raw);
    this.setField('fontSize', raw === '' || !v ? null : v);
  }

  private newField(type: ChequeFieldType, x: number, y: number): ChequeField {
    const size: Partial<Record<ChequeFieldType, [number, number]>> = {
      date: [40, 7], day: [10, 7], month: [10, 7], year: [14, 7], payee: [140, 7], amount: [36, 7], words: [110, 14],
      acPayee: [40, 8], description: [100, 7], company: [70, 7],
    };
    const [w, h] = size[type] ?? [40, 7];
    return {
      id: this.nextId(), type, x, y, w, h,
      bold: ['date', 'payee', 'amount', 'acPayee'].includes(type),
      align: ['amount', 'acPayee', 'day', 'month', 'year'].includes(type) ? 'center' : 'start',
      letterSpacing: ['day', 'month', 'year'].includes(type) ? 0.5 : 0,
      lang: 'auto', format: 'dd-MM-yyyy', stars: type === 'amount', lines: type === 'acPayee',
      fontSize: type === 'acPayee' ? 8 : null, text: type === 'text' ? this.transloco.translate('chequeLayouts.sampleText') : null,
    };
  }

  private nextId(): string {
    const used = new Set(this.layout()?.fields.map(f => f.id) ?? []);
    let n = used.size + 1;
    while (used.has('f' + n)) n++;
    return 'f' + n;
  }

  // A field stays on the cheque
  private fit(f: ChequeField, l: ChequeLayout): ChequeField {
    const w = Math.min(Math.max(f.w, 3), l.widthMm);
    const h = Math.min(Math.max(f.h, 3), l.heightMm);
    return { ...f, w, h, x: Math.min(Math.max(f.x, 0), l.widthMm - w), y: Math.min(Math.max(f.y, 0), l.heightMm - h) };
  }

  // ---- Dragging on the picture of the cheque ----
  startDrag(event: PointerEvent, f: ChequeField, kind: 'move' | 'size'): void {
    event.preventDefault();
    event.stopPropagation();
    this.selectedId.set(f.id);
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    this.drag = { kind, id: f.id, startX: event.clientX, startY: event.clientY, x: f.x, y: f.y, w: f.w, h: f.h };
  }

  onDrag(event: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    const step = event.shiftKey ? 1 : 0.5;
    const snap = (v: number) => Math.round(v / step) * step;
    const dx = (event.clientX - d.startX) / this.zoom();
    const dy = (event.clientY - d.startY) / this.zoom();
    this.layout.update(l => l ? {
      ...l,
      fields: l.fields.map(f => f.id !== d.id ? f : this.fit(d.kind === 'move'
        ? { ...f, x: snap(d.x + dx), y: snap(d.y + dy) }
        : { ...f, w: snap(d.w + dx), h: snap(d.h + dy) }, l))
    } : l);
    this.dirty.set(true);
  }

  endDrag(): void {
    this.drag = null;
  }

  // Arrows move the chosen field (0.5 mm, Shift: 5 mm); Delete removes it
  onKey(event: KeyboardEvent): void {
    const f = this.selected();
    if (!f) return;
    const step = event.shiftKey ? 5 : 0.5;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      this.setField('x', +(f.x + dx).toFixed(1));
      this.setField('y', +(f.y + dy).toFixed(1));
    } else if (event.key === 'Delete') {
      event.preventDefault();
      this.removeField();
    }
  }

  // ---- What the boxes show (sample data, as on the test print) ----
  preview(f: ChequeField): string {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0'), mm = String(today.getMonth() + 1).padStart(2, '0'), yyyy = String(today.getFullYear());
    const arabic = f.lang === 'ar' || (f.lang !== 'en' && this.language.current() === 'ar');
    const date = (f.format ?? 'dd-MM-yyyy').replace('dd', dd).replace('MM', mm).replace('yyyy', yyyy);
    const values: Record<ChequeFieldType, string> = {
      date, day: dd, month: mm, year: yyyy,
      payee: this.transloco.translate('chequeLayouts.sample.payee'),
      amount: f.stars ? '**12,345.750**' : '12,345.750',
      words: arabic ? 'فقط اثنا عشر ألف وثلاثمائة وخمسة وأربعون دينار كويتي وسبعمائة وخمسون فلس لا غير'
        : 'Twelve thousand three hundred forty-five Kuwaiti Dinar and seven hundred fifty Fils only',
      acPayee: f.text || (arabic ? 'يصرف للمستفيد الأول' : 'A/C PAYEE ONLY'),
      chequeNo: '004512', voucherCode: 'PV-' + yyyy + '-000001',
      description: this.transloco.translate('chequeLayouts.sample.description'),
      company: this.transloco.translate('chequeLayouts.sample.company'),
      currency: 'KWD', text: f.text ?? '',
    };
    const v = values[f.type] ?? '';
    return v ? (f.prefix ?? '') + v + (f.suffix ?? '') : v;
  }

  isArabicText(s: string): boolean {
    return /[؀-ۿ]/.test(s);
  }

  // Font size on screen: points -> millimetres -> pixels
  fontPx(f: ChequeField): number {
    return (f.fontSize || this.layout()?.fontSize || 11) * PT_TO_MM * this.zoom();
  }

  usesLang(f: ChequeField): boolean { return f.type === 'words' || f.type === 'acPayee'; }

  private accountLabel(a: IAccount): string {
    const name = this.language.current() === 'ar' ? (a.accountNameAr || a.accountNameEn) : (a.accountNameEn || a.accountNameAr);
    return `${a.accountCode ?? ''} - ${name ?? ''}`;
  }

  private copy(l: ChequeLayout): ChequeLayout {
    return { ...l, accountIds: [...(l.accountIds ?? [])], fields: (l.fields ?? []).map(f => ({ ...f })) };
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
