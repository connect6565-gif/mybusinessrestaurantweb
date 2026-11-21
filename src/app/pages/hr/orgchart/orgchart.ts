import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, OnInit, signal, viewChild } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { environment } from '../../../core/environments/environment';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { LanguageService } from '../../../core/i18n/languageservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';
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

// A node of either chart: a department (with its head and people) or an employee (with job and department)
export interface OrgNode {
  key: string;
  id: number;
  title: string;
  subtitle: string | null;     // department: the head; employee: the job
  note: string | null;         // department: the head's job; employee: the department
  count: number | null;        // department: its employees
  inactive: boolean;
  children: OrgNode[];
}

// Human Resources > Organization chart (/hr/orgchart): the departments as a tree (the department above each one, its
// head, how many work in it), or the reporting lines (who reports to whom, from the employees' managers). HR setup
// places a department under another and names its head; an employee's manager is set on the employee's page.
@Component({
  selector: 'app-hr-orgchart',
  imports: [TranslocoDirective, NgTemplateOutlet, DecimalPipe, ToolbarBack],
  templateUrl: './orgchart.html',
  styleUrl: './orgchart.css',
})
export class HrOrgChartPage implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly http = inject(HttpClient);
  private readonly transloco = inject(TranslocoService);
  protected readonly language = inject(LanguageService);
  private readonly userState = inject(UserStateService);
  private readonly router = inject(Router);
  private readonly url = `${environment.baseUrl}/api/hrorg`;

  readonly view = signal<'departments' | 'people'>('departments');
  readonly chart = signal<OrgChart | null>(null);
  readonly collapsed = signal<Set<string>>(new Set());
  readonly zoom = signal(1);
  readonly showInactive = signal(false);
  readonly canPlace = computed(() => this.userState.hasPermission(Permission.HrSetup));
  readonly canOpenEmployee = computed(() => this.userState.hasPermission(Permission.HrEmployees));

  // placing a department
  readonly editing = signal<OrgDepartment | null>(null);
  readonly parentId = signal<number | null>(null);
  readonly headId = signal<number | null>(null);
  readonly busy = signal(false);

  private pick(en: string | null | undefined, ar: string | null | undefined): string {
    return (this.language.isRtl() ? ar || en : en || ar) ?? '';
  }

  readonly departmentTree = computed<OrgNode[]>(() => {
    const c = this.chart();
    if (!c) return [];
    const list = c.departments.filter(d => d.isActive || this.showInactive());
    const ids = new Set(list.map(d => d.departmentId));
    const node = (d: OrgDepartment, seen: Set<number>): OrgNode => ({
      key: 'd' + d.departmentId, id: d.departmentId, title: this.pick(d.nameEn, d.nameAr) + (d.code ? ` (${d.code})` : ''),
      subtitle: d.headEmployeeId ? this.pick(d.headNameEn, d.headNameAr) : null, note: this.pick(d.headJobEn, d.headJobAr) || null,
      count: d.employees, inactive: !d.isActive,
      children: list.filter(x => x.parentDepartmentId === d.departmentId && !seen.has(x.departmentId))
        .map(x => node(x, new Set([...seen, x.departmentId]))),
    });
    return list.filter(d => !d.parentDepartmentId || !ids.has(d.parentDepartmentId)).map(d => node(d, new Set([d.departmentId])));
  });

  readonly peopleTree = computed<OrgNode[]>(() => {
    const c = this.chart();
    if (!c) return [];
    const ids = new Set(c.employees.map(e => e.employeeId));
    const node = (e: OrgEmployee, seen: Set<number>): OrgNode => ({
      key: 'e' + e.employeeId, id: e.employeeId, title: this.pick(e.nameEn, e.nameAr),
      subtitle: this.pick(e.jobEn, e.jobAr) || null, note: this.pick(e.departmentEn, e.departmentAr) || null, count: null, inactive: false,
      children: c.employees.filter(x => x.managerId === e.employeeId && !seen.has(x.employeeId))
        .map(x => node(x, new Set([...seen, x.employeeId]))),
    });
    return c.employees.filter(e => !e.managerId || !ids.has(e.managerId)).map(e => node(e, new Set([e.employeeId])));
  });

  readonly roots = computed(() => this.view() === 'departments' ? this.departmentTree() : this.peopleTree());

  // the departments a department can go under: not itself and not one of its own sub-departments
  readonly parentOptions = computed(() => {
    const c = this.chart();
    const d = this.editing();
    if (!c || !d) return [];
    const below = new Set<number>([d.departmentId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const x of c.departments) {
        if (x.parentDepartmentId !== null && below.has(x.parentDepartmentId) && !below.has(x.departmentId)) { below.add(x.departmentId); grew = true; }
      }
    }
    return c.departments.filter(x => !below.has(x.departmentId)).map(x => ({ id: x.departmentId, name: this.pick(x.nameEn, x.nameAr) }));
  });

  readonly headOptions = computed(() =>
    (this.chart()?.employees ?? []).map(e => ({ id: e.employeeId, name: `${this.pick(e.nameEn, e.nameAr)}${e.employeeCode ? ' (' + e.employeeCode + ')' : ''}` })));

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly injector = inject(Injector);

  constructor() {
    // A chart wider than the page opens on its top (the middle), not on its left edge
    effect(() => {
      this.roots();
      this.zoom();
      afterNextRender(() => {
        const el = this.scroller()?.nativeElement;
        if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      }, { injector: this.injector });
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.http.get<OrgChart>(`${this.url}/chart`).subscribe({ next: (c) => this.chart.set(c), error: (e) => this.showError(e) });
  }

  setView(v: 'departments' | 'people'): void {
    this.view.set(v);
    this.editing.set(null);
  }

  isCollapsed(n: OrgNode): boolean {
    return this.collapsed().has(n.key);
  }

  toggle(n: OrgNode, ev: Event): void {
    ev.stopPropagation();
    this.collapsed.update(s => {
      const next = new Set(s);
      if (next.has(n.key)) next.delete(n.key); else next.add(n.key);
      return next;
    });
  }

  expandAll(): void {
    this.collapsed.set(new Set());
  }

  collapseAll(): void {
    const keys = new Set<string>();
    const walk = (l: OrgNode[]) => l.forEach(n => { if (n.children.length) keys.add(n.key); walk(n.children); });
    // the top level stays open
    this.roots().forEach(r => walk(r.children));
    this.collapsed.set(keys);
  }

  setZoom(step: number): void {
    this.zoom.update(z => Math.min(1.5, Math.max(0.4, Math.round((z + step) * 10) / 10)));
  }

  open(n: OrgNode): void {
    if (this.view() === 'people') {
      if (this.canOpenEmployee()) this.router.navigate(['/hr/employee', n.id]);
      return;
    }
    if (!this.canPlace()) return;
    const d = this.chart()?.departments.find(x => x.departmentId === n.id) ?? null;
    this.editing.set(d);
    this.parentId.set(d?.parentDepartmentId ?? null);
    this.headId.set(d?.headEmployeeId ?? null);
  }

  savePlace(): void {
    const d = this.editing();
    if (!d) return;
    this.busy.set(true);
    this.http.put<OrgChart>(`${this.url}/departments/${d.departmentId}`, { parentDepartmentId: this.parentId(), headEmployeeId: this.headId() }).subscribe({
      next: (c) => {
        this.busy.set(false);
        this.chart.set(c);
        this.editing.set(null);
        this.notice.say(this.transloco.translate('hr.org.placed'), 'success');
      },
      error: (e) => { this.busy.set(false); this.showError(e); }
    });
  }

  print(): void {
    window.print();
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
