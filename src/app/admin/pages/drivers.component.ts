import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AdminDbService } from '../core/admin-db.service';
import { CAR_TYPES, day } from '../core/format';
import { ok } from '../core/paged-list';
import { ToastService } from '../core/toast.service';
import { BadgeComponent } from '../ui/badge.component';
import { ContactActionsComponent } from '../ui/contact-actions.component';
import { PageHeadComponent } from '../ui/page-head.component';
import { SearchBoxComponent } from '../ui/search-box.component';
import { SkeletonRowComponent } from '../ui/skeleton-row.component';

interface Driver {
  id?: number;
  full_name: string;
  mobile: string;
  alt_mobile: string | null;
  license_no: string | null;
  license_expiry: string | null;
  status: 'pending' | 'approved' | 'suspended';
  notes: string | null;
}

interface Vehicle {
  id?: number;
  driver_id: number | null;
  registration_no: string;
  car_type: string;
  model: string | null;
  seats: number | null;
  insurance_expiry: string | null;
  permit_expiry: string | null;
  puc_expiry: string | null;
  is_active: boolean;
}

const blankDriver = (): Driver => ({
  full_name: '',
  mobile: '',
  alt_mobile: null,
  license_no: null,
  license_expiry: null,
  status: 'approved',
  notes: null,
});
const blankVehicle = (): Vehicle => ({
  driver_id: null,
  registration_no: '',
  car_type: 'Sedan',
  model: null,
  seats: 4,
  insurance_expiry: null,
  permit_expiry: null,
  puc_expiry: null,
  is_active: true,
});

@Component({
  selector: 'kc-admin-drivers',
  imports: [SkeletonRowComponent, FormsModule, BadgeComponent, ContactActionsComponent, PageHeadComponent, SearchBoxComponent],
  template: `
    <kc-page-head title="Drivers and cars" sub="Only approved drivers and active cars can be assigned to bookings." />

    <div class="mt-5 grid gap-3 sm:grid-cols-3">
      <div class="kc-adm-card p-4">
        <p class="text-xs font-medium text-kc-muted">Approved drivers</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">
          {{ approved() }}<span class="text-base font-normal text-kc-muted"> / {{ drivers().length }}</span>
        </p>
      </div>
      <div class="kc-adm-card p-4">
        <p class="text-xs font-medium text-kc-muted">Active cars</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">
          {{ activeCars() }}<span class="text-base font-normal text-kc-muted"> / {{ vehicles().length }}</span>
        </p>
      </div>
      <div class="kc-adm-card p-4" [class.!bg-red-50]="expiring()" [class.!border-red-100]="expiring()">
        <p class="text-xs font-medium" [class]="expiring() ? 'text-red-800' : 'text-kc-muted'">
          Papers expired / due in 30 days
        </p>
        <p class="mt-1 text-2xl font-semibold tabular-nums" [class.text-red-700]="expiring()">{{ expiring() }}</p>
      </div>
    </div>

    <div
      class="kc-adm-card sticky top-[56px] z-20 mt-5 flex flex-wrap items-center gap-2 p-3 shadow-sm lg:top-2"
    >
      <kc-search placeholder="Search driver name, mobile, licence or car number" [(value)]="q" />
      @if (q()) {
        <button
          type="button"
          class="h-10 rounded-xl px-3 text-sm font-medium text-kc-teal hover:bg-kc-teal/5"
          (click)="q.set('')"
        >
          Clear
        </button>
        <span class="px-1 text-sm text-kc-muted"
          >{{ shownDrivers().length }} {{ shownDrivers().length === 1 ? 'driver' : 'drivers' }} ·
          {{ shownVehicles().length }} {{ shownVehicles().length === 1 ? 'car' : 'cars' }}</span
        >
      }
    </div>

    <div class="mt-5 grid gap-5 2xl:grid-cols-2">
      <section class="kc-adm-card min-w-0 overflow-hidden">
        <div class="kc-adm-card-head">
          <h2 class="font-semibold">
            Drivers
            <span class="ml-1 text-sm font-normal text-kc-muted"
              >{{ shownDrivers().length }}@if (q()) { <span>of {{ drivers().length }}</span> }</span
            >
          </h2>
          <button type="button" class="kc-adm-btn-primary" (click)="d = blankDriver()">+ Add driver</button>
        </div>
        @if (d) {
          <form
            class="grid gap-3 border-b border-kc-line bg-kc-surface/60 p-5 sm:grid-cols-2"
            (ngSubmit)="saveDriver()"
          >
            <p class="text-sm font-semibold sm:col-span-2">{{ d.id ? 'Edit ' + d.full_name : 'New driver' }}</p>
            <label
              ><span class="kc-adm-label">Name *</span
              ><input class="kc-adm-input w-full" name="n" required [(ngModel)]="d.full_name"
            /></label>
            <label
              ><span class="kc-adm-label">Mobile (10 digits) *</span
              ><input class="kc-adm-input w-full" name="m" required inputmode="numeric" [(ngModel)]="d.mobile"
            /></label>
            <label
              ><span class="kc-adm-label">Other mobile</span
              ><input class="kc-adm-input w-full" name="am" inputmode="numeric" [(ngModel)]="d.alt_mobile"
            /></label>
            <label
              ><span class="kc-adm-label">Status</span>
              <select class="kc-adm-input w-full" name="s" [(ngModel)]="d.status">
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
            <label
              ><span class="kc-adm-label">Licence no.</span
              ><input class="kc-adm-input w-full uppercase" name="l" [(ngModel)]="d.license_no"
            /></label>
            <label
              ><span class="kc-adm-label">Licence expiry</span
              ><input class="kc-adm-input w-full" type="date" name="le" [(ngModel)]="d.license_expiry"
            /></label>
            <label class="sm:col-span-2"
              ><span class="kc-adm-label">Notes</span
              ><input class="kc-adm-input w-full" name="no" [(ngModel)]="d.notes"
            /></label>
            <div class="flex gap-2 sm:col-span-2">
              <button class="kc-adm-btn-primary" type="submit">{{ d.id ? 'Save driver' : 'Add driver' }}</button>
              <button class="kc-adm-btn" type="button" (click)="d = null">Cancel</button>
            </div>
          </form>
        }
        <div class="overflow-x-auto">
          <table class="kc-adm-table kc-rows-tight">
            <thead>
              <tr>
                <th>Driver</th>
                <th>Licence</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (x of shownDrivers(); track x.id) {
                <tr [class.opacity-60]="x.status === 'suspended'">
                  <td>
                    <span class="flex items-start gap-2">
                      <span
                        class="grid size-7 shrink-0 place-items-center rounded-full bg-kc-teal/10 text-[11px] font-semibold text-kc-teal uppercase"
                        >{{ x.full_name.charAt(0) }}</span
                      >
                      <span class="min-w-0">
                        <span class="block max-w-44 truncate font-medium text-kc-ink">{{ x.full_name }}</span>
                        <kc-contact [mobile]="x.mobile" [compact]="true" />
                        @if (x.notes) {
                          <span class="block max-w-52 truncate text-xs text-kc-muted">{{ x.notes }}</span>
                        }
                        @if (carsOf(x.id).length) {
                          <span class="mt-1 flex flex-wrap gap-1">
                            @for (c of carsOf(x.id); track c.id) {
                              <span class="kc-adm-pill" [title]="c.model || c.car_type">{{ c.registration_no }}</span>
                            }
                          </span>
                        }
                      </span>
                    </span>
                  </td>
                  <td class="whitespace-nowrap">
                    <span class="block text-[13px] text-kc-ink">{{ x.license_no || '—' }}</span>
                    @if (x.license_expiry) {
                      <span
                        class="mt-1 inline-block rounded-md px-1.5 py-0.5 text-xs font-medium"
                        [class]="expiry(x.license_expiry).cls"
                        >{{ expiry(x.license_expiry).label }}</span
                      >
                    }
                  </td>
                  <td><kc-badge [value]="x.status" /></td>
                  <td class="text-right">
                    <button type="button" class="kc-adm-btn" (click)="d = { ...x }">Edit</button>
                  </td>
                </tr>
              } @empty {
                @if (loading()) {
                  @for (i of [1, 2, 3, 4, 5]; track i) {
                    <tr kcSkeleton [cols]="4" [i]="i"></tr>
                  }
                } @else {
                  <tr>
                    <td colspan="4" class="py-10 text-center text-kc-muted">
                      {{ q() ? 'No driver matches that search.' : 'No drivers yet.' }}
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="kc-adm-card min-w-0 overflow-hidden">
        <div class="kc-adm-card-head">
          <h2 class="font-semibold">
            Cars
            <span class="ml-1 text-sm font-normal text-kc-muted"
              >{{ shownVehicles().length }}@if (q()) { <span>of {{ vehicles().length }}</span> }</span
            >
          </h2>
          <button type="button" class="kc-adm-btn-primary" (click)="v = blankVehicle()">+ Add car</button>
        </div>
        @if (v) {
          <form
            class="grid gap-3 border-b border-kc-line bg-kc-surface/60 p-5 sm:grid-cols-2"
            (ngSubmit)="saveVehicle()"
          >
            <p class="text-sm font-semibold sm:col-span-2">{{ v.id ? 'Edit ' + v.registration_no : 'New car' }}</p>
            <label
              ><span class="kc-adm-label">Car number *</span
              ><input
                class="kc-adm-input w-full uppercase"
                name="r"
                required
                placeholder="CG04AB1234"
                [(ngModel)]="v.registration_no"
            /></label>
            <label
              ><span class="kc-adm-label">Type</span>
              <select class="kc-adm-input w-full" name="t" [(ngModel)]="v.car_type">
                @for (c of cars; track c) {
                  <option [value]="c">{{ c }}</option>
                }
              </select>
            </label>
            <label
              ><span class="kc-adm-label">Model</span
              ><input class="kc-adm-input w-full" name="mo" placeholder="Dzire, Ertiga…" [(ngModel)]="v.model"
            /></label>
            <label
              ><span class="kc-adm-label">Seats</span
              ><input class="kc-adm-input w-full" type="number" name="se" [(ngModel)]="v.seats"
            /></label>
            <label class="sm:col-span-2"
              ><span class="kc-adm-label">Usual driver</span>
              <select class="kc-adm-input w-full" name="dr" [(ngModel)]="v.driver_id">
                <option [ngValue]="null">— none —</option>
                @for (x of drivers(); track x.id) {
                  <option [ngValue]="x.id">{{ x.full_name }}</option>
                }
              </select>
            </label>
            <label
              ><span class="kc-adm-label">Insurance expiry</span
              ><input class="kc-adm-input w-full" type="date" name="ie" [(ngModel)]="v.insurance_expiry"
            /></label>
            <label
              ><span class="kc-adm-label">Permit expiry</span
              ><input class="kc-adm-input w-full" type="date" name="pe" [(ngModel)]="v.permit_expiry"
            /></label>
            <label
              ><span class="kc-adm-label">PUC expiry</span
              ><input class="kc-adm-input w-full" type="date" name="pu" [(ngModel)]="v.puc_expiry"
            /></label>
            <label class="flex items-center gap-2 self-end pb-3 text-sm"
              ><input type="checkbox" class="size-4 accent-kc-teal" name="a" [(ngModel)]="v.is_active" /> Active (can be
              assigned)</label
            >
            <div class="flex gap-2 sm:col-span-2">
              <button class="kc-adm-btn-primary" type="submit">{{ v.id ? 'Save car' : 'Add car' }}</button>
              <button class="kc-adm-btn" type="button" (click)="v = null">Cancel</button>
            </div>
          </form>
        }
        <div class="overflow-x-auto">
          <table class="kc-adm-table kc-rows-tight">
            <thead>
              <tr>
                <th>Car</th>
                <th>Driver</th>
                <th>Papers</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (x of shownVehicles(); track x.id) {
                <tr [class.opacity-50]="!x.is_active">
                  <td class="whitespace-nowrap">
                    <span class="block font-semibold tracking-wide text-kc-ink">{{ x.registration_no }}</span>
                    <span class="text-xs text-kc-muted"
                      >{{ x.car_type }}{{ x.model ? ' · ' + x.model : ''
                      }}{{ x.seats ? ' · ' + x.seats + ' seats' : '' }}</span
                    >
                  </td>
                  <td class="whitespace-nowrap">
                    <select
                      class="kc-adm-cell-input w-40"
                      aria-label="Driver for this car"
                      [ngModel]="x.driver_id"
                      [disabled]="savingCar() === x.id"
                      (ngModelChange)="setVehicleDriver(x, $event)"
                    >
                      <option [ngValue]="null">— no driver —</option>
                      @for (dd of drivers(); track dd.id) {
                        <option [ngValue]="dd.id">{{ dd.full_name }}</option>
                      }
                    </select>
                  </td>
                  <td>
                    <span class="flex flex-wrap gap-1">
                      @for (p of papers(x); track p.k) {
                        <span
                          class="rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap"
                          [class]="expiry(p.d).cls"
                          [title]="p.k + ': ' + day(p.d)"
                          >{{ p.k }} {{ p.d ? expiry(p.d).short : '—' }}</span
                        >
                      }
                    </span>
                  </td>
                  <td class="text-right">
                    <button type="button" class="kc-adm-btn" (click)="v = { ...x }">Edit</button>
                  </td>
                </tr>
              } @empty {
                @if (loading()) {
                  @for (i of [1, 2, 3, 4, 5]; track i) {
                    <tr kcSkeleton [cols]="4" [i]="i"></tr>
                  }
                } @else {
                  <tr>
                    <td colspan="4" class="py-10 text-center text-kc-muted">
                      {{ q() ? 'No car matches that search.' : 'No cars yet.' }}
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriversComponent {
  private readonly db = inject(AdminDbService);
  private readonly toast = inject(ToastService);
  protected readonly cars = CAR_TYPES;
  protected readonly day = day;
  protected readonly blankDriver = blankDriver;
  protected readonly blankVehicle = blankVehicle;

  protected readonly drivers = signal<Driver[]>([]);
  protected readonly vehicles = signal<Vehicle[]>([]);
  protected readonly loading = signal(true);
  protected readonly approved = computed(() => this.drivers().filter((x) => x.status === 'approved').length);
  protected readonly activeCars = computed(() => this.vehicles().filter((x) => x.is_active).length);
  /** Licences + car papers that are expired or due within 30 days (active only). */
  protected readonly expiring = computed(
    () =>
      this.drivers().filter((x) => x.status !== 'suspended' && this.soon(x.license_expiry)).length +
      this.vehicles()
        .filter((x) => x.is_active)
        .reduce((n, x) => n + this.papers(x).filter((p) => this.soon(p.d)).length, 0),
  );
  protected d: Driver | null = null;
  protected v: Vehicle | null = null;

  // ---- search ------------------------------------------------------------
  /** One box for both lists: driver name / mobile / licence, or a car number. */
  protected readonly q = signal('');
  /** The car being re-assigned right now (its select is disabled while saving). */
  protected readonly savingCar = signal<number | null>(null);
  private readonly needle = computed(() => this.q().trim().toLowerCase().replace(/\s+/g, ' '));

  /** Cars of one driver (shown as pills in the driver row, so a car number finds its driver). */
  protected carsOf(driverId: number | undefined): Vehicle[] {
    return driverId ? this.vehicles().filter((v) => v.driver_id === driverId) : [];
  }

  /** Matches the text as typed, and also ignoring spaces/dashes, so "CG 04 AB" finds CG04AB1234. */
  private hit(needle: string, ...fields: (string | null | undefined)[]): boolean {
    const hay = fields.filter(Boolean).join(' ').toLowerCase();
    const bare = (t: string) => t.replace(/[^a-z0-9]/g, '');
    return hay.includes(needle) || bare(hay).includes(bare(needle));
  }

  protected readonly shownDrivers = computed(() => {
    const n = this.needle();
    if (!n) return this.drivers();
    return this.drivers().filter((d) =>
      this.hit(
        n,
        d.full_name,
        d.mobile,
        d.alt_mobile,
        d.license_no,
        d.notes,
        ...this.carsOf(d.id).flatMap((v) => [v.registration_no, v.model]),
      ),
    );
  });

  protected readonly shownVehicles = computed(() => {
    const n = this.needle();
    if (!n) return this.vehicles();
    return this.vehicles().filter((v) => {
      const d = this.drivers().find((x) => x.id === v.driver_id);
      return this.hit(n, v.registration_no, v.model, v.car_type, d?.full_name, d?.mobile, d?.alt_mobile);
    });
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    const db = await this.db.db();
    const [d, v] = await Promise.all([
      db
        .from('drivers')
        .select('id,full_name,mobile,alt_mobile,license_no,license_expiry,status,notes')
        .order('full_name'),
      db
        .from('vehicles')
        .select('id,driver_id,registration_no,car_type,model,seats,insurance_expiry,permit_expiry,puc_expiry,is_active')
        .order('registration_no'),
    ]);
    this.loading.set(false);
    if (d.error || v.error) this.toast.error(d.error ?? v.error);
    this.drivers.set((d.data ?? []) as Driver[]);
    this.vehicles.set((v.data ?? []) as Vehicle[]);
  }

  protected driverName(id: number | null): string {
    return this.drivers().find((x) => x.id === id)?.full_name ?? '';
  }

  protected papers(x: Vehicle): { k: string; d: string | null }[] {
    return [
      { k: 'Ins', d: x.insurance_expiry },
      { k: 'Permit', d: x.permit_expiry },
      { k: 'PUC', d: x.puc_expiry },
    ];
  }

  /** Colour + label for an expiry date: red expired, amber within 30 days, grey fine. */
  protected expiry(date: string | null): { label: string; short: string; cls: string } {
    if (!date) return { label: 'No date', short: '—', cls: 'bg-kc-surface text-kc-muted' };
    const days = Math.floor((new Date(date).getTime() - Date.now()) / 86_400_000);
    const short = day(date).replace(/^\d+ /, '').replace(' 20', " '");
    if (days < 0) return { label: `Expired ${day(date)}`, short, cls: 'bg-red-50 text-red-700 ring-1 ring-red-100' };
    if (days <= 30)
      return { label: `Expires in ${days} d`, short, cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-100' };
    return { label: `Valid till ${day(date)}`, short, cls: 'bg-kc-surface text-kc-muted' };
  }

  /** Expired or expiring within 30 days. */
  protected soon(date: string | null): boolean {
    return !!date && new Date(date).getTime() < Date.now() + 30 * 86_400_000;
  }

  /**
   * Changes which driver a car belongs to, straight from the list.
   * Cars and drivers move around often, so this is one click instead of opening the car form.
   */
  protected async setVehicleDriver(x: Vehicle, driverId: number | null): Promise<void> {
    const id = x.id;
    if (!id || x.driver_id === driverId) return;
    this.savingCar.set(id);
    const db = await this.db.db();
    const done = await this.toast.run(
      async () => ok(await db.from('vehicles').update({ driver_id: driverId }).eq('id', id)),
      driverId ? `${x.registration_no} → ${this.driverName(driverId)}` : `${x.registration_no}: driver removed`,
    );
    this.savingCar.set(null);
    if (!done) return;
    this.vehicles.update((list) => list.map((v) => (v.id === id ? { ...v, driver_id: driverId } : v)));
    if (this.v?.id === id) this.v = { ...this.v, driver_id: driverId };
  }

  protected async saveDriver(): Promise<void> {
    const x = this.d!;
    const mobile = x.mobile.replace(/\D/g, '').slice(-10);
    if (!x.full_name.trim() || mobile.length !== 10) {
      this.toast.error('Name and a 10-digit mobile are required.');
      return;
    }
    const row = {
      ...x,
      full_name: x.full_name.trim(),
      mobile,
      license_expiry: x.license_expiry || null,
      notes: x.notes?.trim() || null,
    };
    const { id, ...data } = row;
    const db = await this.db.db();
    if (
      await this.toast.run(
        async () => ok(id ? await db.from('drivers').update(data).eq('id', id) : await db.from('drivers').insert(data)),
        'Driver saved',
      )
    ) {
      this.d = null;
      await this.load();
    }
  }

  protected async saveVehicle(): Promise<void> {
    const x = this.v!;
    const reg = x.registration_no.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (reg.length < 6) {
      this.toast.error('Enter the car number, e.g. CG04AB1234.');
      return;
    }
    const { id, ...data } = {
      ...x,
      registration_no: reg,
      insurance_expiry: x.insurance_expiry || null,
      permit_expiry: x.permit_expiry || null,
      puc_expiry: x.puc_expiry || null,
    };
    const db = await this.db.db();
    if (
      await this.toast.run(
        async () =>
          ok(id ? await db.from('vehicles').update(data).eq('id', id) : await db.from('vehicles').insert(data)),
        'Car saved',
      )
    ) {
      this.v = null;
      await this.load();
    }
  }
}
