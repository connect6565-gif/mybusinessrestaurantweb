import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AppRole, AppUser, AppUserSave, Usersservice } from '../../../core/services/auth/usersservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { LocationService } from '../../../core/services/location/locationservice';
import { ILocation } from '../../../shared/interfaces/location';
import { switchMap } from 'rxjs';
import { apiFileUrl } from '../../../shared/utils/api-file-url';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { showFormProblems } from '@shared/utils/form-problems';
// One line of the location tree on the form
interface LocationRow {
  location: ILocation;
  depth: number;
  ancestors: number[];   // ids from the root down to the parent
}

// Same rule the API applies: 8+ characters with upper and lower case, a digit and a symbol
const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;

@Component({
  selector: 'app-users',
  imports: [ToolbarBack, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './users.html',
})
export class Users implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly usersService = inject(Usersservice);
  private readonly userState = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);
  private readonly fb = inject(FormBuilder);
  private readonly locationService = inject(LocationService);

  // ---- Locations the user is assigned to ----
  locations = signal<ILocation[]>([]);
  checkedLocations = signal<Set<number>>(new Set());
  selectedRole = signal<string | null>(null);

  // The location tree flattened in display order, each row knowing its ancestors
  readonly locationRows = computed<LocationRow[]>(() => {
    const all = this.locations();
    const ids = new Set(all.map(l => l.locationId));
    const childrenOf = new Map<number, ILocation[]>();
    const roots: ILocation[] = [];
    for (const location of all) {
      const parentId = location.parentId;
      if (parentId && ids.has(parentId)) {
        childrenOf.set(parentId, [...(childrenOf.get(parentId) ?? []), location]);
      } else {
        roots.push(location);
      }
    }
    const byName = (a: ILocation, b: ILocation) => a.locationName.localeCompare(b.locationName);
    const rows: LocationRow[] = [];
    const walk = (nodes: ILocation[], depth: number, ancestors: number[]) => {
      for (const location of [...nodes].sort(byName)) {
        rows.push({ location, depth, ancestors });
        if (depth < 50) walk(childrenOf.get(location.locationId) ?? [], depth + 1, [...ancestors, location.locationId]);
      }
    };
    walk(roots, 0, []);
    return rows;
  });

  // The Admin role always has every location
  readonly hasAllLocations = computed(() => (this.selectedRole() ?? '').toLowerCase() === 'admin');

  isLocationChecked(row: LocationRow): boolean {
    return this.checkedLocations().has(row.location.locationId);
  }

  // Covered by a ticked parent: the user gets it without it being ticked itself
  isLocationIncluded(row: LocationRow): boolean {
    const checked = this.checkedLocations();
    return row.ancestors.some(id => checked.has(id));
  }

  toggleLocation(row: LocationRow, on: boolean): void {
    const next = new Set(this.checkedLocations());
    if (on) next.add(row.location.locationId); else next.delete(row.location.locationId);
    this.checkedLocations.set(next);
    this.userForm.markAsDirty();
  }

  users = signal<AppUser[]>([]);
  roles = signal<AppRole[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);
  searchText = signal('');

  // The user being edited; null while entering a new user
  selected = signal<AppUser | null>(null);
  readonly isNew = computed(() => this.selected() === null);

  readonly filteredUsers = computed(() => {
    const query = this.searchText().trim().toLowerCase();
    if (!query) return this.users();
    return this.users().filter(u =>
      (u.userFullName ?? '').toLowerCase().includes(query) ||
      (u.email ?? '').toLowerCase().includes(query) ||
      (u.phoneNumber ?? '').includes(query));
  });

  userForm: FormGroup = this.fb.group({
    userFullName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phoneNumber: [''],
    roleName: [null as string | null],
    isActive: [true],
    password: ['']
  });

  passwordForm: FormGroup = this.fb.group({
    newPassword: ['', [Validators.required, Validators.pattern(PASSWORD_PATTERN)]]
  });

  ngOnInit(): void {
    this.usersService.getRoles().subscribe({
      next: (roles) => this.roles.set(roles),
      error: (err) => console.error('Failed to load roles', err)
    });
    this.locationService.getAll().subscribe({
      next: (locations) => this.locations.set(locations),
      error: (err) => console.error('Failed to load locations', err)
    });
    this.userForm.get('roleName')?.valueChanges.subscribe(role => this.selectedRole.set(role));
    this.loadUsers();
    this.newUser();
  }

  loadUsers(): void {
    this.isLoading.set(true);
    this.usersService.getUsers().subscribe({
      next: (users) => {
        this.users.set(users);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Failed to load users', err);
        this.isLoading.set(false);
      }
    });
  }

  newUser(): void {
    this.selected.set(null);
    this.userForm.reset({ userFullName: '', email: '', phoneNumber: '', roleName: null, isActive: true, password: '' });
    // A new user needs a password; an existing one keeps theirs unless it is reset below
    this.userForm.get('password')?.setValidators([Validators.required, Validators.pattern(PASSWORD_PATTERN)]);
    this.userForm.get('password')?.updateValueAndValidity();
    this.passwordForm.reset({ newPassword: '' });
    this.checkedLocations.set(new Set());
  }

  // ---- The user's picture (saved at once, apart from the form) ----
  readonly pictureUrl = apiFileUrl;
  isSavingPicture = signal(false);

  onPictureChosen(input: HTMLInputElement): void {
    const user = this.selected();
    const file = input.files?.[0];
    input.value = '';   // the same file can be chosen again
    if (!user || !file) return;
    if (file.size > 2 * 1024 * 1024) {
      this.notice.say(this.transloco.translate('users.messages.pictureTooLarge'), 'warning');
      return;
    }
    this.isSavingPicture.set(true);
    this.usersService.setPicture(user.userId, file).subscribe({
      next: (r) => this.pictureSaved(user, r.userImageUrl),
      error: (err) => { this.isSavingPicture.set(false); this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error'); }
    });
  }

  async removePicture(): Promise<void> {
    const user = this.selected();
    if (!user?.userImageUrl || !(await this.notice.ask(this.transloco.translate('users.messages.confirmRemovePicture'), { danger: true }))) return;
    this.isSavingPicture.set(true);
    this.usersService.removePicture(user.userId).subscribe({
      next: () => this.pictureSaved(user, null),
      error: (err) => { this.isSavingPicture.set(false); this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error'); }
    });
  }

  // The list, the form and (for the signed-in user) the navbar show the new picture
  private pictureSaved(user: AppUser, url: string | null): void {
    this.isSavingPicture.set(false);
    const updated = { ...user, userImageUrl: url };
    this.users.update(list => list.map(u => u.userId === user.userId ? updated : u));
    if (this.selected()?.userId === user.userId) this.selected.set(updated);
    const me = this.userState.currentUser();
    if (me && me.userId === user.userId) this.userState.setUser({ ...me, userImageUrl: url });
  }

  editUser(user: AppUser): void {
    this.selected.set(user);
    this.userForm.reset({
      userFullName: user.userFullName ?? '',
      email: user.email ?? '',
      phoneNumber: user.phoneNumber ?? '',
      roleName: user.roleName,
      isActive: user.isActive,
      password: ''
    });
    this.userForm.get('password')?.clearValidators();
    this.userForm.get('password')?.updateValueAndValidity();
    this.passwordForm.reset({ newPassword: '' });
    this.checkedLocations.set(new Set(user.locationIds ?? []));
  }

  // For the list: 'All' for an Admin, otherwise the names of the ticked locations
  locationSummary(user: AppUser): string {
    if ((user.roleName ?? '').toLowerCase() === 'admin') return this.transloco.translate('common.all');
    const names = (user.locationIds ?? [])
      .map(id => this.locations().find(l => l.locationId === id)?.locationName)
      .filter((name): name is string => !!name);
    return names.length ? names.join(', ') : '—';
  }

  isSelf(user: AppUser | null): boolean {
    return !!user && user.userId === this.userState.currentUser()?.userId;
  }

  save(): void {
    if (this.userForm.invalid) {
      showFormProblems(this.notice, this.transloco, this.userForm);   // names each missing / wrong field
      return;
    }

    const value = this.userForm.getRawValue();
    const payload: AppUserSave = {
      userFullName: value.userFullName.trim(),
      email: value.email.trim(),
      phoneNumber: value.phoneNumber?.trim() || null,
      roleName: value.roleName || null,
      isActive: !!value.isActive,
      password: this.isNew() ? value.password : null
    };

    const current = this.selected();
    const locationIds = [...this.checkedLocations()];
    // Save the user, then the locations they are assigned to (a new user gets their id first)
    const request = (current
      ? this.usersService.updateUser(current.userId, payload)
      : this.usersService.createUser(payload)
    ).pipe(
      switchMap((res) => this.usersService.setUserLocations(current?.userId ?? res.userId, locationIds))
    );

    this.isSaving.set(true);
    request.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.notice.say(this.transloco.translate(current ? 'users.messages.updated' : 'users.messages.created'), 'success');
        // Changing your own role changes what you may open
        if (this.isSelf(current)) {
          this.userState.refreshSession().subscribe();
        }
        this.newUser();
        this.loadUsers();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  async changePassword(): Promise<void> {
    const current = this.selected();
    if (!current) return;
    if (this.passwordForm.invalid) {
      showFormProblems(this.notice, this.transloco, this.passwordForm);   // names each missing / wrong field
      return;
    }
    const name = current.userFullName || current.email || '';
    if (!(await this.notice.ask(this.transloco.translate('users.messages.confirmPassword', { name })))) return;

    this.isSaving.set(true);
    this.usersService.resetPassword(current.userId, this.passwordForm.value.newPassword).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.passwordForm.reset({ newPassword: '' });
        this.notice.say(this.transloco.translate('users.messages.passwordChanged'), 'success');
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
