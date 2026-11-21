import { Component, inject, input, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { CompanyStateService } from '../../../../core/services/company/company-state-service';

// The letterhead of a report: company logo, name, address and phone, the report title, the
// details projected inside (filters, period ...) and when it was printed.
// On paper always; on screen too when [screen]="true".
@Component({
  selector: 'app-report-header',
  imports: [DatePipe, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
    <div class="report-header border-b-2 border-gray-300 pb-2 mb-2" [class.print-only]="!screen()"
         [class.bg-white]="screen()" [class.rounded-xl]="screen()" [class.p-3]="screen()" [class.border]="screen()">
        <div class="flex items-center gap-3">
            <!-- No logo yet, or its file is missing: nothing is shown -->
            @if (company.logoUrl(); as logo) {
            @if (logo !== failedLogo()) {
            <img [src]="logo" (error)="failedLogo.set(logo)" alt="" class="h-14 w-auto max-w-[140px] object-contain">
            }
            }
            <div class="min-w-0">
                @if (company.name()) {
                <div class="text-lg font-bold text-gray-900 leading-tight">{{ company.name() }}</div>
                }
                <div class="text-xs text-gray-600">
                    @if (company.address()) { <span>{{ company.address() }}</span> }
                    @if (company.address() && company.company()?.companyPhone) { <span> · </span> }
                    @if (company.company()?.companyPhone) { <span dir="ltr">{{ company.company()?.companyPhone }}</span> }
                </div>
            </div>
            <div class="ms-auto text-end">
                <h1 class="text-xl font-bold text-gray-900">{{ title() }}</h1>
                <div class="text-xs text-gray-600">{{ t('report.printedAt') }}: <b>{{ printedAt() | date: 'dd-MM-yyyy HH:mm' }}</b></div>
            </div>
        </div>
        <div class="flex flex-wrap gap-x-6 text-xs text-gray-700 mt-1">
            <ng-content />
        </div>
    </div>
    </ng-container>
  `,
})
export class ReportHeader implements OnInit {
  readonly company = inject(CompanyStateService);

  readonly title = input.required<string>();
  readonly printedAt = input<Date>(new Date());
  readonly screen = input(false);
  readonly failedLogo = signal<string | null>(null);

  ngOnInit(): void {
    this.company.ensureLoaded();
  }
}
