import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

import { AnalyticsService } from '../core/services/analytics.service';
import { SiteSettingsService } from '../core/services/site-settings.service';
import { IconComponent } from '../shared/components/icon/icon.component';

/** Call / WhatsApp bar fixed to the bottom of phones (most ad traffic is mobile), and a floating WhatsApp button on bigger screens. */
@Component({
  selector: 'kc-mobile-action-bar',
  imports: [IconComponent],
  template: `
    <!-- Stays hidden until the visitor scrolls past the first screen / booking form. -->
    <div
      class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 gap-2 border-t border-kc-line bg-white/95 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur transition-transform duration-300 md:hidden"
      [class.translate-y-full]="hidden()"
      [attr.aria-hidden]="hidden() || null"
      [attr.inert]="hidden() ? '' : null"
    >
      <a
        [href]="settings.telHref()"
        (click)="analytics.event('click_call', { location: 'mobile_bar' })"
        class="flex h-12 items-center justify-center gap-2 rounded-xl bg-kc-teal font-semibold text-white"
      >
        <kc-icon name="phone" [size]="18" /> Call now
      </a>
      <a
        [href]="settings.whatsappHref()"
        target="_blank"
        rel="noopener"
        (click)="analytics.event('click_whatsapp', { location: 'mobile_bar' })"
        class="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#15773a] font-semibold text-white"
      >
        <kc-icon name="whatsapp" [size]="20" /> WhatsApp
      </a>
    </div>

    <!-- Floating WhatsApp button on tablets and desktops (phones have the bar above). -->
    <a
      [href]="settings.whatsappHref()"
      target="_blank"
      rel="noopener"
      aria-label="Chat with KiteCab on WhatsApp"
      (click)="analytics.event('click_whatsapp', { location: 'floating' })"
      class="group fixed right-5 bottom-5 z-40 hidden items-center gap-2 rounded-full bg-[#15773a] p-3 text-white shadow-[0_14px_30px_-10px_rgba(21,119,58,0.8)] transition duration-200 hover:-translate-y-0.5 hover:pr-5 md:flex"
    >
      <kc-icon name="whatsapp" [size]="26" />
      <span
        class="max-w-0 overflow-hidden text-sm font-semibold whitespace-nowrap transition-all duration-200 group-hover:max-w-40"
        >Chat on WhatsApp</span
      >
    </a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileActionBarComponent {
  protected readonly settings = inject(SiteSettingsService);
  protected readonly analytics = inject(AnalyticsService);
  /**
   * Hidden at the top of every page; shows only after the visitor has scrolled a bit
   * (past the booking form on pages that have one), so it never covers the first screen.
   */
  protected readonly hidden = signal(true);

  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    const doc = inject(DOCUMENT);
    const router = inject(Router);

    afterNextRender(() => {
      const win = doc.defaultView;
      if (!win) return;
      let ticking = false;

      const update = () => {
        ticking = false;
        const form = doc.getElementById('book');
        // show once the form has scrolled out of view, or after 320px on pages without one
        const showAfter = form ? form.getBoundingClientRect().bottom + win.scrollY - 60 : 320;
        this.hidden.set(win.scrollY < showAfter);
      };
      const onScroll = () => {
        if (!ticking) {
          ticking = true;
          win.requestAnimationFrame(update);
        }
      };

      update();
      win.addEventListener('scroll', onScroll, { passive: true });
      win.addEventListener('resize', onScroll, { passive: true });
      const sub = router.events.subscribe((e) => {
        if (e instanceof NavigationEnd) setTimeout(update);
      });
      this.destroyRef.onDestroy(() => {
        win.removeEventListener('scroll', onScroll);
        win.removeEventListener('resize', onScroll);
        sub.unsubscribe();
      });
    });
  }
}
