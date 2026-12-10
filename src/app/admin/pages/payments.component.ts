import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Router, RouterLink } from '@angular/router';

import { AdminDbService } from '../core/admin-db.service';
import { downloadCsv, rs, stamp } from '../core/format';
import { PagedList, searchTerm, toPage } from '../core/paged-list';
import { ToastService } from '../core/toast.service';
import { BadgeComponent } from '../ui/badge.component';
import { ContactActionsComponent } from '../ui/contact-actions.component';
import { ExportButtonComponent } from '../ui/export-button.component';
import { PageHeadComponent } from '../ui/page-head.component';
import { PagerComponent } from '../ui/pager.component';
import { SkeletonRowComponent } from '../ui/skeleton-row.component';
import { SearchBoxComponent } from '../ui/search-box.component';

interface Row {
  id: number;
  booking_id: number;
  customer_name: string;
  mobile: string;
  booking_amount: number;
  advance_amount: number;
  amount_paid: number | null;
  status: string;
  payment_link: string | null;
  razorpay_payment_id: string | null;
  attempt: number;
  paid_at: string | null;
  created_at: string;
}

const COLS =
  'id,booking_id,customer_name,mobile,booking_amount,advance_amount,amount_paid,status,payment_link,razorpay_payment_id,attempt,paid_at,created_at';

const STATUSES = ['PAID', 'PENDING', 'EXPIRED', 'CANCELLED', 'FAILED'] as const;

@Component({
  selector: 'kc-admin-payments',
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
    <kc-page-head title="Advance payments" [sub]="subtitle()">
      <kc-export (export)="exportCsv()" />
    </kc-page-head>

    <div class="-mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Status">
      <button
        type="button"
        role="tab"
        class="kc-adm-chip shrink-0"
        [class.kc-adm-chip-on]="!status"
        [attr.aria-selected]="!status"
        (click)="setStatus('')"
      >
        All
      </button>
      @for (s of statuses; track s) {
        <button
          type="button"
          role="tab"
          class="kc-adm-chip shrink-0"
          [class.kc-adm-chip-on]="status === s"
          [attr.aria-selected]="status === s"
          (click)="setStatus(s)"
        >
          <span class="size-1.5 rounded-full" [class]="dot[s]"></span>{{ s.toLowerCase() }}
          @if (counts()[s] !== undefined) {
            <span
              class="min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold tabular-nums"
              [class]="status === s ? 'bg-white/20 text-white' : 'bg-kc-surface text-kc-muted'"
              >{{ counts()[s].toLocaleString('en-IN') }}</span
            >
          }
        </button>
      }
    </div>

    <div class="kc-adm-card mt-3 flex flex-wrap items-center gap-2 p-2">
      <kc-search placeholder="Booking ID, name, mobile or pay_…" [(value)]="q" (typed)="list.debounce()" />
      @if (q || status) {
        <button
          type="button"
          class="h-10 rounded-xl px-3 text-sm font-medium text-kc-teal hover:bg-kc-teal/5"
          (click)="clear()"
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
              <th>Booking</th>
              <th>Customer</th>
              <th class="!text-right">Advance</th>
              <th>Status</th>
              <th>Paid</th>
            </tr>
          </thead>
          <tbody>
            @for (p of list.rows(); track p.id) {
              <tr class="cursor-pointer" (click)="open(p.booking_id)">
                <td class="whitespace-nowrap">
                  <a
                    class="font-semibold text-kc-ink tabular-nums hover:text-kc-teal"
                    [routerLink]="['/kc-admin-0/bookings', p.booking_id]"
                    (click)="$event.stopPropagation()"
                    >#{{ p.booking_id }}</a
                  >
                  @if (p.attempt > 1) {
                    <span class="kc-adm-pill ml-1.5">link {{ p.attempt }}</span>
                  }
                  <span class="mt-0.5 block text-xs text-kc-muted">{{ short(p.created_at) }}</span>
                </td>
                <td class="whitespace-nowrap">
                  <span class="block max-w-48 truncate font-medium text-kc-ink">{{ p.customer_name }}</span>
                  <span class="mt-0.5 block"><kc-contact [mobile]="p.mobile" [compact]="true" /></span>
                </td>
                <td class="text-right whitespace-nowrap">
                  <span class="font-semibold text-kc-ink tabular-nums">{{
                    rs(p.amount_paid ?? p.advance_amount)
                  }}</span>
                  <span class="mt-1 block text-xs text-kc-muted">of {{ rs(p.booking_amount) }} fare</span>
                </td>
                <td>
                  <kc-badge [value]="p.status" [label]="p.status.toLowerCase()" />
                  @if (p.status === 'PENDING' && p.payment_link) {
                    <button
                      type="button"
                      class="mt-1.5 block text-xs font-medium text-kc-teal hover:underline"
                      (click)="$event.stopPropagation(); copyLink(p.payment_link)"
                    >
                      Copy link
                    </button>
                  }
                </td>
                <td class="whitespace-nowrap">
                  @if (p.paid_at) {
                    <span class="text-sm text-kc-ink">{{ short(p.paid_at) }}</span>
                    <span class="mt-0.5 block font-mono text-[11px] text-kc-muted">{{ p.razorpay_payment_id }}</span>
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
                    <span class="block font-medium text-kc-ink">No payments found</span>
                    <span class="mt-1 block text-sm text-kc-muted">Try another search or clear the filters.</span>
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
export class PaymentsComponent implements OnInit {
  readonly statusParam = input<string>('', { alias: 'status' });
  private readonly db = inject(AdminDbService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly rs = rs;
  protected readonly statuses = STATUSES;
  protected readonly dot: Record<string, string> = {
    PAID: 'bg-emerald-500',
    PENDING: 'bg-amber-500',
    EXPIRED: 'bg-zinc-400',
    CANCELLED: 'bg-zinc-400',
    FAILED: 'bg-red-500',
  };
  protected q = '';
  protected status = '';
  protected readonly counts = signal<Record<string, number>>({});

  protected readonly list = new PagedList<Row>(async (from, to) =>
    toPage(await this.query(await this.db.db(), true).range(from, to)),
  );

  protected readonly subtitle = computed(() => {
    const n = this.list.total();
    return n ? `${n.toLocaleString('en-IN')} payment ${n === 1 ? 'link' : 'links'}` : '';
  });

  ngOnInit(): void {
    this.status = (this.statusParam() ?? '').toUpperCase();
    void this.list.load();
    void this.loadCounts();
  }

  /** One small count query per status for the chips. */
  private async loadCounts(): Promise<void> {
    const db = await this.db.db();
    const res = await Promise.all(
      STATUSES.map((s) => db.from('booking_payments').select('id', { count: 'exact', head: true }).eq('status', s)),
    );
    const out: Record<string, number> = {};
    STATUSES.forEach((s, i) => {
      if (!res[i].error && res[i].count != null) out[s] = res[i].count!;
    });
    this.counts.set(out);
  }

  private query(db: SupabaseClient, count: boolean) {
    let q = db.from('booking_payments').select(COLS, count ? { count: 'exact' } : undefined);
    const t = searchTerm(this.q);
    if (t) {
      if (/^\d{6,7}$/.test(t) && Number(t) > 900000) q = q.eq('booking_id', Number(t));
      else if (/^\d+$/.test(t)) q = q.like('mobile', `${t}%`);
      else if (t.startsWith('pay_')) q = q.eq('razorpay_payment_id', t);
      else q = q.ilike('customer_name', `%${t}%`);
    }
    if (this.status) q = q.eq('status', this.status);
    return q.order('created_at', { ascending: false });
  }

  protected setStatus(s: string): void {
    this.status = s;
    void this.list.reset();
  }

  protected clear(): void {
    this.q = this.status = '';
    void this.list.reset();
  }

  protected open(id: number): void {
    void this.router.navigate(['/kc-admin-0/bookings', id]);
  }

  /** Time without the year when it is this year. */
  protected short(ts: string): string {
    return stamp(ts).replace(` ${new Date().getFullYear()},`, ',');
  }

  protected async copyLink(link: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      this.toast.ok('Payment link copied');
    } catch {
      this.toast.error('Could not copy. Open the booking to share the link.');
    }
  }

  protected async exportCsv(): Promise<void> {
    const res = await this.query(await this.db.db(), false).limit(5000);
    if (res.data) downloadCsv('kitecab-payments.csv', res.data);
  }
}
