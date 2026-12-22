import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { SupabaseClient } from '@supabase/supabase-js';

import { AdminDbService } from '../core/admin-db.service';
import { downloadCsv, rs } from '../core/format';
import { PagedList, ok, searchTerm, toPage } from '../core/paged-list';
import { ToastService } from '../core/toast.service';
import { ExportButtonComponent } from '../ui/export-button.component';
import { PageHeadComponent } from '../ui/page-head.component';
import { PagerComponent } from '../ui/pager.component';
import { SkeletonRowComponent } from '../ui/skeleton-row.component';
import { SearchBoxComponent } from '../ui/search-box.component';

interface Row {
  id: number;
  from_location_id: number;
  to_location_id: number;
  pickup: string;
  drop: string;
  distance_km: number;
  hatchback_price: number;
  sedan_price: number;
  suv_price: number;
  is_active: boolean;
}

interface Place {
  id: number;
  name: string;
}

const ACTIVES = [
  { value: '', label: 'All routes', dot: '' },
  { value: 'on', label: 'Online', dot: 'bg-emerald-500' },
  { value: 'off', label: 'Switched off', dot: 'bg-zinc-400' },
];

const COLS =
  'id,from_location_id,to_location_id,pickup,drop,distance_km,hatchback_price,sedan_price,suv_price,is_active';

@Component({
  selector: 'kc-admin-routes',
  imports: [
    SkeletonRowComponent,
    FormsModule,
    ExportButtonComponent,
    PageHeadComponent,
    PagerComponent,
    SearchBoxComponent,
  ],
  template: `
    <kc-page-head title="Routes and one-way fares" [sub]="subtitle()">
      <kc-export (export)="exportCsv()" />
      <button type="button" class="kc-adm-btn-primary h-10" (click)="openNew()">+ Add route</button>
    </kc-page-head>

    @if (n) {
      <form class="kc-adm-card mt-5 overflow-hidden" (ngSubmit)="create()">
        <div class="kc-adm-card-head">
          <h2 class="font-semibold">New route</h2>
          <button type="button" class="kc-adm-btn size-9 !px-0" (click)="n = null" aria-label="Close">✕</button>
        </div>
        <div class="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-6">
          <label class="lg:col-span-3"
            ><span class="kc-adm-label">From</span>
            <select class="kc-adm-input w-full" name="f" required [(ngModel)]="n.from">
              <option [ngValue]="null" disabled>Choose a place</option>
              @for (p of places(); track p.id) {
                <option [ngValue]="p.id">{{ p.name }}</option>
              }
            </select>
          </label>
          <label class="lg:col-span-3"
            ><span class="kc-adm-label">To</span>
            <select class="kc-adm-input w-full" name="t" required [(ngModel)]="n.to">
              <option [ngValue]="null" disabled>Choose a place</option>
              @for (p of places(); track p.id) {
                <option [ngValue]="p.id">{{ p.name }}</option>
              }
            </select>
          </label>
          <label class="lg:col-span-1"
            ><span class="kc-adm-label">Distance (km)</span
            ><input class="kc-adm-input w-full" type="number" min="1" name="km" [(ngModel)]="n.km"
          /></label>
          <label class="lg:col-span-1"
            ><span class="kc-adm-label">Hatchback ₹</span
            ><input class="kc-adm-input w-full" type="number" min="1" name="h" [(ngModel)]="n.h"
          /></label>
          <label class="lg:col-span-1"
            ><span class="kc-adm-label">Sedan ₹</span
            ><input class="kc-adm-input w-full" type="number" min="1" name="s" [(ngModel)]="n.s"
          /></label>
          <label class="lg:col-span-1"
            ><span class="kc-adm-label">SUV ₹</span
            ><input class="kc-adm-input w-full" type="number" min="1" name="u" [(ngModel)]="n.u"
          /></label>
          <label class="flex items-center gap-2 self-end pb-3 text-sm sm:col-span-2 lg:col-span-2"
            ><input type="checkbox" class="size-4 accent-kc-teal" name="rev" [(ngModel)]="n.reverse" /> Also add the
            return route</label
          >
        </div>
        <div class="flex gap-2 border-t border-kc-line bg-kc-surface/50 px-5 py-3">
          <button class="kc-adm-btn-primary" type="submit">Add route</button>
          <button class="kc-adm-btn" type="button" (click)="n = null">Cancel</button>
        </div>
      </form>
    }

    <div class="-mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="On or off">
      @for (a of actives; track a.value) {
        <button
          type="button"
          role="tab"
          class="kc-adm-chip shrink-0 !normal-case"
          [class.kc-adm-chip-on]="active === a.value"
          [attr.aria-selected]="active === a.value"
          (click)="active = a.value; list.reset()"
        >
          @if (a.dot) {
            <span class="size-1.5 rounded-full" [class]="a.dot"></span>
          }
          {{ a.label }}
        </button>
      }
    </div>

    <div class="kc-adm-card mt-3 flex flex-wrap items-center gap-2 p-2">
      <kc-search placeholder="Search a place (pickup or drop)" [(value)]="q" (typed)="list.debounce()" />
      @if (q || active) {
        <button
          type="button"
          class="h-10 rounded-xl px-3 text-sm font-medium text-kc-teal hover:bg-kc-teal/5"
          (click)="q = active = ''; list.reset()"
        >
          Clear all
        </button>
      }
      <span class="hidden px-2 text-xs text-kc-muted lg:inline">Website updates within ~1 minute.</span>
    </div>

    @if (list.error()) {
      <p class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{{ list.error() }}</p>
    }

    <div class="kc-adm-card mt-4 overflow-hidden transition-opacity" [class.opacity-60]="list.loading()">
      <div class="overflow-x-auto">
        <table class="kc-adm-table">
          <thead>
            <tr>
              <th>Route</th>
              <th class="!text-right">Hatchback</th>
              <th class="!text-right">Sedan</th>
              <th class="!text-right">SUV</th>
              <th>Online</th>
              <th class="w-24"></th>
            </tr>
          </thead>
          <tbody>
            @for (r of list.rows(); track r.id) {
              @let editing = editId() === r.id;
              <tr [class.kc-row-on]="editing">
                <td class="min-w-56" [class.opacity-50]="!r.is_active">
                  <span class="flex items-center gap-1.5 font-medium text-kc-ink">
                    {{ r.pickup }}
                    <svg
                      viewBox="0 0 24 24"
                      class="size-3.5 shrink-0 text-kc-muted"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14m-5-5 5 5-5 5" />
                    </svg>
                    {{ r.drop }}
                  </span>
                  @if (editing) {
                    <label class="mt-1.5 inline-flex items-center gap-1.5 text-xs text-kc-muted"
                      ><input class="kc-adm-cell-input !h-8 !w-20" type="number" [(ngModel)]="e.distance_km" />
                      km</label
                    >
                    @if (revLoading()) {
                      <span class="mt-1.5 block text-xs text-kc-muted">Checking the reverse route…</span>
                    } @else {
                      <label class="mt-1.5 flex items-start gap-1.5 text-xs text-kc-muted">
                        <input type="checkbox" class="mt-0.5 size-3.5 shrink-0 accent-kc-teal" [(ngModel)]="mirror" />
                        <span>
                          @if (rev()) {
                            Also apply to the reverse route ({{ r.drop }} → {{ r.pickup }})
                          } @else {
                            Reverse route is not saved — also add it ({{ r.drop }} → {{ r.pickup }})
                          }
                        </span>
                      </label>
                    }
                  } @else {
                    <span class="kc-adm-pill mt-1">{{ r.distance_km }} km</span>
                  }
                </td>
                @if (editing) {
                  <td class="text-right">
                    <input
                      class="kc-adm-cell-input"
                      type="number"
                      aria-label="Hatchback price"
                      [(ngModel)]="e.hatchback_price"
                    />
                  </td>
                  <td class="text-right">
                    <input
                      class="kc-adm-cell-input"
                      type="number"
                      aria-label="Sedan price"
                      [(ngModel)]="e.sedan_price"
                    />
                  </td>
                  <td class="text-right">
                    <input class="kc-adm-cell-input" type="number" aria-label="SUV price" [(ngModel)]="e.suv_price" />
                  </td>
                } @else {
                  <td class="text-right font-medium tabular-nums" [class.opacity-50]="!r.is_active">
                    {{ rs(r.hatchback_price) }}
                  </td>
                  <td class="text-right font-medium tabular-nums" [class.opacity-50]="!r.is_active">
                    {{ rs(r.sedan_price) }}
                  </td>
                  <td class="text-right font-medium tabular-nums" [class.opacity-50]="!r.is_active">
                    {{ rs(r.suv_price) }}
                  </td>
                }
                <td>
                  <span class="inline-flex items-center gap-2">
                    <button
                      type="button"
                      class="kc-adm-switch"
                      [class.kc-adm-switch-on]="r.is_active"
                      role="switch"
                      [attr.aria-checked]="r.is_active"
                      [attr.aria-label]="'Online bookings ' + r.pickup + ' to ' + r.drop"
                      [disabled]="busy() === r.id"
                      (click)="toggle(r)"
                    ></button>
                    <span class="text-xs text-kc-muted">{{ r.is_active ? 'On' : 'Off' }}</span>
                  </span>
                </td>
                <td class="text-right whitespace-nowrap">
                  @if (editing) {
                    <span class="inline-flex gap-1.5">
                      <button type="button" class="kc-adm-btn-primary !px-3" (click)="save(r)">Save</button>
                      <button
                        type="button"
                        class="kc-adm-btn size-9 !px-0"
                        aria-label="Cancel"
                        (click)="editId.set(null)"
                      >
                        ✕
                      </button>
                    </span>
                  } @else {
                    <span class="inline-flex items-center gap-1.5">
                      <button type="button" class="kc-adm-btn" (click)="startEdit(r)">Edit</button>
                      @if (isAdmin()) {
                        <button
                          type="button"
                          class="grid size-9 place-items-center rounded-xl text-kc-muted hover:bg-red-50 hover:text-red-700"
                          (click)="askDelete(r)"
                          title="Delete route"
                          [attr.aria-label]="'Delete route ' + r.pickup + ' to ' + r.drop"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            class="size-4"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                          </svg>
                        </button>
                      }
                    </span>
                  }
                </td>
              </tr>
              @if (delId() === r.id) {
                <tr>
                  <td colspan="6" class="!py-3">
                    <div class="rounded-xl border border-red-200 bg-red-50/60 p-3">
                      <p class="text-sm text-red-900">
                        <b>Delete {{ r.pickup }} → {{ r.drop }} permanently?</b> This cannot be undone. To only hide it
                        from the website, switch it off instead.
                      </p>
                      <p class="mt-1 text-xs text-red-800">
                        Old bookings on this route stay, but they will no longer be linked to it.
                      </p>
                      @if (delRev(); as rv) {
                        <label class="mt-2 flex items-start gap-1.5 text-xs text-red-900">
                          <input type="checkbox" class="mt-0.5 size-3.5 shrink-0 accent-red-700" [(ngModel)]="delMirror" />
                          <span>Also delete the return route ({{ r.drop }} → {{ r.pickup }}, {{ rs(rv.sedan_price) }} sedan)</span>
                        </label>
                      }
                      <div class="mt-2 flex gap-2">
                        <button
                          type="button"
                          class="kc-adm-btn-primary !bg-red-700"
                          [disabled]="deleting()"
                          (click)="remove(r)"
                        >
                          Delete permanently</button
                        ><button type="button" class="kc-adm-btn" (click)="delId.set(null)">Keep it</button>
                      </div>
                    </div>
                  </td>
                </tr>
              }
            } @empty {
              @if (list.loading()) {
                @for (i of [1, 2, 3, 4, 5]; track i) {
                  <tr kcSkeleton [cols]="6" [i]="i"></tr>
                }
              } @else {
                <tr>
                  <td colspan="6" class="py-14 text-center">
                    <span class="block font-medium text-kc-ink">No routes found</span>
                    <span class="mt-1 block text-sm text-kc-muted">Search another place, or add the route.</span>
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
export class RoutesComponent {
  private readonly db = inject(AdminDbService);
  private readonly toast = inject(ToastService);
  protected readonly rs = rs;
  protected readonly actives = ACTIVES;
  protected q = '';
  protected active = '';
  protected readonly isAdmin = this.db.isAdmin;
  protected readonly busy = signal<number | null>(null);
  protected readonly editId = signal<number | null>(null);
  /** Row whose delete question is showing, and its reverse route if that is saved. */
  protected readonly delId = signal<number | null>(null);
  protected readonly delRev = signal<Row | null>(null);
  protected delMirror = false;
  protected readonly deleting = signal(false);
  protected e: Partial<Row> = {};
  /** The B → A row of the route being edited, if it is saved in the database. */
  protected readonly rev = signal<Row | null>(null);
  protected readonly revLoading = signal(false);
  /** "Also apply to the reverse route" — on by default when that route exists. */
  protected mirror = false;
  protected readonly places = signal<Place[]>([]);
  protected n: {
    from: number | null;
    to: number | null;
    km: number;
    h: number;
    s: number;
    u: number;
    reverse: boolean;
  } | null = null;

  protected readonly list = new PagedList<Row>(
    async (from, to) => toPage(await this.query(await this.db.db(), true).range(from, to)),
    50,
  );

  protected readonly subtitle = computed(() => {
    const n = this.list.total();
    return n
      ? `${n.toLocaleString('en-IN')} ${n === 1 ? 'route' : 'routes'} · switch one off to stop online bookings on it`
      : '';
  });

  constructor() {
    void this.list.load();
  }

  private query(db: SupabaseClient, count: boolean) {
    let q = db.from('admin_routes').select(COLS, count ? { count: 'exact' } : undefined);
    const t = searchTerm(this.q);
    if (t) q = q.or(`pickup.ilike.*${t}*,drop.ilike.*${t}*`);
    if (this.active) q = q.eq('is_active', this.active === 'on');
    return q.order('pickup').order('drop');
  }

  protected startEdit(r: Row): void {
    this.e = {
      distance_km: r.distance_km,
      hatchback_price: r.hatchback_price,
      sedan_price: r.sedan_price,
      suv_price: r.suv_price,
    };
    this.editId.set(r.id);
    this.delId.set(null);
    this.rev.set(null);
    this.mirror = false;
    void this.loadReverse(r);
  }

  /** The B → A row of a route, when it is saved in the database. */
  private async reverseOf(r: Row): Promise<Row | null> {
    const { data } = await (await this.db.db())
      .from('admin_routes')
      .select(COLS)
      .eq('from_location_id', r.to_location_id)
      .eq('to_location_id', r.from_location_id)
      .limit(1);
    return (data?.[0] ?? null) as Row | null;
  }

  /** Looks up the B → A row so the edit form knows whether it can mirror the fares. */
  private async loadReverse(r: Row): Promise<void> {
    this.revLoading.set(true);
    try {
      const row = await this.reverseOf(r);
      if (this.editId() !== r.id) return; // the office moved on to another row
      this.rev.set(row);
      this.mirror = !!row; // on when the reverse route exists, off when it would have to be created
    } finally {
      if (this.editId() === r.id) this.revLoading.set(false);
    }
  }

  private valid(...n: unknown[]): boolean {
    return n.every((x) => Number.isInteger(Number(x)) && Number(x) > 0);
  }

  protected async save(r: Row): Promise<void> {
    const e = this.e;
    if (!this.valid(e.distance_km, e.hatchback_price, e.sedan_price, e.suv_price)) {
      this.toast.error('Km and all prices must be whole numbers above 0.');
      return;
    }
    const patch = {
      distance_km: Number(e.distance_km),
      hatchback_price: Number(e.hatchback_price),
      sedan_price: Number(e.sedan_price),
      suv_price: Number(e.suv_price),
    };
    const rev = this.rev();
    const mirror = this.mirror;
    const both = `${r.pickup} → ${r.drop} and ${r.drop} → ${r.pickup} saved`;
    const message = !mirror ? `${r.pickup} → ${r.drop} saved` : rev ? both : `${both} (reverse route added)`;
    if (
      await this.toast.run(async () => {
        const db = await this.db.db();
        ok(await db.from('routes').update(patch).eq('id', r.id));
        if (!mirror) return;
        if (rev) ok(await db.from('routes').update(patch).eq('id', rev.id));
        else
          ok(
            await db
              .from('routes')
              .insert({ from_location_id: r.to_location_id, to_location_id: r.from_location_id, ...patch }),
          );
      }, message)
    ) {
      this.editId.set(null);
      await this.list.load();
    }
  }

  /** Opens the delete question for one row and looks up its return route. */
  protected async askDelete(r: Row): Promise<void> {
    this.editId.set(null);
    this.delId.set(r.id);
    this.delRev.set(null);
    this.delMirror = false;
    const row = await this.reverseOf(r);
    if (this.delId() === r.id) this.delRev.set(row);
  }

  /** Permanently removes a route (and optionally its return route). */
  protected async remove(r: Row): Promise<void> {
    if (this.deleting()) return;
    const rev = this.delRev();
    const alsoRev = this.delMirror && !!rev;
    const ids = alsoRev ? [r.id, rev!.id] : [r.id];
    const label = `${r.pickup} → ${r.drop}`;
    this.deleting.set(true);
    const done = await this.toast.run(
      async () => {
        const db = await this.db.db();
        const res = await db.from('routes').delete().in('id', ids).select('id');
        ok(res);
        if (!res.data?.length) throw new Error('Route was not deleted. Only an admin can delete routes.');
        await db.from('activity_log').insert({
          actor_id: this.db.userId(),
          entity: 'route',
          entity_id: String(r.id),
          action: 'deleted',
          detail: alsoRev ? `${label} and ${r.drop} → ${r.pickup}` : label,
        });
      },
      alsoRev ? `${label} and its return route deleted` : `${label} deleted`,
    );
    this.deleting.set(false);
    if (done) {
      this.delId.set(null);
      await this.list.load();
    }
  }

  protected async toggle(r: Row): Promise<void> {
    this.busy.set(r.id);
    await this.toast.run(
      async () => ok(await (await this.db.db()).from('routes').update({ is_active: !r.is_active }).eq('id', r.id)),
      `${r.pickup} → ${r.drop} is ${r.is_active ? 'off' : 'on'}`,
    );
    await this.list.load();
    this.busy.set(null);
  }

  protected async openNew(): Promise<void> {
    this.n = { from: null, to: null, km: 0, h: 0, s: 0, u: 0, reverse: true };
    if (!this.places().length) {
      const { data } = await (await this.db.db()).from('locations').select('id,name').order('name');
      this.places.set((data ?? []) as Place[]);
    }
  }

  protected async create(): Promise<void> {
    const n = this.n!;
    if (!n.from || !n.to || n.from === n.to || !this.valid(n.km, n.h, n.s, n.u)) {
      this.toast.error('Pick two different places and fill km and all three prices.');
      return;
    }
    const row = (a: number, b: number) => ({
      from_location_id: a,
      to_location_id: b,
      distance_km: +n.km,
      hatchback_price: +n.h,
      sedan_price: +n.s,
      suv_price: +n.u,
    });
    const rows = n.reverse ? [row(n.from, n.to), row(n.to, n.from)] : [row(n.from, n.to)];
    const done = await this.toast.run(
      async () => {
        const res = await (await this.db.db()).from('routes').insert(rows);
        if (res.error?.code === '23505')
          throw new Error('This route (or its return) already exists — search for it and edit it.');
        ok(res);
      },
      rows.length > 1 ? 'Route and return route added' : 'Route added',
    );
    if (done) {
      this.n = null;
      await this.list.reset();
    }
  }

  protected async exportCsv(): Promise<void> {
    const res = await this.query(await this.db.db(), false).limit(10000);
    if (res.data)
      downloadCsv(
        'kitecab-routes.csv',
        (res.data as unknown as Row[]).map(({ id, from_location_id, to_location_id, ...r }) => r),
      );
  }
}
