import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Voucher } from '../../../shared/interfaces/voucher';
import { environment } from '../../environments/environment';
import { IAccount } from '../../../shared/interfaces/iaccount';
import { Costcenter } from '../../../shared/interfaces/costcenter';
import { ChequeLayout, ChequeSequence, VoucherAttachment, VoucherPaymentMethod, VoucherTypeItem } from '../../../shared/interfaces/journal-voucher';

@Injectable({
  providedIn: 'root',
})
export class Voucherservice {

  private readonly httpClient = inject(HttpClient);

  saveVoucher(voucher: Voucher): Observable<any> {
    debugger;
    return this.httpClient.post(`${environment.baseUrl}/api/vouchers`, voucher);
  }

  updateVoucher(id: number, voucher: Voucher): Observable<any> {
    return this.httpClient.put(`${environment.baseUrl}/api/vouchers/${id}`, voucher);
  }

  // Journal voucher lines from Excel: the template (every account that takes entries), and a file as rows of text
  importTemplate(lang: string): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/vouchers/import/template`, { params: { lang }, responseType: 'blob' });
  }

  importRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.httpClient.post<{ rows: string[][] }>(`${environment.baseUrl}/api/vouchers/import/read`, form);
  }

  getVoucherById(id: number): Observable<Voucher> {
    return this.httpClient.get<Voucher>(`${environment.baseUrl}/api/vouchers/${id}`);
  }

  getCostCenters(): Observable<Costcenter[]> {
    return this.httpClient.get<Costcenter[]>(`${environment.baseUrl}/api/costcenters`);
  }

  getVouchers(): Observable<Voucher[]> {
    return this.httpClient.get<Voucher[]>(`${environment.baseUrl}/api/vouchers`);
  }

  deleteVoucher(id: number): Observable<any> {
    return this.httpClient.delete(`${environment.baseUrl}/api/vouchers/${id}`);
  }

  // PDF of the voucher in the given language
  printVoucher(id: number, lang: string): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/vouchers/${id}/print`, { params: { lang }, responseType: 'blob' });
  }

  // Status 2 (Posted, read-only) / back to 1 (Saved); refused (400) for automatic or cancelled vouchers
  postVoucher(id: number): Observable<{ message: string }> {
    return this.httpClient.post<{ message: string }>(`${environment.baseUrl}/api/vouchers/${id}/post`, {});
  }

  unpostVoucher(id: number): Observable<{ message: string }> {
    return this.httpClient.post<{ message: string }>(`${environment.baseUrl}/api/vouchers/${id}/unpost`, {});
  }

  // Status 3 (cancelled); refused (400) for automatic, posted or already cancelled vouchers
  cancelVoucher(id: number): Observable<{ message: string }> {
    return this.httpClient.post<{ message: string }>(`${environment.baseUrl}/api/vouchers/${id}/cancel`, {});
  }

  voucherSearch(filters: any): Observable<any[]> {
    const formData = new FormData();

    // Mapping fields precisely to your C# VoucherSearchDto properties (case-insensitive in ASP.NET Core)
    if (filters.dateFrom) {
      formData.append('dateFrom', filters.dateFrom);
    }
    if (filters.dateTo) {
      formData.append('dateTo', filters.dateTo);
    }
    if (filters.voucherCode) {
      formData.append('voucherCode', filters.voucherCode);
    }
    // 💡 Note: Your form control name is 'description', but your C# property is 'VoucherDescription'
    if (filters.voucherDescription) {
      formData.append('voucherDescription', filters.voucherDescription);
    }
    // 'true' = automatic only, 'false' = manual only, empty = all
    if (filters.isAuto === 'true' || filters.isAuto === 'false') {
      formData.append('isAuto', filters.isAuto);
    }
    // One voucher type / period (1 Normal, 2 Opening, 3 Closing); the reference contains the text
    if (filters.voucherTypeId) formData.append('voucherTypeId', String(filters.voucherTypeId));
    if (filters.voucherPeriodId) formData.append('voucherPeriodId', String(filters.voucherPeriodId));
    if (filters.reference) formData.append('reference', filters.reference);

    // 🚀 Execute as an HTTP POST request passing the formData payload
    return this.httpClient.post<any[]>(`${environment.baseUrl}/api/vouchers/search`, formData);
  }

  getVoucherTypes(): Observable<any[]> {
    return this.httpClient.get<any[]>(`${environment.baseUrl}/api/vouchers/dropdown`);
  }
  // ---- Voucher types (Accounting > Voucher types) ----
  voucherTypeList(): Observable<VoucherTypeItem[]> {
    return this.httpClient.get<VoucherTypeItem[]>(`${environment.baseUrl}/api/vouchers/vouchertypes`);
  }

  saveVoucherType(t: VoucherTypeItem): Observable<VoucherTypeItem> {
    return t.voucherTypeId
      ? this.httpClient.put<VoucherTypeItem>(`${environment.baseUrl}/api/vouchers/vouchertypes/${t.voucherTypeId}`, t)
      : this.httpClient.post<VoucherTypeItem>(`${environment.baseUrl}/api/vouchers/vouchertypes`, t);
  }

  deleteVoucherType(id: number): Observable<{ message: string }> {
    return this.httpClient.delete<{ message: string }>(`${environment.baseUrl}/api/vouchers/vouchertypes/${id}`);
  }

  // ---- Payment methods of receipt / payment vouchers (changed in Settings) ----
  paymentMethods(): Observable<VoucherPaymentMethod[]> {
    return this.httpClient.get<VoucherPaymentMethod[]>(`${environment.baseUrl}/api/vouchers/paymentmethods`);
  }

  savePaymentMethods(methods: VoucherPaymentMethod[]): Observable<VoucherPaymentMethod[]> {
    return this.httpClient.put<VoucherPaymentMethod[]>(`${environment.baseUrl}/api/vouchers/paymentmethods`, methods);
  }

  // ---- Cheques: a payment voucher's cheque, and the cheque layout (Settings) ----
  printCheque(id: number, lang: string): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/vouchers/${id}/cheque`, { params: { lang }, responseType: 'blob' });
  }

  // The cheque book of each bank account (Settings > Cheque numbers)
  chequeSequences(): Observable<ChequeSequence[]> {
    return this.httpClient.get<ChequeSequence[]>(`${environment.baseUrl}/api/vouchers/chequesequences`);
  }

  saveChequeSequences(list: ChequeSequence[]): Observable<ChequeSequence[]> {
    return this.httpClient.put<ChequeSequence[]>(`${environment.baseUrl}/api/vouchers/chequesequences`, list);
  }

  deleteChequeSequence(accountId: number): Observable<ChequeSequence[]> {
    return this.httpClient.delete<ChequeSequence[]>(`${environment.baseUrl}/api/vouchers/chequesequences/${accountId}`);
  }

  chequeLayouts(): Observable<ChequeLayout[]> {
    return this.httpClient.get<ChequeLayout[]>(`${environment.baseUrl}/api/vouchers/chequelayouts`);
  }

  chequeLayout(id: number): Observable<ChequeLayout> {
    return this.httpClient.get<ChequeLayout>(`${environment.baseUrl}/api/vouchers/chequelayouts/${id}`);
  }

  saveChequeLayout(layout: ChequeLayout): Observable<ChequeLayout> {
    return layout.chequeLayoutId
      ? this.httpClient.put<ChequeLayout>(`${environment.baseUrl}/api/vouchers/chequelayouts/${layout.chequeLayoutId}`, layout)
      : this.httpClient.post<ChequeLayout>(`${environment.baseUrl}/api/vouchers/chequelayouts`, layout);
  }

  deleteChequeLayout(id: number): Observable<{ message: string }> {
    return this.httpClient.delete<{ message: string }>(`${environment.baseUrl}/api/vouchers/chequelayouts/${id}`);
  }

  // The scan of the real cheque behind the fields (designer and test print only)
  chequeBackground(id: number): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/vouchers/chequelayouts/${id}/background`, { responseType: 'blob' });
  }

  uploadChequeBackground(id: number, file: File): Observable<ChequeLayout> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.httpClient.post<ChequeLayout>(`${environment.baseUrl}/api/vouchers/chequelayouts/${id}/background`, form);
  }

  deleteChequeBackground(id: number): Observable<ChequeLayout> {
    return this.httpClient.delete<ChequeLayout>(`${environment.baseUrl}/api/vouchers/chequelayouts/${id}/background`);
  }

  // A cheque with sample data and every box outlined, on the layout as it is on screen
  testCheque(layout: ChequeLayout, lang: string, background: boolean): Observable<Blob> {
    return this.httpClient.post(`${environment.baseUrl}/api/vouchers/chequelayouts/test`, layout,
      { params: { lang, background: String(background) }, responseType: 'blob' });
  }

  // ---- Attachments: files kept with a saved voucher ----
  attachments(voucherId: number): Observable<VoucherAttachment[]> {
    return this.httpClient.get<VoucherAttachment[]>(`${environment.baseUrl}/api/vouchers/${voucherId}/attachments`);
  }

  uploadAttachments(voucherId: number, files: File[]): Observable<VoucherAttachment[]> {
    const form = new FormData();
    files.forEach(f => form.append('files', f, f.name));
    return this.httpClient.post<VoucherAttachment[]>(`${environment.baseUrl}/api/vouchers/${voucherId}/attachments`, form);
  }

  downloadAttachment(attachmentId: number): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/vouchers/attachments/${attachmentId}`, { responseType: 'blob' });
  }

  // The voucher's files left
  deleteAttachment(attachmentId: number): Observable<VoucherAttachment[]> {
    return this.httpClient.delete<VoucherAttachment[]>(`${environment.baseUrl}/api/vouchers/attachments/${attachmentId}`);
  }

  getVoucherStatus(): Observable<any[]> {
    return this.httpClient.get<any[]>(`${environment.baseUrl}/api/vouchers/voucherstatus`);
  }
}
