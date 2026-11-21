import { ApplicationConfig, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideTransloco, TranslocoService } from '@jsverse/transloco';
import { catchError, firstValueFrom, of } from 'rxjs';
import { TranslocoHttpLoader } from './core/i18n/transloco-loader';
import { APP_LANGUAGES, DEFAULT_LANGUAGE, LanguageService } from './core/i18n/languageservice';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideToastr } from 'ngx-toastr';
import { apiInterceptor } from './core/interceptors/api-interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideClientHydration(withEventReplay()),
    provideHttpClient(
      withFetch(),
      withInterceptors([apiInterceptor])
    ),
    provideToastr(),
    provideTransloco({
      config: {
        availableLangs: APP_LANGUAGES.map(l => l.code),
        defaultLang: DEFAULT_LANGUAGE,
        fallbackLang: DEFAULT_LANGUAGE,
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
        // A key missing from ar.json shows the English text instead of the raw key.
        missingHandler: { useFallbackTranslation: true, logMissingKey: true }
      },
      loader: TranslocoHttpLoader
    }),
    // Pick the saved language and load its file before the first render,
    // so the page never flashes raw keys or the wrong direction. A failed load
    // must not stop the app from starting; Transloco logs it and shows the keys.
    provideAppInitializer(() => {
      const lang = inject(LanguageService).init();
      return firstValueFrom(
        inject(TranslocoService).load(lang).pipe(catchError(() => of(null))),
        { defaultValue: null }
      );
    })


  ]
};
