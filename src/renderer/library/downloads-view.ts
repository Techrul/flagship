// The Downloads page: what's downloading, what's queued, what finished. Pause, resume, cancel, retry, play.
import { api } from '../shared/api';
import { withIcon } from '../shared/icons';
import type { DownloadItem } from '../../shared/downloads';
import { formatBytes, formatDuration, isActive } from '../../shared/downloads';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let items: DownloadItem[] = [];
const listeners: ((items: DownloadItem[]) => void)[] = [];

/** Everyone who shows download state (the pill, the tab badge, the Store's buttons) subscribes here. */
export function onDownloads(listener: (items: DownloadItem[]) => void): void {
  listeners.push(listener);
  listener(items);
}

export function currentDownloads(): DownloadItem[] {
  return items;
}

/** The one actually running (or paused mid-way), else the next in line. */
export function currentDownload(list = items): DownloadItem | undefined {
  return list.find((i) => ['starting', 'downloading', 'saving'].includes(i.status))
    ?? list.find((i) => i.status === 'paused' && i.fraction > 0)
    ?? list.find((i) => i.status === 'queued' || i.status === 'paused');
}

/** Speed, size and time left, e.g. "12.3 MB · 2.1 MB/s · about 20 s left". */
function rates(item: DownloadItem, short = false): string {
  const parts: string[] = [];
  if (!short && item.bytes > 0) parts.push(formatBytes(item.bytes));
  if (item.speed > 0) parts.push(`${formatBytes(item.speed)}/s`);
  if (item.etaSeconds !== null) parts.push(short ? `${formatDuration(item.etaSeconds)} left` : `about ${formatDuration(item.etaSeconds)} left`);
  return parts.join(' · ');
}

/** compact: for small buttons ("43%"); short: for the floating pill. */
export function statusLine(item: DownloadItem, compact = false, short = false): string {
  const pct = `${Math.round(item.fraction * 100)}%`;
  const join = (...bits: string[]) => bits.filter(Boolean).join(' · ');
  switch (item.status) {
    case 'queued': return 'Queued';
    case 'starting': return compact ? 'Starting…' : 'Looking it up on Scratch…';
    case 'downloading': return compact ? pct : join(short ? pct : `Downloading… ${pct}`, rates(item, short));
    case 'paused': return compact ? 'Paused' : join(item.fraction > 0 ? `Paused at ${pct}` : 'Paused', item.bytes && !short ? formatBytes(item.bytes) : '');
    case 'saving': return compact ? 'Saving…' : 'Downloaded, saving to your library…';
    case 'done': return compact ? 'Done' : join('Downloaded', item.bytes ? `${formatBytes(item.bytes)} in ${formatDuration(item.elapsedMs / 1000)}` : '');
    case 'failed': return item.error ?? 'Failed';
    case 'cancelled': return 'Cancelled';
  }
}

function button(label: string, iconName: string | null, onClick: () => void, primary = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = primary ? 'primary-button' : 'secondary-button';
  if (iconName) withIcon(b, iconName, label); else b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

/** Pause / Resume / Cancel / Play / Retry for one download. Shared by the page and the floating pill. */
export function downloadActions(item: DownloadItem): HTMLButtonElement[] {
  switch (item.status) {
    case 'queued':
    case 'starting':
    case 'downloading':
      return [button('Pause', 'pause', () => api.pauseDownload(item.id)), button('Cancel', 'x', () => api.cancelDownload(item.id))];
    case 'paused':
      return [button('Resume', 'play', () => api.resumeDownload(item.id), true), button('Cancel', 'x', () => api.cancelDownload(item.id))];
    case 'done':
      return [button('Play', 'play', () => api.playGame(item.id), true)];
    case 'failed':
    case 'cancelled':
      return [button(item.status === 'failed' ? 'Retry' : 'Download again', 'refresh', () => api.retryDownload(item.id))];
    default:
      return [];
  }
}

function row(item: DownloadItem): HTMLElement {
  const el = document.createElement('div');
  el.className = `dl-row dl-${item.status}`;
  const img = document.createElement('img');
  img.alt = '';
  img.addEventListener('error', () => img.classList.add('missing'));
  img.src = `flagship-media://store-thumb/${item.id}`;
  const info = document.createElement('div');
  info.className = 'dl-info';
  const title = document.createElement('b');
  title.textContent = item.title;
  const sub = document.createElement('span');
  sub.className = 'dl-status';
  sub.textContent = [item.author && `by ${item.author}`, statusLine(item)].filter(Boolean).join(' · ');
  info.append(title, sub);
  if (isActive(item)) {
    const bar = document.createElement('div');
    bar.className = 'progress dl-progress';
    const fill = document.createElement('div');
    fill.style.width = `${Math.round((item.status === 'saving' ? 1 : item.fraction) * 100)}%`;
    bar.append(fill);
    info.append(bar);
  }
  const actions = document.createElement('div');
  actions.className = 'dl-actions';
  actions.append(...downloadActions(item));
  el.append(img, info, actions);
  return el;
}

function render(): void {
  const active = items.filter(isActive);
  const finished = items.filter((i) => !isActive(i)).sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0));
  const section = (title: string, list: DownloadItem[]) => {
    if (!list.length) return [];
    const h = document.createElement('h2');
    h.className = 'dl-section';
    h.textContent = title;
    return [h, ...list.map(row)];
  };
  $('downloads-list').replaceChildren(...section('Downloading', active), ...section('Finished', finished));
  $('downloads-empty').hidden = items.length > 0;
  $('downloads-clear').hidden = finished.length === 0;
  $('downloads-summary').textContent = active.length
    ? `${active.length} in the queue · one at a time`
    : finished.length ? 'All done' : '';
}

export function initDownloadsView(openStore: () => void): void {
  api.onDownloadsChanged((list) => {
    items = list;
    render();
    for (const l of listeners) l(items);
  });
  api.listDownloads().then((list) => {
    items = list;
    render();
    for (const l of listeners) l(items);
  });
  $('downloads-clear').addEventListener('click', () => api.clearDownloads());
  $('downloads-to-store').addEventListener('click', openStore);
  // The tab shows how many are in the queue.
  onDownloads((list) => {
    const n = list.filter(isActive).length;
    const badge = $('downloads-badge');
    badge.hidden = n === 0;
    badge.textContent = String(n);
  });
}
