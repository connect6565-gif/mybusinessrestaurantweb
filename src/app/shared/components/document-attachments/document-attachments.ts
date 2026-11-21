import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DocumentAttachment, DocumentAttachmentsService } from '../../../core/services/attachments/document-attachments.service';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { saveBlob } from '../../utils/line-import';

// The files kept with a saved transaction (receiving, ...): list, download, attach, delete.
// None before the document is saved; a cancelled document (locked) keeps its files: nothing added or deleted.
//   <app-document-attachments docType="receiving" [docId]="savedId()" [locked]="isCancelled()" />
@Component({
  selector: 'app-document-attachments',
  imports: [CommonModule, TranslocoDirective],
  templateUrl: './document-attachments.html',
  host: { class: 'block' },
})
export class DocumentAttachments {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(DocumentAttachmentsService);
  private readonly transloco = inject(TranslocoService);

  docType = input.required<string>();
  docId = input(0);
  locked = input(false);

  attachments = signal<DocumentAttachment[]>([]);
  isUploading = signal(false);

  constructor() {
    // Another document on screen: its files
    effect(() => {
      const type = this.docType();
      const id = this.docId();
      untracked(() => this.load(type, id));
    });
  }

  savedId(): number {
    return Number(this.docId()) || 0;
  }

  canAttach(): boolean {
    return this.savedId() > 0 && !this.locked();
  }

  private load(type: string, id: number): void {
    this.attachments.set([]);
    if (!id) return;
    this.service.list(type, id).subscribe({
      next: (res) => this.attachments.set(res ?? []),
      error: (err) => console.log('Failed to load the attachments', err)
    });
  }

  onAttachmentsChosen(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const files = Array.from(inputEl.files ?? []);
    inputEl.value = '';
    const id = this.savedId();
    if (!files.length || !id) return;
    if (!this.canAttach()) {
      this.notice.say(this.transloco.translate('attachments.cannotAttach'), 'warning');
      return;
    }
    this.isUploading.set(true);
    this.service.upload(this.docType(), id, files).subscribe({
      next: (res) => {
        this.isUploading.set(false);
        this.attachments.set(res ?? []);
        this.notice.say(this.transloco.translate('attachments.uploaded', { count: files.length }), 'success');
      },
      error: (err) => {
        this.isUploading.set(false);
        this.showError(err);
      }
    });
  }

  downloadAttachment(a: DocumentAttachment): void {
    this.service.download(a.attachmentId).subscribe({
      next: (blob) => saveBlob(blob, a.fileName),
      error: (err) => this.showError(err)
    });
  }

  async deleteAttachment(a: DocumentAttachment): Promise<void> {
    if (!this.canAttach()) return;
    if (!(await this.notice.ask(this.transloco.translate('attachments.confirmDelete', { name: a.fileName }), { danger: true }))) return;
    this.service.delete(a.attachmentId).subscribe({
      next: (res) => this.attachments.set(res ?? []),
      error: (err) => this.showError(err)
    });
  }

  fileSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  fileIcon(a: DocumentAttachment): string {
    const ext = (a.fileName.split('.').pop() ?? '').toLowerCase();
    if (ext === 'pdf') return 'fa-file-pdf text-red-600';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) return 'fa-file-image text-purple-600';
    if (['doc', 'docx'].includes(ext)) return 'fa-file-word text-blue-600';
    if (['xls', 'xlsx', 'csv'].includes(ext)) return 'fa-file-excel text-green-600';
    return 'fa-file-lines text-gray-500';
  }

  private showError(err: any): void {
    if (err?.status === 403) return; // already reported by the interceptor
    const message = err?.error?.message || (typeof err?.error === 'string' ? err.error : null);
    this.notice.say(message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
