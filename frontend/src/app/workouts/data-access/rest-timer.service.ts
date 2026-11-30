import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { MnLanguageService } from 'mn-angular-lib';
import { AuthService } from '../../auth/data-access/auth.service';

/** "1:30", "3:00", "0:05": seconds as minutes and seconds. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** How long "Rest over" stays on screen before the pill goes away. */
export const DONE_MS = 6000;
/** What the + button adds to a running rest, in seconds. */
export const EXTRA_S = 30;

/** Where a running rest is kept, so closing or reloading the app does not lose it. */
const STORAGE_KEY = 'ironpulse.rest';
/**
 * Set once notifications were asked for, so the question is never repeated.
 * "2": since the Android app shows notifications as Iron Pulse, Android asks
 * on its behalf, so everyone who was asked in Chrome before is asked once more.
 */
const ASKED_KEY = 'ironpulse.rest.notifyAsked2';
/** One notification for the rest: a new set or +30 s replaces it instead of stacking. */
const NOTIFY_TAG = 'rest-timer';
/** Only buzz and beep when rest ended just now, not when the app is opened much later. */
const ALERT_LATE_MS = 2000;

/** What the browser says about notifications for this site right now. */
function currentPermission(): NotificationPermission | 'unsupported' {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

interface SavedRest {
  endsAt: number;
  total: number;
  workoutId: string | null;
}

/**
 * The rest countdown after a logged set. It lives for the whole app (not in
 * the workout page), so it keeps running when you switch tabs, and it is
 * saved in the browser, so closing and reopening the app picks it up again.
 * It counts from an end time, never from ticks, so a locked phone or a
 * sleeping tab cannot make it drift. While resting, a silent phone
 * notification shows when rest ends.
 */
@Injectable({ providedIn: 'root' })
export class RestTimerService {
  private readonly auth = inject(AuthService);
  private readonly lang = inject(MnLanguageService);

  private readonly endsAt = signal<number | null>(null);
  readonly total = signal(0);
  private readonly now = signal(Date.now());
  readonly state = signal<'idle' | 'running' | 'done'>('idle');
  /** The workout the rest belongs to, so the pill and the notification lead back to it. */
  readonly workoutId = signal<string | null>(null);

  private tick: ReturnType<typeof setInterval> | null = null;
  private doneTimer: ReturnType<typeof setTimeout> | null = null;
  private audio: AudioContext | null = null;

  readonly remaining = computed(() => {
    const end = this.endsAt();
    return end == null ? 0 : Math.max(0, (end - this.now()) / 1000);
  });
  readonly clock = computed(() => formatClock(this.remaining()));
  /** Share of the rest still to go, 1 at the start and 0 at the end. */
  readonly left = computed(() => (this.total() ? this.remaining() / this.total() : 0));

  constructor() {
    this.restore();
    // Timers in a hidden tab are slowed down: catch up the moment it is back.
    // Back from Android's settings: the notification switch may have changed.
    document.addEventListener('visibilitychange', () => {
      this.notifyPermission.set(currentPermission());
      if (this.state() === 'running') this.onTick();
    });
    // Signed out, or the timer turned off in Settings: no rest left running.
    let seenProfile = false;
    effect(() => {
      const profile = this.auth.profile();
      if (profile) seenProfile = true;
      const off = profile ? !(profile.restTimerSeconds ?? 0) : seenProfile;
      if (off && this.state() !== 'idle') this.stop();
    });
  }

  /** Starts (or restarts) the countdown; a new set always resets it. */
  start(seconds: number, workoutId: string | null = null): void {
    if (seconds <= 0) return;
    this.clearTimers();
    this.prepareSound();
    this.askForNotifications();
    this.now.set(Date.now());
    this.endsAt.set(Date.now() + seconds * 1000);
    this.total.set(seconds);
    this.workoutId.set(workoutId);
    this.run();
  }

  add(seconds: number): void {
    const end = this.endsAt();
    if (end == null || this.state() !== 'running') return;
    this.endsAt.set(end + seconds * 1000);
    // The bar stays honest: the extra time counts toward the whole rest.
    this.total.update((t) => Math.max(t + seconds, this.remaining()));
    this.save();
    void this.notifyRunning();
  }

  /** Skip or close: the pill, the saved rest and the notification all go. */
  stop(): void {
    this.clearTimers();
    this.endsAt.set(null);
    this.state.set('idle');
    this.forget();
    void this.closeNotification();
  }

  /**
   * Asks once whether the app may show notifications. Called from a tap
   * (turning the timer on, or logging a set), since phones only ask then.
   */
  askForNotifications(): void {
    if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
    try {
      if (localStorage.getItem(ASKED_KEY)) return;
      localStorage.setItem(ASKED_KEY, '1');
    } catch {
      /* no storage: asking anyway is fine */
    }
    void this.requestPermission();
  }

  /** Whether the phone may show the rest notification; checked again on every call. */
  readonly notifyPermission = signal<NotificationPermission | 'unsupported'>(currentPermission());

  /** The "Turn on" button in Settings: asks again, also after an earlier no or reset. */
  enableNotifications(): void {
    if (typeof Notification === 'undefined') return;
    void this.requestPermission();
  }

  /**
   * The "Send test" button in Settings: a short rest notification right now,
   * so you can see on the phone whether (and how) it shows up.
   */
  async testNotification(): Promise<boolean> {
    this.notifyPermission.set(currentPermission());
    const reg = await this.registration();
    if (!reg) return false;
    const end = Date.now() + 20_000;
    const until = this.formatTime(end);
    try {
      await reg.showNotification(this.lang.t('rest.notify.title', { time: until }), {
        tag: `${NOTIFY_TAG}-test`,
        silent: true,
        icon: '/icon-512.png',
        badge: '/icon-512.png',
        body: this.lang.t('rest.notify.testBody'),
        data: { url: '/profile' },
        timestamp: end,
      } as NotificationOptions);
      return true;
    } catch {
      return false;
    }
  }

  private async requestPermission(): Promise<void> {
    try {
      await Notification.requestPermission();
    } catch {
      /* asking failed: the state below says how it stands */
    }
    this.notifyPermission.set(currentPermission());
    if (this.notifyPermission() === 'granted' && this.state() === 'running') void this.notifyRunning();
  }

  private formatTime(ms: number): string {
    return new Date(ms).toLocaleTimeString(this.lang.locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }

  private run(): void {
    this.state.set('running');
    this.save();
    void this.notifyRunning();
    this.tick = setInterval(() => this.onTick(), 250);
  }

  private onTick(): void {
    this.now.set(Date.now());
    const end = this.endsAt();
    if (end == null || this.remaining() > 0) return;
    this.clearTimers();
    const late = Date.now() - end;
    if (late > DONE_MS) {
      // Rest ended long ago (the phone slept or the app was away): just clear it.
      this.stop();
      return;
    }
    this.finish(late <= ALERT_LATE_MS && document.visibilityState === 'visible');
  }

  private finish(alert: boolean): void {
    this.state.set('done');
    this.forget();
    if (alert) this.alert();
    void this.notifyDone();
    this.doneTimer = setTimeout(() => {
      // Seen on screen: the notification has done its job. Otherwise it stays.
      const seen = document.visibilityState === 'visible';
      this.clearTimers();
      this.endsAt.set(null);
      this.state.set('idle');
      if (seen) void this.closeNotification();
    }, DONE_MS);
  }

  /** Picks up a rest saved before the app was closed or reloaded. */
  private restore(): void {
    let saved: SavedRest | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      saved = raw ? (JSON.parse(raw) as SavedRest) : null;
    } catch {
      saved = null;
    }
    if (!saved || typeof saved.endsAt !== 'number' || !(saved.total > 0)) return;
    this.endsAt.set(saved.endsAt);
    this.total.set(saved.total);
    this.workoutId.set(saved.workoutId ?? null);
    this.now.set(Date.now());
    const late = Date.now() - saved.endsAt;
    if (late < 0) this.run();
    else if (late <= DONE_MS) this.finish(false);
    else this.stop();
  }

  private save(): void {
    const end = this.endsAt();
    if (end == null) return;
    const saved: SavedRest = { endsAt: end, total: this.total(), workoutId: this.workoutId() };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      /* no storage: the timer still runs while the app is open */
    }
  }

  private forget(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* nothing saved */
    }
  }

  private clearTimers(): void {
    if (this.tick) clearInterval(this.tick);
    if (this.doneTimer) clearTimeout(this.doneTimer);
    this.tick = null;
    this.doneTimer = null;
  }

  // ---- Phone notification (silent) ----

  /** The page the notification opens: the workout of this rest. */
  private url(): string {
    const id = this.workoutId();
    return id ? `/workouts/${id}` : '/workouts';
  }

  /** The service worker that shows notifications; null where there is none or it is not allowed. */
  private async registration(): Promise<ServiceWorkerRegistration | null> {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return null;
    if (!('serviceWorker' in navigator)) return null;
    try {
      await navigator.serviceWorker.register('/sw.js');
      return await navigator.serviceWorker.ready;
    } catch {
      return null;
    }
  }

  private async notifyRunning(): Promise<void> {
    const end = this.endsAt();
    if (end == null) return;
    const reg = await this.registration();
    // Something changed while the worker got ready (skipped, +30 s): that call wins.
    if (!reg || this.endsAt() !== end || this.state() !== 'running') return;
    const until = this.formatTime(end);
    await this.show(reg, this.lang.t('rest.notify.title', { time: until }), {
      body: this.lang.t('rest.notify.body'),
      timestamp: end,
    });
  }

  private async notifyDone(): Promise<void> {
    const reg = await this.registration();
    if (!reg || this.state() !== 'done') return;
    await this.show(reg, this.lang.t('rest.done'), {
      body: this.lang.t('rest.notify.doneBody'),
      timestamp: Date.now(),
    });
  }

  private async show(reg: ServiceWorkerRegistration, title: string, extra: NotificationOptions & { timestamp?: number }): Promise<void> {
    try {
      await reg.showNotification(title, {
        tag: NOTIFY_TAG,
        silent: true,
        icon: '/icon-512.png',
        badge: '/icon-512.png',
        data: { url: this.url() },
        ...extra,
      } as NotificationOptions);
    } catch {
      /* not allowed after all: the pill in the app still shows the rest */
    }
  }

  private async closeNotification(): Promise<void> {
    if (!('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const open = (await reg?.getNotifications({ tag: NOTIFY_TAG })) ?? [];
      // A new rest may have started meanwhile; its notification must stay.
      if (this.state() !== 'idle') return;
      for (const n of open) n.close();
    } catch {
      /* nothing to close */
    }
  }

  // ---- Buzz and beep at the end (only with the app on screen) ----

  /** Made right after a tap on Log, so the browser lets it play later. */
  private prepareSound(): void {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    } catch {
      /* no Web Audio: the buzz and the screen still say rest is over */
    }
  }

  private alert(): void {
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {
      /* vibration not allowed here */
    }
    const ctx = this.audio;
    if (!ctx || ctx.state !== 'running') return;
    // Two short beeps.
    for (const offset of [0, 0.25]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      const t = ctx.currentTime + offset;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    }
  }
}
