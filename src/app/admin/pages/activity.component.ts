import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { SupabaseClient } from '@supabase/supabase-js';

import { AdminDbService } from '../core/admin-db.service';
import { day, stamp, todayIst } from '../core/format';
import { PagedList, searchTerm, toPage } from '../core/paged-list';
import { PageHeadComponent } from '../ui/page-head.component';
import { PagerComponent } from '../ui/pager.component';
import { SkeletonRowComponent } from '../ui/skeleton-row.component';
import { SearchBoxComponent } from '../ui/search-box.component';

interface Row {
  id: number;
  actor_id: string | null;
  actor_name: string;
  entity: string;
  entity_id: string;
  action: string;
  detail: string | null;
  created_at: string;
}

const ENTITIES = [
  { value: '', label: 'Everything' },
  { value: 'booking', label: 'Bookings' },
  { value: 'enquiry', label: 'Leads' },
  { value: 'staff', label: 'Staff' },
];

const ACTION_STYLE: Record<string, string> = {
  created: 'bg-emerald-50 text-emerald-800 ring-emerald-100',
  status: 'bg-sky-50 text-sky-800 ring-sky-100',
  driver: 'bg-violet-50 text-violet-800 ring-violet-100',
  fare: 'bg-amber-50 text-amber-900 ring-amber-100',
  follow_up: 'bg-kc-teal/5 text-kc-teal ring-kc-teal/10',
  collected: 'bg-emerald-50 text-emerald-800 ring-emerald-100',
  removed: 'bg-red-50 text-red-800 ring-red-100',
  deleted: 'bg-red-50 text-red-800 ring-red-100',
};

/** Everything that happened in the office, newest first, grouped by day. */
@Component({
  selector: 'kc-admin-activity',
  imports: [SkeletonRowComponent, FormsModule, RouterLink, PageHeadComponent, PagerComponent, SearchBoxComponent],
  template: `
    <kc-page-head
      title="Activity log"
      sub="Recorded automatically: bookings, status changes, drivers, fares, calls and notes."
    />

    <div class="-mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Type">
      @for (e of entities; track e.value) {
        <button
          type="button"
          role="tab"
          class="kc-adm-chip shrink-0 !normal-case"
          [class.kc-adm-chip-on]="entity === e.value"
          [attr.aria-selected]="entity === e.value"
          (click)="entity = e.value; list.reset()"
        >
          {{ e.label }}
        </button>
      }
    </div>

    <div class="kc-adm-card mt-3 flex flex-wrap items-center gap-2 p-2">
      <kc-search placeholder="Booking or lead number" [(value)]="q" (typed)="list.debounce()" />
      <select class="kc-adm-filter" [(ngModel)]="person" (ngModelChange)="list.reset()" aria-label="Person">
        <option value="">Everyone</option>
        @for (s of staff(); track s.id) {
          <option [value]="s.id">{{ s.name }}</option>
        }
      </select>
      @if (q || person || entity) {
        <button
          type="button"
          class="h-10 rounded-xl px-3 text-sm font-medium text-kc-teal hover:bg-kc-teal/5"
          (click)="q = person = entity = ''; list.reset()"
        >
          Clear all
        </button>
      }
    </div>

    @if (list.error()) {
      <p class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{{ list.error() }}</p>
    }

    <div class="kc-adm-card mt-4 overflow-hidden transition-opacity" [class.opacity-60]="list.loading()">
      <div class="overflow-x-auto">
        <table class="kc-adm-table">
          <thead>
            <tr>
              <th class="w-24">Time</th>
              <th>Who</th>
              <th>What</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            @for (g of groups(); track g.day) {
              <tr class="!bg-transparent">
                <td colspan="4" class="!border-0 !bg-transparent !px-2 !pt-3 !pb-0 !shadow-none">
                  <span class="text-xs font-semibold text-kc-ink">{{ g.label }}</span>
                  <span class="ml-2 text-xs text-kc-muted">{{ g.rows.length }}</span>
                </td>
              </tr>
              @for (a of g.rows; track a.id) {
                <tr>
                  <td class="whitespace-nowrap text-kc-muted tabular-nums">{{ time(a.created_at) }}</td>
                  <td class="whitespace-nowrap">
                    <span class="inline-flex items-center gap-2">
                      <span
                        class="grid size-7 place-items-center rounded-full text-xs font-semibold uppercase"
                        [class]="a.actor_id ? 'bg-kc-teal/10 text-kc-teal' : 'bg-kc-surface text-kc-muted'"
                        >{{ (a.actor_name || '?').charAt(0) }}</span
                      >
                      <span class="max-w-36 truncate font-medium text-kc-ink">{{ first(a.actor_name) }}</span>
                    </span>
                  </td>
                  <td class="whitespace-nowrap">
                    @if (a.entity === 'booking' && a.action === 'deleted') {
                      <span class="font-medium text-kc-muted tabular-nums line-through"
                        >Booking #{{ a.entity_id }}</span
                      >
                    } @else if (a.entity === 'booking') {
                      <a
                        class="font-medium text-kc-ink tabular-nums hover:text-kc-teal"
                        [routerLink]="['/kc-admin-0/bookings', a.entity_id]"
                        >Booking #{{ a.entity_id }}</a
                      >
                    } @else if (a.entity === 'enquiry') {
                      <span class="font-medium text-kc-ink tabular-nums">Lead #{{ a.entity_id }}</span>
                    } @else {
                      <span class="font-medium text-kc-ink capitalize">{{ a.entity }}</span>
                    }
                    <span
                      class="ml-2 rounded-full px-2 py-0.5 text-xs font-medium ring-1"
                      [class]="actionStyle(a.action)"
                      >{{ a.action.replace('_', ' ') }}</span
                    >
                  </td>
                  <td class="min-w-60 text-kc-ink">{{ a.detail || '—' }}</td>
                </tr>
              }
            } @empty {
              @if (list.loading()) {
                @for (i of [1, 2, 3, 4, 5]; track i) {
                  <tr kcSkeleton [cols]="4" [i]="i"></tr>
                }
              } @else {
                <tr>
                  <td colspan="4" class="py-14 text-center">
                    <span class="block font-medium text-kc-ink">Nothing here yet</span>
                    <span class="mt-1 block text-sm text-kc-muted">Try another person or clear the filters.</span>
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
      <kc-pager [list]="list" />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityComponent {
  private readonly db = inject(AdminDbService);
  protected readonly entities = ENTITIES;
  protected readonly staff = signal<{ id: string; name: string }[]>([]);
  protected person = '';
  protected entity = '';
  protected q = '';

  protected readonly list = new PagedList<Row>(
    async (from, to) => toPage<Row>(await this.query(await this.db.db()).range(from, to)),
    50,
  );

  /** Rows of the current page split by India date. */
  protected readonly groups = computed(() => {
    const today = todayIst();
    const yesterday = todayIst(-1);
    const out: { day: string; label: string; rows: Row[] }[] = [];
    for (const r of this.list.rows()) {
      const d = new Date(new Date(r.created_at).getTime() + 330 * 60_000).toISOString().slice(0, 10);
      let g = out[out.length - 1];
      if (!g || g.day !== d) {
        const label = d === today ? 'Today' : d === yesterday ? 'Yesterday' : day(d);
        g = { day: d, label, rows: [] };
        out.push(g);
      }
      g.rows.push(r);
    }
    return out;
  });

  constructor() {
    void this.list.load();
    void this.db.db().then(async (db) => {
      const { data } = await db.from('admin_staff').select('id,full_name,email');
      this.staff.set(
        (data ?? []).map((s) => ({
          id: s.id as string,
          name: (s.full_name || s.email) as string,
        })),
      );
    });
  }

  private query(db: SupabaseClient) {
    let q = db
      .from('admin_activity')
      .select('id,actor_id,actor_name,entity,entity_id,action,detail,created_at', { count: 'exact' });
    if (this.person) q = q.eq('actor_id', this.person);
    if (this.entity) q = q.eq('entity', this.entity);
    const t = searchTerm(this.q).replace(/^#/, '');
    if (t) q = q.eq('entity_id', t);
    return q.order('created_at', { ascending: false });
  }

  /** "4:51 PM" from a timestamp (India time). */
  protected time(ts: string): string {
    return stamp(ts).split(', ')[1] ?? '';
  }

  protected first(name: string | null): string {
    return (name || 'System').split(/[\s@]/)[0];
  }

  protected actionStyle(a: string): string {
    return ACTION_STYLE[a] ?? 'bg-kc-surface text-kc-muted ring-kc-line';
  }
}
