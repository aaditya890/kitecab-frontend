import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AdminDbService } from '../core/admin-db.service';
import { ok } from '../core/paged-list';
import { ToastService } from '../core/toast.service';
import { PageHeadComponent } from '../ui/page-head.component';
import { SkeletonRowComponent } from '../ui/skeleton-row.component';

interface Rental {
  id?: number;
  hours: number;
  km: number;
  hatchback_price: number;
  sedan_price: number;
  suv_price: number;
  is_active: boolean;
}

interface RoundTrip {
  id: number;
  waiting_slot: string;
  sort_order: number;
  hatchback_per_km: number;
  sedan_per_km: number;
  suv_per_km: number;
  hatchback_base: number;
  sedan_base: number;
  suv_base: number;
  is_active: boolean;
}

const RT_NUMBERS = [
  'hatchback_per_km',
  'sedan_per_km',
  'suv_per_km',
  'hatchback_base',
  'sedan_base',
  'suv_base',
] as const;

@Component({
  selector: 'kc-admin-rates',
  imports: [SkeletonRowComponent, FormsModule, PageHeadComponent],
  template: `
    <kc-page-head
      title="Local rental and round trip"
      sub="Prices for packages and round trips. The website booking form updates within about a minute."
    />

    <section class="kc-adm-card mt-5 overflow-hidden">
      <div class="kc-adm-card-head">
        <div>
          <h2 class="font-semibold">Local rental packages</h2>
          <p class="text-xs text-kc-muted">Hours + km included, fixed price per car type.</p>
        </div>
        <button type="button" class="kc-adm-btn" (click)="addRental()">+ Add package</button>
      </div>
      <div class="overflow-x-auto">
        <table class="kc-adm-table">
          <thead>
            <tr>
              <th>Package</th>
              <th>Hatchback ₹</th>
              <th>Sedan ₹</th>
              <th>SUV ₹</th>
              <th>Online</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (r of rentals(); track $index) {
              <tr [class.kc-row-dirty]="dirty.has(r)">
                <td class="whitespace-nowrap">
                  <span class="inline-flex items-center gap-1.5 text-sm text-kc-muted">
                    <input
                      class="kc-adm-cell-input !w-16"
                      type="number"
                      min="1"
                      aria-label="Hours"
                      [(ngModel)]="r.hours"
                      (ngModelChange)="touch(r)"
                    />
                    h ·
                    <input
                      class="kc-adm-cell-input !w-20"
                      type="number"
                      min="1"
                      aria-label="Km"
                      [(ngModel)]="r.km"
                      (ngModelChange)="touch(r)"
                    />
                    km
                  </span>
                </td>
                <td>
                  <input
                    class="kc-adm-cell-input"
                    type="number"
                    min="1"
                    aria-label="Hatchback price"
                    [(ngModel)]="r.hatchback_price"
                    (ngModelChange)="touch(r)"
                  />
                </td>
                <td>
                  <input
                    class="kc-adm-cell-input"
                    type="number"
                    min="1"
                    aria-label="Sedan price"
                    [(ngModel)]="r.sedan_price"
                    (ngModelChange)="touch(r)"
                  />
                </td>
                <td>
                  <input
                    class="kc-adm-cell-input"
                    type="number"
                    min="1"
                    aria-label="SUV price"
                    [(ngModel)]="r.suv_price"
                    (ngModelChange)="touch(r)"
                  />
                </td>
                <td>
                  <button
                    type="button"
                    class="kc-adm-switch"
                    [class.kc-adm-switch-on]="r.is_active"
                    role="switch"
                    [attr.aria-checked]="r.is_active"
                    aria-label="Online"
                    (click)="r.is_active = !r.is_active; touch(r)"
                  ></button>
                </td>
                <td class="text-right">
                  <button
                    type="button"
                    class="kc-adm-btn-primary !px-3"
                    [disabled]="!dirty.has(r)"
                    (click)="saveRental(r)"
                  >
                    {{ r.id ? 'Save' : 'Add' }}
                  </button>
                </td>
              </tr>
            } @empty {
              @if (loading()) {
                @for (i of [1, 2, 3, 4, 5]; track i) {
                  <tr kcSkeleton [cols]="6" [i]="i"></tr>
                }
              } @else {
                <tr>
                  <td colspan="6" class="py-10 text-center text-kc-muted">
                    {{ 'No packages yet.' }}
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </section>

    <section class="kc-adm-card mt-5 overflow-hidden">
      <div class="kc-adm-card-head">
        <div>
          <h2 class="font-semibold">Round trip rates</h2>
          <p class="text-xs text-kc-muted">Fare = per-km rate × approx km + base charge for the waiting time.</p>
        </div>
      </div>
      <div class="overflow-x-auto">
        <table class="kc-adm-table">
          <thead>
            <tr>
              <th>Waiting</th>
              <th>Hatch ₹/km</th>
              <th>Sedan ₹/km</th>
              <th>SUV ₹/km</th>
              <th>Hatch base</th>
              <th>Sedan base</th>
              <th>SUV base</th>
              <th>Online</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (r of roundTrip(); track r.id) {
              <tr [class.kc-row-dirty]="dirty.has(r)">
                <td class="font-medium whitespace-nowrap text-kc-ink">{{ r.waiting_slot }}</td>
                @for (k of rtNumbers; track k) {
                  <td>
                    <input
                      class="kc-adm-cell-input"
                      [class.!w-16]="k.endsWith('per_km')"
                      [class.!w-20]="!k.endsWith('per_km')"
                      type="number"
                      min="1"
                      [attr.aria-label]="r.waiting_slot + ' ' + k"
                      [(ngModel)]="r[k]"
                      (ngModelChange)="touch(r)"
                    />
                  </td>
                }
                <td>
                  <button
                    type="button"
                    class="kc-adm-switch"
                    [class.kc-adm-switch-on]="r.is_active"
                    role="switch"
                    [attr.aria-checked]="r.is_active"
                    aria-label="Online"
                    (click)="r.is_active = !r.is_active; touch(r)"
                  ></button>
                </td>
                <td class="text-right">
                  <button
                    type="button"
                    class="kc-adm-btn-primary !px-3"
                    [disabled]="!dirty.has(r)"
                    (click)="saveRoundTrip(r)"
                  >
                    Save
                  </button>
                </td>
              </tr>
            } @empty {
              @if (loading()) {
                @for (i of [1, 2, 3, 4, 5]; track i) {
                  <tr kcSkeleton [cols]="9" [i]="i"></tr>
                }
              } @else {
                <tr>
                  <td colspan="9" class="py-10 text-center text-kc-muted">
                    {{ 'No rates.' }}
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
      @if (example(); as ex) {
        <p class="border-t border-kc-line bg-kc-surface/50 px-5 py-3 text-sm text-kc-muted">
          Example: 100 km Sedan with “{{ ex.slot }}” waiting = {{ ex.perKm }} × 100 + {{ ex.base }} =
          <b class="text-kc-ink">₹{{ ex.total.toLocaleString('en-IN') }}</b>
        </p>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RatesComponent {
  private readonly db = inject(AdminDbService);
  private readonly toast = inject(ToastService);
  protected readonly rtNumbers = RT_NUMBERS;
  protected readonly rentals = signal<Rental[]>([]);
  protected readonly roundTrip = signal<RoundTrip[]>([]);
  protected readonly loading = signal(true);
  /** Rows edited but not saved yet (enables their Save button). */
  protected readonly dirty = new Set<object>();
  private readonly tick = signal(0);

  /** Live example using the first active round-trip slot. */
  protected readonly example = computed(() => {
    this.tick();
    const r = this.roundTrip().find((x) => x.is_active) ?? this.roundTrip()[0];
    if (!r) return null;
    const perKm = Number(r.sedan_per_km) || 0;
    const base = Number(r.sedan_base) || 0;
    return { slot: r.waiting_slot, perKm, base, total: perKm * 100 + base };
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    const db = await this.db.db();
    const [r, t] = await Promise.all([
      db.from('rental_packages').select('id,hours,km,hatchback_price,sedan_price,suv_price,is_active').order('hours'),
      db.from('round_trip_rates').select('*').order('sort_order'),
    ]);
    if (r.error || t.error) this.toast.error(r.error ?? t.error);
    this.dirty.clear();
    this.rentals.set((r.data ?? []) as Rental[]);
    this.roundTrip.set((t.data ?? []) as RoundTrip[]);
    this.loading.set(false);
  }

  protected touch(r: object): void {
    this.dirty.add(r);
    this.tick.update((n) => n + 1);
  }

  protected addRental(): void {
    const row: Rental = { hours: 0, km: 0, hatchback_price: 0, sedan_price: 0, suv_price: 0, is_active: true };
    this.dirty.add(row);
    this.rentals.update((l) => [...l, row]);
  }

  private positive(...n: unknown[]): boolean {
    return n.every((x) => Number.isInteger(Number(x)) && Number(x) > 0);
  }

  protected async saveRental(r: Rental): Promise<void> {
    if (!this.positive(r.hours, r.km, r.hatchback_price, r.sedan_price, r.suv_price)) {
      this.toast.error('All numbers must be whole numbers above 0.');
      return;
    }
    const { id, ...raw } = r;
    const data = {
      ...raw,
      hours: +r.hours,
      km: +r.km,
      hatchback_price: +r.hatchback_price,
      sedan_price: +r.sedan_price,
      suv_price: +r.suv_price,
    };
    const db = await this.db.db();
    if (
      await this.toast.run(
        async () =>
          ok(
            id
              ? await db.from('rental_packages').update(data).eq('id', id)
              : await db.from('rental_packages').insert(data),
          ),
        `${r.hours} hours ${r.km} km saved`,
      )
    ) {
      await this.load();
    }
  }

  protected async saveRoundTrip(r: RoundTrip): Promise<void> {
    if (!this.positive(...RT_NUMBERS.map((k) => r[k]))) {
      this.toast.error('All numbers must be whole numbers above 0.');
      return;
    }
    const patch: Record<string, unknown> = { is_active: r.is_active };
    for (const k of RT_NUMBERS) patch[k] = Number(r[k]);
    if (
      await this.toast.run(
        async () => ok(await (await this.db.db()).from('round_trip_rates').update(patch).eq('id', r.id)),
        `${r.waiting_slot} saved`,
      )
    ) {
      await this.load();
    }
  }
}
