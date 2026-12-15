// The download manager: games download one at a time, in order, and each can be paused, resumed or cancelled.
// The Downloads page shows the list; the list lives only as long as Flagship is open.

import type { DownloadItem } from '../shared/downloads';
import { isActive } from '../shared/downloads';

export interface DownloadResult {
  ok: boolean;
  error?: string;
  cancelled?: boolean;
  game?: unknown;
}

/** The actual work, passed in so the manager can be tested without the internet. */
export interface DownloadSteps {
  lookUp(id: string, signal: AbortSignal): Promise<{ title: string; author: string; thumbnailUrl: string }>;
  download(id: string, onProgress: (fraction: number) => void, signal: AbortSignal, onBytes: (n: number) => void): Promise<{ data: Uint8Array; type: string }>;
  thumbnail(url: string): Promise<Uint8Array | null>;
  save(meta: object, project: { data: Uint8Array; type: string }, thumbnail: Uint8Array | null, profile: string | null, overrides: unknown): unknown;
  /** Holds back the download's remaining file requests while paused. */
  setPaused(paused: boolean): void;
}

interface Job {
  item: DownloadItem;
  /** For speed and time left: recent (time, bytes) samples, and when the current stretch of downloading began. */
  samples: { t: number; bytes: number }[];
  activeSince: number | null;
  activeBefore: number;
  profile: string | null;
  overrides: unknown;
  controller: AbortController | null;
  waiters: ((result: DownloadResult) => void)[];
}

const KEEP_FINISHED = 30;

export class DownloadManager {
  private jobs: Job[] = [];
  private running: Job | null = null;
  private lastEmit = 0;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private now: () => number;

  constructor(
    private steps: DownloadSteps,
    private onChange: (items: DownloadItem[]) => void = () => {},
    options: { now?: () => number } = {},
  ) {
    this.now = options.now ?? Date.now;
  }

  list(): DownloadItem[] {
    return this.jobs.map((j) => ({ ...j.item }));
  }

  /**
   * Adds a game to the queue (or joins the download already under way for it). Resolves when it's done,
   * failed or was cancelled. `hint` is the title and creator to show until Scratch has been asked.
   */
  enqueue(id: string, profile: string | null, overrides: unknown, hint: { title?: string; author?: string } = {}): Promise<DownloadResult> {
    const existing = this.jobs.find((j) => j.item.id === id && isActive(j.item));
    if (existing) return new Promise((resolve) => existing.waiters.push(resolve));
    // A finished entry for the same game is replaced by the new one.
    this.jobs = this.jobs.filter((j) => j.item.id !== id);
    const job: Job = {
      item: {
        id, title: hint.title || `Project ${id}`, author: hint.author || '', status: 'queued', fraction: 0,
        bytes: 0, speed: 0, etaSeconds: null, elapsedMs: 0, error: null, addedAt: this.now(), finishedAt: null,
      },
      profile, overrides, controller: null, waiters: [], samples: [], activeSince: null, activeBefore: 0,
    };
    const done = new Promise<DownloadResult>((resolve) => job.waiters.push(resolve));
    this.jobs.push(job);
    this.changed();
    this.next();
    return done;
  }

  pause(id: string): void {
    const job = this.find(id);
    if (!job || !['queued', 'starting', 'downloading'].includes(job.item.status)) return;
    if (job === this.running) this.steps.setPaused(true);
    this.stopClock(job);
    job.item.status = 'paused';
    job.item.speed = 0;
    job.item.etaSeconds = null;
    this.changed();
  }

  resume(id: string): void {
    const job = this.find(id);
    if (!job || job.item.status !== 'paused') return;
    if (job === this.running) {
      this.steps.setPaused(false);
      job.item.status = job.item.fraction > 0 || job.item.bytes > 0 ? 'downloading' : 'starting';
      this.startClock(job);
    } else {
      job.item.status = 'queued';
    }
    this.changed();
    this.next();
  }

  cancel(id: string): void {
    const job = this.find(id);
    if (!job || !isActive(job.item) || job.item.status === 'saving') return; // saving takes a moment; let it finish
    if (job === this.running) {
      this.steps.setPaused(false);
      job.controller?.abort();
      return; // run() finishes it as cancelled
    }
    this.finish(job, 'cancelled', { ok: false, cancelled: true, error: 'Cancelled' });
    this.next();
  }

  /** Tries a failed or cancelled download again, with the same settings it was started with. */
  retry(id: string): Promise<DownloadResult> | null {
    const job = this.jobs.find((j) => j.item.id === id && (j.item.status === 'failed' || j.item.status === 'cancelled'));
    if (!job) return null;
    return this.enqueue(id, job.profile, job.overrides, { title: job.item.title, author: job.item.author });
  }

  /** Removes finished, failed and cancelled entries from the list. */
  clearFinished(): void {
    this.jobs = this.jobs.filter((j) => isActive(j.item));
    this.changed();
  }

  private find(id: string): Job | undefined {
    return this.jobs.find((j) => j.item.id === id && isActive(j.item));
  }

  private startClock(job: Job): void {
    if (job.activeSince === null) job.activeSince = this.now();
    job.samples = [];
  }

  private stopClock(job: Job): void {
    if (job.activeSince !== null) job.activeBefore += this.now() - job.activeSince;
    job.activeSince = null;
    job.item.elapsedMs = job.activeBefore;
  }

  /** Bytes arrived: update the speed (last ~3 seconds) and the time left. */
  private addBytes(job: Job, n: number): void {
    const t = this.now();
    job.item.bytes += n;
    job.samples.push({ t, bytes: job.item.bytes });
    while (job.samples.length > 2 && t - job.samples[0].t > 3000) job.samples.shift();
    this.updateRates(job);
    this.changedSoon();
  }

  private updateRates(job: Job): void {
    const t = this.now();
    const first = job.samples[0];
    const span = first ? (t - first.t) / 1000 : 0;
    job.item.speed = span >= 0.5 ? Math.round((job.item.bytes - first.bytes) / span) : job.item.speed;
    job.item.elapsedMs = job.activeBefore + (job.activeSince !== null ? t - job.activeSince : 0);
    const f = job.item.fraction;
    // Time left from how far along it is (by files) and how long that took.
    job.item.etaSeconds = f >= 0.05 && f < 1 && job.item.elapsedMs > 1500 ? Math.round((job.item.elapsedMs * (1 - f)) / f / 1000) : null;
  }

  /** Progress updates come in very often on big games: send them at most four times a second. */
  private changedSoon(): void {
    const wait = 250 - (this.now() - this.lastEmit);
    if (wait <= 0) return this.changed();
    if (!this.emitTimer) this.emitTimer = setTimeout(() => { this.emitTimer = null; this.changed(); }, wait);
  }

  private changed(): void {
    this.lastEmit = this.now();
    if (this.emitTimer) { clearTimeout(this.emitTimer); this.emitTimer = null; }
    // Keep the list from growing forever.
    const finished = this.jobs.filter((j) => !isActive(j.item));
    if (finished.length > KEEP_FINISHED) {
      const drop = new Set(finished.slice(0, finished.length - KEEP_FINISHED));
      this.jobs = this.jobs.filter((j) => !drop.has(j));
    }
    this.onChange(this.list());
  }

  private finish(job: Job, status: 'done' | 'failed' | 'cancelled', result: DownloadResult): void {
    this.stopClock(job);
    job.item.status = status;
    job.item.speed = 0;
    job.item.etaSeconds = null;
    job.item.error = status === 'failed' ? result.error ?? 'Something went wrong.' : null;
    job.item.finishedAt = this.now();
    job.controller = null;
    for (const resolve of job.waiters.splice(0)) resolve(result);
    this.changed();
  }

  private next(): void {
    if (this.running) return;
    const job = this.jobs.find((j) => j.item.status === 'queued');
    if (!job) return;
    this.running = job;
    void this.run(job).finally(() => {
      this.running = null;
      this.next();
    });
  }

  private async run(job: Job): Promise<void> {
    const controller = new AbortController();
    job.controller = controller;
    const { signal } = controller;
    const set = (patch: Partial<DownloadItem>) => {
      if (job.item.status === 'paused' && patch.status && patch.status !== 'saving') delete patch.status; // stays paused
      Object.assign(job.item, patch);
      this.changed();
    };
    try {
      set({ status: 'starting' });
      const meta = await this.steps.lookUp(job.item.id, signal);
      set({ title: meta.title, author: meta.author });
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      set({ status: 'downloading', fraction: 0 });
      this.startClock(job);
      const project = await this.steps.download(
        job.item.id,
        (fraction) => { job.item.fraction = fraction; this.updateRates(job); this.changedSoon(); },
        signal,
        (n) => this.addBytes(job, n),
      );
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      this.steps.setPaused(false);
      set({ status: 'saving', fraction: 1 });
      const thumbnail = await this.steps.thumbnail(meta.thumbnailUrl);
      const { thumbnailUrl: _unused, ...rest } = meta;
      const game = this.steps.save(rest, project, thumbnail, job.profile, job.overrides);
      this.finish(job, 'done', { ok: true, game });
    } catch (error) {
      this.steps.setPaused(false);
      if (signal.aborted) this.finish(job, 'cancelled', { ok: false, cancelled: true, error: 'Cancelled' });
      else this.finish(job, 'failed', { ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  }
}
