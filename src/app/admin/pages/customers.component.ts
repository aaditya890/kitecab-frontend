import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RouterLink } from '@angular/router';

import { AdminDbService } from '../core/admin-db.service';
import { day, downloadCsv, rs, typeLabel } from '../core/format';
import { PagedList, searchTerm, toPage } from '../core/paged-list';
import { BadgeComponent } from '../ui/badge.component';
import { ContactActionsComponent } from '../ui/contact-actions.component';
import { ExportButtonComponent } from '../ui/export-button.component';
import { PageHeadComponent } from '../ui/page-head.component';
import { PagerComponent } from '../ui/pager.component';
import { SkeletonRowComponent } from '../ui/skeleton-row.component';
import { SearchBoxComponent } from '../ui/search-box.component';

interface Row {
  id: number;
  full_name: string;
  mobile: string;
  email: string | null;
  bookings: number;
  total_fare: number;
  last_trip: string | null;
}

interface Trip {
  id: number;
  booking_type: string;
  car_type: string;
  pickup_location: string;
  drop_location: string | null;
  rental_package: string | null;
  pickup_date: string;
  fare: number;
  status: string;
}

type Sort = 'id' | 'bookings' | 'total_fare' | 'last_trip';

const SORTS: { key: Sort; label: string }[] = [
  { key: 'id', label: 'Newest' },
  { key: 'last_trip', label: 'Recent trip' },
  { key: 'bookings', label: 'Most trips' },
  { key: 'total_fare', label: 'Top spenders' },
];

@Component({
  selector: 'kc-admin-customers',
  imports: [
    SkeletonRowComponent,
    FormsModule,
    RouterLink,
    BadgeComponent,
    ContactActionsComponent,
    ExportButtonComponent,
    PageHeadComponent,
    PagerComponent,
    SearchBoxComponent,
  ],
  template: `
    <kc-page-head title="Customers" [sub]="subtitle()">
      <kc-export (export)="exportCsv()" />
    </kc-page-head>

    <div class="-mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Sort">
      @for (s of sorts; track s.key) {
        <button
          type="button"
          role="tab"
          class="kc-adm-chip shrink-0 !normal-case"
          [class.kc-adm-chip-on]="sort === s.key"
          [attr.aria-selected]="sort === s.key"
          (click)="setSort(s.key)"
        >
          {{ s.label }}
        </button>
      }
    </div>

    <div class="kc-adm-card mt-3 flex flex-wrap items-center gap-2 p-2">
      <kc-search placeholder="Search name or mobile" [(value)]="q" (typed)="list.debounce()" />
      @if (q) {
        <button
          type="button"
          class="h-10 rounded-xl px-3 text-sm font-medium text-kc-teal hover:bg-kc-teal/5"
          (click)="q = ''; list.reset()"
        >
          Clear
        </button>
      }
    </div>

    @if (list.error()) {
      <p class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{{ list.error() }}</p>
    }

    <div class="mt-4 grid gap-4" [class.xl:grid-cols-[1fr_400px]]="!!sel()">
      <div class="kc-adm-card min-w-0 overflow-hidden transition-opacity" [class.opacity-60]="list.loading()">
        <div class="overflow-x-auto">
          <table class="kc-adm-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Contact</th>
                <th class="!text-right">Trips</th>
                <th class="!text-right">Total fare</th>
                <th>Last trip</th>
              </tr>
            </thead>
            <tbody>
              @for (c of list.rows(); track c.id) {
                <tr class="cursor-pointer" [class.kc-row-on]="sel()?.id === c.id" (click)="open(c)">
                  <td>
                    <span class="flex items-center gap-2.5">
                      <span
                        class="grid size-8 shrink-0 place-items-center rounded-full bg-kc-teal/10 text-xs font-semibold text-kc-teal uppercase"
                        >{{ initials(c.full_name) }}</span
                      >
                      <span class="min-w-0">
                        <span class="block max-w-52 truncate font-medium text-kc-ink">{{ c.full_name || '—' }}</span>
                        <span class="block max-w-52 truncate text-xs text-kc-muted">{{ c.email || 'No email' }}</span>
                      </span>
                    </span>
                  </td>
                  <td class="whitespace-nowrap"><kc-contact [mobile]="c.mobile" [compact]="true" /></td>
                  <td class="text-right">
                    <span
                      class="inline-block min-w-7 rounded-full px-2 py-0.5 text-center text-xs font-semibold tabular-nums"
                      [class]="c.bookings > 1 ? 'bg-kc-teal/10 text-kc-teal' : 'bg-kc-surface text-kc-muted'"
                      >{{ c.bookings }}</span
                    >
                  </td>
                  <td class="text-right font-semibold whitespace-nowrap text-kc-ink tabular-nums">
                    {{ rs(c.total_fare) }}
                  </td>
                  <td>
                    @if (c.last_trip) {
                      <span class="kc-adm-pill">{{ short(c.last_trip) }}</span>
                    } @else {
                      <span class="text-kc-muted">—</span>
                    }
                  </td>
                </tr>
              } @empty {
                @if (list.loading()) {
                  @for (i of [1, 2, 3, 4, 5]; track i) {
                    <tr kcSkeleton [cols]="5" [i]="i"></tr>
                  }
                } @else {
                  <tr>
                    <td colspan="5" class="py-14 text-center">
                      <span class="block font-medium text-kc-ink">No customers found</span>
                      <span class="mt-1 block text-sm text-kc-muted">Try another name or mobile number.</span>
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
        <kc-pager [list]="list" />
      </div>

      @if (sel(); as c) {
        <aside class="kc-adm-card h-fit overflow-hidden xl:sticky xl:top-4">
          <div class="flex items-start justify-between gap-2 p-4">
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="grid size-11 shrink-0 place-items-center rounded-full bg-kc-teal text-sm font-semibold text-white uppercase"
                >{{ initials(c.full_name) }}</span
              >
              <div class="min-w-0">
                <h2 class="truncate text-lg font-semibold">{{ c.full_name || '—' }}</h2>
                <p class="truncate text-sm text-kc-muted">{{ c.email || 'No email' }}</p>
              </div>
            </div>
            <button type="button" class="kc-adm-btn size-9 !px-0" (click)="sel.set(null)" aria-label="Close">✕</button>
          </div>
          <div class="px-4"><kc-contact [mobile]="c.mobile" /></div>

          <dl class="mt-4 grid grid-cols-3 divide-x divide-kc-line border-y border-kc-line text-center">
            <div class="p-3">
              <dt class="text-[11px] font-semibold tracking-wider text-kc-muted uppercase">Trips</dt>
              <dd class="mt-0.5 text-lg font-semibold tabular-nums">{{ c.bookings }}</dd>
            </div>
            <div class="p-3">
              <dt class="text-[11px] font-semibold tracking-wider text-kc-muted uppercase">Total</dt>
              <dd class="mt-0.5 text-lg font-semibold tabular-nums">{{ rs(c.total_fare) }}</dd>
            </div>
            <div class="p-3">
              <dt class="text-[11px] font-semibold tracking-wider text-kc-muted uppercase">Done</dt>
              <dd class="mt-0.5 text-lg font-semibold text-emerald-700 tabular-nums">{{ completed() }}</dd>
            </div>
          </dl>

          <div class="flex items-center justify-between px-4 pt-4 pb-2">
            <h3 class="text-sm font-semibold">Trips</h3>
            <a
              class="text-sm font-medium text-kc-teal hover:underline"
              routerLink="/kc-admin-0/bookings/new"
              [queryParams]="{ mobile: c.mobile }"
              >+ New booking</a
            >
          </div>
          <ul class="max-h-[60vh] overflow-y-auto px-2 pb-3">
            @for (t of trips(); track t.id) {
              <li>
                <a
                  [routerLink]="['/kc-admin-0/bookings', t.id]"
                  class="block rounded-xl px-2 py-2.5 transition hover:bg-kc-surface"
                  [class.opacity-60]="t.status === 'cancelled'"
                >
                  <span class="flex items-center justify-between gap-2">
                    <span class="truncate text-sm font-medium text-kc-ink"
                      >{{ t.pickup_location }} → {{ t.drop_location || t.rental_package || '-' }}</span
                    >
                    <span class="text-sm font-semibold tabular-nums">{{ rs(t.fare) }}</span>
                  </span>
                  <span class="mt-1 flex flex-wrap items-center gap-2 text-xs text-kc-muted">
                    <span class="font-medium text-kc-ink tabular-nums">#{{ t.id }}</span>
                    <span class="kc-adm-pill">{{ day(t.pickup_date) }}</span>
                    <span>{{ typeLabel(t.booking_type) }} · {{ t.car_type }}</span>
                    <kc-badge class="ml-auto" [value]="t.status" />
                  </span>
                </a>
              </li>
            } @empty {
              @if (tripsLoading()) {
                @for (i of [1, 2, 3]; track i) {
                  <li class="px-2 py-3" aria-hidden="true">
                    <span class="kc-skel h-4 w-3/5"></span>
                    <span class="kc-skel mt-2 h-3 w-2/5"></span>
                  </li>
                }
                <li class="sr-only">Loading…</li>
              } @else {
                <li class="px-2 py-6 text-center text-sm text-kc-muted">No trips yet.</li>
              }
            }
          </ul>
        </aside>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomersComponent {
  private readonly db = inject(AdminDbService);
  protected readonly rs = rs;
  protected readonly day = day;
  protected readonly typeLabel = typeLabel;
  protected readonly sorts = SORTS;
  protected q = '';
  protected sort: Sort = 'id';
  protected readonly sel = signal<Row | null>(null);
  protected readonly trips = signal<Trip[]>([]);
  protected readonly tripsLoading = signal(false);
  protected readonly completed = computed(() => this.trips().filter((t) => t.status === 'completed').length);
  private seq = 0;

  protected readonly list = new PagedList<Row>(async (from, to) =>
    toPage(await this.query(await this.db.db(), true).range(from, to)),
  );

  protected readonly subtitle = computed(() => {
    const n = this.list.total();
    return n ? `${n.toLocaleString('en-IN')} ${n === 1 ? 'customer' : 'customers'}` : '';
  });

  constructor() {
    void this.list.load();
  }

  private query(db: SupabaseClient, count: boolean) {
    let q = db
      .from('admin_customers')
      .select('id,full_name,mobile,email,bookings,total_fare,last_trip', count ? { count: 'exact' } : undefined);
    const t = searchTerm(this.q);
    if (t) q = /^\d+$/.test(t) ? q.like('mobile', `${t}%`) : q.ilike('full_name', `%${t}%`);
    return q.order(this.sort, { ascending: false, nullsFirst: false }).order('id', { ascending: false });
  }

  protected setSort(s: Sort): void {
    this.sort = s;
    void this.list.reset();
  }

  protected initials(name: string | null): string {
    const parts = (name ?? '')
      .replace(/[^\p{L}\s]/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).slice(0, 2);
  }

  /** 7 Nov (this year) or 7 Nov 2025. */
  protected short(d: string): string {
    return day(d).replace(` ${new Date().getFullYear()}`, '');
  }

  protected async open(c: Row): Promise<void> {
    if (this.sel()?.id === c.id) {
      this.sel.set(null);
      return;
    }
    const mine = ++this.seq;
    this.sel.set(c);
    this.trips.set([]);
    this.tripsLoading.set(true);
    const { data } = await (
      await this.db.db()
    )
      .from('bookings')
      .select('id,booking_type,car_type,pickup_location,drop_location,rental_package,pickup_date,fare,status')
      .eq('customer_id', c.id)
      .order('pickup_date', { ascending: false })
      .limit(50);
    if (mine !== this.seq) return;
    this.trips.set((data ?? []) as Trip[]);
    this.tripsLoading.set(false);
  }

  protected async exportCsv(): Promise<void> {
    const res = await this.query(await this.db.db(), false).limit(10000);
    if (res.data) downloadCsv('kitecab-customers.csv', res.data);
  }
}
