import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MnTranslatePipe } from 'mn-angular-lib';
import { AppIcon } from '../../shared/app-icon';
import { EXTRA_S, RestTimerService } from '../data-access/rest-timer.service';

export { formatClock } from '../data-access/rest-timer.service';

/**
 * The rest countdown as a pill just above the tab bar. It sits in the app
 * shell, so it stays in view on every tab and while you scroll; tapping the
 * time leads back to the workout the rest belongs to. The countdown itself
 * lives in RestTimerService.
 */
@Component({
  selector: 'app-rest-timer',
  standalone: true,
  imports: [AppIcon, MnTranslatePipe, RouterLink],
  template: `
    @if (timer.state() !== 'idle') {
      @let done = timer.state() === 'done';
      <!-- Room to scroll the last buttons on the page clear of the pill -->
      <div class="h-24 lg:h-20" aria-hidden="true"></div>
      <div
        role="timer"
        [attr.aria-label]="'rest.aria' | mnTranslate"
        class="fixed inset-x-3 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5rem)] z-[45] mx-auto max-w-md overflow-hidden rounded-2xl border-2 shadow-[0_10px_30px_rgb(0_0_0/0.45)] backdrop-blur-xl lg:bottom-6 lg:left-60 lg:right-0 lg:w-[calc(100%-17rem)]"
        [class]="done ? 'border-success/60 bg-[color-mix(in_srgb,var(--color-success)_22%,var(--color-surface-container-high))]' : 'border-primary/50 bg-[color-mix(in_srgb,var(--color-primary)_14%,var(--color-surface-container-high))]'"
      >
        <div class="flex items-center gap-2 py-2 pl-2 pr-1.5">
          <a
            [routerLink]="link()"
            [attr.aria-label]="'rest.aria.open' | mnTranslate"
            class="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl pl-2"
          >
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              [class]="done ? 'bg-success/20 text-success' : 'bg-primary/20 text-primary'"
            >
              <app-icon [data]="{ name: done ? 'check' : 'timer', size: 22 }" />
            </span>
            @if (done) {
              <span class="min-w-0 flex-1 text-lg font-extrabold text-on-surface" role="status">{{ 'rest.done' | mnTranslate }}</span>
            } @else {
              <span class="min-w-0 flex-1">
                <span class="block text-xs font-semibold text-primary">{{ 'rest.label' | mnTranslate }}</span>
                <span class="tnum block font-display text-3xl font-extrabold leading-none text-on-surface" aria-hidden="true">{{ timer.clock() }}</span>
              </span>
            }
          </a>
          @if (!done) {
            <button
              type="button"
              (click)="timer.add(extra)"
              [attr.aria-label]="'rest.aria.add' | mnTranslate: { n: extra }"
              class="tnum flex min-h-12 shrink-0 items-center gap-1 rounded-xl bg-primary/15 px-3 text-sm font-bold text-primary transition-colors hover:bg-primary/25"
            >
              <app-icon [data]="{ name: 'plus', size: 16 }" />{{ extra }} s
            </button>
          }
          <button
            type="button"
            (click)="timer.stop()"
            [attr.aria-label]="(done ? 'rest.aria.close' : 'rest.aria.skip') | mnTranslate"
            class="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl text-on-surface-variant transition-colors hover:bg-surface-variant/40"
          >
            <app-icon [data]="{ name: 'x', size: 20 }" />
          </button>
        </div>
        @if (!done) {
          <!-- How much rest is left, as a bar along the bottom -->
          <div class="h-1.5 bg-surface-container-highest" aria-hidden="true">
            <div class="h-full bg-primary transition-[width] duration-300 ease-linear" [style.width.%]="timer.left() * 100"></div>
          </div>
        }
      </div>
    }
  `,
})
export class RestTimer {
  readonly timer = inject(RestTimerService);
  readonly extra = EXTRA_S;

  link(): string {
    const id = this.timer.workoutId();
    return id ? `/workouts/${id}` : '/workouts';
  }
}
