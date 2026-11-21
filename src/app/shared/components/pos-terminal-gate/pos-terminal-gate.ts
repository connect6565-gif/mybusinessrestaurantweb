import { Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { PosTerminalService } from '../../../core/services/pos/pos-terminal-service';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';

// Over the POS while the web POS terminal of the location is being checked, when it is turned off (a manager makes
// it active again on the POS terminals page; another location can be chosen here), or when the API cannot be reached.
@Component({
  selector: 'app-pos-terminal-gate',
  imports: [TranslocoDirective, RouterLink],
  templateUrl: './pos-terminal-gate.html',
})
export class PosTerminalGate {
  private readonly service = inject(PosTerminalService);
  private readonly userState = inject(UserStateService);

  readonly state = this.service.state;
  readonly code = this.service.lastCode;
  readonly locationName = this.service.locationName;
  readonly canManage = this.userState.hasPermission(Permission.PosTerminals);
  // The POS's locations: another one can be chosen while this one's web POS is turned off
  readonly locations = input<{ locationId: number; locationName?: string | null }[]>([]);
  readonly locationId = input<number | null>(null);
  readonly locationPicked = output<number>();

  retry(): void {
    this.service.check(this.service.terminal()?.locationId ?? null);
  }
}
