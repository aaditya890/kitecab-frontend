import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AdminDbService } from '../core/admin-db.service';
import { ago } from '../core/format';
import { ToastService } from '../core/toast.service';
import { PageHeadComponent } from '../ui/page-head.component';
import { SkeletonRowComponent } from '../ui/skeleton-row.component';

interface Perf {
  id: string;
  name: string;
  role: string;
  follow_ups: number;
  converted: number;
  not_reached: number;
  bookings_created: number;
  drivers_assigned: number;
  open_leads: number;
  overdue: number;
  last_active: string | null;
}

interface StaffRow {
  id: string;
  role: string;
  full_name: string | null;
  email: string;
  last_sign_in_at: string | null;
}

/** Who works in the office, and how much each person did. */
@Component({
  selector: 'kc-admin-staff',
  imports: [SkeletonRowComponent, FormsModule, RouterLink, PageHeadComponent],
  template: `
    <kc-page-head
      title="Staff and performance"
      sub="Calls, conversions and bookings per person. Late = follow-up time has passed."
    >
      <div class="flex gap-2" role="tablist" aria-label="Period">
        @for (d of [1, 7, 30]; track d) {
          <button
            type="button"
            role="tab"
            class="kc-adm-chip !normal-case"
            [class.kc-adm-chip-on]="days() === d"
            [attr.aria-selected]="days() === d"
            (click)="setDays(d)"
          >
            {{ d === 1 ? 'Today' : d + ' days' }}
          </button>
        }
      </div>
    </kc-page-head>

    <div class="kc-adm-card mt-5 overflow-hidden transition-opacity" [class.opacity-60]="loading()">
      <div class="overflow-x-auto">
        <table class="kc-adm-table">
          <thead>
            <tr>
              <th>Person</th>
              <th class="!text-right">Calls</th>
              <th class="!text-right">Leads booked</th>
              <th class="!text-right">Bookings made</th>
              <th class="!text-right">Open leads</th>
              <th>Last active</th>
            </tr>
          </thead>
          <tbody>
            @for (p of perf(); track p.id) {
              <tr>
                <td>
                  <span class="flex items-center gap-2.5">
                    <span
                      class="grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold uppercase"
                      [class]="p.role === 'admin' ? 'bg-kc-ink text-white' : 'bg-kc-teal/10 text-kc-teal'"
                      >{{ (p.name || '?').charAt(0) }}</span
                    >
                    <span>
                      <span class="block font-medium text-kc-ink">{{ p.name }}</span>
                      <span class="text-xs text-kc-muted capitalize">{{ p.role }}</span>
                    </span>
                  </span>
                </td>
                <td class="text-right">
                  <span class="font-semibold text-kc-ink tabular-nums">{{ p.follow_ups }}</span>
                  <span class="mt-0.5 block text-xs text-kc-muted">{{ p.not_reached }} not reached</span>
                </td>
                <td class="text-right">
                  <span
                    class="font-semibold tabular-nums"
                    [class]="p.converted ? 'text-emerald-700' : 'text-kc-muted'"
                    >{{ p.converted }}</span
                  >
                  @if (p.follow_ups) {
                    <span class="mt-0.5 block text-xs text-kc-muted">{{ rate(p) }}% of calls</span>
                  }
                </td>
                <td class="text-right">
                  <span class="font-semibold text-kc-ink tabular-nums">{{ p.bookings_created }}</span>
                  <span class="mt-0.5 block text-xs text-kc-muted">{{ p.drivers_assigned }} drivers assigned</span>
                </td>
                <td class="text-right whitespace-nowrap">
                  <span class="font-semibold text-kc-ink tabular-nums">{{ p.open_leads }}</span>
                  @if (p.overdue) {
                    <span
                      class="mt-1 ml-auto flex w-fit items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-red-100"
                      ><span class="size-1.5 rounded-full bg-red-500"></span>{{ p.overdue }} late</span
                    >
                  } @else {
                    <span class="mt-0.5 block text-xs text-kc-muted">none late</span>
                  }
                </td>
                <td class="whitespace-nowrap">
                  <span class="kc-adm-pill">{{ p.last_active ? ago(p.last_active) : 'never' }}</span>
                </td>
              </tr>
            } @empty {
              @if (loading()) {
                @for (i of [1, 2, 3, 4, 5]; track i) {
                  <tr kcSkeleton [cols]="6" [i]="i"></tr>
                }
              } @else {
                <tr>
                  <td colspan="6" class="py-14 text-center text-kc-muted">
                    {{ 'No staff yet.' }}
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
      <p class="border-t border-kc-line px-4 py-2.5 text-xs text-kc-muted">
        See every action in the
        <a routerLink="/kc-admin-0/activity" class="font-medium text-kc-teal hover:underline">activity log</a>.
      </p>
    </div>

    <div class="mt-5 grid gap-5 xl:grid-cols-2">
      <section class="kc-adm-card overflow-hidden">
        <div class="kc-adm-card-head"><h2 class="font-semibold">Give or change access</h2></div>
        <div class="p-5">
          <ol class="list-decimal space-y-1 pl-5 text-sm text-kc-muted">
            <li>
              In Supabase → Authentication → Users → <b class="text-kc-ink">Add user</b>: their email and a password
              (tick Auto Confirm).
            </li>
            <li>Enter the same email here and choose the access.</li>
          </ol>
          <form class="mt-4 grid gap-3 sm:grid-cols-2" (ngSubmit)="save()">
            <label
              ><span class="kc-adm-label">Email *</span
              ><input class="kc-adm-input w-full" type="email" name="e" [(ngModel)]="email"
            /></label>
            <label
              ><span class="kc-adm-label">Name</span
              ><input class="kc-adm-input w-full" name="n" [(ngModel)]="name" placeholder="Shown in follow-ups"
            /></label>
            <label class="sm:col-span-2"
              ><span class="kc-adm-label">Access</span>
              <select class="kc-adm-input w-full" name="r" [(ngModel)]="role">
                <option value="staff">Staff — leads, bookings, customers</option>
                <option value="admin">Admin — everything incl. prices and settings</option>
                <option value="customer">Remove office access</option>
              </select>
            </label>
            <div class="flex gap-2 sm:col-span-2">
              <button class="kc-adm-btn-primary" type="submit" [disabled]="busy()">
                {{ role === 'customer' ? 'Remove access' : 'Save' }}
              </button>
              @if (email) {
                <button class="kc-adm-btn" type="button" (click)="email = name = ''; role = 'staff'">Clear</button>
              }
            </div>
          </form>
        </div>
      </section>

      <section class="kc-adm-card overflow-hidden">
        <div class="kc-adm-card-head">
          <h2 class="font-semibold">
            Office logins <span class="ml-1 text-sm font-normal text-kc-muted">{{ staff().length }}</span>
          </h2>
        </div>
        <table class="kc-adm-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Access</th>
              <th>Last login</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (s of staff(); track s.id) {
              <tr>
                <td>
                  <span class="block font-medium text-kc-ink">{{ s.full_name || '—' }}</span>
                  <span class="text-xs text-kc-muted">{{ s.email }}</span>
                </td>
                <td>
                  <span
                    class="rounded-full px-2 py-0.5 text-xs font-medium capitalize"
                    [class]="s.role === 'admin' ? 'bg-kc-ink text-white' : 'bg-kc-teal/10 text-kc-teal'"
                    >{{ s.role }}</span
                  >
                </td>
                <td class="text-sm whitespace-nowrap text-kc-muted">
                  {{ s.last_sign_in_at ? ago(s.last_sign_in_at) : 'never' }}
                </td>
                <td class="text-right">
                  <button type="button" class="kc-adm-btn" (click)="pick(s)">Edit</button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </section>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaffComponent {
  private readonly db = inject(AdminDbService);
  private readonly toast = inject(ToastService);
  protected readonly ago = ago;

  protected readonly days = signal(7);
  protected readonly perf = signal<Perf[]>([]);
  protected readonly staff = signal<StaffRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected email = '';
  protected name = '';
  protected role = 'staff';

  constructor() {
    void this.load();
  }

  protected setDays(d: number): void {
    this.days.set(d);
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    const db = await this.db.db();
    const [p, s] = await Promise.all([
      db.rpc('staff_performance', { p_days: this.days() }),
      db.from('admin_staff').select('id,role,full_name,email,last_sign_in_at').order('role').order('full_name'),
    ]);
    this.loading.set(false);
    if (p.error) this.toast.error(p.error);
    this.perf.set((p.data ?? []) as Perf[]);
    this.staff.set((s.data ?? []) as StaffRow[]);
  }

  protected rate(p: Perf): number {
    return Math.round((p.converted / p.follow_ups) * 100);
  }

  protected pick(s: StaffRow): void {
    this.email = s.email;
    this.name = s.full_name ?? '';
    this.role = s.role;
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  }

  protected async save(): Promise<void> {
    if (!/^\S+@\S+\.\S+$/.test(this.email.trim())) {
      this.toast.error('Enter the email they log in with.');
      return;
    }
    this.busy.set(true);
    const done = await this.toast.run(
      async () => {
        const { error } = await (
          await this.db.db()
        ).rpc('admin_set_staff', {
          p_email: this.email.trim(),
          p_role: this.role,
          p_name: this.name.trim() || null,
        });
        if (error) throw new Error(error.message);
      },
      this.role === 'customer' ? 'Office access removed' : 'Saved',
    );
    this.busy.set(false);
    if (done) {
      this.email = this.name = '';
      this.role = 'staff';
      await this.load();
    }
  }
}
