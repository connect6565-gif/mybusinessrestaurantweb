import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { LandedCostService } from '../../../core/services/purchasing/landedcostservice';
import { ALLOCATION_METHODS, CostOverheadType, PostingAccount } from '../../../shared/interfaces/landed-cost';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';

// Purchasing > Cost overhead types: freight, customs, insurance, clearing, bank charges ... Each type has the GL account
// its amounts are credited to when a landed cost is posted to accounting (a cost can name another one, e.g. the
// clearing agent's), and how it is spread over the received items by default (changeable on the landed cost).
// Rows are edited in place and saved one by one; a used type is made inactive instead of deleted.
@Component({
  selector: 'app-overheadtypes',
  imports: [ToolbarBack, TranslocoDirective, SearchSelect],
  templateUrl: './overheadtypes.html',
})
export class OverheadTypes implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(LandedCostService);
  private readonly transloco = inject(TranslocoService);

  readonly methods = ALLOCATION_METHODS;
  readonly list = signal<CostOverheadType[]>([]);
  readonly draft = signal<CostOverheadType>(this.empty());
  readonly accounts = signal<PostingAccount[]>([]);
  readonly busy = signal(false);

  readonly accountOptions = computed<SearchOption[]>(() =>
    this.accounts().map(a => ({ id: a.accountId, label: `${a.accountCode ?? ''} - ${a.accountName ?? ''}` })));

  private empty(): CostOverheadType {
    return { overheadTypeId: 0, nameEn: '', nameAr: '', accountId: null, allocationMethod: 'VALUE', isActive: true, sortOrder: 0 };
  }

  ngOnInit(): void {
    this.service.overheadTypes().subscribe({ next: (l) => this.list.set(l ?? []), error: (e) => this.showError(e) });
    this.service.postingAccounts().subscribe({ next: (l) => this.accounts.set(l ?? []), error: (e) => this.showError(e) });
  }

  set<K extends keyof CostOverheadType>(id: number, field: K, value: CostOverheadType[K]): void {
    if (!id) { this.draft.update(c => ({ ...c, [field]: value })); return; }
    this.list.update(list => list.map(c => c.overheadTypeId === id ? { ...c, [field]: value } : c));
  }

  save(c: CostOverheadType): void {
    if (!(c.nameEn ?? '').trim() && !(c.nameAr ?? '').trim()) {
      this.notice.say(this.transloco.translate('overheadTypes.nameRequired'), 'warning');
      return;
    }
    this.run(this.service.saveOverheadType({ ...c, sortOrder: Number(c.sortOrder) || 0 }), (list) => {
      this.list.set(list);
      if (!c.overheadTypeId) this.draft.set(this.empty());
      this.notice.say(this.transloco.translate(c.accountId ? 'overheadTypes.saved' : 'overheadTypes.savedNoAccount'), c.accountId ? 'success' : 'warning');
    });
  }

  async remove(c: CostOverheadType): Promise<void> {
    if (c.usedCount) return;
    if (!(await this.notice.ask(this.transloco.translate('overheadTypes.confirmDelete', { name: c.name ?? c.nameEn ?? c.nameAr }), { danger: true }))) return;
    this.run(this.service.deleteOverheadType(c.overheadTypeId), (list) => this.list.set(list));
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
