import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Voucherservice } from '../../../core/services/finance/voucherservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ChequeSequence, formatChequeNo } from '../../../shared/interfaces/journal-voucher';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';

// Settings > Cheque numbers: a cheque book per bank account, added here. Automatic: a payment voucher paid by
// cheque without a number gets the next one when saved. The next number is set to the next physical cheque (a new
// cheque book, a spoiled cheque ...); a number typed on a voucher at or past it moves it past that number. An account
// without a cheque book (or removed from here) has its cheque numbers typed.
@Component({
  selector: 'app-cheque-numbers',
  imports: [TranslocoDirective, SearchSelect],
  templateUrl: './cheque-numbers.html',
  host: { class: 'block' },
})
export class ChequeNumbersPanel implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly voucherService = inject(Voucherservice);
  private readonly transloco = inject(TranslocoService);

  private all = signal<ChequeSequence[]>([]);         // every bank account cheques can be paid from
  private shown = signal<Set<number>>(new Set());      // the cheque books (set up, or added and not saved yet)
  private changed = new Set<number>();
  isSaving = signal(false);
  addId = signal<number | null>(null);

  readonly rows = computed(() => this.all().filter(r => this.shown().has(r.accountId)));
  // The accounts without a cheque book yet
  readonly addOptions = computed<SearchOption[]>(() => this.all()
    .filter(r => !this.shown().has(r.accountId))
    .map(r => ({ id: r.accountId, label: `${r.accountCode ?? ''} - ${r.accountName ?? ''}` })));

  ngOnInit(): void {
    this.load();
  }

  private load(list?: ChequeSequence[]): void {
    const apply = (res: ChequeSequence[]) => {
      this.all.set(res ?? []);
      this.shown.set(new Set((res ?? []).filter(r => r.isSetUp).map(r => r.accountId)));
      this.changed.clear();
    };
    if (list) { apply(list); return; }
    this.voucherService.chequeSequences().subscribe({
      next: apply,
      error: (err) => console.error('Failed to load the cheque numbers', err)
    });
  }

  example(r: ChequeSequence): string {
    return formatChequeNo(r.nextNumber || 1, r.digits || 0);
  }

  add(): void {
    const id = this.addId();
    if (!id) {
      this.notice.say(this.transloco.translate('settings.chequeNumbers.chooseAccount'), 'warning');
      return;
    }
    // A new cheque book: automatic, starting at 1 until the number of the first physical cheque is entered
    this.all.update(list => list.map(r => r.accountId === id && !r.isSetUp ? { ...r, isAuto: true, nextNumber: r.nextNumber || 1 } : r));
    this.shown.update(s => new Set(s).add(id));
    this.changed.add(id);
    this.addId.set(null);
  }

  async remove(r: ChequeSequence): Promise<void> {
    if (!r.isSetUp) {
      this.shown.update(s => { const n = new Set(s); n.delete(r.accountId); return n; });
      this.changed.delete(r.accountId);
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('settings.chequeNumbers.confirmDelete',
      { account: `${r.accountCode} - ${r.accountName}` }), { danger: true }))) return;
    this.voucherService.deleteChequeSequence(r.accountId).subscribe({
      next: (res) => this.load(res),
      error: (err) => this.showError(err)
    });
  }

  set<K extends 'isAuto' | 'nextNumber' | 'digits'>(accountId: number, key: K, value: ChequeSequence[K]): void {
    this.all.update(list => list.map(r => r.accountId === accountId ? { ...r, [key]: value } : r));
    this.changed.add(accountId);
  }

  save(): void {
    const list = this.rows().filter(r => this.changed.has(r.accountId));
    if (!list.length) {
      this.notice.say(this.transloco.translate('settings.chequeNumbers.nothingChanged'), 'info');
      return;
    }
    const bad = list.find(r => !(Number(r.nextNumber) >= 1));
    if (bad) {
      this.notice.say(this.transloco.translate('settings.chequeNumbers.nextRequired', { account: bad.accountCode + ' - ' + bad.accountName }), 'warning');
      return;
    }
    this.isSaving.set(true);
    this.voucherService.saveChequeSequences(list).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.load(res);
        this.notice.say(this.transloco.translate('settings.messages.saved'), 'success');
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
