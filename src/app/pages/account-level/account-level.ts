import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Accountlevelservice } from '../../core/services/finance/accountlevelservice';
import { AccountLevelItem } from '../../shared/interfaces/account-level';

import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';
import { showFormProblems } from '@shared/utils/form-problems';
// Accounting > Account Levels: the levels of the chart of accounts and the digits each adds to an
// account code (1 / 2 / 2 / 4 gives 1, 101, 10101, 101010001). The accounts of the last level are the
// posting accounts (vouchers). As long as no account is used (on a voucher, linked, with a balance):
//   - a level can be added at the end (if the current last level's accounts are not used)
//   - the last level can be deleted, its accounts with it (if none of them is used)
// A level's code length is fixed once accounts are on it.
@Component({
  selector: 'app-account-level',
  imports: [ToolbarBack, CommonModule, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './account-level.html',
  styleUrl: './account-level.css',
})
export class AccountLevel implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Accountlevelservice);
  private readonly fb = inject(FormBuilder);
  private readonly transloco = inject(TranslocoService);

  levels = signal<AccountLevelItem[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);

  // null = adding the next level
  editingId = signal<number | null>(null);

  form = this.fb.nonNullable.group({
    levelName: ['', [Validators.required, Validators.maxLength(50)]],
    codeLength: [2, [Validators.required, Validators.min(1), Validators.max(8)]],
  });

  readonly lastLevelId = computed(() => this.levels().reduce((max, l) => Math.max(max, l.levelId), 0));
  readonly nextLevelId = computed(() => this.lastLevelId() + 1);
  readonly editing = computed(() => this.levels().find(l => l.levelId === this.editingId()) ?? null);
  readonly lastLevel = computed(() => this.levels().find(l => l.levelId === this.lastLevelId()) ?? null);

  // A new level becomes the posting level, so the last level's accounts must not be in use
  readonly canAdd = computed(() => (this.lastLevel()?.usedAccountCount ?? 0) === 0);

  // Example codes, level by level: the first child at every level
  readonly examples = computed(() => {
    const map = new Map<number, string>();
    let code = '';
    for (const l of [...this.levels()].sort((a, b) => a.levelId - b.levelId)) {
      code += '1'.padStart(Math.max(l.codeLength, 1), '0');
      map.set(l.levelId, code);
    }
    return map;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.service.getAll().subscribe({
      next: (list) => {
        this.isLoading.set(false);
        this.levels.set([...list].sort((a, b) => a.levelId - b.levelId));
        if (this.editingId() === null) this.newLevel();
      },
      error: (err) => {
        this.isLoading.set(false);
        this.showError(err);
      }
    });
  }

  newLevel(): void {
    this.editingId.set(null);
    this.form.controls.codeLength.enable();
    this.form.reset({
      levelName: this.transloco.translate('accountLevel.defaultName', { number: this.nextLevelId() }),
      codeLength: 2,
    });
  }

  edit(level: AccountLevelItem): void {
    this.editingId.set(level.levelId);
    this.form.reset({ levelName: level.levelName, codeLength: level.codeLength });
    // The code length is fixed once accounts use the level (the API refuses it too)
    if (level.accountCount > 0) this.form.controls.codeLength.disable();
    else this.form.controls.codeLength.enable();
  }

  async save(): Promise<void> {
    if (this.isSaving()) return;
    if (this.form.invalid) {
      showFormProblems(this.notice, this.transloco, this.form);   // names each missing / wrong field
      return;
    }
    const v = this.form.getRawValue();
    const id = this.editingId();

    // A new last level becomes the posting level: the accounts of the current last level
    // would no longer be offered on vouchers until accounts are added under them
    if (id === null) {
      if (!this.canAdd()) {
        this.notice.say(this.addBlockedHint(), 'warning');
        return;
      }
      const last = this.lastLevel();
      const key = last && last.accountCount > 0 ? 'accountLevel.messages.confirmAddPosting' : 'accountLevel.messages.confirmAdd';
      if (!(await this.notice.ask(this.transloco.translate(key, {
        number: this.nextLevelId(), last: last?.levelId ?? 0, count: last?.accountCount ?? 0
      })))) return;
    }

    const request = id === null
      ? this.service.insert(v.levelName.trim(), v.codeLength)
      : this.service.update(id, v.levelName.trim(), v.codeLength);

    this.isSaving.set(true);
    request.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.editingId.set(null);
        this.load();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  addBlockedHint(): string {
    const last = this.lastLevel();
    return this.transloco.translate('accountLevel.hints.addBlocked', { level: last?.levelId ?? 0, count: last?.usedAccountCount ?? 0 });
  }

  // The last level, not the only one, none of its accounts used (they are deleted with it)
  canDelete(level: AccountLevelItem): boolean {
    return level.levelId === this.lastLevelId() && level.usedAccountCount === 0 && this.levels().length > 1;
  }

  // Why the delete button is off
  deleteHint(level: AccountLevelItem): string {
    if (this.levels().length <= 1) return this.transloco.translate('accountLevel.hints.onlyLevel');
    if (level.levelId !== this.lastLevelId()) return this.transloco.translate('accountLevel.hints.notLast');
    if (level.usedAccountCount > 0) return this.transloco.translate('accountLevel.hints.accountsUsed', { count: level.usedAccountCount });
    return this.transloco.translate('common.delete');
  }

  async remove(level: AccountLevelItem): Promise<void> {
    if (!this.canDelete(level)) return;
    const key = level.accountCount > 0 ? 'accountLevel.messages.confirmDeleteWithAccounts' : 'accountLevel.messages.confirmDelete';
    if (!(await this.notice.ask(this.transloco.translate(key, { name: level.levelName, count: level.accountCount })))) return;
    this.service.delete(level.levelId).subscribe({
      next: () => {
        if (this.editingId() === level.levelId) this.editingId.set(null);
        this.load();
      },
      error: (err) => this.showError(err)
    });
  }

  invalid(control: 'levelName' | 'codeLength'): boolean {
    const c = this.form.controls[control];
    return c.invalid && c.touched;
  }

  private showError(err: any): void {
    if (err.status === 403) return; // already reported by the interceptor
    const message = err.error?.message || (typeof err.error === 'string' ? err.error : null);
    this.notice.say(message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
