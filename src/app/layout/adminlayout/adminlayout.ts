import { Component, inject, OnInit } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { Navbar } from '../navbar/navbar';
import { FinancialPeriodService } from '../../core/services/finance/financialperiodservice';
import { UserStateService } from '../../core/services/auth/user-state-service';
import { Permission } from '../../core/security/permissions';
import { LicenseService } from '../../core/services/license/licenseservice';

// The back office. Above every page: a warning when no financial period is set up (nothing can be saved)
// or none covers today, with the way out (a link to Financial periods for those who manage them); and the subscription
// when it ends soon, has ended or there is none (a link to Administration > License for those with Settings).
@Component({
  selector: 'app-adminlayout',
  imports: [Navbar, RouterOutlet, RouterLink, TranslocoDirective],
  templateUrl: './adminlayout.html',
  styleUrl: './adminlayout.css',
})
export class Adminlayout implements OnInit {
  readonly periods = inject(FinancialPeriodService);
  readonly license = inject(LicenseService);
  private readonly userState = inject(UserStateService);

  canManagePeriods(): boolean {
    return this.userState.hasPermission(Permission.FinancialPeriods);
  }

  canManageLicense(): boolean {
    return this.userState.hasPermission(Permission.Settings);
  }

  ngOnInit(): void {
    this.periods.refreshStatus();
    this.license.refresh();
  }
}
