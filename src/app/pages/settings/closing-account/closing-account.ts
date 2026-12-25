import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ClosingAccount, YearClosingService } from '../../../core/services/finance/yearclosingservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';

// Accounting > Settings > Year-end closing: the equity account the profit or loss of a closed year goes to
@Component({
  selector: 'app-closing-account',
  imports: [TranslocoDirective, SearchSelect, RouterLink],
  templateUrl: './closing-account.html',
  host: { class: 'block' },
})
export class ClosingAccountPanel implements OnInit {
  private readonly notice = inject(NoticeService);
  private readonly service = inject(YearClosingService);
  private readonly transloco = inject(TranslocoService);

  accounts = signal<ClosingAccount[]>([]);
  loaded = signal(false);
  selected = signal<number | null>(null);
  isSuggestion = signal(false);      // nothing saved yet: an account named retained earnings is offered
  isSaving = signal(false);

  readonly options = computed<SearchOption[]>(() => {
    const ar = this.transloco.getActiveLang() === 'ar';
    return this.accounts().map(a => ({
      id: a.accountId, label: `${a.accountCode ?? ''} - ${(ar ? a.accountNameAr || a.accountNameEn : a.accountNameEn || a.accountNameAr) ?? ''}`,
      searchText: `${a.accountNameEn ?? ''} ${a.accountNameAr ?? ''}`
    }));
  });

  ngOnInit(): void {
    this.service.accounts().subscribe({ next: (list) => this.apply(list), error: (err) => this.showError(err) });
  }

  private apply(list: ClosingAccount[]): void {
    this.accounts.set(list ?? []);
    this.loaded.set(true);
    const chosen = this.accounts().find(a => a.isChosen);
    const suggested = chosen ?? this.accounts().find(a => /retained|carried forward/i.test(a.accountNameEn ?? '') || /مرحل|محتجز|مبقا/.test(a.accountNameAr ?? ''));
    this.selected.set(suggested?.accountId ?? null);
    this.isSuggestion.set(!chosen && !!suggested);
  }

  save(): void {
    const id = this.selected();
    if (!id) {
      this.notice.say(this.transloco.translate('settings.closing.required'), 'warning');
      return;
    }
    this.isSaving.set(true);
    this.service.saveAccount(id).subscribe({
      next: (list) => {
        this.isSaving.set(false);
        this.apply(list);
        this.notice.say(this.transloco.translate('settings.messages.saved'), 'success');
      },
      error: (err) => { this.isSaving.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
