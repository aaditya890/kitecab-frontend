import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { SiteSettingsService } from '../../core/services/site-settings.service';
import { AdminDbService } from '../core/admin-db.service';
import { PlaceInputComponent } from '../../features/booking/place-input.component';
import { BOOKING_TYPES, CAR_TYPES, ago, day, rs, stamp, to12h, to24h, typeLabel, val } from '../core/format';
import { downloadInvoice, splitCoPassengers, type InvoiceBooking } from '../core/invoice';
import { ok } from '../core/paged-list';
import { ToastService } from '../core/toast.service';
import { BadgeComponent } from '../ui/badge.component';
import { ContactActionsComponent, waLink } from '../ui/contact-actions.component';
import { PickComponent, type PickOption } from '../ui/pick.component';

interface Booking extends InvoiceBooking {
  status: string;
  advance_amount: number | null;
  advance_percent: number | null;
  driver_id: number | null;
  vehicle_id: number | null;
  customer_id: number | null;
  rental_package_id: number | null;
  assigned_at: string | null;
  admin_notes: string | null;
  coupon_code: string | null;
  discount_amount: number;
  fare_before_discount: number | null;
  source: string;
  handled_by: string | null;
  enquiry_id: number | null;
  cancel_reason: string | null;
  cancelled_at: string | null;
  completed_at: string | null;
  balance_collected: number | null;
  balance_mode: string | null;
  extra_charges: number;
  extra_note: string | null;
  customer_rating: number | null;
  feedback: string | null;
  created_at: string;
}

interface Payment {
  id: number;
  status: string;
  advance_amount: number;
  amount_paid: number | null;
  payment_link: string | null;
  razorpay_payment_id: string | null;
  attempt: number;
  paid_at: string | null;
  created_at: string;
}

interface Driver {
  id: number;
  full_name: string;
  mobile: string;
}

interface Vehicle {
  id: number;
  driver_id: number | null;
  registration_no: string;
  car_type: string;
  model: string | null;
}

interface Rental {
  id: number;
  hours: number;
  km: number;
}

/** Everything the office can change on a booking (status, driver and payments have their own buttons). */
interface EditForm {
  booking_type: string;
  car_type: string;
  pickup_location: string;
  drop_location: string;
  rental_package_id: number;
  waiting_time: string;
  distance_km: number | null;
  approx_distance_km: number | null;
  pickup_date: string;
  pickup_time: string;
  pickup_address: string;
  customer_name: string;
  mobile: string;
  email: string;
  passengers: number;
  co_passengers: string;
  fare: number;
  advance_amount: number | null;
  admin_notes: string;
}

interface Activity {
  id: number;
  action: string;
  detail: string | null;
  actor_name: string;
  created_at: string;
}

type Panel = '' | 'edit' | 'complete' | 'cancel' | 'delete';

const ACTION_LABEL: Record<string, string> = {
  created: 'Booking created',
  status: 'Status changed',
  driver: 'Driver / car',
  fare: 'Fare changed',
  pickup: 'Pickup changed',
  collected: 'Balance collected',
  whatsapp: 'WhatsApp sent',
  note: 'Note',
  deleted: 'Booking deleted',
};

@Component({
  selector: 'kc-admin-booking-detail',
  imports: [FormsModule, RouterLink, BadgeComponent, ContactActionsComponent, PlaceInputComponent, PickComponent],
  template: `
    <a routerLink="/kc-admin-0/bookings" class="text-sm text-kc-teal hover:underline">← All bookings</a>

    @if (b(); as b) {
      <!-- header -->
      <div class="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="kc-adm-h1">Booking #{{ b.id }}</h1>
            <kc-badge [value]="b.status" />
            @if (latestPayment(); as p) {
              <kc-badge [value]="p.status" [label]="'Advance ' + p.status.toLowerCase()" />
            }
          </div>
          <p class="mt-1 text-sm text-kc-muted">
            Booked {{ ago(b.created_at) }} · via {{ b.source }} · handled by
            {{ handledName() || 'nobody' }}
            @if (b.handled_by !== db.userId()) {
              ·
              <button type="button" class="text-kc-teal hover:underline" (click)="takeOver()">take it</button>
            }
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="kc-adm-btn" (click)="copyDetails()">Copy details</button>
          <button type="button" class="kc-adm-btn" (click)="invoice()" [disabled]="busy()">Invoice PDF</button>
          <a class="kc-adm-btn" [routerLink]="['/kc-admin-0/bookings/new']" [queryParams]="{ copy: b.id }"
            >Book again</a
          >
        </div>
      </div>

      <!-- next step banner -->
      @if (nextStep(); as n) {
        <div
          class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
          [class]="n.tone"
        >
          <p class="text-sm"><b>Next:</b> {{ n.text }}</p>
          @if (n.action) {
            <button type="button" class="kc-adm-btn-primary" (click)="n.action!()" [disabled]="busy()">
              {{ n.button }}
            </button>
          }
        </div>
      }

      <div class="mt-5 grid gap-5 xl:grid-cols-3">
        <div class="flex flex-col gap-5 xl:col-span-2">
          <!-- trip + customer -->
          <section class="kc-adm-card p-5">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="text-xs text-kc-muted">{{ typeLabel(b.booking_type) }} · {{ b.car_type }}</p>
                <h2 class="text-xl font-semibold">
                  {{ b.pickup_location }} →
                  {{ b.drop_location || b.rental_package || 'Local' }}
                </h2>
                <p class="mt-1 text-sm">
                  <b>{{ day(b.pickup_date) }}, {{ b.pickup_time }}</b> ·
                  {{ b.pickup_address }}
                </p>
              </div>
              <div class="text-right">
                <p class="text-2xl font-semibold">{{ rs(b.fare) }}</p>
                @if (b.discount_amount) {
                  <p class="text-xs text-emerald-700">
                    {{ rs(b.discount_amount) }} off{{ b.coupon_code ? ' · ' + b.coupon_code : '' }}
                  </p>
                }
              </div>
            </div>

            <dl class="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-kc-line pt-4 text-sm sm:grid-cols-3">
              @for (f of facts(); track f.k) {
                <div>
                  <dt class="text-xs text-kc-muted">{{ f.k }}</dt>
                  <dd class="font-medium">{{ f.v }}</dd>
                </div>
              }
            </dl>

            <div class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-kc-surface p-3">
              <div>
                <p class="font-medium">{{ b.customer_name }}</p>
                @for (n of coNames(); track $index) {
                  <p class="font-medium">{{ n }}</p>
                }
                @if (val(b.email)) {
                  <p class="text-xs text-kc-muted">{{ b.email }}</p>
                }
              </div>
              <kc-contact [mobile]="b.mobile" [text]="waBookingText()" />
            </div>

            @if (val(b.admin_notes)) {
              <p class="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm"><b>Office note:</b> {{ b.admin_notes }}</p>
            }
            @if (b.status === 'cancelled') {
              <p class="mt-3 rounded-lg bg-zinc-100 px-3 py-2 text-sm">
                <b>Cancelled</b> {{ stamp(b.cancelled_at) }}
                @if (b.cancel_reason) {
                  — {{ b.cancel_reason }}
                }
              </p>
            }
            @if (b.status === 'completed') {
              <p class="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
                <b>Completed</b> {{ stamp(b.completed_at) }} · collected {{ rs(b.balance_collected)
                }}{{ b.balance_mode ? ' by ' + b.balance_mode : '' }}
                @if (b.extra_charges) {
                  · extras {{ rs(b.extra_charges) }}{{ b.extra_note ? ' (' + b.extra_note + ')' : '' }}
                }
                @if (b.customer_rating) {
                  · {{ '★'.repeat(b.customer_rating) }}
                }
              </p>
            }

            <div class="mt-4 flex flex-wrap gap-2 border-t border-kc-line pt-4">
              <button type="button" class="kc-adm-btn" (click)="toggle('edit')">Edit trip</button>
              @if (b.status !== 'completed' && b.status !== 'cancelled') {
                @if (b.status === 'new') {
                  <button type="button" class="kc-adm-btn" (click)="setStatus('confirmed')" [disabled]="busy()">
                    Mark confirmed
                  </button>
                }
                <button type="button" class="kc-adm-btn" (click)="toggle('complete')">Trip completed</button>
                <button type="button" class="kc-adm-btn !text-red-700" (click)="toggle('cancel')">
                  Cancel booking
                </button>
              } @else {
                <button type="button" class="kc-adm-btn" (click)="setStatus('confirmed')" [disabled]="busy()">
                  Re-open
                </button>
              }
              @if (db.isAdmin()) {
                <button type="button" class="kc-adm-btn ml-auto !text-red-700" (click)="toggle('delete')">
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
                  Delete
                </button>
              }
            </div>

            <!-- panels -->
            @switch (panel()) {
              @case ('edit') {
                <div class="mt-4 rounded-xl border border-kc-line p-4">
                  <p class="text-sm font-semibold">Trip</p>
                  <div class="mt-2 grid gap-3 sm:grid-cols-2">
                    <label class="text-sm"
                      ><span class="kc-adm-label">Trip type</span>
                      <select class="kc-adm-input w-full" [(ngModel)]="edit.booking_type">
                        @for (t of bookingTypes; track t.value) {
                          <option [value]="t.value">{{ t.label }}</option>
                        }
                      </select>
                    </label>
                    <label class="text-sm"
                      ><span class="kc-adm-label">Car</span>
                      <select class="kc-adm-input w-full" [(ngModel)]="edit.car_type">
                        @for (c of carTypes; track c) {
                          <option [value]="c">{{ c }}</option>
                        }
                      </select>
                    </label>
                    <kc-place-input
                      labelClass="kc-adm-label"
                      inputClass="kc-adm-input w-full"
                      label="Pickup city"
                      placeholder="Type to search"
                      [options]="places()"
                      [value]="edit.pickup_location"
                      (valueChange)="edit.pickup_location = $event"
                    />
                    @if (edit.booking_type === 'local-rental') {
                      <label class="text-sm"
                        ><span class="kc-adm-label">Rental package</span>
                        <select class="kc-adm-input w-full" [(ngModel)]="edit.rental_package_id">
                          <option [ngValue]="0">Choose a package</option>
                          @for (r of rentals(); track r.id) {
                            <option [ngValue]="r.id">{{ r.hours }} hours · {{ r.km }} km</option>
                          }
                        </select>
                      </label>
                    } @else {
                      <kc-place-input
                        labelClass="kc-adm-label"
                        inputClass="kc-adm-input w-full"
                        label="Drop city"
                        placeholder="Type to search"
                        [options]="places()"
                        [value]="edit.drop_location"
                        (valueChange)="edit.drop_location = $event"
                      />
                    }
                    @if (edit.booking_type === 'round-trip') {
                      <label class="text-sm"
                        ><span class="kc-adm-label">Waiting time</span>
                        <select class="kc-adm-input w-full" [(ngModel)]="edit.waiting_time">
                          <option value="">Choose waiting time</option>
                          @for (w of waitSlots(); track w) {
                            <option [value]="w">{{ w }}</option>
                          }
                          @if (edit.waiting_time && !waitSlots().includes(edit.waiting_time)) {
                            <option [value]="edit.waiting_time">{{ edit.waiting_time }}</option>
                          }
                        </select>
                      </label>
                      <label class="text-sm"
                        ><span class="kc-adm-label">Total km (round trip)</span
                        ><input class="kc-adm-input w-full" type="number" min="0" [(ngModel)]="edit.approx_distance_km"
                      /></label>
                    }
                    @if (edit.booking_type !== 'local-rental') {
                      <label class="text-sm"
                        ><span class="kc-adm-label">Distance (km)</span
                        ><input class="kc-adm-input w-full" type="number" min="0" [(ngModel)]="edit.distance_km"
                      /></label>
                    }
                    <label class="text-sm"
                      ><span class="kc-adm-label">Pickup date</span
                      ><input class="kc-adm-input w-full" type="date" [(ngModel)]="edit.pickup_date"
                    /></label>
                    <label class="text-sm"
                      ><span class="kc-adm-label">Pickup time</span
                      ><input class="kc-adm-input w-full" type="time" [(ngModel)]="edit.pickup_time"
                    /></label>
                    <label class="text-sm sm:col-span-2"
                      ><span class="kc-adm-label">Pickup address</span
                      ><input class="kc-adm-input w-full" [(ngModel)]="edit.pickup_address"
                    /></label>
                  </div>

                  <p class="mt-5 text-sm font-semibold">Customer</p>
                  <div class="mt-2 grid gap-3 sm:grid-cols-2">
                    <label class="text-sm"
                      ><span class="kc-adm-label">Name</span
                      ><input class="kc-adm-input w-full" [(ngModel)]="edit.customer_name"
                    /></label>
                    <label class="text-sm"
                      ><span class="kc-adm-label">Mobile (10 digits)</span
                      ><input class="kc-adm-input w-full" inputmode="numeric" maxlength="10" [(ngModel)]="edit.mobile"
                    /></label>
                    <label class="text-sm"
                      ><span class="kc-adm-label">Email</span
                      ><input class="kc-adm-input w-full" type="email" [(ngModel)]="edit.email"
                    /></label>
                    <label class="text-sm"
                      ><span class="kc-adm-label">Passengers</span
                      ><input class="kc-adm-input w-full" type="number" min="1" max="20" [(ngModel)]="edit.passengers"
                    /></label>
                    <label class="text-sm sm:col-span-2"
                      ><span class="kc-adm-label">Other passengers (one name per line, shown on the invoice)</span
                      ><textarea class="kc-adm-input w-full" rows="2" [(ngModel)]="edit.co_passengers"></textarea>
                    </label>
                  </div>

                  <p class="mt-5 text-sm font-semibold">Money and notes</p>
                  <div class="mt-2 grid gap-3 sm:grid-cols-2">
                    <label class="text-sm"
                      ><span class="kc-adm-label">Fare (₹)</span
                      ><input class="kc-adm-input w-full" type="number" min="0" [(ngModel)]="edit.fare"
                    /></label>
                    <label class="text-sm"
                      ><span class="kc-adm-label">Advance to collect online (₹)</span
                      ><input class="kc-adm-input w-full" type="number" min="0" [(ngModel)]="edit.advance_amount"
                    /></label>
                    <label class="text-sm sm:col-span-2"
                      ><span class="kc-adm-label">Office note</span
                      ><textarea class="kc-adm-input w-full" rows="2" [(ngModel)]="edit.admin_notes"></textarea>
                    </label>
                  </div>
                  @if (hasOpenLink()) {
                    <p class="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Changing the advance does not change the payment link already sent. Use
                      <b>Make a new link</b> on the right after saving.
                    </p>
                  }
                  <div class="mt-4 flex gap-2">
                    <button type="button" class="kc-adm-btn-primary" (click)="saveEdit()" [disabled]="busy()">
                      Save changes</button
                    ><button type="button" class="kc-adm-btn" (click)="panel.set('')">Close</button>
                  </div>
                </div>
              }
              @case ('complete') {
                <div class="mt-4 grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 sm:grid-cols-2">
                  <p class="text-sm sm:col-span-2">
                    Balance due from customer:
                    <b>{{ rs(balanceDue()) }}</b> (fare {{ rs(b.fare) }} − advance paid {{ rs(paid()) }})
                  </p>
                  <label class="text-sm"
                    ><span class="kc-adm-label">Amount collected by driver (₹)</span
                    ><input class="kc-adm-input w-full" type="number" min="0" [(ngModel)]="done.collected"
                  /></label>
                  <label class="text-sm"
                    ><span class="kc-adm-label">How</span>
                    <select class="kc-adm-input w-full" [(ngModel)]="done.mode">
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                      <option value="bank">Bank transfer</option>
                    </select>
                  </label>
                  <label class="text-sm"
                    ><span class="kc-adm-label">Extra charges (₹) — toll, parking, extra km</span
                    ><input class="kc-adm-input w-full" type="number" min="0" [(ngModel)]="done.extra"
                  /></label>
                  <label class="text-sm"
                    ><span class="kc-adm-label">Extra charges note</span
                    ><input class="kc-adm-input w-full" [(ngModel)]="done.extraNote"
                  /></label>
                  <label class="text-sm"
                    ><span class="kc-adm-label">Customer rating</span>
                    <select class="kc-adm-input w-full" [(ngModel)]="done.rating">
                      <option [ngValue]="null">Not asked</option>
                      @for (r of [5, 4, 3, 2, 1]; track r) {
                        <option [ngValue]="r">{{ '★'.repeat(r) }}</option>
                      }
                    </select>
                  </label>
                  <label class="text-sm"
                    ><span class="kc-adm-label">Feedback</span
                    ><input class="kc-adm-input w-full" [(ngModel)]="done.feedback"
                  /></label>
                  <div class="flex gap-2 sm:col-span-2">
                    <button type="button" class="kc-adm-btn-primary" (click)="complete()" [disabled]="busy()">
                      Mark trip completed</button
                    ><button type="button" class="kc-adm-btn" (click)="panel.set('')">Close</button>
                  </div>
                </div>
              }
              @case ('cancel') {
                <div class="mt-4 rounded-xl border border-red-200 bg-red-50/40 p-4">
                  <p class="kc-adm-label">Why is it cancelled?</p>
                  <div class="flex flex-wrap gap-1.5">
                    @for (r of cancelReasons; track r) {
                      <button
                        type="button"
                        class="kc-adm-btn !py-1 text-xs"
                        [class.!bg-red-700]="cancelReason === r"
                        [class.!text-white]="cancelReason === r"
                        (click)="cancelReason = r"
                      >
                        {{ r }}
                      </button>
                    }
                  </div>
                  <input class="kc-adm-input mt-2 w-full" [(ngModel)]="cancelReason" placeholder="Or type the reason" />
                  @if (paid() > 0) {
                    <p class="mt-2 text-sm text-red-800">
                      Advance of {{ rs(paid()) }} was paid — refund it from Razorpay if the policy allows.
                    </p>
                  }
                  <div class="mt-3 flex gap-2">
                    <button
                      type="button"
                      class="kc-adm-btn-primary !bg-red-700"
                      (click)="cancel()"
                      [disabled]="busy() || !cancelReason.trim()"
                    >
                      Cancel booking</button
                    ><button type="button" class="kc-adm-btn" (click)="panel.set('')">Keep it</button>
                  </div>
                </div>
              }
              @case ('delete') {
                <div class="mt-4 rounded-xl border border-red-200 bg-red-50/40 p-4">
                  <p class="text-sm text-red-900">
                    <b>Delete booking #{{ b.id }} permanently?</b> It is removed from every list together with its
                    timeline. This cannot be undone.
                  </p>
                  @if (paid() > 0) {
                    <p class="mt-1 text-sm text-red-800">
                      Advance of {{ rs(paid()) }} was paid. Its payment record stays in Payments for your accounts;
                      refund it from Razorpay if needed.
                    </p>
                  }
                  @if (hasOpenLink()) {
                    <p class="mt-1 text-sm text-red-800">The unpaid payment link is cancelled first.</p>
                  }
                  <div class="mt-3 flex gap-2">
                    <button type="button" class="kc-adm-btn-primary !bg-red-700" (click)="remove()" [disabled]="busy()">
                      Delete permanently</button
                    ><button type="button" class="kc-adm-btn" (click)="panel.set('')">Keep it</button>
                  </div>
                </div>
              }
            }
          </section>

          <!-- activity -->
          <section class="kc-adm-card p-5">
            <h2 class="font-semibold">Timeline</h2>
            <ol class="mt-3 border-l-2 border-kc-line pl-4">
              @for (t of timeline(); track t.a.id) {
                @let a = t.a;
                <li class="relative pb-3 text-sm">
                  <span class="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-kc-teal"></span>
                  <p>
                    <b>{{ actionLabel(a.action) }}</b>
                    @if (a.detail) {
                      — {{ a.detail }}
                    }
                    @if (t.n > 1) {
                      <span class="kc-adm-pill ml-1">×{{ t.n }}</span>
                    }
                  </p>
                  <p class="text-xs text-kc-muted">{{ stamp(a.created_at) }} · {{ a.actor_name || 'System' }}</p>
                </li>
              } @empty {
                <li class="text-sm text-kc-muted">No activity yet.</li>
              }
            </ol>
            <div class="mt-2 flex gap-2">
              <input
                class="kc-adm-input flex-1"
                [(ngModel)]="newNote"
                placeholder="Add a note to the timeline…"
                (keydown.enter)="addNote()"
              />
              <button type="button" class="kc-adm-btn" (click)="addNote()" [disabled]="!newNote.trim()">Add</button>
            </div>
          </section>
        </div>

        <!-- right column -->
        <div class="flex flex-col gap-5">
          <section class="kc-adm-card p-5">
            <h2 class="font-semibold">Driver and car</h2>
            @if (b.driver_id && currentDriver(); as d) {
              <div class="mt-3 rounded-lg bg-kc-surface p-3">
                <p class="font-medium">{{ d.full_name }}</p>
                <p class="text-xs text-kc-muted">
                  {{ currentCar()?.registration_no || 'No car chosen' }} ·
                  {{ currentCar()?.model || currentCar()?.car_type || '' }}
                </p>
                <div class="mt-2">
                  <kc-contact [mobile]="d.mobile" [text]="tripForDriver()" />
                </div>
              </div>
              @let ds = sent().driver;
              @let changed = !!ds && driverChangedAfter(ds);
              <button
                type="button"
                class="mt-3 w-full"
                [class]="ds && !changed ? 'kc-adm-btn' : 'kc-adm-btn-primary'"
                (click)="resend('driver-whatsapp')"
                [disabled]="busy()"
              >
                {{ ds && !changed ? 'Send driver details again' : 'Send driver details to customer' }}
              </button>
              @if (ds) {
                <p class="mt-1.5 text-center text-xs" [class]="changed ? 'text-amber-700' : 'text-emerald-700'">
                  {{
                    changed
                      ? 'Driver changed after details were sent ' + ago(ds) + ' — send again'
                      : '✓ Sent to customer ' + ago(ds)
                  }}
                </p>
              } @else {
                <p class="mt-1.5 text-center text-xs text-amber-700">Not sent to the customer yet</p>
              }
            }
            <div class="mt-3 text-sm">
              <span class="kc-adm-label">{{ b.driver_id ? 'Change driver' : 'Driver' }}</span>
              <kc-pick
                [options]="driverPicks()"
                [value]="driverId"
                (valueChange)="driverId = $event; onDriver($event)"
                placeholder="— none —"
                searchPlaceholder="Type a name or mobile"
              />
            </div>
            <div class="mt-2 text-sm">
              <span class="kc-adm-label">Car</span>
              <kc-pick
                [options]="carPicks()"
                [value]="vehicleId"
                (valueChange)="vehicleId = $event; onVehicle($event)"
                placeholder="— none —"
                searchPlaceholder="Type a car number or model"
              />
            </div>
            <p class="mt-1.5 text-xs text-kc-muted">
              Picking one fills in the other (usual pairing). Change either on its own — the booking keeps what you
              choose here.
            </p>
            @if (!drivers().length) {
              <p class="mt-2 text-xs text-kc-muted">
                No approved drivers yet.
                @if (db.isAdmin()) {
                  <a routerLink="/kc-admin-0/drivers" class="text-kc-teal hover:underline">Add drivers</a>
                }
              </p>
            }
            <button
              type="button"
              class="kc-adm-btn mt-3 w-full"
              (click)="assign()"
              [disabled]="busy() || (driverId === b.driver_id && vehicleId === b.vehicle_id)"
            >
              Save driver
            </button>
          </section>

          <section class="kc-adm-card p-5">
            <h2 class="font-semibold">Payment</h2>
            <dl class="mt-3 space-y-1.5 text-sm">
              <div class="flex justify-between">
                <dt class="text-kc-muted">Fare</dt>
                <dd>{{ rs(b.fare) }}</dd>
              </div>
              <div class="flex justify-between">
                <dt class="text-kc-muted">Advance asked ({{ b.advance_percent ?? '-' }}%)</dt>
                <dd>{{ rs(b.advance_amount) }}</dd>
              </div>
              <div class="flex justify-between">
                <dt class="text-kc-muted">Advance paid online</dt>
                <dd class="font-medium" [class.text-emerald-700]="paid() > 0">
                  {{ rs(paid()) }}
                </dd>
              </div>
              <div class="flex justify-between border-t border-kc-line pt-1.5">
                <dt>Balance to collect</dt>
                <dd class="font-semibold">{{ rs(balanceDue()) }}</dd>
              </div>
            </dl>
            <ul class="mt-3 space-y-2 text-sm">
              @for (p of shownPayments(); track p.id) {
                <li class="rounded-lg border border-kc-line p-2">
                  <div class="flex items-center justify-between">
                    <kc-badge [value]="p.status" /><span>{{ rs(p.amount_paid ?? p.advance_amount) }}</span>
                  </div>
                  <p class="mt-1 text-xs text-kc-muted">
                    Link {{ p.attempt }} · {{ ago(p.created_at) }}
                    @if (p.paid_at) {
                      · paid {{ stamp(p.paid_at) }}
                    }
                  </p>
                  @if (p.razorpay_payment_id) {
                    <p class="text-xs text-kc-muted">
                      {{ p.razorpay_payment_id }}
                    </p>
                  }
                  @if (p.status === 'PENDING' && p.payment_link) {
                    <div class="mt-1 flex gap-3 text-xs font-medium">
                      <button
                        type="button"
                        class="text-kc-teal hover:underline"
                        (click)="copy(p.payment_link, 'Pay link copied')"
                      >
                        Copy link
                      </button>
                      <a
                        class="text-kc-teal hover:underline"
                        [href]="waPayLink(p.payment_link)"
                        target="_blank"
                        rel="noopener"
                        >Send on my WhatsApp</a
                      >
                    </div>
                  }
                </li>
              } @empty {
                <li class="text-kc-muted">No payment link yet.</li>
              }
              @if (oldLinks() && !showOldLinks()) {
                <li>
                  <button
                    type="button"
                    class="text-xs font-medium text-kc-muted hover:text-kc-teal"
                    (click)="showOldLinks.set(true)"
                  >
                    + {{ oldLinks() }} old {{ oldLinks() === 1 ? 'link' : 'links' }} (cancelled / expired)
                  </button>
                </li>
              }
            </ul>
            @let open = b.status !== 'cancelled' && b.status !== 'completed';
            <div class="mt-4 rounded-xl border border-kc-line">
              <p
                class="border-b border-kc-line px-3 py-2 text-[11px] font-semibold tracking-wider text-kc-muted uppercase"
              >
                WhatsApp messages
              </p>
              <!-- customer: booking + pay link -->
              <div class="flex items-center justify-between gap-2 border-b border-kc-line/70 px-3 py-2.5">
                <div class="min-w-0">
                  <p class="text-sm font-medium">
                    {{ noAdvance() ? 'Customer · booking details' : 'Customer · booking + pay link' }}
                  </p>
                  @if (sent().customer; as t) {
                    <p class="text-xs text-emerald-700">✓ Sent {{ ago(t) }}</p>
                  } @else {
                    <p class="text-xs text-amber-700">Not sent yet</p>
                  }
                </div>
                @if (open && (noAdvance() || paid() > 0)) {
                  <button
                    type="button"
                    class="kc-adm-btn shrink-0 !px-2.5 text-xs"
                    (click)="resend('customer-whatsapp')"
                    [disabled]="busy()"
                  >
                    {{ sent().customer ? 'Send again' : 'Send' }}
                  </button>
                } @else if (paid() === 0 && open) {
                  @if (latestPayment()?.status === 'PENDING') {
                    <button
                      type="button"
                      class="kc-adm-btn shrink-0 !px-2.5 text-xs"
                      (click)="resend('customer-whatsapp')"
                      [disabled]="busy()"
                    >
                      Send again
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="kc-adm-btn-primary shrink-0 !px-2.5 text-xs"
                      (click)="resend('new-payment-link')"
                      [disabled]="busy()"
                    >
                      {{ payments().length ? 'New link + send' : 'Create link + send' }}
                    </button>
                  }
                }
              </div>
              <!-- admins -->
              <div class="flex items-center justify-between gap-2 px-3 py-2.5">
                <div class="min-w-0">
                  <p class="text-sm font-medium">Admins · new booking alert</p>
                  @if (sent().admin; as t) {
                    <p class="text-xs text-emerald-700">✓ Sent {{ ago(t) }}</p>
                  } @else {
                    <p class="text-xs text-amber-700">Not sent yet</p>
                  }
                </div>
                <button
                  type="button"
                  class="kc-adm-btn shrink-0 !px-2.5 text-xs"
                  (click)="resend('admin-whatsapp')"
                  [disabled]="busy()"
                >
                  {{ sent().admin ? 'Send again' : 'Send' }}
                </button>
              </div>
            </div>
            @if (paid() === 0 && open && latestPayment()?.status === 'PENDING') {
              <button
                type="button"
                class="mt-2 w-full text-xs font-medium text-kc-muted hover:text-kc-teal"
                (click)="resend('new-payment-link')"
                [disabled]="busy()"
              >
                Link not working? Make a new link and send it
              </button>
            }
          </section>
        </div>
      </div>
    } @else if (error()) {
      <p class="mt-6 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{{ error() }}</p>
    } @else {
      <!-- placeholder in the shape of the page while the booking loads -->
      <div class="mt-3" aria-busy="true">
        <span class="sr-only">Loading booking…</span>
        <div aria-hidden="true">
          <span class="kc-skel h-8 w-56"></span>
          <span class="kc-skel mt-2 h-4 w-72 max-w-full"></span>
          <div class="mt-5 grid gap-5 xl:grid-cols-3">
            <div class="flex flex-col gap-5 xl:col-span-2">
              <div class="kc-adm-card p-5">
                <div class="flex justify-between gap-4">
                  <span class="flex-1">
                    <span class="kc-skel h-3 w-32"></span>
                    <span class="kc-skel mt-2 h-6 w-3/4"></span>
                    <span class="kc-skel mt-2 h-4 w-1/2"></span>
                  </span>
                  <span class="kc-skel h-8 w-24"></span>
                </div>
                <div class="mt-5 grid grid-cols-2 gap-4 border-t border-kc-line pt-4 sm:grid-cols-3">
                  @for (i of [1, 2, 3]; track i) {
                    <span><span class="kc-skel h-3 w-16"></span><span class="kc-skel mt-1.5 h-4 w-24"></span></span>
                  }
                </div>
                <span class="kc-skel mt-4 h-14 w-full rounded-lg"></span>
              </div>
              <div class="kc-adm-card p-5">
                <span class="kc-skel h-4 w-28"></span>
                @for (i of [1, 2, 3]; track i) {
                  <span class="kc-skel mt-3 h-4" [style.width.%]="90 - i * 15"></span>
                }
              </div>
            </div>
            <div class="flex flex-col gap-5">
              @for (i of [1, 2]; track i) {
                <div class="kc-adm-card p-5">
                  <span class="kc-skel h-4 w-24"></span>
                  <span class="kc-skel mt-4 h-10 w-full rounded-xl"></span>
                  <span class="kc-skel mt-3 h-10 w-full rounded-xl"></span>
                </div>
              }
            </div>
          </div>
        </div>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingDetailComponent implements OnInit {
  readonly id = input.required<string>();
  /** From the URL: ?action=edit or ?action=delete opens that panel (used by the list's row buttons). */
  readonly action = input<string>('');

  protected readonly db = inject(AdminDbService);
  private readonly toast = inject(ToastService);
  private readonly site = inject(SiteSettingsService);
  private readonly router = inject(Router);

  protected readonly rs = rs;
  protected readonly stamp = stamp;
  protected readonly day = day;
  protected readonly ago = ago;
  protected readonly val = val;
  protected readonly typeLabel = typeLabel;
  protected readonly cancelReasons = [
    'Customer changed plan',
    'Booked another cab',
    'Price too high',
    'No driver available',
    'Customer not reachable',
    'Duplicate booking',
  ];

  protected readonly b = signal<Booking | null>(null);
  protected readonly payments = signal<Payment[]>([]);
  protected readonly activity = signal<Activity[]>([]);
  protected readonly drivers = signal<Driver[]>([]);
  protected readonly allVehicles = signal<Vehicle[]>([]);
  protected readonly handledName = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly panel = signal<Panel>('');

  protected readonly bookingTypes = BOOKING_TYPES;
  protected readonly carTypes = CAR_TYPES;
  protected readonly places = signal<string[]>([]);
  protected readonly rentals = signal<Rental[]>([]);
  protected readonly waitSlots = signal<string[]>([]);
  protected edit: EditForm = {} as EditForm;
  protected driverId: number | null = null;
  protected vehicleId: number | null = null;
  protected cancelReason = '';
  protected newNote = '';
  protected done = {
    collected: 0,
    mode: 'cash',
    extra: 0,
    extraNote: '',
    rating: null as number | null,
    feedback: '',
  };
  private readonly chosenDriver = signal<number | null>(null);
  private readonly chosenVehicle = signal<number | null>(null);
  /** True while the field still holds a value this screen filled in, so only auto-fills get overwritten. */
  private autoDriver = false;
  private autoVehicle = false;

  protected readonly latestPayment = computed<Payment | null>(() => this.payments()[0] ?? null);
  /** When each WhatsApp was last sent (from the timeline, newest first): shows "Sent …" and guards resends. */
  protected readonly sent = computed(() => {
    const last = (...details: string[]) =>
      this.activity().find((a) => a.action === 'whatsapp' && details.includes(a.detail ?? ''))?.created_at ?? null;
    return {
      customer: last('Booking WhatsApp sent', 'Payment link sent'),
      admin: last('Admin alert sent'),
      driver: last('Driver details sent to customer'),
    };
  });
  /** No online advance on this booking (advance 0): the customer gets the booking message without a Pay button. */
  protected readonly noAdvance = computed(() => (this.b()?.advance_amount ?? 1) === 0);
  /** True when a driver/car change was logged after the details went out. */
  protected driverChangedAfter(when: string): boolean {
    return this.activity().some((a) => a.action === 'driver' && a.created_at > when);
  }
  /** Latest link, paid links and open links; old cancelled/expired ones stay folded. */
  protected readonly showOldLinks = signal(false);
  private readonly keyPayments = computed(() =>
    this.payments().filter((p, i) => i === 0 || p.status === 'PAID' || p.status === 'PENDING'),
  );
  protected readonly shownPayments = computed(() => (this.showOldLinks() ? this.payments() : this.keyPayments()));
  protected readonly oldLinks = computed(() => this.payments().length - this.keyPayments().length);
  /** Timeline with back-to-back repeats (same action + detail) folded into one row with a count. */
  protected readonly timeline = computed(() => {
    const out: { a: Activity; n: number }[] = [];
    for (const a of this.activity()) {
      const last = out[out.length - 1];
      if (last && last.a.action === a.action && last.a.detail === a.detail) last.n++;
      else out.push({ a, n: 1 });
    }
    return out;
  });
  protected readonly paid = computed(() =>
    this.payments()
      .filter((p) => p.status === 'PAID')
      .reduce((s, p) => s + (p.amount_paid ?? p.advance_amount), 0),
  );
  protected readonly coNames = computed(() => splitCoPassengers(this.b()?.co_passengers));
  protected readonly hasOpenLink = computed(() => this.payments().some((p) => p.status === 'PENDING'));
  protected readonly balanceDue = computed(() => Math.max(0, (this.b()?.fare ?? 0) - this.paid()));
  protected readonly currentDriver = computed(() => this.drivers().find((d) => d.id === this.b()?.driver_id) ?? null);
  protected readonly currentCar = computed(() => this.allVehicles().find((v) => v.id === this.b()?.vehicle_id) ?? null);
  protected readonly vehicles = computed(() => {
    const d = this.chosenDriver();
    return [...this.allVehicles()].sort((a, b) => Number(b.driver_id === d) - Number(a.driver_id === d));
  });
  /** Drivers, with the chosen car's usual driver first. */
  protected readonly driverOptions = computed(() => {
    const car = this.allVehicles().find((v) => v.id === this.chosenVehicle());
    const own = car?.driver_id ?? null;
    return [...this.drivers()].sort((a, b) => Number(b.id === own) - Number(a.id === own));
  });
  /** Name of a car's usual driver, for the car dropdown. */
  protected driverOfCar(driverId: number | null | undefined): string {
    return this.drivers().find((d) => d.id === driverId)?.full_name ?? '';
  }
  /** Rows for the searchable pickers (type a name, mobile, car number or model). */
  protected readonly driverPicks = computed<PickOption[]>(() =>
    this.driverOptions().map((d) => ({ id: d.id, label: d.full_name, hint: d.mobile })),
  );
  protected readonly carPicks = computed<PickOption[]>(() =>
    this.vehicles().map((v) => ({
      id: v.id,
      label: v.registration_no,
      hint: [v.model || v.car_type, this.driverOfCar(v.driver_id)].filter(Boolean).join(' · '),
    })),
  );

  /** Only facts that have a value — no empty boxes. */
  protected readonly facts = computed(() => {
    const b = this.b();
    if (!b) return [];
    const rows: { k: string; v: string | null }[] = [
      { k: 'Passengers', v: String(b.passengers) },
      { k: 'Distance', v: b.distance_km ? `${b.distance_km} km` : null },
      {
        k: 'Waiting time',
        v: b.booking_type === 'round-trip' ? val(b.waiting_time) : null,
      },
      {
        k: 'Total km (round trip)',
        v: b.approx_distance_km ? `${b.approx_distance_km} km` : null,
      },
      {
        k: 'Package',
        v: b.booking_type === 'local-rental' ? val(b.rental_package) : null,
      },
      {
        k: 'Invoice no.',
        v: `INV${(b.id + 5125).toString().padStart(6, '0')}`,
      },
      { k: 'Lead', v: b.enquiry_id ? `#${b.enquiry_id}` : null },
    ];
    return rows.filter((r): r is { k: string; v: string } => !!r.v);
  });

  /** What the office should do next on this booking. */
  protected readonly nextStep = computed(() => {
    const b = this.b();
    if (!b || b.status === 'cancelled' || b.status === 'completed') return null;
    const p = this.latestPayment();
    if (!p && this.paid() === 0 && (b.advance_amount ?? 0) > 0)
      return {
        text: 'No payment link yet. Send one so the customer can pay the advance.',
        button: 'Create payment link',
        action: () => this.resend('new-payment-link'),
        tone: 'border-amber-300 bg-amber-50',
      };
    if (p?.status === 'PENDING')
      return {
        text: `Advance of ${rs(p.advance_amount)} not paid yet (link sent ${ago(p.created_at)}). Call the customer to confirm.`,
        button: '',
        action: null,
        tone: 'border-amber-300 bg-amber-50',
      };
    if (!b.driver_id)
      return {
        text: 'Assign a driver and car (right side).',
        button: '',
        action: null,
        tone: 'border-sky-300 bg-sky-50',
      };
    if (b.pickup_date < new Date().toISOString().slice(0, 10))
      return {
        text: 'Pickup date has passed. Mark the trip completed and note the amount collected.',
        button: 'Trip completed',
        action: () => this.toggle('complete'),
        tone: 'border-emerald-300 bg-emerald-50',
      };
    return null;
  });

  async ngOnInit(): Promise<void> {
    await this.load();
    const a = this.action();
    if (this.b() && a === 'edit') this.toggle('edit');
    if (this.b() && a === 'delete' && this.db.isAdmin()) this.panel.set('delete');
  }

  private get bookingId(): number {
    return Number(this.id());
  }

  protected actionLabel(a: string): string {
    return ACTION_LABEL[a] ?? a;
  }

  protected async load(): Promise<void> {
    const db = await this.db.db();
    const [b, p, a, d, v] = await Promise.all([
      db.from('bookings').select('*').eq('id', this.bookingId).maybeSingle(),
      db
        .from('booking_payments')
        .select('id,status,advance_amount,amount_paid,payment_link,razorpay_payment_id,attempt,paid_at,created_at')
        .eq('booking_id', this.bookingId)
        .order('created_at', { ascending: false }),
      db
        .from('admin_activity')
        .select('id,action,detail,actor_name,created_at')
        .eq('entity', 'booking')
        .eq('entity_id', String(this.bookingId))
        .order('created_at', { ascending: false }),
      db.from('drivers').select('id,full_name,mobile').eq('status', 'approved').order('full_name'),
      db
        .from('vehicles')
        .select('id,driver_id,registration_no,car_type,model')
        .eq('is_active', true)
        .order('registration_no'),
    ]);
    if (b.error || !b.data) {
      this.error.set(b.error?.message ?? 'Booking not found.');
      return;
    }
    const booking = b.data as Booking;
    this.edit = this.formFrom(booking);
    this.driverId = booking.driver_id;
    this.vehicleId = booking.vehicle_id;
    this.chosenDriver.set(booking.driver_id);
    this.chosenVehicle.set(booking.vehicle_id);
    this.autoDriver = false;
    this.autoVehicle = false;
    this.payments.set((p.data ?? []) as Payment[]);
    this.activity.set((a.data ?? []) as Activity[]);
    this.drivers.set((d.data ?? []) as Driver[]);
    this.allVehicles.set((v.data ?? []) as Vehicle[]);
    this.done = {
      ...this.done,
      collected: Math.max(0, booking.fare - this.paid()),
    };
    if (booking.handled_by) {
      const { data } = await db
        .from('admin_staff')
        .select('full_name,email')
        .eq('id', booking.handled_by)
        .maybeSingle();
      this.handledName.set(data ? data.full_name || data.email : '');
    } else this.handledName.set('');
    this.b.set(booking);
  }

  private async update(patch: Record<string, unknown>, success: string): Promise<boolean> {
    if (this.busy()) return false; // a second click while the first is still saving
    this.busy.set(true);
    const okay = await this.toast.run(
      async () => ok(await (await this.db.db()).from('bookings').update(patch).eq('id', this.bookingId)),
      success,
    );
    if (okay) {
      this.panel.set('');
      await this.load();
    }
    this.busy.set(false);
    return okay;
  }

  protected toggle(p: Panel): void {
    this.panel.set(this.panel() === p ? '' : p);
    if (this.panel() === 'edit') void this.openEdit();
  }

  private formFrom(b: Booking): EditForm {
    return {
      booking_type: b.booking_type,
      car_type: b.car_type,
      pickup_location: b.pickup_location,
      drop_location: b.drop_location ?? '',
      rental_package_id: b.rental_package_id ?? 0,
      waiting_time: b.waiting_time ?? '',
      distance_km: b.distance_km,
      approx_distance_km: b.approx_distance_km,
      pickup_date: b.pickup_date,
      pickup_time: to24h(b.pickup_time),
      pickup_address: b.pickup_address,
      customer_name: b.customer_name,
      mobile: b.mobile,
      email: b.email ?? '',
      passengers: b.passengers,
      co_passengers: b.co_passengers ?? '',
      fare: b.fare,
      advance_amount: b.advance_amount,
      admin_notes: b.admin_notes ?? '',
    };
  }

  /** Fresh form + the city and package lists for the pickers (loaded once). */
  private async openEdit(): Promise<void> {
    const b = this.b();
    if (b) this.edit = this.formFrom(b);
    if (this.places().length) return;
    const db = await this.db.db();
    const [p, r, w] = await Promise.all([
      db.from('locations').select('name').eq('is_active', true).order('name'),
      db.from('rental_packages').select('id,hours,km').eq('is_active', true).order('hours'),
      db.from('round_trip_rates').select('waiting_slot').eq('is_active', true).order('sort_order'),
    ]);
    this.places.set((p.data ?? []).map((x) => x.name as string));
    this.rentals.set((r.data ?? []) as Rental[]);
    this.waitSlots.set((w.data ?? []).map((x) => x.waiting_slot as string));
  }

  protected takeOver(): void {
    void this.update({ handled_by: this.db.userId() }, 'You now handle this booking');
  }

  protected async saveEdit(): Promise<void> {
    const e = this.edit;
    const t = e.booking_type;
    const mobile = (e.mobile ?? '').replace(/\D/g, '').slice(-10);
    const fare = Math.round(Number(e.fare));
    const advance =
      e.advance_amount === null || e.advance_amount === undefined ? null : Math.round(Number(e.advance_amount));
    const rental = this.rentals().find((r) => r.id === Number(e.rental_package_id)) ?? null;
    const problems = [
      !e.customer_name?.trim() && 'name',
      !/^[6-9]\d{9}$/.test(mobile) && 'a valid 10-digit mobile',
      !e.pickup_location?.trim() && 'pickup city',
      t !== 'local-rental' && !e.drop_location?.trim() && 'drop city',
      t === 'local-rental' && !rental && 'rental package',
      !e.pickup_date && 'pickup date',
      !e.pickup_time && !this.b()?.pickup_time && 'pickup time',
      !e.pickup_address?.trim() && 'pickup address',
      !(fare > 0) && 'fare',
    ].filter(Boolean);
    if (problems.length) {
      this.toast.error(`Please fill ${problems.join(', ')}.`);
      return;
    }
    if (advance !== null && (advance < 0 || advance > fare)) {
      this.toast.error('Advance must be between 0 and the fare.');
      return;
    }
    const b = this.b()!;
    const db = await this.db.db();
    const pickup = e.pickup_location.trim();
    const drop = t === 'local-rental' ? null : e.drop_location.trim();
    const num = (v: number | null) =>
      v === null || v === undefined || `${v}` === '' ? null : Math.max(0, Math.round(Number(v)));

    // link the fixed route (one way) so reports and fares stay connected
    let routeId: number | null = null;
    if (t === 'oneway' && drop) {
      const { data: locs } = await db.from('locations').select('id,name').in('name', [pickup, drop]);
      const from = locs?.find((l) => l.name === pickup)?.id;
      const to = locs?.find((l) => l.name === drop)?.id;
      if (from && to) {
        const { data: r } = await db
          .from('routes')
          .select('id')
          .eq('from_location_id', from)
          .eq('to_location_id', to)
          .maybeSingle();
        routeId = (r?.id as number | undefined) ?? null;
      }
    }

    // a new mobile number belongs to a customer record too
    let customerId = b.customer_id ?? null;
    if (mobile !== b.mobile) {
      const { data: c } = await db.from('customers').select('id').eq('mobile', mobile).maybeSingle();
      if (c) customerId = c.id as number;
      else {
        const { data: made } = await db
          .from('customers')
          .insert({ full_name: e.customer_name.trim(), mobile, email: e.email?.trim() || null })
          .select('id')
          .single();
        customerId = (made?.id as number | undefined) ?? customerId;
      }
    }

    void this.update(
      {
        booking_type: t,
        car_type: e.car_type,
        pickup_location: pickup,
        drop_location: drop,
        route_id: routeId,
        rental_package_id: t === 'local-rental' ? rental!.id : null,
        rental_package: t === 'local-rental' ? `${rental!.hours}hour ${rental!.km}km` : null,
        waiting_time: t === 'round-trip' ? e.waiting_time?.trim() || null : null,
        approx_distance_km: t === 'round-trip' ? num(e.approx_distance_km) : null,
        distance_km: t === 'local-rental' ? null : num(e.distance_km),
        pickup_date: e.pickup_date,
        // an old time the picker can't read stays as it was unless a new time is chosen
        pickup_time: e.pickup_time ? to12h(e.pickup_time) : b.pickup_time,
        pickup_address: e.pickup_address.trim(),
        customer_name: e.customer_name.trim(),
        mobile,
        customer_id: customerId,
        email: e.email?.trim() || null,
        passengers: Math.min(20, Math.max(1, Math.round(Number(e.passengers) || 1))),
        co_passengers: splitCoPassengers(e.co_passengers).join('\n') || null,
        fare,
        advance_amount: advance,
        admin_notes: e.admin_notes?.trim() || null,
      },
      'Booking saved',
    );
  }

  protected setStatus(status: string): void {
    const patch: Record<string, unknown> = { status };
    if (status === 'confirmed')
      Object.assign(patch, {
        cancel_reason: null,
        cancelled_at: null,
        completed_at: null,
      });
    void this.update(patch, `Marked ${status}`);
  }

  protected async cancel(): Promise<void> {
    const hadUnpaidLink = this.payments().some((p) => p.status === 'PENDING');
    const done = await this.update(
      {
        status: 'cancelled',
        cancel_reason: this.cancelReason.trim(),
        cancelled_at: new Date().toISOString(),
      },
      'Booking cancelled',
    );
    // so the customer can no longer pay an advance for a cancelled trip
    if (done && hadUnpaidLink) {
      await this.toast.run(
        () => this.db.api('/admin/resend', { bookingId: this.bookingId, action: 'cancel-payment-links' }),
        'Payment link cancelled',
      );
      await this.load();
    }
  }

  /** Permanently removes a booking with no paid advance (test or duplicate bookings). */
  protected async remove(): Promise<void> {
    const b = this.b();
    if (!b || this.busy()) return;
    this.busy.set(true);
    const id = b.id;
    const okay = await this.toast.run(async () => {
      const db = await this.db.db();
      // stop the customer from paying for a booking that no longer exists. Best effort: old links
      // (e.g. imported from the old site) may already be expired at Razorpay, which must not block the delete.
      if (this.hasOpenLink())
        await this.db.api('/admin/resend', { bookingId: id, action: 'cancel-payment-links' }).catch(() => undefined);
      const res = await db.from('bookings').delete().eq('id', id).select('id');
      ok(res);
      if (!res.data?.length) throw new Error('Booking was not deleted. Only an admin can delete bookings.');
      // payments have no foreign key to bookings: remove the unpaid links, keep paid ones for the accounts
      ok(await db.from('booking_payments').delete().eq('booking_id', id).neq('status', 'PAID'));
      // keep a trace in the activity log (best effort)
      await db.from('activity_log').insert({
        actor_id: this.db.userId(),
        entity: 'booking',
        entity_id: String(id),
        action: 'deleted',
        detail: `#${id} · ${b.customer_name} · ${b.pickup_location} → ${b.drop_location || b.rental_package || ''} · ${b.pickup_date} · ₹${b.fare}`,
      });
    }, `Booking #${id} deleted`);
    this.busy.set(false);
    if (okay) void this.router.navigate(['/kc-admin-0/bookings']);
  }

  protected complete(): void {
    const d = this.done;
    if (!(Number(d.collected) >= 0)) {
      this.toast.error('Enter the amount collected (0 if none).');
      return;
    }
    void this.update(
      {
        status: 'completed',
        completed_at: new Date().toISOString(),
        balance_collected: Math.round(Number(d.collected)),
        balance_mode: d.mode,
        extra_charges: Math.max(0, Math.round(Number(d.extra) || 0)),
        extra_note: d.extraNote.trim() || null,
        customer_rating: d.rating,
        feedback: d.feedback.trim() || null,
      },
      'Trip completed',
    );
  }

  /**
   * Driver chosen by hand: his usual car is filled in, unless a car was chosen by hand too.
   * Cars and drivers are swapped around a lot, so neither field is locked to the other.
   */
  protected onDriver(id: number | null): void {
    this.chosenDriver.set(id);
    this.autoDriver = false;
    if (this.vehicleId !== null && !this.autoVehicle) return;
    const own = this.allVehicles().find((v) => v.driver_id === id) ?? null;
    if (own?.id !== undefined && own.id !== this.vehicleId) {
      this.vehicleId = own.id;
      this.chosenVehicle.set(own.id);
      this.autoVehicle = true;
    }
  }

  /** Car chosen by hand: its usual driver is filled in, unless a driver was chosen by hand too. */
  protected onVehicle(id: number | null): void {
    this.chosenVehicle.set(id);
    this.autoVehicle = false;
    if (this.driverId !== null && !this.autoDriver) return;
    const own = this.allVehicles().find((v) => v.id === id)?.driver_id ?? null;
    if (own !== null && own !== this.driverId) {
      this.driverId = own;
      this.chosenDriver.set(own);
      this.autoDriver = true;
    }
  }

  protected assign(): void {
    const b = this.b()!;
    const patch: Record<string, unknown> = {
      driver_id: this.driverId,
      vehicle_id: this.vehicleId,
      assigned_at: this.driverId ? new Date().toISOString() : null,
    };
    if (this.driverId && (b.status === 'new' || b.status === 'confirmed')) patch['status'] = 'assigned';
    void this.update(
      patch,
      this.driverId ? 'Driver assigned — now send the details to the customer' : 'Driver removed',
    );
  }

  protected async addNote(): Promise<void> {
    const note = this.newNote.trim();
    if (!note) return;
    const done = await this.toast.run(
      async () =>
        ok(
          await (await this.db.db()).from('activity_log').insert({
            entity: 'booking',
            entity_id: String(this.bookingId),
            action: 'note',
            detail: note,
            actor_id: this.db.userId(),
          }),
        ),
      'Note added',
    );
    if (done) {
      this.newNote = '';
      await this.load();
    }
  }

  protected async resend(
    action: 'customer-whatsapp' | 'admin-whatsapp' | 'new-payment-link' | 'driver-whatsapp',
  ): Promise<void> {
    if (this.busy()) return;
    const key = action === 'driver-whatsapp' ? 'driver' : action === 'admin-whatsapp' ? 'admin' : 'customer';
    const when = this.sent()[key];
    const what = { driver: 'Driver details', admin: 'Admin alert', customer: 'Booking WhatsApp' }[key];
    const warn: string[] = [];
    if (when) warn.push(`${what} was already sent ${ago(when)} (${stamp(when)}).`);
    if (key === 'driver' && when && this.driverChangedAfter(when)) warn.push('The driver or car changed after that.');
    if (action === 'new-payment-link' && this.payments().some((p) => p.status === 'PENDING'))
      warn.push('The old unpaid link will be cancelled and a new one sent.');
    if (warn.length && !confirm(`${warn.join('\n')}\n\nSend again?`)) return;
    this.busy.set(true);
    const msg = {
      'customer-whatsapp': 'Booking WhatsApp sent',
      'admin-whatsapp': 'Admin alert sent',
      'new-payment-link': 'Payment link sent',
      'driver-whatsapp': 'Driver details sent to customer',
    }[action];
    const sent = await this.toast.run(() => this.db.api('/admin/resend', { bookingId: this.bookingId, action }), msg);
    if (sent)
      await (await this.db.db()).from('activity_log').insert({
        entity: 'booking',
        entity_id: String(this.bookingId),
        action: 'whatsapp',
        detail: msg,
        actor_id: this.db.userId(),
      });
    await this.load();
    this.busy.set(false);
  }

  protected async invoice(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    const b = this.b()!;
    await this.toast.run(
      () =>
        downloadInvoice(b, {
          phone: this.site.contact().phoneDisplay,
          email: this.site.contact().email,
          driver: this.currentDriver()?.full_name ?? null,
          carNumber: this.currentCar()?.registration_no ?? null,
          extraCharges: b.extra_charges,
          discount: b.discount_amount,
        }),
      'Invoice downloaded',
    );
    this.busy.set(false);
  }

  protected copy(text: string, msg = 'Copied'): void {
    void navigator.clipboard.writeText(text).then(() => this.toast.ok(msg));
  }

  private tripLine(b: Booking): string {
    return b.booking_type === 'local-rental'
      ? `${b.pickup_location} · ${b.rental_package ?? 'local rental'}`
      : `${b.pickup_location} to ${b.drop_location}`;
  }

  /** Plain text of the booking for pasting anywhere. */
  protected copyDetails(): void {
    const b = this.b()!;
    const d = this.currentDriver();
    const c = this.currentCar();
    const lines = [
      `KiteCab booking #${b.id}`,
      `${typeLabel(b.booking_type)}, ${b.car_type}: ${this.tripLine(b)}`,
      `Pickup: ${day(b.pickup_date)}, ${b.pickup_time}`,
      `Address: ${b.pickup_address}`,
      `Customer: ${b.customer_name}, ${b.mobile}`,
      `Passengers: ${b.passengers}`,
      `Fare: ${rs(b.fare)} · advance paid ${rs(this.paid())} · balance ${rs(this.balanceDue())}`,
      d ? `Driver: ${d.full_name}, ${d.mobile}${c ? ` · ${c.registration_no}` : ''}` : '',
    ].filter(Boolean);
    this.copy(lines.join('\n'), 'Booking details copied');
  }

  protected waBookingText(): string {
    const b = this.b()!;
    return `Hello ${b.customer_name}, this is KiteCab about your booking #${b.id} (${this.tripLine(b)}, ${day(b.pickup_date)} ${b.pickup_time}).`;
  }

  protected waPayLink(link: string): string {
    const b = this.b()!;
    return waLink(
      b.mobile,
      `Hello ${b.customer_name}, please pay the advance of ${rs(b.advance_amount)} for your KiteCab booking #${b.id} here: ${link}`,
    );
  }

  protected tripForDriver(): string {
    const b = this.b()!;
    return [
      `KiteCab trip #${b.id}`,
      `${typeLabel(b.booking_type)} · ${b.car_type}`,
      this.tripLine(b),
      `Pickup: ${day(b.pickup_date)}, ${b.pickup_time}`,
      `Address: ${b.pickup_address}`,
      `Customer: ${b.customer_name}, ${b.mobile}`,
      `Passengers: ${b.passengers}`,
      `Collect from customer: ${rs(this.balanceDue())}`,
    ].join('\n');
  }
}
