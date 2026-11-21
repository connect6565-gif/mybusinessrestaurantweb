import { Component, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { CompanyStateService } from '@core/services/company/company-state-service';
import { UserStateService } from '@core/services/auth/user-state-service';
import { ShopCatalog } from '../../shop/catalog';

// The shop's footer: the company's name, address, phone and email (Company in the back office), the shop and
// account links, the payment methods
@Component({
  selector: 'app-footer',
  imports: [TranslocoDirective, RouterLink],
  templateUrl: './footer.html',
  styleUrl: './footer.css',
})
export class Footer implements OnInit {
  readonly company = inject(CompanyStateService);
  readonly catalog = inject(ShopCatalog);
  readonly userState = inject(UserStateService);
  readonly year = new Date().getFullYear();

  ngOnInit(): void {
    this.company.ensureLoaded();
    this.catalog.load();
  }
}
