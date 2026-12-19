// What web features pages may use. Electron approves every permission request unless told otherwise, and
// TurboWarp's player can ask for the microphone (Scratch's "loudness" block) and webcam (video sensing), so:
// mouse lock and fullscreen are fine, a game asks you before using the microphone or webcam (your answer lasts
// until you close it), and everything else (location, notifications, MIDI, …) is refused. The library never
// gets the microphone or webcam.
import type { Session, WebContents } from 'electron';

export type Decision = 'allow' | 'deny' | 'ask';
export type Device = 'audio' | 'video';

const ALWAYS_ALLOWED = new Set(['pointerLock', 'fullscreen', 'clipboard-sanitized-write']);

export function decide(permission: string, fromGame: boolean): Decision {
  if (ALWAYS_ALLOWED.has(permission)) return 'allow';
  if (permission === 'media' && fromGame) return 'ask';
  return 'deny';
}

/** "microphone", "webcam" or "microphone and webcam", for the question. */
export function deviceWords(devices: Device[]): string {
  const mic = devices.includes('audio');
  const cam = devices.includes('video');
  return mic && cam ? 'microphone and webcam' : cam ? 'webcam' : 'microphone';
}

/** Which devices a media request is for (both if Electron doesn't say). */
export function requestedDevices(mediaTypes: unknown): Device[] {
  const list = Array.isArray(mediaTypes) ? mediaTypes.filter((t): t is Device => t === 'audio' || t === 'video') : [];
  return list.length ? [...new Set(list)] : ['audio', 'video'];
}

export function installPermissions(session: Session, opts: {
  /** The game's title if this page is a game window, else null. */
  gameTitle(contents: WebContents): string | null;
  /** Asks the player; resolves true for Allow. */
  ask(contents: WebContents, title: string, devices: Device[]): Promise<boolean>;
}): void {
  // Answers for each open game window, forgotten when it closes.
  const answers = new WeakMap<WebContents, Map<Device, boolean>>();
  const answersFor = (contents: WebContents) => {
    let map = answers.get(contents);
    if (!map) answers.set(contents, (map = new Map()));
    return map;
  };

  session.setPermissionRequestHandler((contents, permission, callback, details) => {
    const title = opts.gameTitle(contents);
    const decision = decide(permission, title !== null);
    if (decision !== 'ask') return callback(decision === 'allow');
    const devices = requestedDevices((details as { mediaTypes?: unknown }).mediaTypes);
    const known = answersFor(contents);
    if (devices.some((d) => known.get(d) === false)) return callback(false); // said no already: don't nag
    if (devices.every((d) => known.get(d) === true)) return callback(true);
    opts.ask(contents, title!, devices).then(
      (allowed) => {
        for (const d of devices) known.set(d, allowed);
        callback(allowed);
      },
      () => callback(false),
    );
  });

  session.setPermissionCheckHandler((contents, permission, _origin, details) => {
    if (ALWAYS_ALLOWED.has(permission)) return true;
    if (permission !== 'media' || !contents || opts.gameTitle(contents) === null) return false;
    const type = (details as { mediaType?: string }).mediaType;
    const known = answers.get(contents);
    return !!known && (type === 'audio' || type === 'video') && known.get(type) === true;
  });
}
