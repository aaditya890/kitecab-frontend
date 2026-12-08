import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';

import { MAIN_NAV } from '../core/config/navigation';
import { AnalyticsService } from '../core/services/analytics.service';
import { SiteSettingsService } from '../core/services/site-settings.service';
import { IconComponent } from '../shared/components/icon/icon.component';
import { LogoComponent } from '../shared/components/logo/logo.component';

@Component({
  selector: 'kc-site-header',
  imports: [RouterLink, RouterLinkActive, LogoComponent, IconComponent],
  host: { '(document:keydown.escape)': 'close()', '(window:scroll)': 'onScroll()' },
  template: `
    <header
      class="sticky top-0 z-40 border-b bg-white/90 backdrop-blur-md transition-shadow duration-200"
      [class]="scrolled() ? 'border-kc-line shadow-[0_8px_24px_-18px_rgba(0,0,0,0.35)]' : 'border-transparent'"
    >
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 lg:h-[72px]">
        <a routerLink="/" aria-label="KiteCab home" class="flex h-11 shrink-0 items-center">
          <kc-logo [size]="42" class="flex" />
        </a>

        <nav aria-label="Main" class="hidden items-center gap-0.5 lg:flex">
          @for (link of nav; track link.path) {
            <a
              [routerLink]="link.path"
              routerLinkActive="!text-kc-teal after:!scale-x-100"
              class="relative rounded-lg px-3 py-2 text-[15px] font-medium text-kc-ink/80 transition-colors after:absolute after:inset-x-3 after:-bottom-0.5 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-kc-yellow after:transition-transform after:duration-200 hover:text-kc-teal hover:after:scale-x-100"
              >{{ link.label }}</a
            >
          }
        </nav>

        <div class="flex items-center gap-2">
          <!-- desktop: 24×7 phone block + book button -->
          <a
            [href]="settings.telHref()"
            (click)="analytics.event('click_call', { location: 'header' })"
            class="group hidden items-center gap-2.5 rounded-xl px-2 py-1 xl:flex"
          >
            <span
              class="grid size-10 place-items-center rounded-full bg-kc-teal/[0.08] text-kc-teal transition-colors group-hover:bg-kc-teal group-hover:text-white"
              aria-hidden="true"
              ><kc-icon name="phone" [size]="18"
            /></span>
            <span class="leading-tight">
              <span class="block text-[11px] font-medium tracking-wide text-kc-muted uppercase">24×7 booking</span>
              <span class="block text-[15px] font-semibold text-kc-ink">{{ settings.contact().phoneDisplay }}</span>
            </span>
          </a>
          <a
            routerLink="/"
            fragment="book"
            class="hidden h-11 items-center gap-1.5 rounded-xl bg-kc-yellow px-5 text-sm font-bold text-kc-night shadow-[0_8px_20px_-10px_rgba(234,168,19,0.9)] transition hover:-translate-y-px hover:bg-kc-yellow-dark lg:inline-flex"
            >Book a cab <kc-icon name="arrowRight" [size]="16"
          /></a>

          <!-- phones and tablets: WhatsApp + call + menu -->
          <a
            [href]="settings.whatsappHref()"
            target="_blank"
            rel="noopener"
            aria-label="WhatsApp KiteCab"
            (click)="analytics.event('click_whatsapp', { location: 'header' })"
            class="grid size-10 place-items-center rounded-full bg-[#15773a]/[0.08] max-[359px]:hidden text-[#15773a] transition-colors hover:bg-[#15773a] hover:text-white lg:hidden"
          >
            <kc-icon name="whatsapp" [size]="21" />
          </a>
          <a
            [href]="settings.telHref()"
            (click)="analytics.event('click_call', { location: 'header' })"
            class="inline-flex h-10 items-center gap-2 rounded-full bg-kc-teal pr-4 pl-3.5 text-sm font-semibold text-white transition-colors hover:bg-kc-teal-dark lg:hidden"
          >
            <kc-icon name="phone" [size]="17" />
            <span class="hidden sm:inline">{{ settings.contact().phoneDisplay }}</span>
            <span class="sm:hidden">Call</span>
          </a>
          <a
            [href]="settings.telHref()"
            (click)="analytics.event('click_call', { location: 'header' })"
            class="hidden h-11 items-center gap-2 rounded-xl border border-kc-line px-4 text-sm font-semibold text-kc-ink transition-colors hover:bg-kc-surface lg:inline-flex xl:hidden"
          >
            <kc-icon name="phone" [size]="17" class="text-kc-teal" /> Call
          </a>
          <button
            #menuButton
            type="button"
            class="inline-flex size-10 items-center justify-center rounded-full border border-kc-line text-kc-ink transition-colors hover:bg-kc-surface lg:hidden"
            [attr.aria-expanded]="open()"
            aria-controls="kc-mobile-menu"
            aria-label="Open menu"
            (click)="open.set(true)"
          >
            <svg
              viewBox="0 0 24 24"
              class="size-[22px]"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h16M10 17h10" />
            </svg>
          </button>
        </div>
      </div>

      <!-- Little road with two KiteCab taxis under the header (decoration only).
           Far lane: smaller, dimmer taxi going left; near lane: taxi going right. Edges fade.
           Folds away once the page is scrolled; taxis stand still for "reduce motion" users. -->
      <div class="kc-road" [class.kc-road-hidden]="scrolled()" aria-hidden="true">
        <span class="kc-road-edge kc-road-edge-top"></span>
        <span class="kc-road-lane"></span>
        <span class="kc-road-edge kc-road-edge-bottom"></span>
        <span class="kc-road-car kc-road-car-far">
          <svg viewBox="0 0 52 18" class="kc-taxi">
            <defs>
              <linearGradient [attr.id]="beamId" x1="0" x2="1">
                <stop offset="0" stop-color="#fff6d6" stop-opacity=".55" />
                <stop offset="1" stop-color="#fff6d6" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path d="M40.5 8.2 L52 5 L52 13.5 L40.5 10.6 Z" [attr.fill]="'url(#' + beamId + ')'" />
            <path
              d="M2 12.6 C2 10 3.2 8.6 6 8.2 L11.4 7.7 L15.6 3.6 C16.4 2.9 17.3 2.6 18.4 2.6 L27 2.6 C28.2 2.6 29.1 3 29.9 3.8 L33.6 7.6 L38.4 8.3 C40.2 8.6 41 9.7 41 11.3 L41 12.8 C41 13.6 40.4 14.2 39.6 14.2 L3.4 14.2 C2.6 14.2 2 13.6 2 12.6 Z"
              fill="#FCB924"
            />
            <path
              d="M16.2 7.7 L18.6 4.2 L22.3 4.2 L22.3 7.7 Z M23.6 4.2 L27.2 4.2 C27.9 4.2 28.4 4.5 28.9 5 L31.4 7.7 L23.6 7.7 Z"
              fill="#17201f"
              opacity=".9"
            />
            <rect x="19.6" y=".4" width="6.4" height="2" rx=".6" fill="#075869" />
            <rect x="3" y="8.6" width="37" height=".9" fill="#075869" opacity=".9" />
            <text
              class="kc-taxi-text"
              x="21.6"
              y="13.5"
              text-anchor="middle"
              font-family="Poppins, system-ui, sans-serif"
              font-size="4.4"
              font-weight="800"
              letter-spacing=".2"
              fill="#075869"
            >
              KC
            </text>
            <rect x="39.6" y="9" width="1.4" height="1.5" rx=".4" fill="#fff" />
            <rect x="2" y="9.3" width="1.2" height="1.5" rx=".4" fill="#e5484d" />
            <g class="kc-taxi-wheel">
              <circle cx="11" cy="14.2" r="3.1" fill="#101416" />
              <circle cx="11" cy="14.2" r="1.3" fill="#a9b1b0" />
              <path d="M11 11.6 V16.8" stroke="#101416" stroke-width=".8" />
            </g>
            <g class="kc-taxi-wheel">
              <circle cx="32" cy="14.2" r="3.1" fill="#101416" />
              <circle cx="32" cy="14.2" r="1.3" fill="#a9b1b0" />
              <path d="M32 11.6 V16.8" stroke="#101416" stroke-width=".8" />
            </g>
          </svg>
        </span>
        <span class="kc-road-car kc-road-car-near">
          <svg viewBox="0 0 52 18" class="kc-taxi">
            <defs>
              <linearGradient [attr.id]="beamId" x1="0" x2="1">
                <stop offset="0" stop-color="#fff6d6" stop-opacity=".55" />
                <stop offset="1" stop-color="#fff6d6" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path d="M40.5 8.2 L52 5 L52 13.5 L40.5 10.6 Z" [attr.fill]="'url(#' + beamId + ')'" />
            <path
              d="M2 12.6 C2 10 3.2 8.6 6 8.2 L11.4 7.7 L15.6 3.6 C16.4 2.9 17.3 2.6 18.4 2.6 L27 2.6 C28.2 2.6 29.1 3 29.9 3.8 L33.6 7.6 L38.4 8.3 C40.2 8.6 41 9.7 41 11.3 L41 12.8 C41 13.6 40.4 14.2 39.6 14.2 L3.4 14.2 C2.6 14.2 2 13.6 2 12.6 Z"
              fill="#FCB924"
            />
            <path
              d="M16.2 7.7 L18.6 4.2 L22.3 4.2 L22.3 7.7 Z M23.6 4.2 L27.2 4.2 C27.9 4.2 28.4 4.5 28.9 5 L31.4 7.7 L23.6 7.7 Z"
              fill="#17201f"
              opacity=".9"
            />
            <rect x="19.6" y=".4" width="6.4" height="2" rx=".6" fill="#075869" />
            <rect x="3" y="8.6" width="37" height=".9" fill="#075869" opacity=".9" />
            <text
              class="kc-taxi-text"
              x="21.6"
              y="13.5"
              text-anchor="middle"
              font-family="Poppins, system-ui, sans-serif"
              font-size="4.4"
              font-weight="800"
              letter-spacing=".2"
              fill="#075869"
            >
              KC
            </text>
            <rect x="39.6" y="9" width="1.4" height="1.5" rx=".4" fill="#fff" />
            <rect x="2" y="9.3" width="1.2" height="1.5" rx=".4" fill="#e5484d" />
            <g class="kc-taxi-wheel">
              <circle cx="11" cy="14.2" r="3.1" fill="#101416" />
              <circle cx="11" cy="14.2" r="1.3" fill="#a9b1b0" />
              <path d="M11 11.6 V16.8" stroke="#101416" stroke-width=".8" />
            </g>
            <g class="kc-taxi-wheel">
              <circle cx="32" cy="14.2" r="3.1" fill="#101416" />
              <circle cx="32" cy="14.2" r="1.3" fill="#a9b1b0" />
              <path d="M32 11.6 V16.8" stroke="#101416" stroke-width=".8" />
            </g>
          </svg>
        </span>
      </div>
    </header>

    <!-- mobile drawer (always in the DOM so it can slide in and out) -->
    <div class="lg:hidden" [attr.inert]="open() ? null : ''">
      <div
        class="fixed inset-0 z-50 bg-kc-night/50 backdrop-blur-[2px] transition-opacity duration-300"
        [class.opacity-0]="!open()"
        [class.pointer-events-none]="!open()"
        (click)="close()"
        aria-hidden="true"
      ></div>

      <aside
        id="kc-mobile-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        class="fixed inset-y-0 right-0 z-50 flex w-[86%] max-w-sm flex-col bg-white shadow-[-20px_0_60px_-20px_rgba(0,0,0,0.35)] transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
        [class.translate-x-full]="!open()"
      >
        <div class="flex items-center justify-between border-b border-kc-line px-5 py-4">
          <kc-logo [size]="36" />
          <button
            #closeButton
            type="button"
            class="group grid size-10 place-items-center rounded-full bg-kc-surface text-kc-ink transition hover:bg-kc-ink hover:text-white"
            aria-label="Close menu"
            (click)="close()"
          >
            <kc-icon name="close" [size]="20" class="transition-transform duration-300 group-hover:rotate-90" />
          </button>
        </div>

        <nav aria-label="Mobile" class="flex-1 overflow-y-auto px-3 py-3">
          @for (link of nav; track link.path; let i = $index) {
            <a
              [routerLink]="link.path"
              routerLinkActive="!bg-kc-teal/[0.06] [&_.kc-tile]:!bg-kc-teal [&_.kc-tile]:!text-white"
              class="kc-drawer-item group flex items-center gap-3.5 rounded-2xl px-3 py-3 transition-colors hover:bg-kc-surface"
              [style.transition-delay.ms]="open() ? 60 + i * 35 : 0"
              [class.kc-drawer-item-in]="open()"
            >
              <span
                class="kc-tile grid size-11 shrink-0 place-items-center rounded-xl bg-kc-teal/[0.08] text-kc-teal transition-colors group-hover:bg-kc-teal group-hover:text-white"
              >
                @if (link.icon) {
                  <kc-icon [name]="link.icon" [size]="21" />
                }
              </span>
              <span class="min-w-0 flex-1">
                <span class="block font-semibold text-kc-ink">{{ link.label }}</span>
                @if (link.hint) {
                  <span class="block truncate text-[13px] text-kc-muted">{{ link.hint }}</span>
                }
              </span>
              <kc-icon
                name="chevronRight"
                [size]="18"
                class="text-kc-muted/60 transition-transform group-hover:translate-x-0.5"
              />
            </a>
          }
        </nav>

        <div class="space-y-2.5 border-t border-kc-line bg-kc-surface/60 p-4">
          <a routerLink="/" fragment="book" class="kc-cta !h-12" (click)="close()">
            Book a cab <kc-icon name="arrowRight" [size]="18" />
          </a>
          <div class="grid grid-cols-2 gap-2.5">
            <a
              [href]="settings.telHref()"
              (click)="analytics.event('click_call', { location: 'menu' })"
              class="flex h-12 items-center justify-center gap-2 rounded-xl bg-kc-teal font-semibold text-white transition-colors hover:bg-kc-teal-dark"
            >
              <kc-icon name="phone" [size]="18" /> Call
            </a>
            <a
              [href]="settings.whatsappHref()"
              target="_blank"
              rel="noopener"
              (click)="analytics.event('click_whatsapp', { location: 'menu' })"
              class="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#15773a] font-semibold text-white transition-colors hover:bg-[#0f5f2d]"
            >
              <kc-icon name="whatsapp" [size]="18" /> WhatsApp
            </a>
          </div>
          <p class="pt-1 text-center text-xs text-kc-muted">
            <span class="mr-1 inline-block size-2 rounded-full bg-emerald-500 align-middle"></span>
            Open 24×7 · {{ settings.contact().phoneDisplay }}
          </p>
        </div>
      </aside>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SiteHeaderComponent {
  protected readonly settings = inject(SiteSettingsService);
  protected readonly analytics = inject(AnalyticsService);
  protected readonly nav = MAIN_NAV;
  protected readonly open = signal(false);
  /** Shadow under the header once the page is scrolled. */
  protected readonly scrolled = signal(false);
  protected readonly beamId = `kc-beam-${Math.random().toString(36).slice(2, 8)}`;

  private readonly document = inject(DOCUMENT);
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');

  constructor() {
    // Close after navigating; lock page scroll while open; move focus in and back out.
    inject(Router).events.subscribe((e) => e instanceof NavigationEnd && this.open.set(false));
    let wasOpen = false;
    effect(() => {
      const open = this.open();
      const body = this.document.body;
      if (!body) return;
      body.style.overflow = open ? 'hidden' : '';
      if (open) setTimeout(() => this.closeButton()?.nativeElement.focus(), 50);
      else if (wasOpen) this.menuButton()?.nativeElement.focus();
      wasOpen = open;
    });
  }

  protected onScroll(): void {
    const s = (this.document.defaultView?.scrollY ?? 0) > 8;
    if (s !== this.scrolled()) this.scrolled.set(s);
  }

  protected close(): void {
    if (this.open()) this.open.set(false);
  }
}
