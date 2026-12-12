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

export async function fetchMetadata(id: string): Promise<ScratchMetadata> {
  let response: Response;
  try {
    response = await fetch(`https://api.scratch.mit.edu/projects/${id}`);
  } catch {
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
): Promise<{ data: Uint8Array; type: string }> {
  try {
    const project = await SBDL.downloadProjectFromID(id, {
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
    throw new ScratchError(`Downloading the project failed: ${(error as Error).message}`);
  }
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
