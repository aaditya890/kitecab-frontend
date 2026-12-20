import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, model, signal } from '@angular/core';

export interface PickOption {
  id: number;
  /** Main text, e.g. a driver's name or a car number. */
  label: string;
  /** Quiet second line / suffix, e.g. the mobile or the car's usual driver. */
  hint?: string;
}

/**
 * Dropdown you can type in — for lists the office scrolls through (drivers, cars).
 * A plain <select> cannot be searched, and there are too many rows to scan by eye.
 */
@Component({
  selector: 'kc-pick',
  host: { class: 'relative block', '(document:click)': 'outside($event)', '(keydown.escape)': 'close()' },
  template: `
    <button
      type="button"
      class="kc-adm-input flex w-full items-center justify-between gap-2 text-left"
      [attr.aria-expanded]="open()"
      aria-haspopup="listbox"
      (click)="toggle()"
    >
      <span class="truncate" [class.text-kc-muted]="value() === null">{{ current() }}</span>
      <svg viewBox="0 0 24 24" class="size-4 shrink-0 text-kc-muted" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    @if (open()) {
      <div class="absolute z-30 mt-1 w-full rounded-xl border border-kc-line bg-white p-2 shadow-lg">
        <input
          #box
          class="kc-adm-input w-full"
          type="search"
          autocomplete="off"
          [placeholder]="searchPlaceholder()"
          [value]="q()"
          (input)="type($any($event.target).value)"
          (keydown)="key($event)"
        />
        <ul class="mt-2 max-h-80 overflow-y-auto" role="listbox">
          @if (!q()) {
            <li>
              <button type="button" class="w-full rounded-lg px-3 py-2 text-left text-sm text-kc-muted hover:bg-kc-surface" (click)="pick(null)">
                {{ noneLabel() }}
              </button>
            </li>
          }
          @for (o of shown(); track o.id; let i = $index) {
            <li>
              <button
                type="button"
                role="option"
                class="flex w-full items-baseline gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-kc-surface"
                [class.bg-kc-surface]="i === hi()"
                [attr.aria-selected]="o.id === value()"
                (click)="pick(o.id)"
              >
                <span class="truncate font-medium text-kc-ink">{{ o.label }}</span>
                @if (o.hint) {
                  <span class="truncate text-xs text-kc-muted">{{ o.hint }}</span>
                }
              </button>
            </li>
          } @empty {
            <li class="px-3 py-2 text-sm text-kc-muted">Nothing matches "{{ q() }}".</li>
          }
        </ul>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PickComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly options = input<PickOption[]>([]);
  readonly value = model<number | null>(null);
  /** Shown on the closed button when nothing is chosen. */
  readonly placeholder = input('— none —');
  /** The "clear it" row at the top of the list. */
  readonly noneLabel = input('— none —');
  readonly searchPlaceholder = input('Type to search');

  protected readonly open = signal(false);
  protected readonly q = signal('');
  protected readonly hi = signal(0);

  protected readonly current = computed(
    () => this.options().find((o) => o.id === this.value())?.label ?? this.placeholder(),
  );

  /** Matches the text as typed and also ignoring spaces/dashes, so "CG 04" finds CG04NQ8737. */
  protected readonly shown = computed(() => {
    const n = this.q().trim().toLowerCase();
    if (!n) return this.options();
    const bare = (t: string) => t.replace(/[^a-z0-9]/g, '');
    return this.options().filter((o) => {
      const hay = `${o.label} ${o.hint ?? ''}`.toLowerCase();
      return hay.includes(n) || bare(hay).includes(bare(n));
    });
  });

  protected toggle(): void {
    this.open.update((x) => !x);
    if (!this.open()) return;
    this.q.set('');
    this.hi.set(0);
    setTimeout(() => this.host.nativeElement.querySelector('input')?.focus());
  }

  protected close(): void {
    this.open.set(false);
  }

  protected outside(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.close();
  }

  protected type(v: string): void {
    this.q.set(v);
    this.hi.set(0);
  }

  protected key(e: KeyboardEvent): void {
    const list = this.shown();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!list.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      this.hi.set((this.hi() + step + list.length) % list.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = list[this.hi()];
      if (o) this.pick(o.id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
    }
  }

  protected pick(id: number | null): void {
    this.value.set(id);
    this.close();
  }
}
