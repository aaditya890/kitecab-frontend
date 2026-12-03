import { ChangeDetectionStrategy, Component, output, signal } from '@angular/core';

/** "Export CSV" button with a download icon; shows "Exporting…" while the parent works. */
@Component({
  selector: 'kc-export',
  template: `
    <button type="button" class="kc-adm-btn h-10" [disabled]="busy()" (click)="run()">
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
        <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
      </svg>
      {{ busy() ? 'Exporting…' : 'Export CSV' }}
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportButtonComponent {
  /** Parent passes a promise-returning handler via (export)="fn()" — we just debounce double clicks. */
  readonly export = output<void>();
  protected readonly busy = signal(false);

  protected run(): void {
    this.busy.set(true);
    this.export.emit();
    setTimeout(() => this.busy.set(false), 1500);
  }
}
