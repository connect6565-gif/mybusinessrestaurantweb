import { InjectionToken } from '@angular/core';

// Which front end this is. Sent to the API on every request (X-App header), so each app has its own
// sign-in session: the API reads that app's cookie and back-office endpoints refuse shop sessions
// (MyBusiness.Application/Security/AppChannel.cs). The back office is the default; the shop app
// provides 'shop' (projects/shop/src/app/app.config.ts).
export type AppChannel = 'backoffice' | 'shop';

export const APP_CHANNEL = new InjectionToken<AppChannel>('APP_CHANNEL', {
  providedIn: 'root',
  factory: () => 'backoffice',
});
