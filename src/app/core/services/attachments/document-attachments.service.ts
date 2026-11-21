import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// A file kept with a transaction (api/attachments/{docType}/{docId}): receiving, ...
export interface DocumentAttachment {
  attachmentId: number;
  docType: string;
  docId: number;
  fileName: string;
  contentType?: string | null;
  sizeBytes: number;
  uploadedByName?: string | null;
  uploadedAt: string;
}

@Injectable({ providedIn: 'root' })
export class DocumentAttachmentsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.baseUrl}/api/attachments`;

  list(docType: string, docId: number): Observable<DocumentAttachment[]> {
    return this.http.get<DocumentAttachment[]>(`${this.base}/${docType}/${docId}`);
  }

  upload(docType: string, docId: number, files: File[]): Observable<DocumentAttachment[]> {
    const form = new FormData();
    files.forEach(f => form.append('files', f, f.name));
    return this.http.post<DocumentAttachment[]>(`${this.base}/${docType}/${docId}`, form);
  }

  download(attachmentId: number): Observable<Blob> {
    return this.http.get(`${this.base}/file/${attachmentId}`, { responseType: 'blob' });
  }

  // The document's files left
  delete(attachmentId: number): Observable<DocumentAttachment[]> {
    return this.http.delete<DocumentAttachment[]>(`${this.base}/file/${attachmentId}`);
  }
}
