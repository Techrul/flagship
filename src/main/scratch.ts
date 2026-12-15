// Everything that talks to Scratch's servers lives here.
import * as SBDL from '@turbowarp/sbdl';
import JSZip from '@turbowarp/jszip';

export interface ScratchMetadata {
  id: string;
  title: string;
  author: string;
  instructions: string;
  description: string;
  thumbnailUrl: string;
}

export { parseProjectInput } from '../shared/project-input';

export class ScratchError extends Error {}

export async function fetchMetadata(id: string, signal?: AbortSignal): Promise<ScratchMetadata> {
  let response: Response;
  try {
    response = await fetch(`https://api.scratch.mit.edu/projects/${id}`, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ScratchError("Couldn't reach Scratch. Check your internet connection.");
  }
  if (response.status === 404) {
    throw new ScratchError(`Project ${id} wasn't found. It might be unshared or deleted.`);
  }
  if (!response.ok) {
    throw new ScratchError(`Scratch returned an error (HTTP ${response.status}). Try again later.`);
  }
  const data = (await response.json()) as any;
  return {
    id,
    title: String(data.title || `Project ${id}`),
    author: String(data.author?.username || 'Unknown'),
    instructions: String(data.instructions || ''),
    description: String(data.description || ''),
    thumbnailUrl: String(data.images?.['480x360'] || data.image || ''),
  };
}

/** Downloads the full project (project.json + every asset) as a single .sb3/.sb2/.sb buffer. */
export async function downloadProject(
  id: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
  onBytes?: (n: number) => void,
): Promise<{ data: Uint8Array; type: string }> {
  installPauseGate();
  current = { signal, onBytes };
  try {
    const project = await SBDL.downloadProjectFromID(id, {
      signal,
      // The downloader would compress everything again, which takes seconds on big games (and makes them
      // slower to open) for almost no gain: images and MP3s are already compressed. We pack it ourselves below.
      compress: false,
      onProgress: (type: string, loaded: number, total: number) => {
        // Assets are the slow part, so let them drive the progress bar.
        if (type === 'assets' && total > 0) onProgress?.(loaded / total);
      },
    });
    const data = new Uint8Array(project.arrayBuffer);
    return { data: project.type === 'sb' ? data : await packProject(data), type: project.type };
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ScratchError(`Downloading the project failed: ${(error as Error).message}`);
  } finally {
    current = {};
  }
}

// ----- Pausing, cancelling and measuring downloads -----
// The downloader starts up to 100 file downloads at once, can't pause, and doesn't pass its cancel signal to every
// request. So requests to Scratch's project and asset servers go through here: while paused, no new request starts
// and the ones under way stop reading (the connection just waits); cancelling stops all of them; and every byte
// that arrives is counted, for the speed on the Downloads page.
let pauseGate: Promise<void> | null = null;
let releasePause: (() => void) | null = null;
let gateInstalled = false;
const PAUSABLE = /^https:\/\/(assets|projects)\.scratch\.mit\.edu\//;

/** The download that's running (one at a time): its cancel signal and byte counter. */
let current: { signal?: AbortSignal; onBytes?: (n: number) => void } = {};

export function setDownloadsPaused(paused: boolean): void {
  if (paused && !pauseGate) pauseGate = new Promise((resolve) => { releasePause = resolve; });
  if (!paused && pauseGate) {
    releasePause?.();
    pauseGate = null;
    releasePause = null;
  }
}

/** Waits while downloads are paused (returns early if cancelled). */
async function whilePaused(signal?: AbortSignal): Promise<void> {
  while (pauseGate && !signal?.aborted) {
    let onAbort = () => {};
    const aborted = new Promise<void>((resolve) => { onAbort = resolve; signal?.addEventListener('abort', onAbort, { once: true }); });
    await Promise.race([pauseGate, aborted]);
    signal?.removeEventListener('abort', onAbort);
  }
}

const cancelled = () => new DOMException('Cancelled', 'AbortError');

/** Wraps fetch so Scratch file requests can be paused mid-transfer, cancelled, and measured. Exported for tests. */
export function makePausableFetch(realFetch: typeof fetch, state: () => { signal?: AbortSignal; onBytes?: (n: number) => void } = () => current): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!PAUSABLE.test(url)) return realFetch(input, init);
    const { signal: downloadSignal, onBytes } = state();
    const signal = init?.signal ?? downloadSignal; // the downloader forgets to pass it for most files
    await whilePaused(signal);
    if (signal?.aborted) throw cancelled();
    const res = await realFetch(input, { ...init, signal });
    if (!res.body) return res;
    const reader = res.body.getReader();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        await whilePaused(signal); // paused: stop reading; the connection waits
        if (signal?.aborted) {
          controller.error(cancelled());
          reader.cancel().catch(() => {});
          return;
        }
        try {
          const { done, value } = await reader.read();
          if (done) return controller.close();
          onBytes?.(value.byteLength);
          controller.enqueue(value);
        } catch (error) {
          controller.error(signal?.aborted ? cancelled() : error);
        }
      },
      cancel(reason) { return reader.cancel(reason); },
    });
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  }) as typeof fetch;
}

function installPauseGate(): void {
  if (gateInstalled) return;
  gateInstalled = true;
  globalThis.fetch = makePausableFetch(globalThis.fetch);
}

// Files that get noticeably smaller when compressed: the project code, vector images and raw audio.
// PNG, JPG, GIF and MP3 are already compressed, so they're stored as they are.
const SHRINKS = /\.(json|svg|wav)$/i;

/**
 * Repacks a downloaded (uncompressed) .sb3/.sb2, compressing only the files that shrink. About as small as
 * compressing everything, but takes well under a second instead of many seconds on big games, and the
 * player unpacks it much faster.
 */
export async function packProject(data: Uint8Array): Promise<Uint8Array> {
  const source = await JSZip.loadAsync(data);
  const out = new JSZip();
  for (const name of Object.keys(source.files)) {
    const file = source.files[name];
    if (file.dir) continue;
    out.file(name, await file.async('uint8array'), { compression: SHRINKS.test(name) ? 'DEFLATE' : 'STORE' });
  }
  return out.generateAsync({ type: 'uint8array' });
}

export async function downloadThumbnail(url: string): Promise<Uint8Array | null> {
  if (!url) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    return null; // A missing thumbnail should never block adding a game.
  }
}
