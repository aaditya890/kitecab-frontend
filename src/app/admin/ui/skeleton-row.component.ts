import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * A grey shimmering placeholder row shown while a table loads, so the page keeps
 * its shape instead of showing "Loading…". Use inside <tbody>:
 *   @for (i of [1, 2, 3, 4, 5]; track i) { <tr kcSkeleton [cols]="6" [i]="i"></tr> }
 */
@Component({
  selector: 'tr[kcSkeleton]',
  template: `
    <td [attr.colspan]="cols()">
      @if (i() === 1) {
        <span class="sr-only">Loading…</span>
      }
      <div class="flex items-center gap-4" aria-hidden="true">
        <span class="kc-skel h-4 w-16 shrink-0"></span>
        <span class="flex min-w-0 flex-1 flex-col gap-2">
          <span class="kc-skel h-4" [style.width.%]="w()[0]"></span>
          <span class="kc-skel h-3" [style.width.%]="w()[1]"></span>
        </span>
        <span class="kc-skel hidden h-4 w-28 shrink-0 sm:block"></span>
        <span class="kc-skel h-6 w-20 shrink-0 rounded-full"></span>
      </div>
    </td>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkeletonRowComponent {
  readonly cols = input(1);
  readonly i = input(1);
  /** Slightly different bar widths per row so it looks like real data. */
  protected readonly w = computed(
    () =>
      [
        [62, 38],
        [48, 30],
        [70, 44],
        [55, 26],
        [40, 34],
      ][(this.i() - 1) % 5]!,
  );
}
