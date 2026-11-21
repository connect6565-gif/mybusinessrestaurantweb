import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AppRole, PermissionGroup, Usersservice } from '../../../core/services/auth/usersservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
@Component({
  selector: 'app-roles',
  imports: [ToolbarBack, TranslocoDirective],
  templateUrl: './roles.html',
})
export class Roles implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly usersService = inject(Usersservice);
  private readonly userState = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);

  roles = signal<AppRole[]>([]);
  catalog = signal<PermissionGroup[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);

  // The role being edited; null while entering a new role
  selected = signal<AppRole | null>(null);
  roleName = signal('');
  checked = signal<Set<string>>(new Set());
  // Largest POS discount in percent as typed; empty = no limit
  maxDiscount = signal('');

  readonly isNew = computed(() => this.selected() === null);
  // The built-in Admin role always has every page and cannot be edited
  readonly isLocked = computed(() => this.selected()?.isAdmin === true);

  ngOnInit(): void {
    this.usersService.getPermissionCatalog().subscribe({
      next: (catalog) => this.catalog.set(catalog),
      error: (err) => console.error('Failed to load permissions', err)
    });
    this.loadRoles();
  }

  loadRoles(selectRoleId?: string): void {
    this.isLoading.set(true);
    this.usersService.getRoles().subscribe({
      next: (roles) => {
        this.roles.set(roles);
        this.isLoading.set(false);
        const again = roles.find(r => r.roleId === selectRoleId);
        if (again) this.editRole(again); else this.newRole();
      },
      error: (err) => {
        console.error('Failed to load roles', err);
        this.isLoading.set(false);
      }
    });
  }

  newRole(): void {
    this.selected.set(null);
    this.roleName.set('');
    this.checked.set(new Set());
    this.maxDiscount.set('');
  }

  editRole(role: AppRole): void {
    this.selected.set(role);
    this.roleName.set(role.roleName);
    this.checked.set(new Set(role.permissions));
    this.maxDiscount.set(role.maxDiscountPercent == null ? '' : String(role.maxDiscountPercent));
  }

  isChecked(permission: string): boolean {
    return this.checked().has(permission);
  }

  toggle(permission: string, on: boolean): void {
    const next = new Set(this.checked());
    if (on) next.add(permission); else next.delete(permission);
    this.checked.set(next);
  }

  isGroupChecked(group: PermissionGroup): boolean {
    return group.permissions.every(p => this.checked().has(p));
  }

  toggleGroup(group: PermissionGroup, on: boolean): void {
    const next = new Set(this.checked());
    group.permissions.forEach(p => on ? next.add(p) : next.delete(p));
    this.checked.set(next);
  }

  save(): void {
    if (this.isLocked()) return;
    const name = this.roleName().trim();
    if (!name) {
      this.notice.say(this.transloco.translate('roles.messages.nameRequired'), 'warning');
      return;
    }

    const maxText = this.maxDiscount().trim();
    const maxDiscount = maxText === '' ? null : Number(maxText);
    if (maxDiscount !== null && !(isFinite(maxDiscount) && maxDiscount >= 0 && maxDiscount <= 100)) {
      this.notice.say(this.transloco.translate('roles.messages.invalidMaxDiscount'), 'warning');
      return;
    }

    const current = this.selected();
    const permissions = [...this.checked()];
    const request = current
      ? this.usersService.updateRole(current.roleId, name, permissions, maxDiscount)
      : this.usersService.createRole(name, permissions, maxDiscount);

    this.isSaving.set(true);
    request.subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.notice.say(this.transloco.translate(current ? 'roles.messages.updated' : 'roles.messages.created'), 'success');
        // The signed-in user's own role may have changed: refresh what they may open
        this.userState.refreshSession().subscribe();
        this.loadRoles(current?.roleId ?? res?.roleId);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  async deleteRole(): Promise<void> {
    const current = this.selected();
    if (!current || current.isAdmin) return;
    if (!(await this.notice.ask(this.transloco.translate('roles.messages.confirmDelete', { name: current.roleName }), { danger: true }))) return;

    this.isSaving.set(true);
    this.usersService.deleteRole(current.roleId).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.notice.say(this.transloco.translate('roles.messages.deleted'), 'success');
        this.loadRoles();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  private showError(err: any): void {
    if (err.status === 403) return; // already reported by the interceptor
    this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
