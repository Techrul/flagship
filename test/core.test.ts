import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { parseProjectInput } from '../src/main/scratch';
import { Library } from '../src/main/library';
import { chordLabel, chordOf, chordProblem, cleanChord } from '../src/shared/keys';
import { CollectionsStore } from '../src/main/collections';
import { SCOOP_BETA, scoopUpdate } from '../src/shared/scoop';
import { NotesStore } from '../src/main/notes';
import { Screenshots } from '../src/main/screenshots';
import { MAX_NOTE_TEXT, noteTitle } from '../src/shared/notes';
import { decide, deviceWords, installPermissions, requestedDevices } from '../src/main/permissions';

test('parses every way people paste Scratch projects', () => {
  const cases: Record<string, string | null> = {
    '104': '104',
    '  60917032  ': '60917032',
    'https://scratch.mit.edu/projects/104/': '104',
    'https://scratch.mit.edu/projects/104': '104',
    'scratch.mit.edu/projects/104/editor': '104',
    'https://scratch.mit.edu/projects/104/fullscreen/': '104',
    'https://turbowarp.org/104': '104',
    'https://turbowarp.org/104?fps=60&turbo': '104',
    'https://turbowarp.org/editor#104': '104',
    'https://turbowarp.org/104/fullscreen': '104',
    'https://scratch.mit.edu/users/griffpatch/': null,
    'https://example.com/projects/104': null,
    'hello': null,
    '': null,
  };
  for (const [input, expected] of Object.entries(cases)) {
    assert.equal(parseProjectInput(input), expected, `input: ${JSON.stringify(input)}`);
  }
});

function tempLibrary() {
  return new Library(fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-test-')));
}
const meta = { id: '104', title: 'Test', author: 'me', instructions: '', description: '' };
const project = { data: new Uint8Array([1, 2, 3]), type: 'sb3' };

test('library adds, persists, and reloads games', () => {
  const lib = tempLibrary();
  lib.add(meta, project, null);
  const reloaded = new Library(lib.root);
  assert.equal(reloaded.list().length, 1);
  assert.deepEqual([...reloaded.readProject('104')], [1, 2, 3]);
});

test('per-game username: trimmed, capped, blank means the global one, kept on re-download', () => {
  const lib = tempLibrary();
  lib.add(meta, project, null);
  assert.equal(lib.get('104')!.username, null);
  lib.setConfig('104', { username: '  CatFan99  ' });
  assert.equal(new Library(lib.root).get('104')!.username, 'CatFan99');
  lib.add(meta, project, null); // re-download
  assert.equal(lib.get('104')!.username, 'CatFan99');
  lib.setConfig('104', { username: 'x'.repeat(50) });
  assert.equal(lib.get('104')!.username!.length, 32);
  lib.setConfig('104', { username: 42 });
  assert.equal(lib.get('104')!.username, null);
  lib.setConfig('104', { username: 'Back' });
  lib.setConfig('104', { profile: null }); // not mentioned = unchanged
  assert.equal(lib.get('104')!.username, 'Back');
  lib.setConfig('104', { username: '   ' });
  assert.equal(lib.get('104')!.username, null);
});

test('re-downloading keeps notes, playtime and added date', () => {
  const lib = tempLibrary();
  const first = lib.add(meta, project, null);
  lib.get('104')!.notes = 'save code: ABC123';
  lib.recordSession('104', 125);
  lib.add({ ...meta, title: 'Test v2' }, { data: new Uint8Array([9]), type: 'sb3' }, null);
  const game = new Library(lib.root).get('104')!;
  assert.equal(game.title, 'Test v2');
  assert.equal(game.notes, 'save code: ABC123');
  assert.equal(game.playtimeSeconds, 125);
  assert.equal(game.addedAt, first.addedAt);
});

test('remove deletes the game and its files', () => {
  const lib = tempLibrary();
  lib.add(meta, project, null);
  lib.remove('104');
  assert.equal(lib.has('104'), false);
  assert.equal(fs.existsSync(path.join(lib.gamesDir, '104')), false);
});

test('rejects IDs that could escape the library folder', () => {
  const lib = tempLibrary();
  assert.throws(() => lib.gameDir('../../etc'));
  assert.throws(() => lib.gameDir('104/../../x'));
});

test('a corrupt library.json is backed up, not destroyed', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-test-'));
  fs.writeFileSync(path.join(root, 'library.json'), '{not json');
  const lib = new Library(root);
  assert.equal(lib.list().length, 0);
  assert.ok(fs.readdirSync(root).some((f) => f.startsWith('library.json.corrupt-')));
});

// ---------- settings ----------
import { BUILT_IN_PROFILES, DEFAULT_PLAYER_SETTINGS, effectiveSettings, resolveProfile, sanitizePlayerSettings } from '../src/shared/settings';
import { SettingsStore } from '../src/main/settings-store';
import { CustomThemes } from '../src/main/custom-themes';

test('sanitize drops unknown keys and wrong types, clamps numbers', () => {
  const clean = sanitizePlayerSettings({ turbo: 'yes', framerate: 1e9, username: 'old field', evil: 1, gamepad: true }, true);
  assert.deepEqual(clean, { framerate: 4096, gamepad: true });
  assert.deepEqual(sanitizePlayerSettings(null), DEFAULT_PLAYER_SETTINGS);
});

test('per-game overrides win over defaults', () => {
  const s = effectiveSettings({ ...DEFAULT_PLAYER_SETTINGS, turbo: true }, { framerate: 60 });
  assert.equal(s.turbo, true);
  assert.equal(s.framerate, 60);
});

test('settings store saves, ignores junk, keeps good values', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-test-'));
  const store = new SettingsStore(dir);
  assert.equal(store.get().defaultProfile, 'enhanced'); // new installs get Enhanced
  store.update({ theme: 'mocha', accent: '#ABCDEF', username: '  Techrul ' });
  store.update({ theme: '../../etc/passwd', accent: 'red', defaultProfile: 'nope' });
  const reloaded = new SettingsStore(dir).get();
  assert.equal(reloaded.theme, 'mocha');
  assert.equal(reloaded.accent, '#abcdef');
  assert.equal(reloaded.username, 'Techrul');
  assert.equal(reloaded.defaultProfile, 'enhanced');
  store.update({ accent: null });
  assert.equal(new SettingsStore(dir).get().accent, null);
});

test('the welcome tour shows once: new installs and upgrades see it, then it stays done', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-test-'));
  assert.equal(new SettingsStore(dir).get().tourSeen, false);         // brand new
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ version: 2, theme: 'oled', accent: null, username: '', defaultProfile: 'enhanced', customProfiles: [] }));
  const store = new SettingsStore(dir);
  assert.equal(store.get().tourSeen, false);                          // upgrading from 0.6.0
  store.update({ tourSeen: 'yes' });
  assert.equal(new SettingsStore(dir).get().tourSeen, false);         // junk ignored
  store.update({ tourSeen: true });
  assert.equal(new SettingsStore(dir).get().tourSeen, true);          // finished or skipped
});

test('profiles: create, edit, default, delete; built-ins are protected', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-test-'));
  const store = new SettingsStore(dir);
  const id = store.createProfile('Speedrun', 'vanilla');
  store.updateProfile(id, { settings: { turbo: true, framerate: 60 }, name: '  Speed   run  ' });
  store.update({ defaultProfile: id });
  let s = new SettingsStore(dir).get();
  const mine = s.profiles.find((p) => p.id === id)!;
  assert.equal(mine.name, 'Speed run');
  assert.equal(mine.settings.turbo, true);
  assert.equal(mine.settings.interpolation, false); // copied from Vanilla
  assert.equal(s.defaultProfile, id);
  assert.throws(() => store.updateProfile('enhanced', { settings: { turbo: true } }));
  store.deleteProfile('vanilla'); // ignored
  store.deleteProfile(id);
  s = new SettingsStore(dir).get();
  assert.deepEqual(s.profiles.map((p) => p.id), ['enhanced', 'vanilla']);
  assert.equal(s.defaultProfile, 'enhanced'); // deleting the default falls back to Enhanced
});

test('Enhanced turns on exactly the safe improvements', () => {
  const enhanced = BUILT_IN_PROFILES.find((p) => p.id === 'enhanced')!.settings;
  const changed = Object.keys(enhanced).filter((k) => (enhanced as any)[k] !== (DEFAULT_PLAYER_SETTINGS as any)[k]).sort();
  assert.deepEqual(changed, ['highQualityPen', 'infiniteClones', 'interpolation', 'pauseButton', 'removeFencing', 'removeMiscLimits', 'warpTimer']);
});

test('migration from v0.2: untouched defaults move to Enhanced', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-test-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ version: 1, theme: 'nord', accent: null, player: { ...DEFAULT_PLAYER_SETTINGS, username: 'Techrul' } }));
  const s = new SettingsStore(dir).get();
  assert.equal(s.defaultProfile, 'enhanced');
  assert.equal(s.theme, 'nord');
  assert.equal(s.username, 'Techrul');
  assert.equal(s.profiles.length, 2);
});

test('migration from v0.2: customized defaults are kept as "My settings"', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-test-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ version: 1, theme: 'oled', player: { ...DEFAULT_PLAYER_SETTINGS, turbo: true } }));
  const s = new SettingsStore(dir).get();
  assert.equal(s.defaultProfile, 'my-settings');
  assert.equal(resolveProfile(s, null).settings.turbo, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).version, 2); // written back
});

test('resolveProfile falls back when a game\'s profile was deleted', () => {
  const s = new SettingsStore(fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-test-'))).get();
  assert.equal(resolveProfile(s, 'vanilla').id, 'vanilla');
  assert.equal(resolveProfile(s, 'custom-gone').id, 'enhanced');
  assert.equal(resolveProfile(s, null).id, 'enhanced');
});

test('library migrates games saved before settings existed', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-test-'));
  fs.writeFileSync(path.join(root, 'library.json'), JSON.stringify({ version: 1, games: [{ ...meta, projectFile: 'project.sb3', hasThumbnail: false, addedAt: 'x', lastPlayedAt: null, playtimeSeconds: 0, notes: '' }] }));
  const game = new Library(root).get('104')!;
  assert.deepEqual(game.settings, {});
  assert.equal(game.profile, null);
});

test('games remember their profile and overrides, even after re-download', () => {
  const lib = tempLibrary();
  lib.add(meta, project, null, 'vanilla');
  assert.equal(lib.get('104')!.profile, 'vanilla');
  lib.setConfig('104', { overrides: { turbo: true, bogus: 5 } });
  lib.add(meta, project, null, 'enhanced'); // re-download must not change the profile
  const game = new Library(lib.root).get('104')!;
  assert.equal(game.profile, 'vanilla');
  assert.deepEqual(game.settings, { turbo: true });
  lib.setConfig('104', { profile: null });
  assert.equal(lib.get('104')!.profile, null);
  lib.setConfig('104', { profile: '../evil' }); // rejected
  assert.equal(lib.get('104')!.profile, null);
});

test('custom themes: example created, names parsed, paths locked to the folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-themes-'));
  const themes = new CustomThemes(dir);
  fs.writeFileSync(path.join(dir, 'neon.css'), '/* name: Neon Dreams */ :root { --accent: #f0f; }');
  const list = themes.list();
  assert.deepEqual(list.map((t) => t.name), ['Example: Ember (edit me!)', 'Neon Dreams']);
  assert.equal(themes.resolve('../settings.json'), null);
  assert.equal(themes.resolve('missing.css'), null);
  assert.ok(themes.resolve('neon.css'));
});

// ---------- updater (against a real local git "remote") ----------
import { execFileSync } from 'node:child_process';
import { Updater } from '../src/main/updater';

function git(cwd: string, ...args: string[]) {
  return execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
}

function makeRepos() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-upd-'));
  const remote = path.join(base, 'remote.git');
  const dev = path.join(base, 'dev');      // "Claude pushing to GitHub"
  const user = path.join(base, 'user');    // "Techrul's clone"
  git(base, 'init', '--bare', '-q', '-b', 'beta', remote);
  git(base, 'clone', '-q', remote, dev);
  git(dev, 'config', 'user.email', 't@t'); git(dev, 'config', 'user.name', 't');
  fs.mkdirSync(path.join(dev, 'scripts'));
  // Stand-in build script: records that a rebuild happened.
  fs.writeFileSync(path.join(dev, 'scripts', 'build.mjs'), "import fs from 'node:fs'; fs.writeFileSync('built.txt', 'yes');");
  fs.writeFileSync(path.join(dev, 'package-lock.json'), '{}');
  fs.writeFileSync(path.join(dev, '.gitignore'), 'built.txt\n');
  git(dev, 'checkout', '-q', '-b', 'beta');
  git(dev, 'add', '-A'); git(dev, 'commit', '-q', '-m', 'v1'); git(dev, 'push', '-q', '-u', 'origin', 'beta');
  git(base, 'clone', '-q', '-b', 'beta', remote, user);
  return { dev, user };
}

test('updater: up to date, then finds and applies a new commit', async () => {
  const { dev, user } = makeRepos();
  const updater = new Updater(user);
  let info = await updater.check();
  assert.ok(info.supported && info.kind === 'git' && info.behind === 0);

  fs.writeFileSync(path.join(dev, 'new-feature.txt'), 'hi');
  git(dev, 'add', '-A'); git(dev, 'commit', '-q', '-m', 'Add profiles'); git(dev, 'push', '-q');

  info = await updater.check();
  assert.ok(info.supported && info.kind === 'git');
  assert.equal(info.behind, 1);
  assert.equal(info.latestMessage, 'Add profiles');

  fs.writeFileSync(path.join(user, 'package-lock.json'), '{"npm":"rewrote me"}'); // npm does this; must not block
  const stages: string[] = [];
  await updater.apply((s) => stages.push(s));
  assert.ok(fs.existsSync(path.join(user, 'new-feature.txt')));
  assert.equal(fs.readFileSync(path.join(user, 'built.txt'), 'utf8'), 'yes');
  assert.deepEqual(stages, ['Downloading update', 'Rebuilding']);
  const after = await updater.check();
  assert.ok(after.supported && after.kind === 'git' && after.behind === 0);
});

test('updater: refuses to clobber real local changes', async () => {
  const { dev, user } = makeRepos();
  fs.writeFileSync(path.join(dev, 'x.txt'), '1');
  git(dev, 'add', '-A'); git(dev, 'commit', '-q', '-m', 'x'); git(dev, 'push', '-q');
  fs.writeFileSync(path.join(user, '.gitignore'), 'edited by user\n');
  await assert.rejects(new Updater(user).apply(() => {}), /local changes/);
});

test('updater: explains when it isn\'t a git clone', async () => {
  const info = await new Updater(fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-nogit-'))).check();
  assert.equal(info.supported, false);
});

// ---------- app menu shortcut ----------
import { DesktopEntry } from '../src/main/desktop-entry';

test('app menu: .desktop file launches this copy, quotes paths, and installs/removes cleanly', { skip: process.platform !== 'linux' }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-xdg-'));
  const old = process.env.XDG_DATA_HOME;
  process.env.XDG_DATA_HOME = home;
  try {
    const entry = DesktopEntry.forClone('/home/me/My Games/flagship', '/home/me/My Games/flagship/node_modules/electron/dist/electron');
    const text = entry.linuxEntry();
    assert.match(text, /^Exec="\/home\/me\/My Games\/flagship\/node_modules\/electron\/dist\/electron" "\/home\/me\/My Games\/flagship"$/m);
    assert.match(text, /^StartupWMClass=flagship$/m);
    assert.match(text, /^Icon=\/home\/me\/My Games\/flagship\/assets\/icon\.png$/m);

    let status = entry.status();
    assert.ok(status.supported && !status.installed);
    status = entry.install();
    assert.ok(status.supported && status.installed && !status.stale);
    assert.equal(fs.readFileSync(path.join(home, 'applications', 'flagship.desktop'), 'utf8'), text);

    // Moving the folder makes the old shortcut stale.
    const moved = DesktopEntry.forClone('/elsewhere/flagship', '/elsewhere/flagship/node_modules/electron/dist/electron');
    const movedStatus = moved.status();
    assert.ok(movedStatus.supported && movedStatus.stale);

    status = entry.remove();
    assert.ok(status.supported && !status.installed);
  } finally {
    if (old === undefined) delete process.env.XDG_DATA_HOME; else process.env.XDG_DATA_HOME = old;
  }
});

test('app menu: special characters in paths are escaped', () => {
  const entry = DesktopEntry.forClone('/tmp/we"ird$path', '/usr/bin/electron');
  assert.match(entry.linuxEntry(), /Exec="\/usr\/bin\/electron" "\/tmp\/we\\"ird\\\$path"/);
});

// ---------- installed builds: release version logic ----------
import { checkReleases, compareVersions, pickLatestRelease, releasesFromAtom } from '../src/main/updater';

test('version comparison handles betas', () => {
  assert.ok(compareVersions('0.4.0', '0.3.4') > 0);
  assert.ok(compareVersions('0.4.0', '0.4.0-beta.2') > 0);   // release beats its beta
  assert.ok(compareVersions('0.4.0-beta.10', '0.4.0-beta.2') > 0); // numeric, not alphabetical
  assert.ok(compareVersions('v1.0.0', '0.9.9') > 0);
  assert.equal(compareVersions('0.4.0', 'v0.4.0'), 0);
});

test('stable users only see stable releases; beta users see betas', () => {
  const r = (tag: string, prerelease = false, draft = false) => ({ tag_name: tag, html_url: tag, prerelease, draft });
  const releases = [r('v0.4.0-beta.1', true), r('v0.3.4'), r('v0.5.0', false, true), r('nonsense')];
  assert.equal(pickLatestRelease(releases, '0.3.4')?.tag_name, 'v0.3.4');
  assert.equal(pickLatestRelease(releases, '0.4.0-beta.0')?.tag_name, 'v0.4.0-beta.1');
  assert.equal(pickLatestRelease([], '0.3.4'), null);
});

test('app menu: AppImage entry runs the AppImage itself; installers hide the button', () => {
  const appimage = new DesktopEntry({ exec: '/home/me/Apps/Flagship.AppImage', args: [], iconPng: '/home/me/.config/Flagship/flagship-icon.png', iconIco: '' });
  assert.match(appimage.linuxEntry(), /^Exec="\/home\/me\/Apps\/Flagship\.AppImage"$/m);
  const installed = new DesktopEntry(null).status();
  assert.equal(installed.supported, false);
});

test('update check falls back to the releases feed when the API is rate-limited', async () => {
  const atom = `<feed><entry><link rel="alternate" type="text/html" href="https://github.com/Techrul/flagship/releases/tag/v0.5.0-beta.1"/></entry>
    <entry><link rel="alternate" type="text/html" href="https://github.com/Techrul/flagship/releases/tag/v0.4.0"/></entry></feed>`;
  assert.deepEqual(releasesFromAtom(atom, 'Techrul/flagship').map((r) => [r.tag_name, r.prerelease]), [['v0.5.0-beta.1', true], ['v0.4.0', false]]);
  const calls: string[] = [];
  const fakeFetch = async (url: string) => {
    calls.push(url);
    if (url.includes('api.github.com')) return new Response('{"message":"API rate limit exceeded"}', { status: 403 });
    return new Response(atom, { status: 200 });
  };
  const stable = await checkReleases('0.3.4', 'Techrul/flagship', fakeFetch);
  assert.equal(stable.latest, '0.4.0');
  assert.equal(stable.newer, true);
  assert.equal(calls.length, 2);
  const beta = await checkReleases('0.5.0-beta.0', 'Techrul/flagship', fakeFetch);
  assert.equal(beta.latest, '0.5.0-beta.1');
  const upToDate = await checkReleases('0.4.0', 'Techrul/flagship', fakeFetch);
  assert.equal(upToDate.newer, false);
});

// ---------- package manager files ----------
// @ts-ignore: plain JS module
import { parseSums, renderAll, renderPkgbuild, renderScoopBeta } from '../scripts/render-packages.mjs';

function fakeSums(version: string) {
  const files = ['win-x64.zip', 'win-arm64.zip', 'win-x64.exe', 'win-arm64.exe', 'mac-universal.zip', 'linux-x64.tar.gz', 'linux-arm64.tar.gz'];
  return files.map((f, i) => `${String(i + 1).repeat(64)}  Flagship-${version}-${f}`).join('\n');
}
const repoFiles = { icon: Buffer.from('icon'), license: Buffer.from('license') };

test('package files: every manager gets the right URLs and checksums', () => {
  const sums = parseSums(fakeSums('0.4.0'));
  const out = renderAll('0.4.0', sums, repoFiles);
  assert.deepEqual(Object.keys(out).sort(), [
    'Casks/flagship.rb', 'bucket/flagship.json', 'packaging/aur/PKGBUILD',
    'packaging/winget/0.4.0/Techrul.Flagship.installer.yaml',
    'packaging/winget/0.4.0/Techrul.Flagship.locale.en-US.yaml',
    'packaging/winget/0.4.0/Techrul.Flagship.yaml',
  ]);
  const scoop = JSON.parse(out['bucket/flagship.json']);
  assert.equal(scoop.architecture['64bit'].hash, '1'.repeat(64));
  assert.match(scoop.architecture['64bit'].url, /\/v0\.4\.0\/Flagship-0\.4\.0-win-x64\.zip$/);
  assert.match(out['Casks/flagship.rb'], new RegExp(`sha256 "${'5'.repeat(64)}"`));
  assert.match(out['packaging/winget/0.4.0/Techrul.Flagship.installer.yaml'], new RegExp(`InstallerSha256: ${'3'.repeat(64)}`));
  // Free text containing ": " must be quoted or the YAML breaks.
  assert.match(out['packaging/winget/0.4.0/Techrul.Flagship.locale.en-US.yaml'], /^Description: ".*projects: paste.*"$/m);
  assert.match(out['packaging/aur/PKGBUILD'], new RegExp(`sha256sums_aarch64=\\('${'7'.repeat(64)}'\\)`));
});

test('package files: betas skip the AUR, missing files fail loudly', () => {
  const beta = renderAll('0.5.0-beta.1', parseSums(fakeSums('0.5.0-beta.1')), repoFiles);
  assert.equal(beta['packaging/aur/PKGBUILD'], undefined);
  assert.throws(() => renderPkgbuild('0.5.0-beta.1', {}, 'a', 'b'), /cannot contain/);
  assert.throws(() => renderAll('0.4.0', {}, repoFiles), /no entry for Flagship-0\.4\.0-win-x64\.zip/);
});

// ---------- how this copy was installed (decides how it updates) ----------
import { detectInstall } from '../src/main/auto-update';

test('install detection picks the right update method', () => {
  const base = { isPackaged: true, resourcesPath: '/opt/Flagship/resources', exists: () => false, read: () => '' };
  const linux = { ...base, platform: 'linux' as const, execPath: '/opt/Flagship/flagship' };
  assert.equal(detectInstall({ ...linux, isPackaged: false }).kind, 'git');
  assert.equal(detectInstall({ ...linux, appImage: '/home/me/Flagship.AppImage' }).kind, 'appimage');
  for (const type of ['pacman', 'deb', 'rpm']) {
    const info = detectInstall({ ...linux, exists: () => true, read: () => `${type}\n` });
    assert.deepEqual([info.kind, info.packageType], ['system', type]);
  }
  const aur = detectInstall({ ...linux, execPath: '/opt/flagship/flagship' });
  assert.equal(aur.kind, 'manual');
  assert.match(aur.hint!, /AUR/);
  assert.match(detectInstall(linux).hint!, /tar\.gz/);

  const win = { ...base, platform: 'win32' as const, execPath: 'C:\\Users\\me\\AppData\\Local\\Programs\\Flagship\\Flagship.exe' };
  assert.equal(detectInstall({ ...win, exists: (p) => p.endsWith('Uninstall Flagship.exe') }).kind, 'nsis');
  assert.match(detectInstall(win).hint!, /Portable/);
  assert.match(detectInstall({ ...win, execPath: 'C:\\Users\\me\\scoop\\apps\\flagship\\current\\Flagship.exe', exists: () => true }).scoop!, /^flagship$/);
  assert.equal(detectInstall({ ...win, execPath: 'D:\\Scoop\\apps\\flagship-beta\\0.8.0-beta.1\\Flagship.exe' }).scoop, 'flagship-beta');

  const mac = detectInstall({ ...base, platform: 'darwin', execPath: '/Applications/Flagship.app/Contents/MacOS/Flagship' });
  assert.equal(mac.kind, 'manual');
});

// ---------- uninstall button ----------
import { uninstallPlan } from '../src/main/uninstall';

test('uninstall plan matches how Flagship was installed', () => {
  const pac = uninstallPlan({ kind: 'system', packageType: 'pacman' }, 'linux', '/opt/Flagship');
  assert.deepEqual(pac.command, ['pkexec', 'pacman', '-R', '--noconfirm', 'flagship']);
  assert.equal(pac.manual, 'sudo pacman -R --noconfirm flagship');
  assert.deepEqual(uninstallPlan({ kind: 'system', packageType: 'deb' }, 'linux', '').command, ['pkexec', 'dpkg', '-r', 'flagship']);
  assert.deepEqual(uninstallPlan({ kind: 'system', packageType: 'rpm' }, 'linux', '').command, ['pkexec', 'rpm', '-e', 'flagship']);
  assert.deepEqual(uninstallPlan({ kind: 'manual', packageType: 'aur' }, 'linux', '').command?.slice(-1), ['flagship-bin']);
  assert.equal(uninstallPlan({ kind: 'appimage' }, 'linux', '/home/me/Flagship.AppImage').deleteFile, '/home/me/Flagship.AppImage');
  assert.equal(uninstallPlan({ kind: 'nsis' }, 'win32', 'C:\\F\\Uninstall Flagship.exe').uninstaller, 'C:\\F\\Uninstall Flagship.exe');
  assert.equal(uninstallPlan({ kind: 'manual', packageType: 'scoop' }, 'win32', '').manual, 'scoop uninstall flagship');
  assert.equal(uninstallPlan({ kind: 'manual' }, 'darwin', '').manual, 'brew uninstall --cask flagship');
  for (const p of [uninstallPlan({ kind: 'git' }, 'linux', '/src/flagship'), uninstallPlan({ kind: 'manual', packageType: 'zip' }, 'win32', 'C:\\F')]) {
    assert.equal(p.mode, 'manual');
  }
});

// ---------- update channel ----------
import { effectiveChannel } from '../src/shared/settings';

test('update channel: saved, validated, and defaults to the installed version', () => {
  assert.equal(effectiveChannel(null, '0.5.0'), 'stable');
  assert.equal(effectiveChannel(null, '0.5.1-beta.4'), 'beta');
  assert.equal(effectiveChannel('stable', '0.5.1-beta.4'), 'stable');
  assert.equal(effectiveChannel('beta', '0.5.0'), 'beta');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-chan-'));
  const store = new SettingsStore(dir);
  assert.equal(store.get().updateChannel, null);
  store.update({ updateChannel: 'beta' });
  store.update({ updateChannel: 'nightly' }); // ignored
  assert.equal(new SettingsStore(dir).get().updateChannel, 'beta');
  store.update({ updateChannel: null });
  assert.equal(new SettingsStore(dir).get().updateChannel, null);
});

test('update channel: beta sees pre-releases, stable never does', () => {
  const rel = (tag: string, prerelease: boolean) => ({ tag_name: tag, html_url: '', draft: false, prerelease });
  const releases = [rel('v0.5.0', false), rel('v0.5.1-beta.7', true)];
  assert.equal(pickLatestRelease(releases, '0.5.0', true)?.tag_name, 'v0.5.1-beta.7');
  assert.equal(pickLatestRelease(releases, '0.5.0', false)?.tag_name, 'v0.5.0');
  assert.equal(pickLatestRelease(releases, '0.5.1-beta.3', false)?.tag_name, 'v0.5.0'); // switched back to stable
  assert.equal(pickLatestRelease(releases, '0.5.0')?.tag_name, 'v0.5.0'); // old behaviour without a choice
});

test('updater: a clone switches between main and beta', async () => {
  const { dev, user } = makeRepos(); // user starts on beta
  git(dev, 'checkout', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dev, 'stable-only.txt'), 'main');
  git(dev, 'add', '-A'); git(dev, 'commit', '-q', '-m', 'main'); git(dev, 'push', '-q', '-u', 'origin', 'main');

  const updater = new Updater(user);
  const stages: string[] = [];
  await updater.switchBranch('main', (s) => stages.push(s));
  assert.equal(git(user, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  assert.equal(git(user, 'rev-parse', '--abbrev-ref', '@{u}'), 'origin/main'); // future updates follow main
  assert.ok(fs.existsSync(path.join(user, 'stable-only.txt')));
  assert.equal(fs.readFileSync(path.join(user, 'built.txt'), 'utf8'), 'yes');
  assert.deepEqual(stages, ['Downloading the main branch', 'Rebuilding']);

  // ...and back to beta (local branch already exists), picking up new beta commits
  git(dev, 'checkout', '-q', 'beta');
  fs.writeFileSync(path.join(dev, 'beta-feature.txt'), 'b');
  git(dev, 'add', '-A'); git(dev, 'commit', '-q', '-m', 'beta stuff'); git(dev, 'push', '-q');
  await updater.switchBranch('beta', () => {});
  assert.equal(git(user, 'rev-parse', '--abbrev-ref', 'HEAD'), 'beta');
  assert.ok(fs.existsSync(path.join(user, 'beta-feature.txt')));
  assert.ok(!fs.existsSync(path.join(user, 'stable-only.txt')));
  const info = await updater.check();
  assert.ok(info.supported && info.kind === 'git' && info.behind === 0 && info.branch === 'beta');

  await assert.rejects(updater.switchBranch('../evil', () => {}), /branch name/);
});

// ---------- back to stable ----------
import { backupData, canGoBackTo } from '../src/main/downgrade';

test('back to stable: never to a version that can\'t update itself', () => {
  assert.equal(canGoBackTo('0.4.0'), false);
  assert.equal(canGoBackTo('0.5.0'), true);
  assert.equal(canGoBackTo('1.2.0'), true);
});

test('back to stable: backs up settings, library and themes, not games or caches', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-data-'));
  const put = (rel: string, body = 'x') => {
    fs.mkdirSync(path.dirname(path.join(data, rel)), { recursive: true });
    fs.writeFileSync(path.join(data, rel), body);
  };
  put('settings.json', '{"theme":"x"}');
  put('library/library.json', '[]');
  put('library/abc123/config.json', '{}');
  put('library/abc123/game.sb3');
  put('library/abc123/thumb.png');
  put('themes/neon.css');
  put('Cache/data_0');
  put('Local Storage/leveldb/000003.log');
  put('backups/old/settings.json');

  const dest = backupData(data, 'before-v0.5.1-beta.2-to-v0.5.0', new Date('2026-11-29T10:20:30Z'));
  assert.equal(path.basename(dest), '2026-11-29-10-20-30-before-v0.5.1-beta.2-to-v0.5.0');
  const files: string[] = [];
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.relative(dest, path.join(d, e.name)).split(path.sep).join('/')));
  walk(dest);
  assert.deepEqual(files.sort(), ['library/abc123/config.json', 'library/library.json', 'settings.json', 'themes/neon.css']);
  assert.equal(fs.readFileSync(path.join(dest, 'settings.json'), 'utf8'), '{"theme":"x"}');
});

test('auto-download setting: off by default, saved when changed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-autodl-'));
  const store = new SettingsStore(dir);
  assert.equal(store.get().autoDownloadUpdates, false);
  store.update({ autoDownloadUpdates: 'yes' }); // ignored
  assert.equal(store.get().autoDownloadUpdates, false);
  store.update({ autoDownloadUpdates: true });
  assert.equal(new SettingsStore(dir).get().autoDownloadUpdates, true);
});

// ---------- favorites, sorting, custom settings when adding, interface size ----------
import { sortGames } from '../src/shared/library-sort';
import { clampScale } from '../src/shared/settings';

test('library: favorites persist and survive a re-download', () => {
  const lib = tempLibrary();
  lib.add(meta, project, null);
  assert.equal(lib.get('104')!.favorite, false);
  lib.setFavorite('104', true);
  lib.add({ ...meta, title: 'Test v2' }, project, null); // re-download
  const reloaded = new Library(lib.root).get('104')!;
  assert.equal(reloaded.favorite, true);
  assert.equal(reloaded.title, 'Test v2');
});

test('library: custom settings picked while adding are kept, but only for new games', () => {
  const lib = tempLibrary();
  lib.add(meta, project, null, 'vanilla', { framerate: 60, turbo: true, bogus: 1 });
  assert.deepEqual(new Library(lib.root).get('104')!.settings, { framerate: 60, turbo: true });
  assert.equal(lib.get('104')!.profile, 'vanilla');
  lib.add(meta, project, null, 'enhanced', { framerate: 30 }); // re-download keeps what the game had
  assert.deepEqual(lib.get('104')!.settings, { framerate: 60, turbo: true });
  assert.equal(lib.get('104')!.profile, 'vanilla');
});

test('sorting: every order, with and without favorites first', () => {
  const g = (title: string, addedAt: string, lastPlayedAt: string | null, playtimeSeconds: number, favorite = false) =>
    ({ id: title, title, addedAt, lastPlayedAt, playtimeSeconds, favorite });
  const games = [
    g('banana', '2026-01-01', '2026-03-01', 50),
    g('Apple', '2026-01-03', null, 0, true),
    g('cherry 10', '2026-01-02', '2026-02-01', 500),
    g('Cherry 2', '2026-01-04', null, 0),
  ];
  const names = (sort: Parameters<typeof sortGames>[1], fav = false) => sortGames(games, sort, fav).map((x) => x.title);
  assert.deepEqual(names('added'), ['Cherry 2', 'Apple', 'cherry 10', 'banana']);
  assert.deepEqual(names('played'), ['banana', 'cherry 10', 'Cherry 2', 'Apple']); // never-played last, newest first
  assert.deepEqual(names('title'), ['Apple', 'banana', 'Cherry 2', 'cherry 10']);   // case-insensitive, 2 before 10
  assert.deepEqual(names('title-desc'), ['cherry 10', 'Cherry 2', 'banana', 'Apple']);
  assert.deepEqual(names('playtime'), ['cherry 10', 'banana', 'Apple', 'Cherry 2']);
  assert.deepEqual(names('playtime', true), ['Apple', 'cherry 10', 'banana', 'Cherry 2']);
  assert.equal(games[0].title, 'banana'); // doesn't reorder the original
});

test('settings: sort, favorites-first and interface size are saved and validated', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-view-'));
  const store = new SettingsStore(dir);
  assert.deepEqual([store.get().librarySort, store.get().favoritesFirst, store.get().uiScale], ['added', true, 1]);
  store.update({ librarySort: 'title', favoritesFirst: false, uiScale: 1.25 });
  store.update({ librarySort: 'random', uiScale: 'big' }); // ignored
  const again = new SettingsStore(dir).get();
  assert.deepEqual([again.librarySort, again.favoritesFirst, again.uiScale], ['title', false, 1.25]);
  store.update({ uiScale: 9 });
  assert.equal(store.get().uiScale, 2);
  assert.equal(clampScale(0.1), 0.5);
  assert.equal(clampScale(NaN), 1);
});

// ---------- app icon follows the theme ----------
import { parseColor, recolorFlag } from '../src/main/theme-icon';

test('themed icon: only the flag changes colour, edges blend', () => {
  const order = { r: 0, g: 1, b: 2 }; // RGBA for the test
  const px = (r: number, g: number, b: number) => [r, g, b, 255];
  const input = new Uint8Array([
    ...px(0x2e, 0xe6, 0xc8), // flag
    ...px(6, 16, 20),        // dark background
    ...px(12, 34, 38),       // lighter background (gradient)
    ...px(240, 240, 240),    // white pole
    ...px(26, 123, 110),     // half flag, half background (anti-aliased edge)
  ]);
  const out = recolorFlag(input, [167, 139, 250], order);
  assert.deepEqual([...out.slice(0, 4)], px(167, 139, 250));
  assert.deepEqual([...out.slice(4, 16)], [...input.slice(4, 16)]); // background + pole untouched
  const edge = [...out.slice(16, 19)];
  assert.ok(edge[0] > 26 && edge[1] < 123, `edge moved toward purple: ${edge}`);
  assert.deepEqual([...input.slice(0, 3)], [0x2e, 0xe6, 0xc8]); // input not modified
});

test('themed icon: understands the colours the theme reports', () => {
  assert.deepEqual(parseColor('#a78bfa'), [167, 139, 250]);
  assert.deepEqual(parseColor('rgb(255, 121, 198)'), [255, 121, 198]);
  assert.deepEqual(parseColor('rgba(250, 189, 47, 1)'), [250, 189, 47]);
  assert.equal(parseColor('purple'), null);
  assert.equal(parseColor(42), null);
});

test('app menu: icon follows the theme and goes back to normal', { skip: process.platform !== 'linux' }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-xdg-'));
  const old = process.env.XDG_DATA_HOME;
  process.env.XDG_DATA_HOME = home;
  try {
    const entry = DesktopEntry.forClone('/src/flagship', '/usr/bin/electron');
    const file = path.join(home, 'applications', 'flagship.desktop');
    entry.useIcon('/data/icons/flagship-a78bfa.png'); // not installed yet: nothing written...
    assert.ok(!fs.existsSync(file));
    entry.install();                                 // ...but installing uses the themed icon
    assert.match(fs.readFileSync(file, 'utf8'), /^Icon=\/data\/icons\/flagship-a78bfa\.png$/m);
    entry.useIcon('/data/icons/flagship-ff79c6.png'); // theme changed: rewritten
    assert.match(fs.readFileSync(file, 'utf8'), /^Icon=\/data\/icons\/flagship-ff79c6\.png$/m);
    entry.useIcon(null);                              // toggle off: original icon
    assert.match(fs.readFileSync(file, 'utf8'), /^Icon=\/src\/flagship\/assets\/icon\.png$/m);
    assert.ok(entry.status().supported && !(entry.status() as { stale: boolean }).stale);
  } finally {
    if (old === undefined) delete process.env.XDG_DATA_HOME; else process.env.XDG_DATA_HOME = old;
  }
});

test('settings: card size is separate from interface size', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-cards-'));
  const store = new SettingsStore(dir);
  assert.equal(store.get().libraryScale, 1);
  store.update({ libraryScale: 1.6, uiScale: 0.9 });
  const again = new SettingsStore(dir).get();
  assert.deepEqual([again.libraryScale, again.uiScale], [1.6, 0.9]);
});

// ---------- custom order (drag to reorder) ----------
import { moveInOrder } from '../src/shared/library-sort';

test('custom order: moving a game before/after another', () => {
  const order = ['1', '2', '3', '4'];
  assert.deepEqual(moveInOrder(order, '4', '1', false), ['4', '1', '2', '3']); // to the front
  assert.deepEqual(moveInOrder(order, '1', '4', true), ['2', '3', '4', '1']);  // to the end
  assert.deepEqual(moveInOrder(order, '1', '3', false), ['2', '1', '3', '4']);
  assert.deepEqual(moveInOrder(order, '3', '1', true), ['1', '3', '2', '4']);
  assert.deepEqual(moveInOrder(order, '2', '2', true), order);                 // onto itself
  assert.deepEqual(moveInOrder(order, '2', '99', true), order);                // unknown target
});

test('custom order: games you haven\'t placed yet come first, newest first', () => {
  const g = (id: string, addedAt: string) => ({ id, title: id, addedAt, lastPlayedAt: null, playtimeSeconds: 0 });
  const games = [g('10', '2026-01-01'), g('20', '2026-01-02'), g('30', '2026-01-03'), g('40', '2026-01-04'), g('50', '2026-01-05')];
  const ids = sortGames(games, 'custom', false, ['30', '10', '20']).map((x) => x.id);
  assert.deepEqual(ids, ['50', '40', '30', '10', '20']);
});

test('settings: custom order keeps only real game ids, once each', () => {
  const store = new SettingsStore(fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-order-')));
  store.update({ customOrder: ['30', '10', '30', 'evil/../x', 5, '20'] });
  assert.deepEqual(store.get().customOrder, ['30', '10', '20']);
  store.update({ customOrder: 'nope' }); // ignored
  assert.deepEqual(store.get().customOrder, ['30', '10', '20']);
});

// ---------- Store curator tools ----------
import { parseStoreTags, storeEntryLine, storePreset } from '../src/shared/store-entry';
import { DEFAULT_APP_SETTINGS as APP_DEFAULTS } from '../src/shared/settings';

test('store entry: preset is a built-in profile plus only what differs', () => {
  const app = { ...APP_DEFAULTS };
  assert.deepEqual(storePreset({ profile: 'enhanced', settings: {} }, app), { profile: 'enhanced' });
  assert.deepEqual(storePreset({ profile: 'vanilla', settings: { framerate: 60 } }, app), { profile: 'vanilla', settings: { framerate: 60 } });
  // An override that matches the profile anyway isn't a change.
  const enhancedFps = storePreset({ profile: 'enhanced', settings: {} }, app);
  assert.equal(enhancedFps.settings, undefined);
  // A custom profile only exists on this computer: described as Enhanced + differences.
  const custom = { ...app, profiles: [...app.profiles, { id: 'mine', name: 'Mine', builtIn: false, description: '', settings: { ...app.profiles[1].settings, turbo: true } }] };
  const p = storePreset({ profile: 'mine', settings: {} }, custom as typeof app);
  assert.equal(p.profile, 'enhanced');
  assert.equal(p.settings?.turbo, true);
});

test('store entry: the pasteable line, and the same checks as the Store', () => {
  const game = { id: '10128407', profile: 'vanilla', settings: { framerate: 60 } };
  const line = storeEntryLine(game, APP_DEFAULTS, { recommended: false, touch: true, tags: 'Platformer, controller', note: ' Works\ngreat ', includeSettings: true });
  assert.deepEqual(JSON.parse(line), {
    id: '10128407', verified: true, recommended: false, touch: true, tags: ['platformer', 'controller'], note: 'Works great',
    preset: { profile: 'vanilla', settings: { framerate: 60 } },
  });
  assert.equal(JSON.parse(storeEntryLine(game, APP_DEFAULTS, { recommended: true, touch: false, tags: '', note: '', includeSettings: false })).preset, undefined);
  assert.throws(() => storeEntryLine(game, APP_DEFAULTS, { recommended: false, touch: false, tags: '<b>', note: '', includeSettings: true }), /isn't a valid tag/);
  assert.throws(() => storeEntryLine(game, APP_DEFAULTS, { recommended: false, touch: false, tags: '', note: 'x'.repeat(201), includeSettings: true }), /too long/);
  assert.deepEqual(parseStoreTags('a, A ,b c'), [['a', 'b-c'], null]);
});

// ---------- the Store page's data ----------
import { StoreClient, parseStore, STORE_API_URL, STORE_JSON_URL } from '../src/main/store';
import { STORE_TAG } from '../src/shared/store';

test('store: only clean data gets through', () => {
  const data = parseStore({
    verified: ['536697778', '999', 'evil', '536697778'],
    recommended: ['536697778'],
    games: {
      536697778: {
        title: "Kiki's Micro Dungeon\u0000", author: 'Henry_da_Cat', note: 'Cozy<b>!</b>', tags: ['cozy', 'Bad Tag', '2d'],
        stats: { loves: 3795.7, favorites: -3, views: 'lots' }, verified: true, recommended: true,
        preset: { profile: 'enhanced', settings: { framerate: 60, notASetting: 1, turbo: 'yes' } },
        thumbnail: 'https://evil.example/x.png',
      },
      'not-an-id': { title: 'nope' },
    },
  });
  assert.deepEqual(data.verified, ['536697778']); // unknown, bad and repeated IDs dropped
  const g = data.games['536697778'];
  assert.equal(g.title, "Kiki's Micro Dungeon");
  assert.equal(g.note, 'Cozy<b>!</b>'); // kept as text; the page shows it as text, never HTML
  assert.deepEqual(g.tags, ['cozy', '2d']);
  assert.deepEqual([g.loves, g.favorites, g.views], [3795, 0, 0]);
  assert.deepEqual(g.preset, { profile: 'enhanced', settings: { framerate: 60 } });
  assert.equal(Object.keys(data.games).length, 1);
  assert.deepEqual(parseStore('garbage'), { verified: [], recommended: [], staffPicks: [], games: {} });
});

test('store: caches, works offline, and thumbnails only come from Scratch', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-store-'));
  const asked: string[] = [];
  let online = true;
  const fetchImpl = async (url: string) => {
    asked.push(url);
    if (!online) throw new Error('offline');
    if (url === STORE_JSON_URL || url === STORE_API_URL) return { ok: true, status: 200, json: async () => ({ verified: ['5'], recommended: [], games: { 5: { title: 'Five', verified: true } } }), arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer };
  };
  const client = new StoreClient(dir, fetchImpl);
  const first = await client.get();
  assert.equal(first.data.games['5'].title, 'Five');
  assert.equal(first.offline, false);
  await client.get(); // fresh enough: no second download
  assert.equal(asked.filter((u) => u === STORE_API_URL || u === STORE_JSON_URL).length, 1);

  online = false;
  const offline = await new StoreClient(dir, fetchImpl).get(true); // new start, no internet: the saved copy
  assert.equal(offline.offline, true);
  assert.equal(offline.data.games['5'].title, 'Five');
  assert.match(offline.error!, /Couldn't reach the Store/);

  online = true;
  const file = await client.thumbnail('5');
  assert.ok(file && fs.existsSync(file));
  assert.equal(asked.at(-1), 'https://cdn2.scratch.mit.edu/get_image/project/5_480x360.png');
  assert.equal(await client.thumbnail('../../etc/passwd'), null);
  const before = asked.length;
  await client.thumbnail('5'); // cached: no download
  assert.equal(asked.length, before);
});

// ---------- Store front page: rotation and browsing ----------
import { browse, dayNumber, newInStore, recommendedThisWeek, seededShuffle, spotlight, tagCounts, tagShelvesThisWeek, weekNumber } from '../src/shared/store-browse';
import type { StoreData, StoreGame } from '../src/shared/store';

function sampleStore(n: number, recommended: number): StoreData {
  const games: Record<string, StoreGame> = {};
  const ids: string[] = [];
  for (let i = 1; i <= n; i++) {
    const id = String(1000 + i);
    ids.push(id);
    games[id] = {
      id, title: `Game ${i}`, author: i % 2 ? 'alice' : 'Bob', note: i === 3 ? 'Very cozy dungeon' : '',
      tags: [i % 3 === 0 ? 'cozy' : 'platformer', ...(i % 4 === 0 ? ['controller'] : [])],
      loves: i * 10, favorites: i, views: (n - i) * 100, verified: i !== n, recommended: i <= recommended, touch: i % 5 === 0,
      unavailable: false, preset: null,
    };
  }
  return { verified: ids.filter((id) => games[id].verified), recommended: ids.filter((id) => games[id].recommended), staffPicks: [], games };
}

test('store rotation: stable within a day/week, changes over time, everyone gets every pick', () => {
  const data = sampleStore(20, 12);
  const monday = Date.UTC(2026, 11, 7, 9); // Mon 7 Dec 2026
  assert.equal(weekNumber(monday), weekNumber(Date.UTC(2026, 11, 13, 23))); // same week through Sunday
  assert.notEqual(weekNumber(monday), weekNumber(Date.UTC(2026, 11, 14, 0)));
  assert.equal(spotlight(data, monday)!.id, spotlight(data, monday + 3600_000)!.id); // same all day
  // 12 recommended games → 12 different spotlights over 12 days
  const startDay = Math.ceil(dayNumber(Date.UTC(2026, 0, 1)) / 12) * 12; // start of a 12-day round
  const seen = new Set(Array.from({ length: 12 }, (_, i) => spotlight(data, (startDay + i) * 86400000 + 1)!.id));
  assert.equal(seen.size, 12, 'every recommended game gets one day per round, no repeats');
  const thisWeek = recommendedThisWeek(data, monday).map((g) => g.id);
  assert.equal(thisWeek.length, 8);
  assert.deepEqual(recommendedThisWeek(data, monday + 2 * 86400000).map((g) => g.id), thisWeek);
  assert.notDeepEqual(recommendedThisWeek(data, monday + 7 * 86400000).map((g) => g.id), thisWeek);
  assert.ok(!recommendedThisWeek(data, monday, 8, thisWeek[0]).some((g) => g.id === thisWeek[0])); // spotlight not repeated
  assert.deepEqual(seededShuffle([1, 2, 3, 4], 5), seededShuffle([1, 2, 3, 4], 5));
});

test('store front page: tags, tag shelves, new in store, tiny stores', () => {
  const data = sampleStore(20, 12);
  const counts = tagCounts(data);
  assert.deepEqual(counts.map((c) => c.tag), ['platformer', 'cozy', 'controller']);
  const shelves = tagShelvesThisWeek(data, Date.UTC(2026, 11, 7), 2, 3);
  assert.equal(shelves.length, 2);
  for (const shelf of shelves) assert.ok(shelf.games.every((g) => g.tags.includes(shelf.tag)));
  assert.deepEqual(newInStore(data, 3).map((g) => g.id), ['1001', '1002', '1003']);
  const one = sampleStore(1, 1);
  assert.equal(spotlight(one, Date.now())!.id, '1001');
  assert.deepEqual(tagShelvesThisWeek(one, Date.now()), []); // not enough games for a tag shelf
  assert.equal(spotlight({ verified: [], recommended: [], staffPicks: [], games: {} }, Date.now()), null);
});

test('store browse: search every word, tag filter, sorts', () => {
  const data = sampleStore(20, 12);
  assert.deepEqual(browse(data, { query: 'COZY dungeon', tag: null, sort: 'loves' }).map((g) => g.id), ['1003']);
  assert.ok(browse(data, { query: 'bob', tag: 'cozy', sort: 'loves' }).every((g) => g.author === 'Bob' && g.tags.includes('cozy')));
  assert.equal(browse(data, { query: '', tag: null, sort: 'loves' }).length, 20); // every Store game
  assert.equal(browse(data, { query: '', tag: null, sort: 'loves' })[0].id, '1020');
  assert.equal(browse(data, { query: '', tag: null, sort: 'views' })[0].id, '1001');
  assert.equal(browse(data, { query: '', tag: null, sort: 'title' })[1].title, 'Game 2'); // 2 before 10
  assert.deepEqual(browse(data, { query: 'nothing matches this', tag: null, sort: 'loves' }), []);
});

test('store: GitHub API first (fresh), cached address when the hourly limit is hit, API again after the reset', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-store-api-'));
  const asked: string[] = [];
  let apiState: 'ok' | 'limited' | 'down' = 'ok';
  const resetAt = Math.floor(Date.now() / 1000) + 3600;
  const store = (title: string) => ({ verified: ['5'], recommended: [], games: { 5: { title, verified: true } } });
  const fetchImpl = async (url: string, init?: { headers?: Record<string, string> }) => {
    asked.push(url);
    const empty = { arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => null } };
    if (url === STORE_API_URL) {
      assert.equal(init?.headers?.accept, 'application/vnd.github.raw+json');
      if (apiState === 'down') throw new Error('unreachable');
      if (apiState === 'limited') {
        return { ...empty, ok: false, status: 403, json: async () => ({ message: 'API rate limit exceeded' }),
          headers: { get: (h: string) => (h === 'x-ratelimit-reset' ? String(resetAt) : null) } };
      }
      return { ...empty, ok: true, status: 200, json: async () => store('From the API') };
    }
    if (url === STORE_JSON_URL) return { ...empty, ok: true, status: 200, json: async () => store('From the cached file') };
    return { ...empty, ok: false, status: 404, json: async () => ({}) };
  };
  const client = new StoreClient(dir, fetchImpl);

  assert.equal((await client.get(true)).data.games['5'].title, 'From the API');
  assert.equal(client.lastSource, 'api');

  apiState = 'limited';
  assert.equal((await client.get(true)).data.games['5'].title, 'From the cached file');
  assert.deepEqual(asked.slice(-2), [STORE_API_URL, STORE_JSON_URL]);

  // Until the reset, the API isn't even asked.
  apiState = 'ok';
  await client.get(true);
  assert.deepEqual(asked.slice(-1), [STORE_JSON_URL]);
  assert.equal(client.lastSource, 'raw');

  // API unreachable (not limited): falls back, and tries the API again next time.
  const other = new StoreClient(fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-store-api2-')), fetchImpl);
  apiState = 'down';
  assert.equal((await other.get(true)).data.games['5'].title, 'From the cached file');
  apiState = 'ok';
  assert.equal((await other.get(true)).data.games['5'].title, 'From the API');
});

test('store: the saved copy keeps every stat (reopening Flagship used to show 0 loves/views)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-store-cache-'));
  const raw = {
    verified: ['5'], recommended: ['5'],
    games: { 5: { title: 'Five', author: 'me', tags: ['cozy'], note: 'hi', stats: { loves: 11524, favorites: 10547, views: 236904 }, verified: true, recommended: true, preset: { profile: 'vanilla', settings: { framerate: 60 } } } },
  };
  let online = true;
  const fetchImpl = async () => {
    if (!online) throw new Error('offline');
    return { ok: true, status: 200, json: async () => raw, arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => null } };
  };
  const fresh = (await new StoreClient(dir, fetchImpl).get(true)).data;
  // Reopening Flagship (new client) within 10 minutes reads the saved copy...
  const reopened = (await new StoreClient(dir, fetchImpl).get()).data;
  // ...and so does being offline.
  online = false;
  const offline = (await new StoreClient(dir, fetchImpl).get(true)).data;
  for (const data of [reopened, offline]) assert.deepEqual(data, fresh);
  assert.deepEqual([fresh.games['5'].loves, fresh.games['5'].favorites, fresh.games['5'].views], [11524, 10547, 236904]);

  // A copy saved by the buggy version (checked data, no `raw`) is ignored, so the Store is downloaded again.
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-store-old-'));
  fs.writeFileSync(path.join(old, 'store.json'), JSON.stringify({ fetchedAt: Date.now(), data: fresh }));
  online = true;
  assert.equal((await new StoreClient(old, fetchImpl).get()).data.games['5'].loves, 11524);
});

test('store: staff picks are parsed safely; Try something new prefers games you don\'t have', async () => {
  const { pickSurprise } = await import('../src/shared/store-browse');
  const data = parseStore({
    verified: ['1', '2', '3'], recommended: [],
    staffPicks: [{ id: '2', message: 'Love this one\u0000', signed: 'Techrul' }, { id: '2' }, { id: '99' }, { id: 5 }, 'junk', { id: '1', signed: 'x'.repeat(80) }],
    games: { 1: { title: 'One' }, 2: { title: 'Two' }, 3: { title: 'Three', unavailable: true } },
  });
  assert.deepEqual(data.staffPicks, [{ id: '2', message: 'Love this one', signed: 'Techrul' }, { id: '1', message: '', signed: 'x'.repeat(40) }]);

  const owned = new Set(['1']);
  for (let i = 0; i < 20; i++) assert.equal(pickSurprise(data, owned)!.game.id, '2'); // only un-owned, playable game
  assert.equal(pickSurprise(data, owned)!.kind, 'only-one');
  const all = pickSurprise(data, new Set(['1', '2']), { current: '1', random: () => 0 })!;
  assert.deepEqual([all.game.id, all.kind], ['2', 'have-all']); // own everything: any game, but not the current one
  assert.equal(pickSurprise({ verified: [], recommended: [], staffPicks: [], games: {} }, owned), null);
});

test('Try something new goes through every game once before repeating', async () => {
  const { pickSurprise } = await import('../src/shared/store-browse');
  const ids = ['1', '2', '3', '4', '5', '6', '7'];
  const data = parseStore({ verified: ids, recommended: [], games: Object.fromEntries(ids.map((id) => [id, { title: `G${id}` }])) });
  const owned = new Set(['1', '2']); // 5 games left
  const seen = new Set<string>();
  let current: string | undefined;
  const firstRound: string[] = [];
  for (let i = 0; i < 5; i++) {
    const pick = pickSurprise(data, owned, { current, seen })!;
    assert.equal(pick.kind, 'new');
    firstRound.push(pick.game.id);
    current = pick.game.id;
  }
  assert.deepEqual([...firstRound].sort(), ['3', '4', '5', '6', '7']); // all five, no repeats
  const next = pickSurprise(data, owned, { current, seen })!; // new round, but not the one on screen
  assert.notEqual(next.game.id, current);
  assert.ok(!owned.has(next.game.id));
});

test('store browse: clicking a creator shows only their games (exact name, any case)', async () => {
  const { browse } = await import('../src/shared/store-browse');
  const data = parseStore({
    verified: ['1', '2', '3'], recommended: [],
    games: { 1: { title: 'A', author: 'griffpatch' }, 2: { title: 'B', author: 'Griffpatch' }, 3: { title: 'C', author: 'griffpatch_alt' } },
  });
  const ids = browse(data, { query: '', tag: null, sort: 'title', author: 'GRIFFPATCH' }).map((g) => g.id);
  assert.deepEqual(ids, ['1', '2']); // not griffpatch_alt
  assert.equal(browse(data, { query: '', tag: null, sort: 'title', author: null }).length, 3);
});

import { aboutText } from '../src/shared/store';

test('about text: keeps line breaks, drops control and direction-override characters, caps length', () => {
  assert.equal(aboutText('WASD to move\r\nSpace to jump\t!\u0000'), 'WASD to move\nSpace to jump !');
  assert.equal(aboutText('a\n\n\n\n\nb'), 'a\n\nb');
  assert.equal(aboutText('evil‮txt.exe'), 'eviltxt.exe');
  assert.equal(aboutText('  spaced  \n  '), 'spaced');
  assert.equal(aboutText(42), '');
  const long = aboutText('x'.repeat(5000));
  assert.equal(long.length, 2001);
  assert.ok(long.endsWith('…'));
});

test('store about: fetched from Scratch by ID only, cached for a day, saved copy when offline', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-about-'));
  const asked: string[] = [];
  let online = true;
  const fetchImpl = async (url: string) => {
    asked.push(url);
    if (!online) throw new Error('offline');
    if (url.endsWith('/projects/404')) return { ok: false, status: 404, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, json: async () => ({ instructions: 'Arrow keys\nto move', description: 'Music by someone', title: 'ignored' }), arrayBuffer: async () => new ArrayBuffer(0) };
  };
  const client = new StoreClient(dir, fetchImpl);
  const [a, b] = await Promise.all([client.about('12345'), client.about('12345')]); // one request for both
  assert.deepEqual(a, { instructions: 'Arrow keys\nto move', description: 'Music by someone', offline: false, error: null });
  assert.deepEqual(b, a);
  assert.deepEqual(asked, ['https://api.scratch.mit.edu/projects/12345']);
  await client.about('12345'); // still fresh: no new request
  assert.equal(asked.length, 1);

  assert.match((await client.about('404')).error!, /isn't shared on Scratch anymore/);
  assert.match((await client.about('../etc/passwd')).error!, /Not a Scratch project/);
  assert.equal(asked.length, 2); // the bad ID never reached the network

  // A day later, offline: the saved copy, marked as such. A game never opened before: a clear message.
  online = false;
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'about.json'), 'utf8'));
  saved['12345'].fetchedAt -= 25 * 60 * 60 * 1000;
  fs.writeFileSync(path.join(dir, 'about.json'), JSON.stringify(saved));
  const later = new StoreClient(dir, fetchImpl);
  const offline = await later.about('12345');
  assert.equal(offline.offline, true);
  assert.equal(offline.instructions, 'Arrow keys\nto move');
  assert.match((await later.about('777')).error!, /Couldn't reach Scratch/);
});

test('store search: a pasted link finds exactly that game; a number finds the ID or titles with it', async () => {
  const { browse } = await import('../src/shared/store-browse');
  const data = parseStore({
    verified: ['818748698', '2048', '5'], recommended: [],
    games: { 818748698: { title: 'Starship' }, 2048: { title: 'Puzzle' }, 5: { title: '2048 Deluxe' } },
  });
  const ids = (query: string) => browse(data, { query, tag: null, sort: 'title' }).map((g) => g.id);
  assert.deepEqual(ids('https://scratch.mit.edu/projects/818748698/'), ['818748698']);
  assert.deepEqual(ids('turbowarp.org/818748698?fps=60'), ['818748698']);
  assert.deepEqual(ids('818748698'), ['818748698']);
  assert.deepEqual(ids('2048').sort(), ['2048', '5']); // the game with that ID, and the one with it in its title
  assert.deepEqual(ids('https://scratch.mit.edu/projects/999/'), []); // not in the Store
});

test('downloads: the game file is packed compressing only what shrinks, and stays a valid project', async () => {
  const JSZip = (await import('@turbowarp/jszip')).default;
  const { packProject } = await import('../src/main/scratch');
  const raw = new JSZip();
  const json = JSON.stringify({ targets: [], monitors: [], meta: { semver: '3.0.0' }, padding: 'x'.repeat(20000) });
  const png = new Uint8Array(5000).map((_, i) => (i * 2654435761) % 251); // stands in for already-compressed data
  raw.file('project.json', json);
  raw.file('abc.svg', '<svg>' + '<rect/>'.repeat(2000) + '</svg>');
  raw.file('def.png', png);
  const packed = await packProject(await raw.generateAsync({ type: 'uint8array', compression: 'STORE' }));
  const back = await JSZip.loadAsync(packed);
  assert.equal(await back.file('project.json')!.async('string'), json);
  assert.deepEqual(await back.file('def.png')!.async('uint8array'), png);
  // project.json and the SVG got compressed (small), the PNG was stored as-is.
  assert.ok(packed.length < 5000 + 3000, `packed size ${packed.length}`);
  const info = (back.files['def.png'] as unknown as { _data: { compression: { magic: string } } })._data.compression.magic;
  assert.equal(info, '\x00\x00'); // STORE
});

// ---------- Download manager ----------
import { DownloadManager, DownloadSteps } from '../src/main/downloads';

/** Fake downloads that only move forward when the test says so. */
function fakeSteps() {
  const log: string[] = [];
  const pending = new Map<string, { progress: (f: number) => void; finish: () => void; fail: (m: string) => void }>();
  let paused = false;
  const steps: DownloadSteps = {
    lookUp: async (id) => ({ title: `Game ${id}`, author: 'me', thumbnailUrl: '' }),
    download: (id, onProgress, signal) => new Promise((resolve, reject) => {
      log.push(`start ${id}`);
      signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')));
      pending.set(id, {
        progress: onProgress,
        finish: () => resolve({ data: new Uint8Array([1]), type: 'sb3' }),
        fail: (m) => reject(new Error(m)),
      });
    }),
    thumbnail: async () => null,
    save: (meta) => { log.push(`saved ${(meta as { title: string }).title}`); return meta; },
    setPaused: (p) => { paused = p; log.push(p ? 'paused' : 'unpaused'); },
  };
  return { steps, log, pending, isPaused: () => paused };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('downloads: one at a time, in order; joining a running download; progress and results', async () => {
  const { steps, log, pending } = fakeSteps();
  const seen: string[] = [];
  const m = new DownloadManager(steps, (items) => seen.push(items.map((i) => `${i.id}:${i.status}`).join(',')));
  const a = m.enqueue('1', null, {}, { title: 'One' });
  const b = m.enqueue('2', null, {});
  const again = m.enqueue('1', null, {}); // same game: joins the first
  await tick();
  assert.deepEqual(log, ['start 1']);
  assert.equal(m.list()[1].status, 'queued');
  assert.equal(m.list()[0].title, 'Game 1'); // the hint is replaced by Scratch's title
  pending.get('1')!.progress(0.5);
  assert.equal(m.list()[0].fraction, 0.5);
  pending.get('1')!.finish();
  assert.deepEqual(await a, await again);
  assert.equal((await a).ok, true);
  await tick();
  assert.deepEqual(log.slice(1), ['unpaused', 'saved Game 1', 'start 2']);
  pending.get('2')!.fail('Scratch returned an error');
  const rb = await b;
  assert.equal(rb.ok, false);
  assert.equal(m.list()[1].status, 'failed');
  assert.equal(m.list()[1].error, 'Scratch returned an error');
  m.clearFinished();
  assert.deepEqual(m.list(), []);
  assert.ok(seen.length > 3);
});

test('downloads: pause holds the download, resume continues it, cancel stops it and the next one starts', async () => {
  const { steps, log, pending, isPaused } = fakeSteps();
  const m = new DownloadManager(steps);
  const a = m.enqueue('1', null, {});
  const b = m.enqueue('2', null, {});
  await tick();
  pending.get('1')!.progress(0.3);
  m.pause('1');
  assert.equal(isPaused(), true);
  assert.equal(m.list()[0].status, 'paused');
  pending.get('1')!.progress(0.35); // a request that was already under way still reports
  assert.equal(m.list()[0].status, 'paused');
  m.resume('1');
  assert.equal(isPaused(), false);
  assert.equal(m.list()[0].status, 'downloading');
  m.cancel('1');
  const ra = await a;
  assert.deepEqual([ra.ok, ra.cancelled], [false, true]);
  assert.equal(m.list()[0].status, 'cancelled');
  await tick();
  assert.ok(log.includes('start 2')); // the queue moved on
  pending.get('2')!.finish();
  assert.equal((await b).ok, true);
});

test('downloads: a queued download can be paused (skipped) or cancelled without starting', async () => {
  const { steps, log, pending } = fakeSteps();
  const m = new DownloadManager(steps);
  m.enqueue('1', null, {});
  const two = m.enqueue('2', null, {});
  const three = m.enqueue('3', null, {});
  await tick();
  m.pause('2');
  m.cancel('3');
  assert.deepEqual((await three).cancelled, true);
  pending.get('1')!.finish();
  await tick(); await tick();
  assert.ok(!log.includes('start 2') && !log.includes('start 3')); // 2 is paused, 3 cancelled
  m.resume('2');
  await tick();
  assert.ok(log.includes('start 2'));
  pending.get('2')!.finish();
  assert.equal((await two).ok, true);
  assert.deepEqual(m.list().map((i) => `${i.id}:${i.status}`), ['1:done', '2:done', '3:cancelled']);
});

// ---------- Pausing / cancelling / measuring Scratch downloads at the network level ----------
import { makePausableFetch, setDownloadsPaused } from '../src/main/scratch';

/** A fake server response that hands out one 1 KB chunk each time it's read, and counts the reads. */
function fakeServer(chunks: number) {
  const stats = { reads: 0, cancelled: false, fetches: 0 };
  const realFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    stats.fetches++;
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (init?.signal?.aborted) return controller.error(new DOMException('aborted', 'AbortError'));
        stats.reads++;
        if (sent++ >= chunks) return controller.close();
        controller.enqueue(new Uint8Array(1024));
      },
      cancel() { stats.cancelled = true; },
    }, { highWaterMark: 0 });
    return new Response(body, { status: 200 });
  }) as typeof fetch;
  return { realFetch, stats };
}
const later = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('download network: counts bytes; only Scratch file servers go through it', async () => {
  const { realFetch, stats } = fakeServer(5);
  let bytes = 0;
  const f = makePausableFetch(realFetch, () => ({ onBytes: (n) => { bytes += n; } }));
  const buf = await (await f('https://assets.scratch.mit.edu/internalapi/asset/a.png/get/')).arrayBuffer();
  assert.equal(buf.byteLength, 5 * 1024);
  assert.equal(bytes, 5 * 1024);
  await (await f('https://example.com/other')).arrayBuffer();
  assert.equal(bytes, 5 * 1024); // not counted, not pausable
  assert.equal(stats.fetches, 2);
});

test('download network: pause stops a transfer that is already under way, and new ones; resume finishes them', async () => {
  const { realFetch, stats } = fakeServer(200);
  const f = makePausableFetch(realFetch, () => ({}));
  const res = await f('https://assets.scratch.mit.edu/internalapi/asset/big.wav/get/');
  const reader = res.body!.getReader();
  for (let i = 0; i < 3; i++) await reader.read(); // a few chunks in
  setDownloadsPaused(true);
  const readsAtPause = stats.reads;
  const pending = reader.read(); // the downloader keeps asking for more…
  const second = f('https://assets.scratch.mit.edu/internalapi/asset/other.png/get/'); // …and starts another file
  await later(60);
  assert.ok(stats.reads <= readsAtPause + 1, `reads went from ${readsAtPause} to ${stats.reads} while paused`);
  assert.equal(stats.fetches, 1); // the new request hasn't gone out
  setDownloadsPaused(false);
  await pending;
  await second;
  assert.equal(stats.fetches, 2);
  let total = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; total += value.byteLength; }
  assert.ok(total > 0);
});

test('download network: cancel stops requests even when the downloader forgot to pass the signal, also while paused', async () => {
  const { realFetch, stats } = fakeServer(200);
  const controller = new AbortController();
  const f = makePausableFetch(realFetch, () => ({ signal: controller.signal }));
  const res = await f('https://assets.scratch.mit.edu/internalapi/asset/big.wav/get/'); // no signal given here
  const reader = res.body!.getReader();
  await reader.read();
  setDownloadsPaused(true);
  const waiting = reader.read();
  const queued = f('https://projects.scratch.mit.edu/123');
  controller.abort();
  await assert.rejects(waiting, (e: Error) => e.name === 'AbortError');
  await assert.rejects(queued, (e: Error) => e.name === 'AbortError');
  setDownloadsPaused(false);
  assert.equal(stats.fetches, 1);
  assert.ok(stats.cancelled);
});

test('downloads: speed, size and time left; paused time is not counted', async () => {
  let t = 0;
  let feed: { progress: (f: number) => void; bytes: (n: number) => void; finish: () => void } | null = null;
  const steps: DownloadSteps = {
    lookUp: async () => ({ title: 'G', author: 'a', thumbnailUrl: '' }),
    download: (_id, onProgress, _signal, onBytes) => new Promise((resolve) => {
      feed = { progress: onProgress, bytes: onBytes, finish: () => resolve({ data: new Uint8Array([1]), type: 'sb3' }) };
    }),
    thumbnail: async () => null,
    save: (m) => m,
    setPaused: () => {},
  };
  const m = new DownloadManager(steps, () => {}, { now: () => t });
  const done = m.enqueue('1', null, {});
  await tick(); await tick();
  for (let s = 1; s <= 4; s++) { t += 1000; feed!.bytes(2_000_000); feed!.progress(s / 10); } // 2 MB/s, 10% per second
  let item = m.list()[0];
  assert.equal(item.bytes, 8_000_000);
  assert.equal(item.speed, 2_000_000);
  assert.equal(item.elapsedMs, 4000);
  assert.equal(item.etaSeconds, 6); // 40% in 4 s → 6 s left
  m.pause('1');
  t += 60_000; // a minute paused
  m.resume('1');
  t += 1000; feed!.bytes(2_000_000); feed!.progress(0.5);
  item = m.list()[0];
  assert.equal(item.elapsedMs, 5000); // the pause doesn't count
  feed!.finish();
  await done;
  item = m.list()[0];
  assert.deepEqual([item.status, item.speed, item.etaSeconds, item.bytes], ['done', 0, null, 10_000_000]);
});

test('library: each game\'s size on disk (project + thumbnail), and sorting by size', () => {
  const lib = tempLibrary();
  lib.add(meta, { data: new Uint8Array(3000), type: 'sb3' }, new Uint8Array(500));
  lib.add({ ...meta, id: '200', title: 'Big' }, { data: new Uint8Array(90000), type: 'sb3' }, null);
  assert.equal(lib.sizeOf('104'), 3500);
  assert.equal(lib.sizeOf('200'), 90000);
  assert.equal(lib.sizeOf('999'), 0); // not in the library
  const games = lib.list().map((g) => ({ ...g, sizeBytes: lib.sizeOf(g.id) }));
  assert.deepEqual(sortGames(games, 'size', false).map((g) => g.id), ['200', '104']);
});

test('store: Works with touch is read from the Store, and browse can show only those', async () => {
  const { browse } = await import('../src/shared/store-browse');
  const data = parseStore({ verified: ['1', '2', '3'], recommended: [], touch: ['2'], games: { 1: { title: 'A' }, 2: { title: 'B', touch: true }, 3: { title: 'C', touch: 'yes' } } });
  assert.deepEqual(Object.values(data.games).map((g) => g.touch), [false, true, false]); // only a real true counts
  assert.deepEqual(browse(data, { query: '', tag: null, sort: 'title', touchOnly: true }).map((g) => g.id), ['2']);
  assert.equal(browse(data, { query: '', tag: null, sort: 'title' }).length, 3);
});

test('store browse: Recommended only', async () => {
  const { browse } = await import('../src/shared/store-browse');
  const data = parseStore({ verified: ['1', '2', '3'], recommended: ['1', '3'], games: { 1: { title: 'A', recommended: true }, 2: { title: 'B' }, 3: { title: 'C', recommended: true, touch: true } } });
  assert.deepEqual(browse(data, { query: '', tag: null, sort: 'title', recommendedOnly: true }).map((g) => g.id), ['1', '3']);
  assert.deepEqual(browse(data, { query: '', tag: null, sort: 'title', recommendedOnly: true, touchOnly: true }).map((g) => g.id), ['3']);
});

test('permissions: mouse lock is fine, games ask for the mic or webcam, everything else is refused', async () => {
  assert.equal(decide('pointerLock', true), 'allow');
  assert.equal(decide('pointerLock', false), 'allow');
  assert.equal(decide('media', true), 'ask');
  assert.equal(decide('media', false), 'deny');            // the library never gets them
  for (const p of ['geolocation', 'notifications', 'midiSysex', 'openExternal', 'display-capture', 'clipboard-read']) {
    assert.equal(decide(p, true), 'deny', p);
  }
  assert.equal(deviceWords(['audio']), 'microphone');
  assert.equal(deviceWords(['video']), 'webcam');
  assert.equal(deviceWords(['audio', 'video']), 'microphone and webcam');
  assert.deepEqual(requestedDevices(undefined), ['audio', 'video']);
  assert.deepEqual(requestedDevices(['audio', 'audio', 'bogus']), ['audio']);

  // The handlers themselves, with a fake session and a fake game window.
  let request: any; let check: any;
  const fakeSession = { setPermissionRequestHandler: (h: any) => { request = h; }, setPermissionCheckHandler: (h: any) => { check = h; } };
  const game = {} as any; const libraryPage = {} as any;
  const asked: string[] = []; let reply = false;
  installPermissions(fakeSession as any, {
    gameTitle: (c) => (c === game ? 'Moonbase' : null),
    ask: async (_c, title, devices) => { asked.push(`${title}:${devices.join('+')}`); return reply; },
  });
  const ask = (contents: any, permission: string, mediaTypes?: string[]) =>
    new Promise<boolean>((resolve) => request(contents, permission, resolve, { mediaTypes }));

  assert.equal(await ask(libraryPage, 'media', ['audio']), false);
  assert.equal(await ask(game, 'geolocation'), false);
  assert.equal(await ask(game, 'pointerLock'), true);
  assert.deepEqual(asked, []);                             // none of those ask anyone
  reply = false;
  assert.equal(await ask(game, 'media', ['audio']), false);
  assert.equal(await ask(game, 'media', ['audio']), false); // "Don't allow" sticks, no second question
  assert.deepEqual(asked, ['Moonbase:audio']);
  reply = true;
  assert.equal(await ask(game, 'media', ['video']), true);
  assert.equal(await ask(game, 'media', ['video']), true);  // and so does "Allow"
  assert.deepEqual(asked, ['Moonbase:audio', 'Moonbase:video']);
  assert.equal(check(game, 'media', '', { mediaType: 'video' }), true);
  assert.equal(check(game, 'media', '', { mediaType: 'audio' }), false);
  assert.equal(check(libraryPage, 'media', '', { mediaType: 'video' }), false);
  assert.equal(check(game, 'notifications', '', {}), false);
  assert.equal(check(null, 'pointerLock', '', {}), true);
});

test('Store tags may have dots, like "2.5d", but not at the ends or doubled', () => {
  for (const ok of ['2d', '2.5d', 'local-multiplayer', 'v1.4', 'a', 'x'.repeat(24)]) assert.ok(STORE_TAG.test(ok), ok);
  for (const bad of ['.5d', '2.', '2..5d', '-x', 'Two', '2 d', '', 'x'.repeat(25), '.']) assert.ok(!STORE_TAG.test(bad), bad);
  const data = parseStore({ games: { '1': { title: 'T', author: 'A', tags: ['2.5d', '.bad', 'platformer'] } } });
  assert.deepEqual(data.games['1'].tags, ['2.5d', 'platformer']);
  assert.deepEqual(parseStoreTags('2.5D, Local multiplayer'), [['2.5d', 'local-multiplayer'], null]);
  assert.match(parseStoreTags('2..5d')[1] ?? '', /isn't a valid tag/);
});

test('notes: several per game, saved one at a time, survive a re-download, go with the game', () => {
  const lib = tempLibrary();
  lib.add(meta, project, null);
  const notes = new NotesStore((id) => (lib.has(id) ? lib.gameDir(id) : null));
  assert.deepEqual(notes.list('104'), []);
  const code = 'A1'.repeat(100_000); // a big save code comes back exactly
  notes.save('104', { id: 'note-0001', title: 'Save code', text: code }, new Date('2026-12-21T10:00:00Z'));
  notes.save('104', { id: 'note-0002', title: '', text: 'Boss is weak to fire\nreally' }, new Date('2026-12-21T11:00:00Z'));
  assert.deepEqual(notes.list('104').map((n) => n.id), ['note-0002', 'note-0001']); // newest first
  assert.equal(notes.list('104')[1].text, code);
  notes.save('104', { id: 'note-0001', title: 'Save code', text: 'new' }, new Date('2026-12-21T12:00:00Z'));
  assert.deepEqual(notes.list('104').map((n) => [n.id, n.text.slice(0, 4)]), [['note-0001', 'new'], ['note-0002', 'Boss']]);
  lib.add(meta, project, null); // re-download
  assert.equal(notes.list('104').length, 2);
  notes.remove('104', 'note-0001');
  assert.deepEqual(notes.list('104').map((n) => n.id), ['note-0002']);

  assert.throws(() => notes.save('104', { id: '../../evil', text: 'x' }), /Invalid/);
  assert.throws(() => notes.save('104', { id: 'note-0003', text: 'x'.repeat(MAX_NOTE_TEXT + 1) }), /too long/); // never cut short
  assert.throws(() => notes.save('999', { id: 'note-0003', text: 'x' }), /isn't in your library/);

  const file = path.join(lib.gameDir('104'), 'notes.json');
  fs.writeFileSync(file, '{ broken');
  assert.deepEqual(notes.list('104'), []);
  assert.ok(fs.readdirSync(lib.gameDir('104')).some((f) => f.startsWith('notes.json.corrupt-'))); // kept, not destroyed
  notes.save('104', { id: 'note-0004', text: 'after' });
  lib.remove('104');
  assert.ok(!fs.existsSync(file));

  assert.equal(noteTitle({ title: ' Codes ', text: 'x' }), 'Codes');
  assert.equal(noteTitle({ title: '', text: '\n\n  first line\nsecond' }), 'first line');
  assert.equal(noteTitle({ title: '', text: '  ' }), 'Untitled note');
});

test('screenshots: named by date, unique within a second, only their own files can be reached', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-shots-'));
  const shots = new Screenshots(root);
  assert.deepEqual(shots.list('104'), []);
  const at = new Date(2026, 11, 21, 14, 3, 5);
  assert.equal(shots.save('104', new Uint8Array([1]), at).file, '2026-12-21_14-03-05.png');
  assert.equal(shots.save('104', new Uint8Array([1, 2]), at).file, '2026-12-21_14-03-05_2.png');
  fs.writeFileSync(path.join(root, '104', 'holiday.png'), 'not ours');
  assert.equal(shots.list('104').length, 2);
  assert.deepEqual(shots.list('105'), []);
  fs.writeFileSync(path.join(root, 'secret.png'), 'x');
  for (const bad of ['../secret.png', 'holiday.png', '', null, '2026-12-21_14-03-05.png/..']) assert.equal(shots.resolve('104', bad), null);
  assert.equal(shots.resolve('../104', '2026-12-21_14-03-05.png'), null);
  assert.ok(shots.resolve('104', '2026-12-21_14-03-05.png'));
  shots.remove('104', '2026-12-21_14-03-05.png');
  shots.remove('104', '../secret.png');
  assert.equal(shots.list('104').length, 1);
  assert.ok(fs.existsSync(path.join(root, 'secret.png')));
});

test('screenshot key: reads presses, refuses keys games need, falls back to F12', () => {
  const press = (code: string, key: string, mods = {}) => ({ code, key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });
  assert.equal(chordOf(press('F12', 'F12')), 'F12');
  assert.equal(chordOf(press('KeyS', 'S', { ctrlKey: true, shiftKey: true })), 'Ctrl+Shift+KeyS');
  assert.equal(chordOf(press('', 'BrowserFavorites')), 'BrowserFavorites'); // laptop media keys have no code sometimes
  for (const p of [press('ControlLeft', 'Control', { ctrlKey: true }), press('', 'Unidentified'), press('CapsLock', 'CapsLock')]) assert.equal(chordOf(p), null);
  for (const ok of ['F12', 'F9', 'PrintScreen', 'Ctrl+Shift+KeyS', 'Alt+Digit1', 'BrowserFavorites']) assert.equal(chordProblem(ok), null, ok);
  for (const bad of ['KeyS', 'Shift+KeyS', 'Space', 'ArrowUp', 'Escape', 'F11', 'Shift+Tab', 'Ctrl+KeyW', 'Ctrl+KeyC', 'Ctrl+', '', null, 5, 'Shift+Ctrl+F1', '<b>']) assert.ok(chordProblem(bad), String(bad));
  assert.equal(cleanChord('KeyA', 'F12'), 'F12');
  assert.equal(chordLabel('Ctrl+Shift+KeyS'), 'Ctrl+Shift+S');
  assert.equal(chordLabel('F12'), 'F12');
});

test('collections: names, members, a removed game leaves, a deleted collection keeps its games, survives restarts and bad files', () => {
  const lib = tempLibrary();
  lib.add(meta, project, null);
  lib.add({ ...meta, id: '105' }, project, null);
  const has = (id: string) => lib.has(id);
  const c = new CollectionsStore(lib.root, has);
  assert.deepEqual(c.list(), []);
  const rpg = c.put(null, '  My   RPGs ', ['104', '104', '999', '../x', 5]);
  assert.deepEqual([rpg.name, rpg.games], ['My RPGs', ['104']]);
  const arcade = c.put(null, 'arcade', []);
  assert.deepEqual(c.list().map((x) => x.name), ['arcade', 'My RPGs']);
  assert.throws(() => c.put(null, 'MY rpgs', []), /already have/);
  assert.throws(() => c.put(null, '   ', []), /name/);
  assert.throws(() => c.put('nope', 'x', []), /doesn't exist/);
  assert.equal(c.put(rpg.id, 'my rpgs', ['104', '105']).name, 'my rpgs'); // its own name in another case is fine

  c.setGame(arcade.id, '105', true);
  c.setGame(arcade.id, '105', true);
  c.setGame(arcade.id, '999', true); // not in the library
  assert.deepEqual(c.list()[0].games, ['105']);
  c.setGame(arcade.id, '105', false);
  assert.deepEqual(c.list()[0].games, []);

  lib.remove('105');
  c.forgetGame('105');
  const again = new CollectionsStore(lib.root, has); // restart
  assert.deepEqual(again.list().map((x) => [x.name, x.games]), [['arcade', []], ['my rpgs', ['104']]]);
  again.remove(rpg.id);
  assert.ok(lib.has('104'));
  assert.equal(new CollectionsStore(lib.root, has).list().length, 1);

  fs.writeFileSync(path.join(lib.root, 'collections.json'), '{ broken');
  assert.deepEqual(new CollectionsStore(lib.root, has).list(), []);
  assert.ok(fs.readdirSync(lib.root).some((f) => f.startsWith('collections.json.corrupt-')));
});

test('Scoop: the beta package, and the right command for each channel', () => {
  const beta = JSON.parse(renderScoopBeta('0.7.2-beta.9', parseSums(fakeSums('0.7.2-beta.9'))));
  assert.equal(beta.version, '0.7.2-beta.9');
  assert.match(beta.architecture['64bit'].url, /\/v0\.7\.2-beta\.9\/Flagship-0\.7\.2-beta\.9-win-x64\.zip$/);
  assert.equal(beta.architecture.arm64.hash, '2'.repeat(64));

  assert.deepEqual([scoopUpdate('flagship', false).command, scoopUpdate('flagship', false).switching], ['scoop update; scoop update flagship', false]);
  assert.equal(scoopUpdate('flagship-beta', true).command, 'scoop update; scoop update flagship-beta');
  const toBeta = scoopUpdate('flagship', true);
  assert.ok(toBeta.switching && toBeta.command === `scoop uninstall flagship; scoop install ${SCOOP_BETA}`);
  assert.match(scoopUpdate('flagship-beta', false).command, /^scoop uninstall flagship-beta; .*scoop install flagship\/flagship$/);
  assert.equal(uninstallPlan({ kind: 'manual', packageType: 'scoop', scoop: 'flagship-beta' }, 'win32', '').manual, 'scoop uninstall flagship-beta');

  // What Scoop prints, what Flagship shows and the docs all give the same commands.
  const stable = JSON.parse(renderAll('0.4.0', parseSums(fakeSums('0.4.0')), repoFiles)['bucket/flagship.json']);
  const docs = fs.readFileSync(path.join(__dirname, '..', 'docs', 'scoop.md'), 'utf8');
  for (const [notes, now, other] of [[stable.notes, scoopUpdate('flagship', false), toBeta], [beta.notes, scoopUpdate('flagship-beta', true), scoopUpdate('flagship-beta', false)]]) {
    for (const { command } of [now, other]) {
      assert.ok(notes.some((n: string) => n.endsWith(command)), command);
      assert.ok(docs.includes(`\`${command}\``), command);
    }
  }
});
