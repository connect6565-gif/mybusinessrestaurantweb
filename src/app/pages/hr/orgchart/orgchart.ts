import { Component, computed, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { environment } from '../../../core/environments/environment';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

interface OrgDepartment {
  departmentId: number; code: string | null; nameEn: string | null; nameAr: string | null; isActive: boolean;
  parentDepartmentId: number | null; headEmployeeId: number | null; headCode: string | null;
  headNameEn: string | null; headNameAr: string | null; headJobEn: string | null; headJobAr: string | null; employees: number;
}
interface OrgEmployee {
  employeeId: number; employeeCode: string | null; nameEn: string | null; nameAr: string | null; gender: string | null;
  managerId: number | null; departmentId: number | null; jobEn: string | null; jobAr: string | null;
  departmentEn: string | null; departmentAr: string | null;
}
interface OrgChart { departments: OrgDepartment[]; employees: OrgEmployee[]; }

// A row of either tree: a department (its head, how many work in it) or an employee (job and department)
interface OrgNode {
  key: string;
  id: number;
  title: string;
  code: string | null;
  detail: string | null;
  count: number | null;        // department: its working employees
  inactive: boolean;
  children: OrgNode[];
}

// The department in the form (id 0: a new one)
interface DepartmentForm {
  id: number; code: string; nameEn: string; nameAr: string; isActive: boolean; parentId: number | null; headId: number | null;
}

type OrgView = 'departments' | 'people';

// Human Resources > Organization chart (/hr/orgchart): the departments as a tree, each under the department above it.
// Departments are added (at the top or under another), changed and deleted here (HR setup permission); there is no other
// departments page. The code is generated (SP_HrDepartmentCode).
// The second view is the reporting lines: who reports to whom, from the manager on each employee's page.
@Component({
  selector: 'app-hr-orgchart',
  imports: [TranslocoDirective, NgTemplateOutlet, SearchSelect, ToolbarBack],
  templateUrl: './orgchart.html',
})
export class HrOrgChartPage implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly http = inject(HttpClient);
  private readonly hr = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);
  protected readonly language = inject(LanguageService);
  private readonly userState = inject(UserStateService);
  private readonly router = inject(Router);
  private readonly url = `${environment.baseUrl}/api/hrorg`;

  readonly view = signal<OrgView>('departments');
  readonly chart = signal<OrgChart | null>(null);
  readonly collapsed = signal<Set<string>>(new Set());
  readonly search = signal('');
  readonly showInactive = signal(true);
  readonly canEdit = computed(() => this.userState.hasPermission(Permission.HrSetup));
  readonly canOpenEmployee = computed(() => this.userState.hasPermission(Permission.HrEmployees));

  readonly form = signal<DepartmentForm | null>(null);
  readonly nameMissing = signal(false);
  readonly busy = signal(false);
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  private pick(en: string | null | undefined, ar: string | null | undefined): string {
    return (this.language.isRtl() ? ar || en : en || ar) ?? '';
  }

  readonly departmentTree = computed<OrgNode[]>(() => {
    // By code (one without a code last)
    const list = (this.chart()?.departments ?? []).filter(d => d.isActive || this.showInactive())
      .sort((a, b) => Number(!a.code) - Number(!b.code) || (a.code ?? '').localeCompare(b.code ?? '', 'en', { numeric: true }));
    const ids = new Set(list.map(d => d.departmentId));
    const node = (d: OrgDepartment, seen: Set<number>): OrgNode => ({
      key: 'd' + d.departmentId, id: d.departmentId, title: this.pick(d.nameEn, d.nameAr), code: d.code,
      detail: d.headEmployeeId ? this.pick(d.headNameEn, d.headNameAr) : null, count: d.employees, inactive: !d.isActive,
      children: list.filter(x => x.parentDepartmentId === d.departmentId && !seen.has(x.departmentId))
        .map(x => node(x, new Set([...seen, x.departmentId]))),
    });
    return list.filter(d => !d.parentDepartmentId || !ids.has(d.parentDepartmentId)).map(d => node(d, new Set([d.departmentId])));
  });

  readonly peopleTree = computed<OrgNode[]>(() => {
    const list = this.chart()?.employees ?? [];
    const ids = new Set(list.map(e => e.employeeId));
    const node = (e: OrgEmployee, seen: Set<number>): OrgNode => ({
      key: 'e' + e.employeeId, id: e.employeeId, title: this.pick(e.nameEn, e.nameAr), code: e.employeeCode,
      detail: [this.pick(e.jobEn, e.jobAr), this.pick(e.departmentEn, e.departmentAr)].filter(x => x).join(' · ') || null,
      count: null, inactive: false,
      children: list.filter(x => x.managerId === e.employeeId && !seen.has(x.employeeId))
        .map(x => node(x, new Set([...seen, x.employeeId]))),
    });
    return list.filter(e => !e.managerId || !ids.has(e.managerId)).map(e => node(e, new Set([e.employeeId])));
  });

  // The rows found keep the ones above them, so their place in the tree shows
  readonly roots = computed<OrgNode[]>(() => {
    const all = this.view() === 'departments' ? this.departmentTree() : this.peopleTree();
    const q = this.search().trim().toLowerCase();
    if (!q) return all;
    const keep = (n: OrgNode): OrgNode | null => {
      const children = n.children.map(keep).filter((x): x is OrgNode => !!x);
      return children.length || `${n.code ?? ''} ${n.title} ${n.detail ?? ''}`.toLowerCase().includes(q) ? { ...n, children } : null;
    };
    return all.map(keep).filter((x): x is OrgNode => !!x);
  });

  // The department a new one is added under
  readonly parentName = computed(() => {
    const d = this.department(this.form()?.parentId);
    return d ? this.pick(d.nameEn, d.nameAr) : '';
  });

  readonly headOptions = computed<SearchOption[]>(() => {
    const options: SearchOption[] = (this.chart()?.employees ?? []).map(e => ({
      id: e.employeeId, label: `${e.employeeCode ? e.employeeCode + ' - ' : ''}${this.pick(e.nameEn, e.nameAr)}`, searchText: `${e.nameEn ?? ''} ${e.nameAr ?? ''}`,
    }));
    // A head who no longer works is not in the list: still shown, until another is chosen
    const d = this.department(this.form()?.id);
    if (d?.headEmployeeId && !options.some(o => o.id === d.headEmployeeId)) options.unshift({ id: d.headEmployeeId, label: this.pick(d.headNameEn, d.headNameAr) });
    return options;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.http.get<OrgChart>(`${this.url}/chart`).subscribe({ next: (c) => this.chart.set(c), error: (e) => this.showError(e) });
  }

  private department(id: number | null | undefined): OrgDepartment | undefined {
    return id ? this.chart()?.departments.find(d => d.departmentId === id) : undefined;
  }

  // ---- The tree ----
  setView(v: OrgView): void {
    this.view.set(v);
    this.search.set('');
    this.form.set(null);
  }

  isCollapsed(n: OrgNode): boolean {
    return !this.search().trim() && this.collapsed().has(n.key);
  }

  toggle(n: OrgNode): void {
    this.collapsed.update(s => {
      const next = new Set(s);
      if (!next.delete(n.key)) next.add(n.key);
      return next;
    });
  }

  expandAll(): void {
    this.collapsed.set(new Set());
  }

  collapseAll(): void {
    const keys = new Set<string>();
    const walk = (l: OrgNode[]) => l.forEach(n => { if (n.children.length) keys.add(n.key); walk(n.children); });
    walk(this.roots());
    this.collapsed.set(keys);
  }

  open(n: OrgNode): void {
    if (this.view() === 'people') {
      if (this.canOpenEmployee()) this.router.navigate(['/hr/employee', n.id]);
      return;
    }
    this.select(n.id);
  }

  // ---- The department ----
  private select(id: number): void {
    const d = this.department(id);
    this.nameMissing.set(false);
    this.form.set(d ? {
      id: d.departmentId, code: d.code ?? '', nameEn: d.nameEn ?? '', nameAr: d.nameAr ?? '', isActive: d.isActive,
      parentId: d.parentDepartmentId, headId: d.headEmployeeId,
    } : null);
  }

  // A new department, at the top level or under another
  add(parentId: number | null): void {
    if (!this.canEdit()) return;
    if (this.view() !== 'departments') this.setView('departments');
    this.nameMissing.set(false);
    this.form.set({ id: 0, code: '', nameEn: '', nameAr: '', isActive: true, parentId, headId: null });
    setTimeout(() => this.nameInput()?.nativeElement.focus());
  }

  set<K extends keyof DepartmentForm>(field: K, value: DepartmentForm[K]): void {
    this.form.update(f => f ? { ...f, [field]: value } : f);
    if (field === 'nameEn' || field === 'nameAr') this.nameMissing.set(false);
  }

  save(): void {
    const f = this.form();
    if (!f || !this.canEdit() || this.busy()) return;
    if (!f.nameEn.trim() && !f.nameAr.trim()) {
      this.nameMissing.set(true);
      this.notice.say(this.transloco.translate('hr.org.nameRequired'), 'warning');
      return;
    }
    const before = new Set((this.chart()?.departments ?? []).map(d => d.departmentId));
    this.busy.set(true);
    // The names first, then its place in the tree (a new one gets its code there) and its head
    this.hr.saveLookup('departments', { id: f.id, code: f.code, nameEn: f.nameEn, nameAr: f.nameAr, isActive: f.isActive }).subscribe({
      next: (list) => {
        // The new one: not there before, with these names (another user may have added one meanwhile)
        const added = list.filter(x => !before.has(x.id));
        const mine = added.filter(x => (x.nameEn ?? '') === f.nameEn.trim() && (x.nameAr ?? '') === f.nameAr.trim());
        const id = f.id || Math.max(0, ...(mine.length ? mine : added).map(x => x.id));
        if (!id) { this.reload(null); return; }
        this.http.put<OrgChart>(`${this.url}/departments/${id}`, { parentDepartmentId: f.parentId, headEmployeeId: f.headId }).subscribe({
          next: (c) => {
            this.shown(c, id);
            this.notice.say(this.transloco.translate('hr.org.saved'), 'success');
          },
          // Saved, but not placed: show it as it is now, so saving again does not add it twice
          error: (e) => { this.reload(id); this.showError(e); }
        });
      },
      error: (e) => { this.busy.set(false); this.showError(e); }
    });
  }

  async remove(): Promise<void> {
    const f = this.form();
    if (!f?.id || !this.canEdit() || this.busy()) return;
    if (!(await this.notice.ask(this.transloco.translate('hr.setup.confirmDelete', { name: this.pick(f.nameEn, f.nameAr) }), { danger: true }))) return;
    this.busy.set(true);
    this.hr.deleteLookup('departments', f.id).subscribe({
      next: () => { this.reload(null); this.notice.say(this.transloco.translate('hr.org.deleted'), 'success'); },
      error: (e) => { this.busy.set(false); this.showError(e); }   // used by employees, or others are under it
    });
  }

  private reload(id: number | null): void {
    this.http.get<OrgChart>(`${this.url}/chart`).subscribe({
      next: (c) => this.shown(c, id),
      error: (e) => { this.busy.set(false); this.showError(e); }
    });
  }

  // The chart after a change, with the department open (and the ones above it) in the tree
  private shown(c: OrgChart, id: number | null): void {
    this.busy.set(false);
    this.chart.set(c);
    this.collapsed.update(s => {
      const next = new Set(s);
      for (let up = this.department(id)?.parentDepartmentId, i = 0; up && i < 100; up = this.department(up)?.parentDepartmentId, i++) next.delete('d' + up);
      return next;
    });
    if (id) this.select(id); else this.form.set(null);
  }

  print(): void {
    window.print();
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
