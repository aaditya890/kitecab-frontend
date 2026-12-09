import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AdminDbService } from '../core/admin-db.service';
import { ok } from '../core/paged-list';
import { ToastService } from '../core/toast.service';
import { PageHeadComponent } from '../ui/page-head.component';

interface Business {
  name: string;
  address: string;
  gstin: string;
}

/**
 * Everything the owner may change without a developer.
 * Public values (phone, email, advance %) also update the website within a minute.
 */
@Component({
  selector: 'kc-admin-settings',
  imports: [FormsModule, PageHeadComponent],
  template: `
    <kc-page-head
      title="Settings"
      sub="Business rules. Public values (phone, email, advance %) update the website within a minute."
    />

    @if (loaded()) {
      <div class="mt-5 grid gap-5 xl:grid-cols-2">
        <section class="kc-adm-card overflow-hidden">
          <div class="kc-adm-card-head"><h2 class="font-semibold">Bookings</h2></div>
          <div class="space-y-5 p-5">
            <div
              class="flex items-start justify-between gap-4 rounded-xl p-3"
              [class]="bookingOpen ? 'bg-emerald-50' : 'bg-red-50'"
            >
              <div>
                <p class="text-sm font-semibold" [class]="bookingOpen ? 'text-emerald-900' : 'text-red-900'">
                  {{ bookingOpen ? 'Online bookings are ON' : 'Online bookings are OFF' }}
                </p>
                <p class="mt-0.5 text-xs" [class]="bookingOpen ? 'text-emerald-800' : 'text-red-800'">
                  Switch off to stop all website bookings (customers will be asked to call).
                </p>
              </div>
              <button
                type="button"
                class="kc-adm-switch mt-0.5"
                [class.kc-adm-switch-on]="bookingOpen"
                role="switch"
                [attr.aria-checked]="bookingOpen"
                aria-label="Accept online bookings"
                (click)="bookingOpen = !bookingOpen"
              ></button>
            </div>
            <label class="block"
              ><span class="kc-adm-label">Advance to pay online (%)</span>
              <span class="flex items-center gap-3">
                <input class="kc-adm-input w-28" type="number" min="0" max="100" [(ngModel)]="advance" />
                <span class="text-sm text-kc-muted">
                  @if (advance > 0) {
                    ₹{{ ((2000 * advance) / 100).toLocaleString('en-IN') }} on a ₹2,000 fare
                  } @else {
                    No online advance
                  }
                </span>
              </span>
            </label>
            <button type="button" class="kc-adm-btn-primary" (click)="saveBookings()">Save booking settings</button>
          </div>
        </section>

        <section class="kc-adm-card overflow-hidden">
          <div class="kc-adm-card-head">
            <div>
              <h2 class="font-semibold">Admin WhatsApp alerts</h2>
              <p class="text-xs text-kc-muted">These numbers get new enquiry, new booking and advance paid messages.</p>
            </div>
          </div>
          <div class="p-5">
            <ul class="space-y-2">
              @for (n of adminNumbers(); track $index) {
                <li class="flex items-center gap-2">
                  <span
                    class="grid size-11 shrink-0 place-items-center rounded-xl bg-[#15773a]/10 text-xs font-semibold text-[#15773a]"
                    >{{ $index + 1 }}</span
                  >
                  <input
                    class="kc-adm-input w-full max-w-60 tabular-nums"
                    inputmode="numeric"
                    placeholder="10-digit mobile"
                    [ngModel]="n"
                    (ngModelChange)="setNumber($index, $event)"
                    [attr.aria-label]="'Admin number ' + ($index + 1)"
                  />
                  <button
                    type="button"
                    class="kc-adm-btn size-11 !px-0 text-red-700"
                    (click)="removeNumber($index)"
                    aria-label="Remove number"
                  >
                    ✕
                  </button>
                </li>
              } @empty {
                <li class="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  No admin numbers — nobody gets booking alerts on WhatsApp.
                </li>
              }
            </ul>
            <div class="mt-4 flex gap-2">
              <button type="button" class="kc-adm-btn" (click)="adminNumbers.update((l) => [...l, ''])">
                + Add number
              </button>
              <button type="button" class="kc-adm-btn-primary" (click)="saveNumbers()">Save numbers</button>
            </div>
          </div>
        </section>

        <section class="kc-adm-card overflow-hidden">
          <div class="kc-adm-card-head"><h2 class="font-semibold">Contact on the website and invoice</h2></div>
          <div class="grid gap-3 p-5 sm:grid-cols-2">
            <label
              ><span class="kc-adm-label">Phone / WhatsApp</span
              ><input class="kc-adm-input w-full" [(ngModel)]="phone" placeholder="+916263676216"
            /></label>
            <label
              ><span class="kc-adm-label">Email</span
              ><input class="kc-adm-input w-full" type="email" [(ngModel)]="email"
            /></label>
            <label class="sm:col-span-2"
              ><span class="kc-adm-label">Business name</span
              ><input class="kc-adm-input w-full" [(ngModel)]="business.name"
            /></label>
            <label class="sm:col-span-2"
              ><span class="kc-adm-label">Address</span
              ><input class="kc-adm-input w-full" [(ngModel)]="business.address"
            /></label>
            <label class="sm:col-span-2"
              ><span class="kc-adm-label">GSTIN (leave empty if none)</span
              ><input class="kc-adm-input w-full uppercase" [(ngModel)]="business.gstin"
            /></label>
            <div class="sm:col-span-2">
              <button type="button" class="kc-adm-btn-primary" (click)="saveContact()">Save contact</button>
            </div>
          </div>
        </section>

        <section class="kc-adm-card overflow-hidden">
          <div class="kc-adm-card-head"><h2 class="font-semibold">WhatsApp sender (MSG91)</h2></div>
          <div class="grid gap-3 p-5">
            <label
              ><span class="kc-adm-label">Sender number</span
              ><input class="kc-adm-input w-full tabular-nums" [(ngModel)]="sender"
            /></label>
            <label
              ><span class="kc-adm-label">Template namespace</span
              ><input class="kc-adm-input w-full font-mono text-xs" [(ngModel)]="namespace"
            /></label>
            <p class="rounded-xl bg-kc-surface px-3 py-2 text-xs text-kc-muted">
              Change only if you move to a new MSG91 number. The MSG91 key itself stays on the server.
            </p>
            <div>
              <button type="button" class="kc-adm-btn-primary" (click)="saveSender()">Save sender</button>
            </div>
          </div>
        </section>

        <section class="kc-adm-card overflow-hidden">
          <div class="kc-adm-card-head"><h2 class="font-semibold">My login password</h2></div>
          <form class="space-y-4 p-5" (ngSubmit)="changePassword()" autocomplete="off">
            <p class="text-sm text-kc-muted">
              Changes the password for <b class="text-kc-ink">{{ db.email() }}</b>. You stay logged in here; other
              devices must log in again with the new password.
            </p>
            <input type="email" name="username" autocomplete="username" [value]="db.email()" hidden />
            <label class="block"
              ><span class="kc-adm-label">New password (at least 8 characters)</span>
              <input
                class="kc-adm-input w-full"
                type="password"
                name="new-password"
                autocomplete="new-password"
                minlength="8"
                [(ngModel)]="pw1"
            /></label>
            <label class="block"
              ><span class="kc-adm-label">Type it again</span>
              <input
                class="kc-adm-input w-full"
                type="password"
                name="new-password-2"
                autocomplete="new-password"
                [(ngModel)]="pw2"
            /></label>
            <button type="submit" class="kc-adm-btn-primary" [disabled]="pwBusy()">Change password</button>
          </form>
        </section>
      </div>
    } @else {
      <div class="mt-5 grid gap-5 xl:grid-cols-2">
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="kc-adm-card h-56 animate-pulse bg-white/60"></div>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  protected readonly db = inject(AdminDbService);
  private readonly toast = inject(ToastService);

  protected readonly loaded = signal(false);
  protected readonly adminNumbers = signal<string[]>([]);
  protected bookingOpen = true;
  protected advance = 20;
  protected phone = '';
  protected email = '';
  protected business: Business = { name: '', address: '', gstin: '' };
  protected sender = '';
  protected namespace = '';

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    const { data, error } = await (await this.db.db()).from('settings').select('key,value');
    if (error) {
      this.toast.error(error);
      return;
    }
    const v = Object.fromEntries((data ?? []).map((r) => [r.key, r.value])) as Record<string, unknown>;
    this.bookingOpen = v['booking_open'] !== false;
    this.advance = Number(v['advance_percent'] ?? 20);
    this.phone = String(v['support_phone'] ?? '');
    this.email = String(v['support_email'] ?? '');
    this.business = {
      name: '',
      address: '',
      gstin: '',
      ...(v['business'] as Partial<Business> | undefined),
    };
    this.sender = String(v['whatsapp_sender'] ?? '');
    this.namespace = String(v['whatsapp_namespace'] ?? '');
    this.adminNumbers.set(((v['admin_whatsapp_numbers'] as string[]) ?? []).map(String));
    this.loaded.set(true);
  }

  private async save(values: Record<string, unknown>, message: string): Promise<void> {
    const db = await this.db.db();
    await this.toast.run(async () => {
      for (const [key, value] of Object.entries(values)) ok(await db.from('settings').update({ value }).eq('key', key));
    }, message);
  }

  /** 10 digits or 91 + 10 digits → 91XXXXXXXXXX */
  private wa(n: string): string | null {
    const d = n.replace(/\D/g, '');
    if (d.length === 10) return '91' + d;
    if (d.length === 12 && d.startsWith('91')) return d;
    return null;
  }

  protected setNumber(i: number, value: string): void {
    this.adminNumbers.update((l) => l.map((x, j) => (j === i ? value : x)));
  }

  protected removeNumber(i: number): void {
    this.adminNumbers.update((l) => l.filter((_, j) => j !== i));
  }

  protected saveBookings(): void {
    const a = Number(this.advance);
    if (!(a >= 0 && a <= 100)) {
      this.toast.error('Advance must be between 0 and 100.');
      return;
    }
    void this.save({ booking_open: this.bookingOpen, advance_percent: a }, 'Booking settings saved');
  }

  protected saveNumbers(): void {
    const list = this.adminNumbers().filter((n) => n.trim());
    const clean = list.map((n) => this.wa(n));
    if (clean.some((n) => !n)) {
      this.toast.error('Each number must be a 10-digit Indian mobile.');
      return;
    }
    const unique = [...new Set(clean as string[])];
    this.adminNumbers.set(unique);
    void this.save({ admin_whatsapp_numbers: unique }, `${unique.length} admin numbers saved`);
  }

  protected saveContact(): void {
    const phone = this.wa(this.phone);
    if (!phone || !/^\S+@\S+\.\S+$/.test(this.email.trim())) {
      this.toast.error('Enter a valid phone and email.');
      return;
    }
    this.phone = '+' + phone;
    void this.save(
      {
        support_phone: this.phone,
        support_email: this.email.trim(),
        business: {
          name: this.business.name.trim(),
          address: this.business.address.trim(),
          gstin: this.business.gstin.trim().toUpperCase(),
        },
      },
      'Contact saved',
    );
  }

  protected saveSender(): void {
    const s = this.wa(this.sender);
    if (!s || !this.namespace.trim()) {
      this.toast.error('Enter the sender number and namespace.');
      return;
    }
    void this.save({ whatsapp_sender: s, whatsapp_namespace: this.namespace.trim() }, 'WhatsApp sender saved');
  }

  protected pw1 = '';
  protected pw2 = '';
  protected readonly pwBusy = signal(false);

  /** The logged-in admin sets a new password (Supabase Auth). The password never leaves this form except to Supabase. */
  protected async changePassword(): Promise<void> {
    if (this.pw1.length < 8) {
      this.toast.error('Password must be at least 8 characters.');
      return;
    }
    if (this.pw1 !== this.pw2) {
      this.toast.error('The two passwords do not match.');
      return;
    }
    this.pwBusy.set(true);
    const done = await this.toast.run(async () => {
      const { error } = await (await this.db.db()).auth.updateUser({ password: this.pw1 });
      if (error) throw new Error(error.message);
    }, 'Password changed');
    this.pwBusy.set(false);
    if (done) this.pw1 = this.pw2 = '';
  }
}
