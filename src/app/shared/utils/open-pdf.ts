import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';

// Languages supported by the backend print endpoints (api/{document}/{id}/print?lang=).
export type PrintLanguage = 'en' | 'ar';

// Shows a PDF returned by the API in a new browser tab.
// The PDF is fetched through HttpClient (so the auth cookie is sent) rather than by
// pointing the tab at the API URL. The tab is opened synchronously, inside the click,
// so pop-up blockers allow it; it is then pointed at the PDF once it arrives.
export function openPdf(request: Observable<Blob>, onError: (err: any) => void, i18n: TranslocoService): void {
  const tab = window.open('', '_blank');
  if (!tab) {
    onError({ error: { message: i18n.translate('messages.allowPopups') } });   // shown by the page, as its other errors
    return;
  }
  tab.document.title = i18n.translate('common.loading');
  tab.document.body.innerText = i18n.translate('messages.preparingDocument');

  request.subscribe({
    next: (blob) => {
      const url = URL.createObjectURL(blob);
      tab.location.href = url;
      // The viewer has loaded the PDF by then; free the memory.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    error: async (err) => {
      tab.close();
      onError(await withJsonErrorBody(err));
    }
  });
}

// With responseType 'blob' an error body ({ message }) also arrives as a Blob;
// parse it so the usual err.error.message handling works.
async function withJsonErrorBody(err: any): Promise<any> {
  if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
    try {
      const body = JSON.parse(await err.error.text());
      return new HttpErrorResponse({ error: body, status: err.status, statusText: err.statusText, url: err.url ?? undefined });
    } catch {
      // Not JSON; fall through with the original error
    }
  }
  return err;
}
