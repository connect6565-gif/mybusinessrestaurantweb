import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { AssetService } from '../../../core/services/asset/assetservice';
import { AssetAccountOption, AssetCategory, AssetSettings } from '../../../shared/interfaces/asset';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { CodeSearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

type AccountKey = 'assetAccountId' | 'accumulatedAccountId' | 'expenseAccountId';

// Fixed assets > setup: the asset categories (the default method and useful life of their assets, and the accounts
// they post to), edited in the table (the first row adds one), and the gain / loss on disposal accounts.
@Component({
  selector: 'app-assetsetup',
  imports: [ToolbarBack, SearchSelect, CodeSearchOptionsPipe, TranslocoDirective],
  templateUrl: './assetsetup.html',
})
export class AssetSetupPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AssetService);
  private readonly transloco = inject(TranslocoService);

  readonly accountKeys: AccountKey[] = ['assetAccountId', 'accumulatedAccountId', 'expenseAccountId'];
  rows = signal<AssetCategory[]>([]);
  newRow = signal<AssetCategory>(this.blank());
  accounts = signal<AssetAccountOption[]>([]);
  settings = signal<AssetSettings>({ gainAccountId: null, lossAccountId: null });
  busy = signal(false);
  loading = signal(false);

  readonly tableRows = computed(() => [this.newRow(), ...this.rows()]);

  ngOnInit(): void {
    this.load();
    this.service.setupAccountOptions().subscribe({ next: l => this.accounts.set(l ?? []), error: () => {} });
    this.service.settings().subscribe({ next: s => this.settings.set(s), error: err => this.showError(err) });
  }

  private blank(): AssetCategory {
    return { categoryId: 0, code: '', nameEn: '', nameAr: '', method: 'SL', usefulLifeMonths: 60, decliningRate: null,
      assetAccountId: null, accumulatedAccountId: null, expenseAccountId: null, isActive: true };
  }

  load(): void {
    this.loading.set(true);
    this.service.categories().subscribe({
      next: (list) => { this.rows.set(list ?? []); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  set(id: number, field: keyof AssetCategory, value: unknown): void {
    if (id === 0) {
      this.newRow.update(r => ({ ...r, [field]: value }));
      return;
    }
    this.rows.update(list => list.map(r => r.categoryId === id ? { ...r, [field]: value } : r));
  }

  save(row: AssetCategory): void {
    const problems: string[] = [];
    if (!row.nameEn?.trim() && !row.nameAr?.trim()) problems.push(this.transloco.translate('assets.setup.nameRequired'));
    if (!(row.usefulLifeMonths >= 1 && row.usefulLifeMonths <= 1200)) problems.push(this.transloco.translate('assets.messages.lifeRange'));
    if (row.method === 'DB' && !(Number(row.decliningRate) > 0 && Number(row.decliningRate) <= 100))
      problems.push(this.transloco.translate('assets.messages.rateRequired'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('assets.messages.checkTitle'), null, problems);
      return;
    }
    this.run(this.service.saveCategory(row), row.categoryId === 0);
  }

  async remove(row: AssetCategory): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('assets.setup.confirmDelete', { name: row.nameEn || row.nameAr || row.code }), { danger: true }))) return;
    this.run(this.service.deleteCategory(row.categoryId), false);
  }

  private run(request: Observable<AssetCategory[]>, clearNew: boolean): void {
    this.busy.set(true);
    request.subscribe({
      next: (list) => {
        this.busy.set(false);
        this.rows.set(list ?? []);
        if (clearNew) this.newRow.set(this.blank());
        this.notice.say(this.transloco.translate('assets.setup.saved'), 'success');
      },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  setSetting(key: keyof AssetSettings, id: number | null): void {
    this.settings.update(s => ({ ...s, [key]: id }));
  }

  saveSettings(): void {
    this.busy.set(true);
    this.service.saveSettings(this.settings()).subscribe({
      next: (s) => { this.busy.set(false); this.settings.set(s); this.notice.say(this.transloco.translate('assets.setup.settingsSaved'), 'success'); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
