import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Translation, TranslocoLoader } from '@jsverse/transloco';

// Loads public/i18n/{lang}.json. The files are served as static assets, so a label can be
// changed by editing the JSON - no code change or rebuild of the app bundle is needed.
// (During SSR Angular resolves the relative URL against the incoming request.)
@Injectable({ providedIn: 'root' })
export class TranslocoHttpLoader implements TranslocoLoader {
  private readonly http = inject(HttpClient);

  getTranslation(lang: string) {
    return this.http.get<Translation>(`/i18n/${lang}.json`);
  }
}
