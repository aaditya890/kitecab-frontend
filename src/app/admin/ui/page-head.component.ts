import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Page title + one-line subtitle on the left, action buttons (projected) on the right. */
@Component({
  selector: 'kc-page-head',
  host: { class: 'flex flex-wrap items-end justify-between gap-3' },
  template: `
    <div class="min-w-0">
      <h1 class="kc-adm-h1">{{ title() }}</h1>
      <p class="mt-0.5 min-h-5 text-sm text-kc-muted">{{ sub() }}</p>
    </div>
    <div class="flex flex-wrap gap-2"><ng-content /></div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeadComponent {
  readonly title = input.required<string>();
  readonly sub = input<string>('');
}
