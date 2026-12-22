import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AdminDbService } from '../core/admin-db.service';
import { PagedList, ok, searchTerm, toPage } from '../core/paged-list';
import { ToastService } from '../core/toast.service';
import { PageHeadComponent } from '../ui/page-head.component';
import { PagerComponent } from '../ui/pager.component';
import { SkeletonRowComponent } from '../ui/skeleton-row.component';
import { SearchBoxComponent } from '../ui/search-box.component';

interface Row {
  id: number;
  name: string;
  slug: string;
  state: string;
  is_active: boolean;
  is_featured: boolean;
  sort_order: number;
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Places. Switching one off hides every route from or to it on the website. */
@Component({
  selector: 'kc-admin-locations',
  imports: [SkeletonRowComponent, FormsModule, PageHeadComponent, PagerComponent, SearchBoxComponent],
  template: `
    <kc-page-head
      title="Locations"
      sub="Switch a place off to stop all online bookings from or to it (strike, bad roads). Routes stay saved."
    />

    <form class="kc-adm-card mt-5 flex flex-wrap items-end gap-3 p-4" (ngSubmit)="add()">
      <label class="min-w-56 flex-1 sm:flex-none"
        ><span class="kc-adm-label">New place</span
        ><input class="kc-adm-input w-full sm:w-64" name="n" placeholder="e.g. Kawardha" [(ngModel)]="newName"
      /></label>
      <label
        ><span class="kc-adm-label">State</span>
        <select class="kc-adm-input w-28" name="s" [(ngModel)]="newState">
          @for (s of states; track s) {
            <option [value]="s">{{ s }}</option>
          }
        </select>
      </label>
      <button class="kc-adm-btn-primary min-h-11" type="submit" [disabled]="newName.trim().length < 2">
        + Add place
      </button>
      <span class="pb-3 text-xs text-kc-muted">Then add its routes in Routes and fares.</span>
    </form>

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
      <kc-search placeholder="Search place" [(value)]="q" (typed)="list.debounce()" />
      @if (q || active) {
        <button
          type="button"
          class="h-10 rounded-xl px-3 text-sm font-medium text-kc-teal hover:bg-kc-teal/5"
          (click)="q = active = ''; list.reset()"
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
              <th>Place</th>
              <th>State</th>
              <th>Online</th>
              <th>Featured</th>
              <th class="w-12"></th>
            </tr>
          </thead>
          <tbody>
            @for (l of list.rows(); track l.id) {
              <tr>
                <td [class.opacity-50]="!l.is_active">
                  <span class="block font-medium text-kc-ink">{{ l.name }}</span>
                  <span class="text-xs text-kc-muted">/{{ l.slug }}</span>
                </td>
                <td>
                  <span class="kc-adm-pill">{{ l.state }}</span>
                </td>
                <td>
                  <span class="inline-flex items-center gap-2">
                    <button
                      type="button"
                      class="kc-adm-switch"
                      [class.kc-adm-switch-on]="l.is_active"
                      role="switch"
                      [attr.aria-checked]="l.is_active"
                      [attr.aria-label]="'Online bookings ' + l.name"
                      [disabled]="busy() === l.id"
                      (click)="set(l, { is_active: !l.is_active })"
                    ></button>
                    <span class="text-xs text-kc-muted">{{ l.is_active ? 'On' : 'Off' }}</span>
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    class="kc-icon-btn"
                    [class]="
                      l.is_featured
                        ? 'text-amber-500 hover:bg-amber-50'
                        : 'text-kc-line hover:bg-kc-surface hover:text-kc-muted'
                    "
                    [attr.aria-pressed]="l.is_featured"
                    [attr.aria-label]="'Featured ' + l.name"
                    [title]="l.is_featured ? 'Featured — shown first' : 'Mark as featured'"
                    [disabled]="busy() === l.id"
                    (click)="set(l, { is_featured: !l.is_featured })"
                  >
                    <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" aria-hidden="true">
                      <path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
                    </svg>
                  </button>
                </td>
                <td class="text-right">
                  @if (isAdmin()) {
                    <button
                      type="button"
                      class="grid size-9 place-items-center rounded-xl text-kc-muted hover:bg-red-50 hover:text-red-700"
                      (click)="askDelete(l)"
                      title="Delete place"
                      [attr.aria-label]="'Delete place ' + l.name"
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
                </td>
              </tr>
              @if (delId() === l.id) {
                <tr>
                  <td colspan="5" class="!py-3">
                    <div class="rounded-xl border border-red-200 bg-red-50/60 p-3">
                      @if (delRoutes() === null) {
                        <p class="text-sm text-red-900">Checking the routes on {{ l.name }}…</p>
                      } @else if (delRoutes()! > 0) {
                        <p class="text-sm text-red-900">
                          <b>{{ l.name }} cannot be deleted yet.</b> {{ delRoutes() }}
                          {{ delRoutes() === 1 ? 'route uses' : 'routes use' }} this place. Delete those routes first in
                          Routes and fares, or just switch the place off to stop bookings.
                        </p>
                        <div class="mt-2">
                          <button type="button" class="kc-adm-btn" (click)="delId.set(null)">Close</button>
                        </div>
                      } @else {
                        <p class="text-sm text-red-900">
                          <b>Delete {{ l.name }} permanently?</b> This cannot be undone. To only stop bookings, switch it
                          off instead.
                        </p>
                        <div class="mt-2 flex gap-2">
                          <button
                            type="button"
                            class="kc-adm-btn-primary !bg-red-700"
                            [disabled]="deleting()"
                            (click)="remove(l)"
                          >
                            Delete permanently</button
                          ><button type="button" class="kc-adm-btn" (click)="delId.set(null)">Keep it</button>
                        </div>
                      }
                    </div>
                  </td>
                </tr>
              }
            } @empty {
              @if (list.loading()) {
                @for (i of [1, 2, 3, 4, 5]; track i) {
                  <tr kcSkeleton [cols]="5" [i]="i"></tr>
                }
              } @else {
                <tr>
                  <td colspan="5" class="py-14 text-center">
                    <span class="block font-medium text-kc-ink">No places found</span>
                    <span class="mt-1 block text-sm text-kc-muted">Add it above if it is new.</span>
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
export class LocationsComponent {
  private readonly db = inject(AdminDbService);
  private readonly toast = inject(ToastService);
  protected readonly states = ['CG', 'MH', 'MP', 'OD', 'BR', 'UP', 'JH', 'TS', 'AP'];
  protected readonly actives = [
    { value: '', label: 'All places', dot: '' },
    { value: 'on', label: 'Online', dot: 'bg-emerald-500' },
    { value: 'off', label: 'Switched off', dot: 'bg-zinc-400' },
  ];
  protected readonly busy = signal<number | null>(null);
  protected readonly isAdmin = this.db.isAdmin;
  /** Place whose delete question is showing, and how many routes still use it (null while counting). */
  protected readonly delId = signal<number | null>(null);
  protected readonly delRoutes = signal<number | null>(null);
  protected readonly deleting = signal(false);
  protected q = '';
  protected active = '';
  protected newName = '';
  protected newState = 'CG';

  protected readonly list = new PagedList<Row>(async (from, to) => {
    let q = (await this.db.db()).from('locations').select('id,name,slug,state,is_active,is_featured,sort_order', {
      count: 'exact',
    });
    const t = searchTerm(this.q);
    if (t) q = q.ilike('name', `%${t}%`);
    if (this.active) q = q.eq('is_active', this.active === 'on');
    return toPage(await q.order('name').range(from, to));
  }, 50);

  constructor() {
    void this.list.load();
  }

  protected async set(l: Row, patch: Partial<Row>): Promise<void> {
    this.busy.set(l.id);
    await this.toast.run(
      async () => ok(await (await this.db.db()).from('locations').update(patch).eq('id', l.id)),
      `${l.name} updated`,
    );
    await this.list.load();
    this.busy.set(null);
  }

  /** Opens the delete question and counts the routes that still use the place. */
  protected async askDelete(l: Row): Promise<void> {
    this.delId.set(l.id);
    this.delRoutes.set(null);
    const { count } = await (await this.db.db())
      .from('routes')
      .select('id', { count: 'exact', head: true })
      .or(`from_location_id.eq.${l.id},to_location_id.eq.${l.id}`);
    if (this.delId() === l.id) this.delRoutes.set(count ?? 0);
  }

  /** Permanently removes a place. The database refuses while any route still uses it. */
  protected async remove(l: Row): Promise<void> {
    if (this.deleting()) return;
    this.deleting.set(true);
    const done = await this.toast.run(async () => {
      const db = await this.db.db();
      const res = await db.from('locations').delete().eq('id', l.id).select('id');
      if (res.error?.code === '23503')
        throw new Error(`${l.name} is still used by a route. Delete those routes first.`);
      ok(res);
      if (!res.data?.length) throw new Error('Place was not deleted. Only an admin can delete places.');
      await db.from('activity_log').insert({
        actor_id: this.db.userId(),
        entity: 'location',
        entity_id: String(l.id),
        action: 'deleted',
        detail: l.name,
      });
    }, `${l.name} deleted`);
    this.deleting.set(false);
    if (done) {
      this.delId.set(null);
      await this.list.load();
    }
  }

  protected async add(): Promise<void> {
    const name = this.newName.trim().replace(/\s+/g, ' ');
    if (name.length < 2) return;
    const label = this.newState === 'CG' ? name : `${name} (${this.newState})`;
    const done = await this.toast.run(async () => {
      const res = await (await this.db.db()).from('locations').insert({
        name: label,
        slug: slugify(name) + (this.newState === 'CG' ? '' : '-' + this.newState.toLowerCase()),
        state: this.newState,
      });
      if (res.error?.code === '23505') throw new Error(`${label} already exists.`);
      ok(res);
    }, `${label} added`);
    if (done) {
      this.newName = '';
      this.q = name;
      await this.list.reset();
    }
  }
}
