import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface AppUser {
  userId: string;
  userFullName: string | null;
  email: string | null;
  phoneNumber: string | null;
  isActive: boolean;
  roleName: string | null;
  userImageUrl?: string | null;    // images/users/...; null = no picture (the default icon)
  // Locations ticked for the user; their sub-locations are included automatically
  locationIds: number[];
}

// Create needs password; on update the password is ignored (use resetPassword).
export interface AppUserSave {
  userFullName: string;
  email: string;
  phoneNumber: string | null;
  password?: string | null;
  roleName: string | null;
  isActive: boolean;
}

export interface AppRole {
  roleId: string;
  roleName: string;
  isAdmin: boolean;        // built-in Admin role: every permission, cannot be changed
  userCount: number;
  permissions: string[];
  maxDiscountPercent: number | null;   // largest POS discount in percent; null = no limit
}

export interface PermissionGroup {
  group: string;           // management | inventory | sales | accounting
  permissions: string[];
}

// Users and roles (api/users, api/roles). Every call needs the "users" permission;
// failures come back as 400 { message }.
@Injectable({
  providedIn: 'root',
})
export class Usersservice {
  private readonly httpClient = inject(HttpClient);
  private readonly usersUrl = `${environment.baseUrl}/api/users`;
  private readonly rolesUrl = `${environment.baseUrl}/api/roles`;

  getUsers(): Observable<AppUser[]> {
    return this.httpClient.get<AppUser[]>(this.usersUrl);
  }

  createUser(user: AppUserSave): Observable<any> {
    return this.httpClient.post(this.usersUrl, user);
  }

  // The user's picture (jpg, png, webp or gif, up to 2 MB); returns its new path
  setPicture(userId: string, file: File): Observable<{ userImageUrl: string | null }> {
    const form = new FormData();
    form.append('file', file);
    return this.httpClient.post<{ userImageUrl: string | null }>(`${this.usersUrl}/${userId}/picture`, form);
  }

  removePicture(userId: string): Observable<{ userImageUrl: string | null }> {
    return this.httpClient.delete<{ userImageUrl: string | null }>(`${this.usersUrl}/${userId}/picture`);
  }

  updateUser(userId: string, user: AppUserSave): Observable<any> {
    return this.httpClient.put(`${this.usersUrl}/${userId}`, user);
  }

  // Sets a new password without needing the old one
  resetPassword(userId: string, newPassword: string): Observable<any> {
    return this.httpClient.post(`${this.usersUrl}/${userId}/reset-password`, { newPassword });
  }

  // Replaces the locations the user is assigned to (Admin users always have every location)
  setUserLocations(userId: string, locationIds: number[]): Observable<any> {
    return this.httpClient.put(`${this.usersUrl}/${userId}/locations`, { locationIds });
  }

  getRoles(): Observable<AppRole[]> {
    return this.httpClient.get<AppRole[]>(this.rolesUrl);
  }

  // The page permissions a role can be given, grouped as in the menu
  getPermissionCatalog(): Observable<PermissionGroup[]> {
    return this.httpClient.get<PermissionGroup[]>(`${this.rolesUrl}/permissions`);
  }

  createRole(roleName: string, permissions: string[], maxDiscountPercent: number | null): Observable<any> {
    return this.httpClient.post(this.rolesUrl, { roleName, permissions, maxDiscountPercent });
  }

  updateRole(roleId: string, roleName: string, permissions: string[], maxDiscountPercent: number | null): Observable<any> {
    return this.httpClient.put(`${this.rolesUrl}/${roleId}`, { roleName, permissions, maxDiscountPercent });
  }

  deleteRole(roleId: string): Observable<any> {
    return this.httpClient.delete(`${this.rolesUrl}/${roleId}`);
  }
}
