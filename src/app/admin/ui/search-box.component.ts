import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';

/** Search field with an icon, for the filter bar card of admin lists. */
@Component({
  selector: 'kc-search',
  host: { class: 'relative block min-w-56 flex-1' },
  template: `
    <svg
      viewBox="0 0 24 24"
      class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-kc-muted"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
    <input
      class="h-10 w-full rounded-xl bg-kc-surface pr-3 pl-9 text-sm outline-none placeholder:text-kc-muted focus:bg-white focus:ring-2 focus:ring-kc-teal/20"
      type="search"
      [placeholder]="placeholder()"
      [attr.aria-label]="placeholder()"
      [value]="value()"
      (input)="set($any($event.target).value)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchBoxComponent {
  readonly value = model('');
  readonly placeholder = input('Search');
  /** Fires on every keystroke, after `value` is updated. */
  readonly typed = output<string>();

  protected set(v: string): void {
    this.value.set(v);
    this.typed.emit(v);
  }
}
