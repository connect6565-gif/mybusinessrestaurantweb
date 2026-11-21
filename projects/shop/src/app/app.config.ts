import { ApplicationConfig, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideTransloco, TranslocoService } from '@jsverse/transloco';
import { provideToastr } from 'ngx-toastr';
import { catchError, firstValueFrom, of } from 'rxjs';
import { TranslocoHttpLoader } from '@core/i18n/transloco-loader';
import { APP_LANGUAGES, DEFAULT_LANGUAGE, LanguageService } from '@core/i18n/languageservice';
import { apiInterceptor } from '@core/interceptors/api-interceptor';
import { APP_CHANNEL } from '@core/app-channel';
import { shopRoutes } from './app.routes';

// The same HTTP, language and message setup as the back office (src/app/app.config.ts)
export const shopConfig: ApplicationConfig = {
  providers: [
    // The shop's own sign-in session (X-App: shop), separate from the back office's
    { provide: APP_CHANNEL, useValue: 'shop' },
    provideBrowserGlobalErrorListeners(),
    provideRouter(shopRoutes, withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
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
        missingHandler: { useFallbackTranslation: true, logMissingKey: true }
      },
      loader: TranslocoHttpLoader
    }),
    // The saved language is loaded before the first render (no raw keys, right direction)
    provideAppInitializer(() => {
      const lang = inject(LanguageService).init();
      return firstValueFrom(
        inject(TranslocoService).load(lang).pipe(catchError(() => of(null))),
        { defaultValue: null }
      );
    })
  ]
};
