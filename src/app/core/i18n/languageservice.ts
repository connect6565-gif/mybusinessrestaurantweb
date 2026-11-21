import { computed, DOCUMENT, inject, Injectable, REQUEST, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

export type AppLanguage = 'en' | 'ar';
export type TextDirection = 'ltr' | 'rtl';

export interface LanguageOption {
  code: AppLanguage;
  label: string; // shown in its own language, so users can always find theirs
}

export const APP_LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية' },
];

export const DEFAULT_LANGUAGE: AppLanguage = 'en';

// Not "lang" (MyBusiness's): cookies are shared by every port of a host, so on one machine the two systems would
// switch each other's language
const COOKIE_NAME = 'rest_lang';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // one year

// Owns the current UI language: the Transloco active language, the <html lang/dir>
// attributes that switch the layout between LTR and RTL, and the cookie that remembers
// the choice. A cookie (not localStorage) lets server-side rendering pick the same language.
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly transloco = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly request = inject(REQUEST, { optional: true });

  readonly languages = APP_LANGUAGES;
  readonly current = signal<AppLanguage>(DEFAULT_LANGUAGE);
  readonly dir = computed<TextDirection>(() => (this.current() === 'ar' ? 'rtl' : 'ltr'));
  readonly isRtl = computed(() => this.dir() === 'rtl');

  // Called once at startup; returns the language so its translations can be preloaded.
  init(): AppLanguage {
    const lang = this.readCookie() ?? DEFAULT_LANGUAGE;
    this.apply(lang);
    return lang;
  }

  setLanguage(lang: AppLanguage): void {
    if (lang === this.current()) return;
    this.writeCookie(lang);
    this.apply(lang);
  }

  private apply(lang: AppLanguage): void {
    this.current.set(lang);
    this.transloco.setActiveLang(lang);
    const html = this.document.documentElement;
    html.setAttribute('lang', lang);
    html.setAttribute('dir', this.dir());
  }

  private readCookie(): AppLanguage | null {
    // In the browser read document.cookie; during SSR read the incoming request's header.
    const cookies = this.request?.headers.get('cookie') ?? this.document.cookie ?? '';
    const match = cookies.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
    const value = match?.[1];
    return APP_LANGUAGES.some(l => l.code === value) ? (value as AppLanguage) : null;
  }

  private writeCookie(lang: AppLanguage): void {
    this.document.cookie = `${COOKIE_NAME}=${lang}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
  }
}
