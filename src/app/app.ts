import { Component, AfterViewInit, signal, OnInit, inject } from '@angular/core';
import { WhatsAppHost } from './shared/components/whatsapp-host/whatsapp-host';
import { NoticeHost } from './shared/components/notice-host/notice-host';
import { RouterOutlet } from '@angular/router';
import { Dir } from '@angular/cdk/bidi';
import { initFlowbite } from 'flowbite';
import { UserStateService } from './core/services/auth/user-state-service';
import { LanguageService } from './core/i18n/languageservice';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Dir, NoticeHost, WhatsAppHost],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements AfterViewInit, OnInit {
  protected readonly title = signal('mybusinessrestaurantweb');

  private userStateService = inject(UserStateService);
  // Material/CDK components read direction from the nearest [dir]; <html dir> is set too.
  protected readonly language = inject(LanguageService);

  ngOnInit(): void {
    // ⚡ Silent authentication recovery on startup / reload
    this.userStateService.checkSession().subscribe();
  }

  ngAfterViewInit() {
    // only run Flowbite JS if we are in the browser
    if (typeof document !== 'undefined') {
      import('flowbite').then(({ initFlowbite }) => {
        initFlowbite(); // initialize Flowbite components
      });
    }
  }
}
