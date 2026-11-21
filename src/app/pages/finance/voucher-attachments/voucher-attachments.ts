import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Voucherservice } from '../../../core/services/finance/voucherservice';
import { VoucherAttachment } from '../../../shared/interfaces/journal-voucher';
import { saveBlob } from '../../../shared/utils/line-import';
import { NoticeService } from '../../../core/services/notice/notice-service';

// The files kept with a saved voucher (journal, receipt and payment vouchers): list, download, attach, delete.
// None before the voucher is saved; a cancelled voucher keeps its files (no adding or deleting).
//   <app-voucher-attachments [voucherId]="savedVoucherId()" [cancelled]="isCancelled()" />
@Component({
  selector: 'app-voucher-attachments',
  imports: [CommonModule, TranslocoDirective],
  templateUrl: './voucher-attachments.html',
  host: { class: 'block' },
})
export class VoucherAttachments {
  protected readonly notice = inject(NoticeService);
  private readonly voucherService = inject(Voucherservice);
  private readonly transloco = inject(TranslocoService);

  voucherId = input(0);
  cancelled = input(false);

  attachments = signal<VoucherAttachment[]>([]);
  isUploading = signal(false);

  constructor() {
    // Another voucher on screen: its files
    effect(() => {
      const id = this.voucherId();
      untracked(() => this.load(id));
    });
  }

  savedVoucherId(): number {
    return Number(this.voucherId()) || 0;
  }

  canAttach(): boolean {
    return this.savedVoucherId() > 0 && !this.cancelled();
  }

  private load(voucherId: number): void {
    this.attachments.set([]);
    if (!voucherId) return;
    this.voucherService.attachments(voucherId).subscribe({
      next: (res) => this.attachments.set(res ?? []),
      error: (err) => console.log('Failed to load the attachments', err)
    });
  }

  onAttachmentsChosen(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const files = Array.from(inputEl.files ?? []);
    inputEl.value = '';
    const id = this.savedVoucherId();
    if (!files.length || !id) return;
    if (!this.canAttach()) {
      this.notice.say(this.transloco.translate('voucher.attachments.cannotAttach'), 'warning');
      return;
    }
    this.isUploading.set(true);
    this.voucherService.uploadAttachments(id, files).subscribe({
      next: (res) => {
        this.isUploading.set(false);
        this.attachments.set(res ?? []);
        this.notice.say(this.transloco.translate('voucher.attachments.uploaded', { count: files.length }), 'success');
      },
      error: (err) => {
        this.isUploading.set(false);
        this.showError(err);
      }
    });
  }

  downloadAttachment(a: VoucherAttachment): void {
    this.voucherService.downloadAttachment(a.attachmentId).subscribe({
      next: (blob) => saveBlob(blob, a.fileName),
      error: (err) => this.showError(err)
    });
  }

  async deleteAttachment(a: VoucherAttachment): Promise<void> {
    if (!this.canAttach()) return;
    if (!(await this.notice.ask(this.transloco.translate('voucher.attachments.confirmDelete', { name: a.fileName }), { danger: true }))) return;
    this.voucherService.deleteAttachment(a.attachmentId).subscribe({
      next: (res) => this.attachments.set(res ?? []),
      error: (err) => this.showError(err)
    });
  }

  fileSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  fileIcon(a: VoucherAttachment): string {
    const ext = (a.fileName.split('.').pop() ?? '').toLowerCase();
    if (ext === 'pdf') return 'fa-file-pdf text-red-600';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) return 'fa-file-image text-purple-600';
    if (['doc', 'docx'].includes(ext)) return 'fa-file-word text-blue-600';
    if (['xls', 'xlsx', 'csv'].includes(ext)) return 'fa-file-excel text-green-600';
    return 'fa-file-lines text-gray-500';
  }

  private showError(err: any): void {
    if (err.status === 403) return; // already reported by the interceptor
    const message = err.error?.message || (typeof err.error === 'string' ? err.error : null);
    this.notice.say(message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
