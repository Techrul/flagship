// Dev-only: FLAGSHIP_SMOKE=<dir> npm start  -> imports a fixture game, clicks through the main flows,
// saves screenshots into <dir>, then quits.
import type { BrowserWindow } from 'electron';
import { dialog } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Library } from './library';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runSmokeTest(ctx: {
  library: Library;
  libraryWindow: BrowserWindow;
  openPlayer: (id: string) => BrowserWindow;
  outDir: string;
}): Promise<void> {
  const win = ctx.libraryWindow;
  const shot = async (target: BrowserWindow, name: string) => {
    for (let i = 0; i < 3; i++) { await target.webContents.capturePage(); await wait(120); } // the first can be an old frame
    fs.writeFileSync(path.join(ctx.outDir, `${name}.png`), (await target.webContents.capturePage()).toPNG());
  };
  const js = (code: string) => win.webContents.executeJavaScript(code);
  const log = (...args: unknown[]) => console.log('[smoke]', ...args);

  const fixture = process.env.FLAGSHIP_FIXTURE;
  if (fixture) {
    const thumb = process.env.FLAGSHIP_FIXTURE_THUMB;
    ctx.library.add(
      { id: '104', title: 'Spinny Test Cat', author: 'flagship-dev', instructions: 'Press the flag!', description: '' },
      { data: fs.readFileSync(fixture), type: 'sb3' },
      thumb ? fs.readFileSync(thumb) : null,
    );
  }
  if (process.env.FLAGSHIP_FS_LOADING) {
    // Going fullscreen while a big game is still loading: the page must re-lay itself out to the new size.
    ctx.library.add(
      { id: '105', title: 'Big Loader', author: 'flagship-dev', instructions: '', description: '' },
      { data: fs.readFileSync(process.env.FLAGSHIP_FS_LOADING), type: 'sb3' }, null,
    );
    const p = ctx.openPlayer('105');
    const pjs = (code: string) => p.webContents.executeJavaScript(code);
    const probe = `(() => { const c = document.querySelector('.controls').getBoundingClientRect(); const s = document.getElementById('stage-wrap').getBoundingClientRect();
      return (window.__flagshipState || '?') + ' | fs ' + document.documentElement.classList.contains('fullscreen') + ' | inner ' + innerWidth + 'x' + innerHeight + ' | bar ' + Math.round(c.width) + ' | stage ' + Math.round(s.width) + 'x' + Math.round(s.height) + ' | ' + document.getElementById('loading-text').textContent; })()`;
    for (let i = 0; i < 400; i++) {
      const text = await pjs(`document.getElementById('loading-text').textContent`).catch(() => '');
      if (/images and sounds/.test(text)) break;
      await wait(25);
    }
    log('window bounds before:', JSON.stringify(p.getContentBounds()));
    log('before:', await pjs(probe));
    p.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11' });
    p.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F11' });
    const t0 = Date.now();
    for (let i = 0; i < 40; i++) {
      await wait(250);
      const r = await pjs(probe).catch((e) => 'js error ' + e);
      log(`+${Date.now() - t0}ms`, r, '| window', JSON.stringify(p.getContentBounds()));
      if (i === 3) await shot(p, 'fs-loading-1s');
      if (/running|ready/.test(r) && i > 8) break;
    }
    await shot(p, 'fs-loading-after');
    p.close();
    return;
  }
  if (process.env.FLAGSHIP_MASCOT_SPOTS) {
    // Every place the mascot shows up outside the tour and empty pages.
    win.setSize(1100, 760);
    await js(`(() => { document.getElementById('status').hidden = true; })()`);
    // A game that's still loading, and one that can't load.
    ctx.library.add({ id: '105', title: 'Big Loader', author: 'x', instructions: '', description: '' },
      { data: fs.readFileSync(process.env.FLAGSHIP_MASCOT_SPOTS), type: 'sb3' }, null);
    ctx.library.add({ id: '106', title: 'Broken Game', author: 'x', instructions: '', description: '' },
      { data: new Uint8Array([1, 2, 3, 4]), type: 'sb3' }, null);
    const loadingWin = ctx.openPlayer('105');
    // The block stack at a few points while it loads.
    const marks = [0.02, 0.35, 0.7, 0.999];
    for (let i = 0; i < 2000 && marks.length; i++) {
      const t = await loadingWin.webContents.executeJavaScript(`document.getElementById('loading-text').textContent`).catch(() => '');
      const m = /(\d+) \/ (\d+)/.exec(t);
      const f = m ? Number(m[1]) / Number(m[2]) : /Starting/.test(t) ? 1 : 0;
      if (f >= marks[0]) {
        await wait(400);
        await shot(loadingWin, `spot-player-loading-${Math.round(marks.shift()! * 100)}`);
        log('loading', t, '| blocks', await loadingWin.webContents.executeJavaScript(`document.querySelectorAll('.lblock').length`));
      }
      await wait(20);
    }
    await shot(loadingWin, 'spot-player-loading');
    loadingWin.close();
    const broken = ctx.openPlayer('106');
    for (let i = 0; i < 80 && !/error/.test(await broken.webContents.executeJavaScript(`window.__flagshipState || ''`).catch(() => '')); i++) await wait(100);
    await wait(300);
    await shot(broken, 'spot-player-error');
    broken.close();
    // Store rows: the arrows, greyed out at the start, and the faded edge.
    await js(`document.getElementById('tab-store').click()`);
    await wait(1200);
    await js(`document.querySelector('.srow').scrollIntoView({ block: 'center' })`);
    await wait(300);
    await shot(win, 'spot-store-arrows');
    log('row before scrolling:', await js(`(() => { const r = document.querySelector('.srow'); const t = r.querySelector('.srow-track'); return r.className + ' | mask ' + getComputedStyle(t).webkitMaskImage.slice(0, 60) + ' | scroll ' + t.scrollLeft + '/' + (t.scrollWidth - t.clientWidth); })()`));
    await js(`document.querySelector('.srow .srow-right').click()`);
    await wait(900);
    log('row arrows after one click:', await js(`[...document.querySelectorAll('.srow')][0].className + ' | left disabled ' + document.querySelector('.srow .srow-left').disabled`));
    await shot(win, 'spot-store-arrows-scrolled');
    await js(`document.getElementById('tab-library').click()`);
    await wait(300);
    // Status pill: good news and an error.
    await js(`document.getElementById('add-input').value = 'not a link'; document.getElementById('add-form').requestSubmit()`);
    await wait(400);
    await shot(win, 'spot-status-error');
    // Update banner (shown by hand; there's no real update in the test).
    await js(`(() => { document.getElementById('update-banner').hidden = false; document.getElementById('update-banner-text').textContent = 'Flagship 0.7.0 is out!'; })()`);
    await wait(200);
    await shot(win, 'spot-update-banner');
    // Settings: the about line, and the uninstall dialog.
    await js(`document.getElementById('nav-settings').click()`);
    await wait(400);
    await js(`document.getElementById('about').scrollIntoView({ block: 'end' })`);
    await wait(300);
    await shot(win, 'spot-about');
    await js(`document.getElementById('uninstall-open').click()`);
    await wait(700);
    await shot(win, 'spot-uninstall');
    return;
  }
  if (process.env.FLAGSHIP_DOCS_CHECK) {
    // The docs links: where they point, and that clicking one hands it to the browser (caught here instead).
    const { shell } = await import('electron');
    const opened: string[] = [];
    (shell as any).openExternal = async (url: string) => { opened.push(url); };
    await js(`document.getElementById('nav-settings').click()`);
    await wait(400);
    log('docs links in Settings:', await js(`[...document.querySelectorAll('a[href*="flagship/docs"]')].map((a) => a.textContent.trim() + ' → ' + a.getAttribute('href').replace('https://techrul.github.io', '')).join(' | ')`));
    await js(`document.querySelector('.repo-links a[href*="flagship/docs"]').click()`);
    await wait(400);
    log('clicking Docs & help opened:', opened.join(', ') || 'nothing');
    await js(`document.getElementById('about').scrollIntoView({ block: 'start' })`);
    await wait(300);
    await shot(win, 'docs-about');
    await js(`document.querySelector('.docs-link[href$="themes/"]').scrollIntoView({ block: 'center' })`);
    await wait(300);
    await shot(win, 'docs-themes');
    return;
  }
  if (process.env.FLAGSHIP_COLLECTIONS_CHECK) {
    // Collections: make, open, edit, delete, the per-game list, dropping games on a chip, and ordering inside one.
    const dir = process.env.FLAGSHIP_COLLECTIONS_CHECK; // a folder with fixture.sb3 and thumbs/0.png…
    const names = ['Paper Minecart', 'Lava Hopper 2', 'Moon Farm', 'Tiny Dungeon Quest', 'Circuit Runner', 'Cloud Cat Adventure', 'The Last Lighthouse', 'Beat Blocks', 'Pocket Kart', 'Gravity Flip', 'Island Survival', 'Pixel Tower Defense: The Very Long Subtitle'];
    names.forEach((title, i) => ctx.library.add({ id: String(201 + i), title, author: 'maker' + (i % 4), instructions: '', description: '' },
      { data: fs.readFileSync(path.join(dir, 'fixture.sb3')), type: 'sb3' }, fs.readFileSync(path.join(dir, `thumbs/${i}.png`))));
    win.webContents.send('library:changed'); await wait(600);
    const click = (selector: string) => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const chips = () => js(`[...document.querySelectorAll('#collections .tag-chip')].map((c) => c.textContent + (c.classList.contains('active') ? '*' : '')).join(' | ')`);
    const cards = () => js(`document.querySelectorAll('#library-view .card').length`);
    const pick = (label: string) => js(`[...document.querySelectorAll('#collections .tag-chip')].find((c) => c.querySelector('.chip-name').textContent === ${JSON.stringify(label)}).click()`);
    const submit = (form: string, input: string, value: string) => js(`document.getElementById('${input}').value = ${JSON.stringify(value)}; document.getElementById('${form}').requestSubmit()`);
    // Real drag events, from a card to a target.
    const drag = (gameId: string, find: string) => js(`(async () => { const card = document.querySelector('.card[data-id="${gameId}"]'); const to = ${find}; const dataTransfer = new DataTransfer();
      const fire = (el, type, extra = {}) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, ...extra }));
      fire(card, 'dragstart'); await new Promise((r) => setTimeout(r, 60)); const box = to.getBoundingClientRect(); const took = !fire(to, 'dragover', { clientX: box.left + 3, clientY: box.top + 3 });
      const lit = to.className; if (took) fire(to, 'drop'); fire(card, 'dragend'); return took + ' ' + lit; })()`);
    const chipCalled = (label: string) => `[...document.querySelectorAll('#collections .tag-chip')].find((c) => c.querySelector('.chip-name').textContent === ${JSON.stringify(label)})`;
    log('at first:', await chips(), '| cards', await cards());
    await pick('New collection'); await wait(200);
    log('focus on name:', await js(`document.activeElement.id`));
    await submit('collection-form', 'collection-name', '   '); await wait(200);
    log('no name:', await js(`document.getElementById('collection-error').textContent`));
    await js(`[...document.querySelectorAll('#collection-games input')].slice(0, 4).forEach((i) => i.click())`);
    await js(`document.getElementById('collection-name').value = 'Platformers'`); await wait(300);
    await shot(win, 'col-editor');
    await js(`(() => { const s = document.getElementById('collection-search'); s.value = 'moon'; s.dispatchEvent(new Event('input')); })()`);
    log('search moon:', await js(`document.getElementById('collection-games').textContent + ' | ' + document.getElementById('collection-chosen').textContent`));
    await submit('collection-form', 'collection-name', 'Platformers'); await wait(500);
    log('made, opened:', await chips(), '| cards', await cards(), '|', await js(`document.getElementById('count').textContent`));
    await pick('New collection'); await submit('collection-form', 'collection-name', 'platformers'); await wait(200);
    log('same name:', await js(`document.getElementById('collection-error').textContent`));
    await submit('collection-form', 'collection-name', 'Finish someday'); await wait(400);
    log('empty one:', await chips(), '| cards', await cards(), '|', await js(`document.getElementById('collection-empty').hidden + ' ' + document.getElementById('collection-empty-title').textContent + ' | library-empty hidden ' + document.getElementById('empty').hidden`));
    await shot(win, 'col-empty');
    await pick('All games'); await wait(300);
    log('drop on chip:', await drag('203', chipCalled('Finish someday'))); await wait(400);
    log('after:', await chips(), '|', await js(`document.getElementById('status-text').textContent`));
    log('drop again (already in):', await drag('203', chipCalled('Finish someday')));
    log('drop on New:', await drag('205', chipCalled('New collection'))); await wait(200);
    log('starts with:', await js(`document.getElementById('collection-dialog').open + ' ' + document.getElementById('collection-chosen').textContent`));
    await js(`document.getElementById('collection-dialog').close()`);
    // The per-game list.
    await click('.card[data-id="207"] [data-action="collections"]'); await wait(200);
    await js(`document.querySelector('#pick-list input').click()`); await submit('pick-form', 'pick-name', 'Cozy'); await wait(400);
    log('picker:', await js(`[...document.querySelectorAll('#pick-list .check-row')].map((r) => r.textContent + (r.querySelector('input').checked ? ' ✓' : '')).join(', ')`));
    await shot(win, 'col-picker'); await click('#pick-done');
    // Order inside a collection keeps every other game's place.
    await pick('Platformers'); await wait(300);
    await js(`window.flagship.setFavorite('201', true)`); await wait(300);
    const ids = () => js(`[...document.querySelectorAll('#grid .card')].map((c) => c.dataset.id)`);
    const before = await ids();
    await drag(before[2], `document.querySelector('.card[data-id="${before[0]}"]')`); await wait(500);
    log('reordered:', before.join(), '→', (await ids()).join(), '| saved order length', await js(`window.flagship.getSettings().then((s) => s.customOrder.length)`));
    await shot(win, 'col-open');
    log('remove from this one:', await js(`document.querySelector('.card[data-id="${before[0]}"] [data-action="leave-collection"]').textContent`));
    await click(`.card[data-id="${before[0]}"] [data-action="leave-collection"]`); await wait(400);
    log('left:', await chips(), '| cards', await cards());
    await js(`window.flagship.removeGame('${before[1]}')`); win.webContents.send('library:changed'); await wait(400);
    log('game removed from library:', await chips());
    await js(`window.flagship.listCollections().then((l) => window.flagship.deleteCollection(l.find((c) => c.name === 'Platformers').id))`); await wait(400);
    log('open one deleted:', await chips(), '| cards', await cards());
    for (const n of ['RPGs', 'Racing', 'Puzzle', 'A collection with a really long name yes']) await js(`window.flagship.saveCollection(null, ${JSON.stringify(n)}, ['204', '206', '208'])`);
    await js(`document.getElementById('status').hidden = true`); await wait(300);
    await shot(win, 'col-all');
    await js(`window.scrollTo(0, 500)`); await wait(200);
    log('chips while dragging, scrolled:', await js(`(async () => { const y = () => Math.round(document.getElementById('collections').getBoundingClientRect().top); const a = y(); const h = document.documentElement.scrollHeight; document.body.classList.add('dragging-game'); const b = y(); const r = a + ' → ' + b + ', page height change ' + (document.documentElement.scrollHeight - h); document.body.classList.remove('dragging-game'); return r; })()`));
    const p = ctx.openPlayer('204'); await wait(1500);
    log('from a game window:', await p.webContents.executeJavaScript(`typeof window.flagship.listCollections`)); p.close();
    return;
  }
  if (process.env.FLAGSHIP_OVERLAY_LOADING) {
    // Opened while a big game still loads, in a small window; and only this game's notes can be reached.
    const { execSync } = await import('node:child_process');
    const keys = (what: string) => execSync(`xdotool ${what}`);
    ctx.library.add({ id: '105', title: 'A big game with quite a long name for a small window', author: 'flagship-dev', instructions: '', description: '' },
      { data: fs.readFileSync(process.env.FLAGSHIP_OVERLAY_LOADING), type: 'sb3' }, null);
    const p = ctx.openPlayer('105');
    const pjs = (code: string) => p.webContents.executeJavaScript(code);
    p.setMinimumSize(300, 300); p.setSize(520, 480);
    await wait(1200); p.focus(); await wait(200);
    log('before:', await pjs('window.__flagshipState'));
    keys('key shift+Tab'); await wait(500);
    log('while loading:', await pjs(`window.__flagshipState + ' | hub ' + !document.getElementById('hub').hidden`));
    await pjs(`document.querySelector('.win[data-window="notes"] .hub-empty .hub-button').click()`); await wait(300);
    keys('type --delay 10 "typed while loading"'); await wait(900);
    await shot(p, 'small-notes');
    for (let i = 0; i < 600 && !/ready|running|paused/.test(await pjs('window.__flagshipState')); i++) await wait(100);
    await wait(500);
    log('loaded under the overlay:', await pjs(`window.__flagshipState + ' | hub ' + !document.getElementById('hub').hidden`));
    keys('key shift+Tab'); await wait(400);
    log('closed:', await pjs(`window.__flagshipState + ' | play button hidden ' + document.querySelector('.click-to-play').hidden`));
    await pjs(`document.querySelector('.click-to-play').click()`); await wait(1000);
    log('started:', await pjs('window.__flagshipState'));
    log("own notes:", JSON.stringify(await pjs(`window.flagship.listNotes('105').then((n) => n.map((x) => x.text))`)));
    log("another game's notes:", await pjs(`window.flagship.listNotes('104').then(() => 'ALLOWED', (e) => e.message)`));
    log("another game's screenshots:", await pjs(`window.flagship.listScreenshots('104').then(() => 'ALLOWED', (e) => e.message)`));
    return;
  }
  if (process.env.FLAGSHIP_OVERLAY_CHECK) {
    // The overlay: real key presses (xdotool), a paused game that never sees them, notes that save, screenshots
    // without Flagship's own buttons in them, and the same notes in the library.
    const { execSync } = await import('node:child_process');
    const keys = (what: string) => execSync(`xdotool ${what}`);
    const p = ctx.openPlayer('104');
    p.setSize(1000, 800);
    const pjs = (code: string) => p.webContents.executeJavaScript(code);
    // A window's place on the page, and real mouse drags from one point of the page to another.
    const at = (id: string) => pjs(`(() => { const w = document.querySelector('.win[data-window="${id}"]'); if (w.hidden) return null; const r = w.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), front: w.classList.contains('front') }; })()`);
    const drag = async (x: number, y: number, dx: number, dy: number) => {
      const c = p.getContentBounds();
      keys(`mousemove ${c.x + x} ${c.y + y}`); await wait(80); keys('mousedown 1'); await wait(80);
      for (let k = 1; k <= 5; k++) { keys(`mousemove ${Math.round(c.x + x + (dx * k) / 5)} ${Math.round(c.y + y + (dy * k) / 5)}`); await wait(40); }
      keys('mouseup 1'); await wait(150);
    };
    const dock = (id: string) => pjs(`document.querySelector('.dock-button[data-window="${id}"]').click()`);
    const hub = `(document.getElementById('hub').hidden ? 'closed' : 'open')`;
    for (let i = 0; i < 100 && !/ready|running/.test(await pjs(`window.__flagshipState || ''`).catch(() => '')); i++) await wait(100);
    p.focus(); await wait(300);
    keys('key F12'); await wait(400);
    log('F12 before starting:', await pjs(`document.getElementById('toast').textContent`));
    await pjs(`document.querySelector('.click-to-play').click()`); await wait(500);
    const game = `window.__flagshipState + ' | vm paused ' + window.__flagshipVm.isPaused() + ' | keys held ' + JSON.stringify(window.__flagshipVm.runtime.ioDevices.keyboard._keysPressed)`;
    keys('keydown d'); await wait(200);
    log('holding d:', await pjs(game));
    keys('key shift+Tab'); await wait(600);
    log('Shift+Tab:', await pjs(hub), '|', await pjs(game));
    keys('keyup d');
    await shot(p, 'overlay-notes-empty');
    log('default windows:', JSON.stringify([await at('details'), await at('notes'), await at('shots')]));
    await pjs(`document.querySelector('.win[data-window="notes"] .hub-empty .hub-button').click()`); await wait(200);
    keys('type --delay 15 "LVL7-x9Qa save code"'); await wait(100);
    log('typed:', await pjs(`document.querySelector('.note-text-box').value + ' | ' + document.querySelector('.note-saved').textContent`), '|', await pjs(game));
    await wait(800);
    log('after a moment:', await pjs(`document.querySelector('.note-saved').textContent + ' | list: ' + document.querySelector('.note-item-title').textContent`));
    await pjs(`document.querySelector('.note-foot .hub-button').click()`); await wait(300);
    log('copy button:', await pjs(`document.querySelector('.note-foot .hub-button').textContent`), '| clipboard:', await (await import('electron')).clipboard.readText());
    await shot(p, 'overlay-notes');
    log('fits without scrolling to View on Scratch:', await pjs(`(() => { const b = document.querySelector('.details-side .hub-button').getBoundingClientRect(); return b.bottom < document.querySelector('.win[data-window="details"]').getBoundingClientRect().bottom; })()`));
    // Drag, resize by the corner and the left edge, push it off the page (it stays in), raise by clicking.
    let n = await at('notes');
    await drag(n.x + 120, n.y + 20, -90, 60);
    log('dragged by -90, 60:', JSON.stringify(n), '→', JSON.stringify(await at('notes')));
    n = await at('notes');
    await drag(n.x + n.w - 5, n.y + n.h - 5, 60, 40);
    log('corner by 60, 40 →', JSON.stringify(await at('notes')));
    n = await at('notes');
    await drag(n.x, n.y + 150, 700, 0);
    log('left edge pushed far right (stops at the minimum) →', JSON.stringify(await at('notes')));
    n = await at('notes');
    await drag(n.x + 100, n.y + 20, 900, -900);
    log('thrown off the top right →', JSON.stringify(await at('notes')));
    n = await at('notes');
    await drag(n.x + 100, n.y + 20, -640, 260);
    const d = await at('details');
    log('notes over details, front:', (await at('notes')).front, '| details front', d.front);
    await drag(d.x + 60, d.y + d.h - 40, 0, 0);
    log('after clicking details, front:', (await at('details')).front);
    await shot(p, 'overlay-stacked');
    await pjs(`document.querySelector('.win[data-window="notes"] .win-bar').focus()`);
    n = await at('notes'); keys('key Right'); keys('key shift+Down'); await wait(150);
    log('arrow keys:', JSON.stringify(n), '→', JSON.stringify(await at('notes')));
    // Remembered while closed, and it follows its corner when the game window changes size.
    n = await at('notes'); keys('key shift+Tab'); await wait(300); keys('key shift+Tab'); await wait(300);
    log('same place after closing and opening:', JSON.stringify(await at('notes')) === JSON.stringify({ ...n, front: (await at('notes')).front }));
    p.setSize(720, 480); await wait(500);
    log('smallest window:', JSON.stringify([await at('details'), await at('notes')]), await pjs(`innerWidth + 'x' + innerHeight`));
    await shot(p, 'overlay-small');
    p.setSize(1000, 800); await wait(500);
    log('back to full size:', JSON.stringify(await at('notes')) === JSON.stringify({ ...n, front: (await at('notes')).front }));
    log('details:', await pjs(`[...document.querySelectorAll('.details-facts > *')].map((e) => e.textContent).join(' ')`));
    await shot(p, 'overlay-details');
    await dock('notes'); await wait(200);
    log('notes closed from the dock:', await at('notes'), await pjs(`document.querySelector('.dock-button[data-window="notes"]').getAttribute('aria-pressed')`));
    await dock('shots'); await wait(300);
    await shot(p, 'overlay-shots-empty');
    keys('key F12'); await wait(1200);
    log('F12 in the overlay:', await pjs(`document.getElementById('toast').textContent + ' | grid ' + document.querySelectorAll('.shot').length + ' | ' + ${hub}`));
    await shot(p, 'overlay-shots');
    // Another key: refused, cancelled, never arriving, then chosen (and the old one no longer does anything).
    const change = () => pjs(`[...document.querySelectorAll('.shots-bar .hub-button')].find((b) => /Change/.test(b.textContent)).click()`);
    const bar = () => pjs(`document.querySelector('.shots-bar .primary').textContent + ' | ' + document.querySelector('.shots-hint').textContent`);
    await change(); await wait(200); await shot(p, 'overlay-key');
    keys('key s'); await wait(200); log('picked S:', await bar());
    keys('key Escape'); await wait(200); log('Esc:', await bar(), '|', await pjs(hub));
    await change(); await wait(8400); log('nothing pressed:', await bar());
    await change(); await wait(100); keys('key ctrl+shift+s'); await wait(400); log('picked Ctrl+Shift+S:', await bar());
    keys('key F12'); await wait(900); log('F12 now:', await pjs(`document.querySelectorAll('.shot').length`));
    keys('key ctrl+shift+s'); await wait(1500); log('new key:', await pjs(`document.querySelectorAll('.shot').length`));
    log('saved setting:', await js(`window.flagship.getSettings().then((s) => s.screenshotKey)`), '| library button:', await js(`document.getElementById('screenshot-key').textContent`));
    await js(`document.getElementById('screenshot-key-reset').click()`); await wait(400); log('reset:', await bar());
    await js(`window.flagship.listScreenshots('104').then((s) => window.flagship.deleteScreenshot('104', s[0].file))`); await wait(300);
    await pjs(`document.querySelector('.shot').click()`); await wait(400);
    fs.copyFileSync(path.join(ctx.outDir, '../smokehome/.config/Flagship/screenshots/104', (await js(`window.flagship.listScreenshots('104').then((s) => s[0].file)`))), path.join(ctx.outDir, 'taken.png'));
    log('picture loads:', await pjs(`(() => { const i = document.querySelector('.shot-big'); return i.naturalWidth + 'x' + i.naturalHeight; })()`), '| stage', await pjs(`(() => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); })()`));
    await shot(p, 'overlay-shot-big');
    await pjs(`[...document.querySelectorAll('.shot-tools .hub-button')].find((b) => /Copy/.test(b.textContent)).click()`); await wait(400);
    log('copy image:', await (await import('electron')).clipboard.has('image/png'));
    keys('key Escape'); await wait(200);
    log('Esc 1:', await pjs(`document.querySelector('.shot-viewer').hidden + ' | ' + ${hub}`));
    keys('key Escape'); await wait(300);
    log('Esc 2:', await pjs(hub), '|', await pjs(game));
    // In fullscreen, Esc closes the overlay first and only then leaves fullscreen.
    keys('key F11'); await wait(1200);
    keys('key shift+Tab'); await wait(400); await shot(p, 'overlay-fullscreen');
    keys('key Escape'); await wait(600);
    log('fullscreen, Esc with the overlay open:', await pjs(hub), '| still fullscreen', p.isFullScreen());
    const before = Date.now();
    keys('key F12');
    while (Date.now() - before < 6000 && (await js(`window.flagship.listScreenshots('104').then((s) => s.length)`)) < 2) await wait(20);
    log('fullscreen screenshot took', Date.now() - before, 'ms');
    fs.copyFileSync(path.join(ctx.outDir, '../smokehome/.config/Flagship/screenshots/104', (await js(`window.flagship.listScreenshots('104').then((s) => s[0].file)`))), path.join(ctx.outDir, 'taken-fs.png'));
    keys('key Escape'); await wait(900);
    log('Esc again: fullscreen', p.isFullScreen());
    // Paused by the player first: closing the overlay must not resume the game.
    await pjs(`window.__flagshipVm.setPaused(true)`); await wait(150);
    keys('key shift+Tab'); await wait(300); keys('key shift+Tab'); await wait(300);
    log('paused before, overlay opened and closed:', await pjs(game));
    await pjs(`window.__flagshipVm.setPaused(false)`);
    // Typing and closing the window straight away still saves.
    keys('key shift+Tab'); await wait(300);
    await dock('notes'); await wait(300);
    await pjs(`document.querySelector('.note-text-box').focus()`);
    keys('key ctrl+End'); keys('type --delay 5 " END"');
    for (let i = 0; i < 40 && !(await pjs(`document.querySelector('.note-text-box').value`)).endsWith(' END'); i++) await wait(10);
    log('typed, not saved yet:', await pjs(`document.querySelector('.note-saved').textContent`));
    keys('key ctrl+w'); await wait(2500);
    log('window gone:', p.isDestroyed());
    log('saved while closing:', JSON.stringify(await js(`window.flagship.listNotes('104').then((n) => n.map((x) => x.text))`)));
    log('screenshots on disk:', await js(`window.flagship.listScreenshots('104').then((s) => s.length)`));
    // The library's dialog, narrow and wide.
    await js(`document.querySelector('.card[data-id="104"] [data-action="notes"]').click()`); await wait(600);
    log('library dialog:', await js(`document.getElementById('hub-dialog').open + ' | ' + document.querySelector('#hub-dialog .note-text-box').value`));
    await shot(win, 'library-notes');
    await js(`document.querySelector('#hub-dialog [data-tab="shots"]').click()`); await wait(500);
    await shot(win, 'library-shots');
    await js(`document.getElementById('hub-close').click(); document.getElementById('nav-settings').click()`); await wait(400);
    await js(`document.getElementById('screenshot-key').scrollIntoView({ block: 'center' })`); await wait(300);
    await shot(win, 'settings-key');
    return;
  }
  if (process.env.FLAGSHIP_NOTE_CHECK) {
    // Store notes: a labeled note box in the spotlight and in a game's details.
    win.setSize(1300, 820);
    await js(`document.getElementById('tab-store').click()`);
    for (let i = 0; i < 40 && !(await js(`!!document.querySelector('#store-hero .hero-title')?.textContent`)); i++) await wait(150);
    await wait(600);
    log('spotlight note:', await js(`(() => { const n = document.querySelector('#store-hero .hero-note'); return n.hidden ? 'hidden' : n.querySelector('.note-label').textContent + ': ' + n.querySelector('.note-text').textContent + ' | icon ' + !!n.querySelector('svg'); })()`));
    await shot(win, 'note-spotlight');
    await js(`document.querySelector('#store-hero .hero-details, #store-hero [data-action="details"], #store-hero button:not(.hero-add)')?.click()`);
    await wait(800);
    log('details note:', await js(`(() => { const n = document.getElementById('details-note'); return n.hidden ? 'hidden' : n.querySelector('.note-text').textContent; })()`));
    await shot(win, 'note-details');
    return;
  }
  if (process.env.FLAGSHIP_THEME_CHECK) {
    // The examples in docs/themes.md, for real (the theme files are put in the themes folder before launch).
    const probe = `(() => { const cs = getComputedStyle(document.documentElement); const tab = document.querySelector('.tab');
      const top = document.querySelector('.topbar');
      return 'radius ' + cs.getPropertyValue('--radius').trim() + ' | control ' + cs.getPropertyValue('--radius-control').trim()
        + ' | accent ' + cs.getPropertyValue('--accent').trim() + ' | scheme ' + cs.colorScheme
        + ' | tab corners ' + getComputedStyle(tab).borderTopLeftRadius + ' | topbar ' + getComputedStyle(top).backgroundColor
        + ' | body bg image ' + (getComputedStyle(document.body).backgroundImage.slice(0, 22)); })()`;
    log('page height vs window:', await js(`document.documentElement.scrollHeight + ' / ' + innerHeight + ' | body ' + document.body.offsetHeight + ' | html ' + document.documentElement.offsetHeight`));
    await js(`window.__cspBlocked = []; document.addEventListener('securitypolicyviolation', (e) => window.__cspBlocked.push(e.violatedDirective + ' ' + e.blockedURI))`);
    log('themes Flagship lists:', await js(`window.flagship.listCustomThemes().then((t) => t.map((x) => x.name + ' (' + x.file + ')').join(', '))`));
    for (const file of ['chunky.css', 'light.css', 'remote.css']) {
      await js(`window.flagship.setSettings({ theme: 'custom:${file}' })`);
      await wait(700);
      log(file + ':', await js(probe));
      await shot(win, 'theme-' + file.replace('.css', ''));
    }
    log('blocked by the page rules:', await js(`window.__cspBlocked.join(', ') || 'nothing'`));
    await js(`document.getElementById('nav-settings').click()`);
    await wait(300);
    await js(`window.flagship.setSettings({ theme: 'custom:missing.css' })`);
    await wait(500);
    log('missing file:', await js(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() + ' | warning shown ' + [...document.querySelectorAll('.setting-description, p')].some((p) => /custom theme file is missing/.test(p.textContent) && p.offsetParent !== null)`));
    return;
  }
  if (process.env.FLAGSHIP_BRIDGE_CHECK) {
    // A game window only gets its small bridge, and the main process refuses library-only requests from it.
    const p = ctx.openPlayer('104');
    const pjs = (code: string) => p.webContents.executeJavaScript(code);
    for (let i = 0; i < 80 && !/running|ready|click/i.test(await pjs(`window.__flagshipState || ''`).catch(() => '')); i++) await wait(100);
    log('game window bridge:', await pjs(`Object.keys(window.flagship).sort().join(', ')`));
    log('library bridge size:', await js(`Object.keys(window.flagship).length`));
    const attempt = (code: string) => pjs(`(async () => { try { const r = await (${code}); return 'answered: ' + JSON.stringify(r).slice(0, 60); } catch (e) { return 'refused: ' + String(e.message || e).slice(-60); } })()`);
    // Straight at the main process, past the bridge (as if the page had a raw way to send messages).
    log('own game:', await attempt(`window.flagship.getGame('104')`));
    log('another game id:', await attempt(`window.flagship.getGame('999')`));
    log('removeGame via bridge:', await attempt(`window.flagship.removeGame?.('104') ?? Promise.reject(new Error('not on this bridge'))`));
    log('still in library:', await js(`window.flagship.getGame('104').then((g) => !!g)`));
    p.close();
    return;
  }
  if (process.env.FLAGSHIP_MEDIA_CHECK) {
    // Mic / webcam: the game asks (FLAGSHIP_MEDIA_ANSWER answers for us), the library never gets them.
    const p = ctx.openPlayer('104');
    const pjs = (code: string) => p.webContents.executeJavaScript(code);
    for (let i = 0; i < 80 && !/running|ready|click/i.test(await pjs(`window.__flagshipState || ''`).catch(() => '')); i++) await wait(100);
    const tryMedia = (who: (c: string) => Promise<unknown>, constraints: string) =>
      who(`navigator.mediaDevices.getUserMedia(${constraints}).then((s) => { s.getTracks().forEach((t) => t.stop()); return 'granted'; }, (e) => 'refused: ' + e.name)`);
    log('game asks for the microphone:', await tryMedia(pjs, '{ audio: true }'));
    log('game asks again:', await tryMedia(pjs, '{ audio: true }'));
    log('game asks for the webcam:', await tryMedia(pjs, '{ video: true }'));
    log('library asks for the microphone:', await tryMedia(js, '{ audio: true }'));
    log('game asks for location:', await pjs(`new Promise((r) => navigator.geolocation.getCurrentPosition(() => r('granted'), (e) => r('refused: ' + e.code)))`));
    log('game notifications:', await pjs(`Notification.requestPermission()`));
    p.close();
    return;
  }
  if (process.env.FLAGSHIP_REAL_KEYS && !process.env.FLAGSHIP_DEFER_FULLSCREEN) {
    // Desktops where fullscreen doesn't wait: one real F11 press = one switch, even mid-load.
    ctx.library.add({ id: '105', title: 'Big Loader', author: 'x', instructions: '', description: '' },
      { data: fs.readFileSync('/home/claude/tools/bigproj/many.sb3'), type: 'sb3' }, null);
    const p = ctx.openPlayer('105');
    const pjs = (code: string) => p.webContents.executeJavaScript(code);
    for (let i = 0; i < 400 && !/images and sounds/.test(await pjs(`document.getElementById('loading-text').textContent`).catch(() => '')); i++) await wait(25);
    p.focus(); await wait(300);
    const { execSync } = await import('node:child_process');
    execSync('xdotool key F11'); await wait(1500);
    log('one real F11 mid-load:', p.isFullScreen(), '| note', await pjs(`!document.getElementById('fs-pending').hidden`));
    execSync('xdotool key F11'); await wait(1500);
    log('another one:', p.isFullScreen());
    p.close();
    return;
  }
  if (process.env.FLAGSHIP_DEFER_FULLSCREEN) {
    // The Wayland workaround: F11 while a big game loads waits for loading, F11 again cancels, and it
    // happens by itself once the game has loaded.
    ctx.library.add({ id: '105', title: 'Big Loader', author: 'x', instructions: '', description: '' },
      { data: fs.readFileSync('/home/claude/tools/bigproj/many.sb3'), type: 'sb3' }, null);
    const p = ctx.openPlayer('105');
    const pjs = (code: string) => p.webContents.executeJavaScript(code);
    const f11 = () => { p.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11' }); p.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F11' }); };
    const status = async () => `window fullscreen ${p.isFullScreen()} | note ${await pjs(`!document.getElementById('fs-pending').hidden`)} | ${await pjs(`document.getElementById('loading-text').textContent`)}`;
    for (let i = 0; i < 400 && !/images and sounds/.test(await pjs(`document.getElementById('loading-text').textContent`).catch(() => '')); i++) await wait(25);
    const realKeys = !!process.env.FLAGSHIP_REAL_KEYS;
    if (realKeys) {
      p.focus(); await wait(300);
      const { execSync } = await import('node:child_process');
      const press = () => execSync('xdotool key F11', { env: { ...process.env } });
      press(); await wait(300);
      log('real F11 while loading:', await status());
      press(); await wait(300);
      log('real F11 again:', await status());
      press(); await wait(300);
      log('real F11 a third time:', await status());
      await pjs(`document.getElementById('fullscreen').click()`); await wait(300);
      log('Fullscreen button (cancel):', await status());
      await wait(1500);
      log('1.5s later:', await status());
      for (let i = 0; i < 600 && /images and sounds/.test(await pjs(`document.getElementById('loading-text').textContent`).catch(() => '')); i++) await wait(100);
      await wait(1000);
      log('after loading:', await status());
      p.close();
      return;
    }
    f11(); await wait(300);
    log('F11 while loading:', await status());
    await shot(p, 'defer-pending');
    f11(); await wait(300);
    log('F11 again (cancel):', await status());
    await pjs(`document.getElementById('fullscreen').click()`); await wait(300);
    log('Fullscreen button while loading:', await status());
    for (let i = 0; i < 600 && !p.isFullScreen(); i++) await wait(100);
    await wait(800);
    log('after loading:', await status(), '| state', await pjs(`window.__flagshipState`), '| page', await pjs(`innerWidth + 'x' + innerHeight + ' fullscreen class ' + document.documentElement.classList.contains('fullscreen')`));
    f11(); await wait(800);
    log('F11 after loading (instant):', p.isFullScreen());
    p.close();
    return;
  }
  if (process.env.FLAGSHIP_PLAYER_UI_CHECK) {
    // Per-game username, Start in fullscreen, and a fullscreen top bar that stays out of the game's way.
    await js(`window.flagship.setSettings({ username: 'GlobalName' })`);
    await js(`window.flagship.setGameConfig('104', { overrides: { startFullscreen: true, autoplay: true }, username: '  CatFan99  ' })`);
    log('saved game username:', JSON.stringify(await js(`window.flagship.getGame('104').then((g) => g.username)`)));
    const p = ctx.openPlayer('104');
    const pjs = (code: string) => p.webContents.executeJavaScript(code);
    for (let i = 0; i < 60 && (await pjs(`window.__flagshipState || ''`).catch(() => '')) !== 'running'; i++) await wait(250);
    await wait(500);
    const bar = `document.body.classList.contains('show-controls') ? 'bar shown' : 'bar hidden'`;
    log('player:', await pjs(`window.__flagshipState + ' | fullscreen ' + document.documentElement.classList.contains('fullscreen') + ' | username ' + window.__flagshipSettings.username + ' | ' + (${bar}) + ' | hint ' + !document.getElementById('fs-hint').hidden`));
    await shot(p, 'player-fullscreen-start');
    const move = async (y: number) => p.webContents.sendInputEvent({ type: 'mouseMove', x: 300, y });
    await move(30); await wait(150); await move(28); await wait(400);
    log('mouse near the top (y=30):', await pjs(bar));
    await move(1); await wait(80); await move(0); await wait(350);
    log('mouse at the edge (y=0):', await pjs(bar));
    await shot(p, 'player-fullscreen-bar');
    await move(20); await wait(500);
    log('mouse on the bar (y=20):', await pjs(bar));
    await move(300); await wait(600);
    log('mouse back on the game (y=300):', await pjs(bar));
    await move(0); await wait(350);
    p.webContents.sendInputEvent({ type: 'mouseDown', x: 300, y: 300, button: 'left', clickCount: 1 });
    p.webContents.sendInputEvent({ type: 'mouseUp', x: 300, y: 300, button: 'left', clickCount: 1 });
    await wait(100);
    log('shown, then clicked the game:', await pjs(bar));
    // Changing the name while the game runs; clearing it falls back to Settings.
    await js(`window.flagship.setGameConfig('104', { username: 'Renamed' })`);
    await wait(400);
    log('renamed live:', await pjs(`window.__flagshipSettings.username`));
    await js(`window.flagship.setGameConfig('104', { username: '   ' })`);
    await wait(400);
    log('cleared:', await pjs(`window.__flagshipSettings.username`));
    p.close();
    // The game's settings window, with its username box.
    await js(`window.flagship.setGameConfig('104', { username: 'CatFan99', overrides: {} })`);
    await wait(300);
    await js(`document.querySelector('.card[data-id="104"] .card-menu-button, .card .menu-button')?.click()`);
    await wait(200);
    await js(`[...document.querySelectorAll('[data-action="settings"]')][0]?.click()`);
    await wait(500);
    log('dialog:', await js(`document.getElementById('game-settings').open + ' | ' + document.getElementById('game-username').value + ' | ' + document.getElementById('game-settings-summary').textContent`));
    await shot(win, 'game-settings-username');
    return;
  }
  if (process.env.FLAGSHIP_TOUR_CHECK) {
    // The welcome tour, started from Settings: every step's card must be fully on screen, at two window sizes.
    const check = `(() => {
      const c = document.querySelector('.tour-card'); if (!c) return 'no tour';
      const r = c.getBoundingClientRect(); const h = document.querySelector('.tour-hole').getBoundingClientRect();
      const on = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      const overlap = h.width > 0 && !(r.bottom <= h.top || r.top >= h.bottom || r.right <= h.left || r.left >= h.right);
      return document.getElementById('tour-title').textContent + ' | ' + c.dataset.side + (on ? ' | on screen' : ' | OFF SCREEN') + (overlap ? ' | COVERS TARGET' : '') + ' | focus ' + document.activeElement.textContent + ' | hole ' + [h.left, h.top, h.width, h.height].map(Math.round).join(',');
    })()`;
    for (const [width, height] of [[1280, 800], [860, 640]]) {
      win.setSize(width, height);
      await wait(400);
      await js(`document.getElementById('settings-view').hidden && document.getElementById('nav-settings').click()`);
      await wait(300);
      log('before tour, settings', await js(`document.getElementById('settings-view').hidden ? 'hidden' : 'shown'`));
      await js(`document.getElementById('tour-replay').click()`);
      for (let step = 0; step < 10; step++) {
        await wait(650);
        if (step === 1 && width === 1280) {
          await js(`(() => { const b = document.querySelector('.tour-username'); b.value = '  TourTester '; })()`);
        }
        log(`${width}px step ${step + 1}:`, await js(check));
        await shot(win, `tour-${width}-${step + 1}`);
        await js(`document.querySelector('.tour-actions .primary-button').click()`);
      }
      await wait(400);
      log('username after the tour:', await js(`window.flagship.getSettings().then((s) => s.username)`));
      log(`${width}px after:`, await js(`(document.querySelector('.tour') ? 'tour still open' : 'tour closed') + ' | visible: ' + ['library-view','store-view','downloads-view','settings-view'].filter((id) => !document.getElementById(id).hidden).join(',')`), 'tourSeen', await js(`window.flagship.getSettings().then((s) => s.tourSeen)`));
    }
    // Esc skips from the middle.
    await js(`document.getElementById('tour-replay').click()`);
    await wait(300);
    await js(`document.querySelector('.tour-actions .primary-button').click()`);
    await wait(300);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await wait(300);
    log('after Esc:', await js(`document.querySelector('.tour') ? 'tour still open' : 'tour closed'`));
    for (const view of ['tab-library', 'tab-downloads']) {
      await js(`document.getElementById('${view}').click()`);
      await wait(500);
      await shot(win, `mascot-${view}`);
    }
    // A close-up of every mood, to judge the drawing itself. The cheering one only lives in the tour's last step.
    await js(`document.getElementById('tour-replay').click()`);
    for (let i = 0; i < 9; i++) await js(`document.querySelector('.tour-actions .primary-button').click()`);
    await wait(300);
    await js(`(() => { const box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:0;z-index:2000;background:var(--bg);display:flex;gap:40px;align-items:center;justify-content:center';
      for (const sel of ['#empty .mascot', '#browse-none .mascot', '#downloads-empty .mascot', '.tour-mascot']) {
        const m = document.querySelector(sel).cloneNode(true); m.style.cssText = 'width:170px;height:196px;margin:0'; box.append(m); }
      document.body.append(box); })()`);
    await wait(500);
    await shot(win, 'mascot-zoo');
    return;
  }
  if (process.env.FLAGSHIP_ABOUT_CHECK) {
    // Each part of "About this game" that's cut off must have a working Show more.
    await js(`document.getElementById('tab-store').click()`);
    await wait(1500);
    const measure = `[...document.querySelectorAll('#details-about .about-part')].map((p) => {
      const t = p.querySelector('.about-text'); const b = p.querySelector('.about-more');
      return p.querySelector('h4').textContent + ': text ' + t.scrollHeight + 'px, shown ' + t.clientHeight + 'px, button ' + (b.hidden ? 'hidden' : 'shown') + ', faded ' + (getComputedStyle(t).webkitMaskImage !== 'none');
    }).join(' | ')`;
    for (const which of ['first', 'again']) {
      await js(`document.querySelector('.folder-tile').click()`);
      await wait(600);
      await js(`document.querySelector('#browse-grid .scard[data-id="536697778"] .scard-art').click()`);
      await wait(1200);
      log(`about (${which} open):`, await js(measure));
      await js(`[...document.querySelectorAll('#details-about .about-more')].filter((b) => !b.hidden).forEach((b) => b.click())`);
      await wait(200);
      log('  after Show more:', await js(measure));
      await shot(win, `about-${which}`);
      await js(`document.getElementById('details-close').click()`);
      await js(`document.getElementById('browse-back').click()`);
      await wait(400);
    }
    return;
  }
  if (process.env.FLAGSHIP_OVERFLOW_CHECK) {
    // Nothing may stick out sideways (that makes a horizontal scrollbar), at a few window widths.
    const offenders = `(() => {
      const vw = document.documentElement.clientWidth;
      const out = [...document.querySelectorAll('body *')].filter((e) => e.offsetParent !== null && e.getBoundingClientRect().right > vw + 1)
        .map((e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + [...e.classList].join('.')) + ' right=' + Math.round(e.getBoundingClientRect().right));
      return 'page ' + document.documentElement.scrollWidth + ' / window ' + vw + (out.length ? ' | ' + out.slice(0, 6).join(', ') : ' | nothing sticks out');
    })()`;
    for (const width of [860, 1000, 1200, 1400]) {
      win.setSize(width, 800);
      await wait(400);
      for (const tab of ['tab-library', 'tab-store', 'tab-downloads']) {
        await js(`document.getElementById('${tab}').click()`);
        await wait(700);
        log(`${width}px ${tab}:`, await js(offenders));
        if (tab === 'tab-store') await shot(win, `topbar-${width}`);
      }
    }
    return;
  }
  if (process.env.FLAGSHIP_DOWNLOADS_TEST) {
    // Queue three games from the Store, pause / resume / cancel, and check the Downloads page.
    const list = () => js(`window.flagship.listDownloads().then((l) => l.map((i) => i.id + ':' + i.status + ':' + Math.round(i.fraction * 100)).join(' '))`);
    await js(`document.getElementById('tab-store').click()`);
    await wait(1500);
    // The spotlight at the width from the bug report: Details must not run into the side list.
    win.setSize(1230, 900);
    await wait(500);
    log('spotlight at 1230px: buttons inside their column', await js(`(() => {
      const side = document.querySelector('.hero-side'); const actions = document.querySelector('.hero .hero-actions');
      if (!side || getComputedStyle(side).display === 'none') return 'side list hidden at this width';
      return [...actions.children].every((b) => b.getBoundingClientRect().right <= side.getBoundingClientRect().left);
    })()`));
    win.setSize(1600, 1000);
    await wait(500);
    const ids: string[] = await js(`[...document.querySelectorAll('.srow .scard')].slice(0, 3).map((c) => c.dataset.id)`);
    for (const id of ids) {
      await js(`document.querySelector('.srow .scard[data-id="${id}"] .scard-add').click()`);
      await wait(150);
    }
    await wait(600);
    log('queued three:', await list());
    log('pill:', await js(`document.getElementById('status-text').textContent`), '| pill buttons:', await js(`[...document.querySelectorAll('#status-actions button')].map((b) => b.textContent).join(', ')`));
    log('store buttons:', await js(`${JSON.stringify(ids)}.map((id) => document.querySelector('.srow .scard[data-id="' + id + '"] .scard-add').textContent).join(' | ')`));
    log('tab badge:', await js(`document.getElementById('downloads-badge').textContent`));
    await shot(win, 'downloads-store');
    // Pause from the pill: progress stops.
    await js(`[...document.querySelectorAll('#status-actions button')].find((b) => /Pause/.test(b.textContent)).click()`);
    await wait(400);
    const pausedAt = await list();
    await wait(1200);
    log('paused:', pausedAt, '→ 1.2 s later:', await list());
    await js(`document.getElementById('tab-downloads').click()`);
    await wait(400);
    await shot(win, 'downloads-page-paused');
    await js(`[...document.querySelectorAll('.dl-row button')].find((b) => /Resume/.test(b.textContent)).click()`);
    await wait(1600);
    log('downloading row:', await js(`document.querySelector('.dl-downloading .dl-status')?.textContent`), '| pill:', await js(`document.getElementById('status-text').textContent`));
    await shot(win, 'downloads-page-speed');
    await js(`[...document.querySelectorAll('#status-actions button')].find((b) => /Pause/.test(b.textContent)).click()`);
    await wait(300);
    // Resume, then cancel the second one from its row.
    await js(`[...document.querySelectorAll('.dl-row button')].find((b) => /Resume/.test(b.textContent)).click()`);
    await wait(300);
    await js(`[...document.querySelectorAll('.dl-row')][1].querySelector('button:last-child').click()`);
    await wait(300);
    log('after resume + cancelling the 2nd:', await list());
    for (let i = 0; i < 40 && /queued|downloading|starting|saving/.test(await list()); i++) await wait(500);
    log('finished:', await list());
    log('library now has', await js(`window.flagship.listGames().then((g) => g.length)`), 'games');
    await wait(300);
    await shot(win, 'downloads-page-done');
    log('pill after:', await js(`document.getElementById('status').hidden ? 'hidden' : document.getElementById('status-text').textContent`));
    log('finished rows:', await js(`[...document.querySelectorAll('.dl-row .dl-status')].map((e) => e.textContent).join(' | ')`));
    // A downloaded Store game: its ⋯ menu has View in Store, which opens its Store page.
    await js(`document.getElementById('tab-library').click()`);
    await wait(600);
    const storeId = ids[0];
    await js(`document.querySelector('.card[data-id="${storeId}"] .card-menu').click()`);
    await wait(400);
    log('View in Store shown for a Store game:', await js(`!document.querySelector('.card[data-id="${storeId}"] [data-action="view-store"]').hidden`));
    await js(`document.querySelector('.card[data-id="${storeId}"] [data-action="view-store"]').click()`);
    await wait(900);
    log('…opens:', await js(`document.getElementById('store-details').open + ' · ' + document.getElementById('details-title').textContent + ' · store tab active ' + document.getElementById('tab-store').classList.contains('active')`));
    await shot(win, 'view-in-store');
    return;
  }
  if (process.env.FLAGSHIP_QUIT_FROZEN) {
    // A completely frozen game page: Ctrl+W and the window's X must still close it.
    for (const how of (process.env.FLAGSHIP_QUIT_FROZEN === 'hang' ? ['not-responding'] : ['ctrl+w', 'x button', 'not-responding'])) {
      const p = ctx.openPlayer('104');
      await new Promise<void>((r) => p.webContents.once('dom-ready', () => r()));
      await wait(300);
      let unresponsive = false;
      p.on('unresponsive', () => { unresponsive = true; });
      p.webContents.executeJavaScript('while (true) {}').catch(() => {}); // freeze it for good
      await wait(500);
      const pressed = Date.now();
      if (how === 'ctrl+w') {
        p.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'W', modifiers: ['control'] });
        p.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'W', modifiers: ['control'] });
      } else if (how === 'x button') {
        p.close(); // what the window's X does
      } else {
        p.webContents.sendInputEvent({ type: 'mouseDown', x: 300, y: 300, button: 'left', clickCount: 1 });
        p.webContents.sendInputEvent({ type: 'mouseUp', x: 300, y: 300, button: 'left', clickCount: 1 });
        while (!unresponsive && Date.now() - pressed < 60000) await wait(100);
        log(`frozen page reported as not responding after ${Date.now() - pressed}ms:`, unresponsive);
        p.destroy(); // the dialog's "Quit game" (can't click a native dialog here)
      }
      while (!p.isDestroyed() && Date.now() - pressed < 10000) await wait(20);
      log(`${how} on a frozen game closed the window in ${Date.now() - pressed}ms`, p.isDestroyed() ? '' : '(STILL OPEN)');
      if (!p.isDestroyed()) p.destroy();
      await wait(800);
    }
    return;
  }
  if (process.env.FLAGSHIP_QUIT_BUSY) {
    // Quit must close a game window quickly even while it's busy loading a huge game.
    const points: [string, RegExp][] = [['click', /Unpacking/], ['click', /images.* [1-9]\d{3} \//], ['click', /Starting/], ['ctrl+w', /images.* [1-9]\d{3} \//]];
    for (const [how, at] of points) {
      const p = ctx.openPlayer('104');
      await new Promise<void>((r) => p.webContents.once('dom-ready', () => r()));
      const box = await p.webContents.executeJavaScript(`(() => { const r = document.getElementById('quit').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`, true);
      // Wait until it's deep into loading the images.
      const until = Date.now() + 15000;
      while (Date.now() < until) {
        const t0 = Date.now();
        const text = await p.webContents.executeJavaScript(`document.getElementById('loading-text').textContent`, true);
        if (at.test(text)) { log(`  ${how}: busy page answered a question in ${Date.now() - t0}ms; at "${text}"`); break; }
        await wait(5);
      }
      const pressed = Date.now();
      if (how === 'click') {
        p.webContents.sendInputEvent({ type: 'mouseDown', x: box.x, y: box.y, button: 'left', clickCount: 1 });
        p.webContents.sendInputEvent({ type: 'mouseUp', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      } else {
        p.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'W', modifiers: ['control'] });
        p.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'W', modifiers: ['control'] });
      }
      while (!p.isDestroyed() && Date.now() - pressed < 30000) await wait(20);
      log(`${how} during loading closed the window in ${Date.now() - pressed}ms`, p.isDestroyed() ? '' : '(STILL OPEN)');
      if (!p.isDestroyed()) p.destroy();
      await wait(1000);
    }
    return;
  }
  if (process.env.FLAGSHIP_LOAD_HIDDEN) {
    // Loading must keep going while the game window is in the background (hidden / minimized / covered).
    const p = ctx.openPlayer('104');
    await new Promise<void>((r) => p.webContents.once('dom-ready', () => r()));
    p.hide();
    const opened = Date.now();
    let state = 'loading';
    let duringLoad = '';
    while (state === 'loading' && Date.now() - opened < 20000) {
      await wait(500);
      [state, duringLoad] = await p.webContents.executeJavaScript(`[window.__flagshipState, document.visibilityState]`, true);
      if (state === 'loading') log('  while loading hidden, page sees itself as:', duringLoad);
    }
    log(`hidden window: state after ${Date.now() - opened}ms:`, state, await p.webContents.executeJavaScript(`document.getElementById('loading-text').textContent`, true));
    await wait(500);
    log('after loading, the hidden window is treated as background again:', await p.webContents.executeJavaScript(`document.visibilityState`, true));
    p.close();
    return;
  }
  if (process.env.FLAGSHIP_LOAD_BENCH) {
    // Load-speed check: open the game a few times and report how long each loading step took.
    for (let run = 1; run <= 3; run++) {
      const opened = Date.now();
      const p = ctx.openPlayer('104');
      const seen = new Set<string>();
      while (!p.isDestroyed()) {
        const info = await p.webContents.executeJavaScript(
          `({ state: window.__flagshipState, text: document.getElementById('loading-text')?.textContent, times: window.__flagshipLoadTimes })`, true).catch(() => null);
        if (info?.text && !seen.has(info.text)) { seen.add(info.text); if (seen.size % 5 === 1) log(`  +${Date.now() - opened}ms`, info.text); if (run === 2 && seen.size === 8) await shot(p, 'player-loading-bar'); }
        if (info && info.state && info.state !== 'loading') {
          log(`run ${run}: on screen after ${Date.now() - opened}ms, steps:`, JSON.stringify(info.times), 'progress messages:', seen.size);
          break;
        }
        await wait(50);
      }
      p.close();
      await wait(1000);
    }
    return;
  }
  win.webContents.reload();
  await wait(2000);
  await shot(win, 'library');
  await js(`document.getElementById('tab-downloads').click()`);
  await wait(300);
  await shot(win, 'downloads-empty');
  await js(`document.getElementById('tab-library').click()`);
  await wait(300);
  log('library header:', await js(`document.getElementById('count').textContent`), '| card:', await js(`[...document.querySelectorAll('.card .card-meta')].slice(0, 2).map((e) => e.textContent).join(' / ')`));
  log('add-game profiles:', await js(`[...document.querySelectorAll('#add-profile option')].map(o => o.textContent).join(' | ')`));

  if (fixture) {
    // Favorites + sorting: a second game, star it, sort A–Z.
    ctx.library.add(
      { id: '105', title: 'Another Game', author: 'flagship-dev', instructions: '', description: '' },
      { data: fs.readFileSync(fixture), type: 'sb3' },
      process.env.FLAGSHIP_FIXTURE_THUMB ? fs.readFileSync(process.env.FLAGSHIP_FIXTURE_THUMB) : null,
    );
    win.webContents.send('library:changed');
    await wait(600);
    await js(`document.querySelector('.card[data-id="104"] .card-fav').click()`);
    await wait(500);
    await js(`(() => { const s = document.getElementById('library-sort'); s.value = 'title'; s.dispatchEvent(new Event('change')); })()`);
    await wait(700);
    log('favorites shelf:', await js(`[...document.querySelectorAll('#favorites-grid .card-title')].map(t => t.textContent).join(' | ')`),
      '| all games (A–Z):', await js(`[...document.querySelectorAll('#grid .card-title')].map(t => t.textContent).join(' | ')`));
    await js(`document.querySelector('.card[data-id="105"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))`);
    await shot(win, 'library-sorted');

    // Drag to reorder: a third game, dragged in front of "Another Game".
    ctx.library.add(
      { id: '106', title: 'Zebra Game', author: 'flagship-dev', instructions: '', description: '' },
      { data: fs.readFileSync(fixture), type: 'sb3' },
      process.env.FLAGSHIP_FIXTURE_THUMB ? fs.readFileSync(process.env.FLAGSHIP_FIXTURE_THUMB) : null,
    );
    win.webContents.send('library:changed');
    await wait(600);
    const otherOrder = () => js(`[...document.querySelectorAll('#grid .card-title')].map(t => t.textContent).join(' | ')`);
    log('other games before drag (A–Z):', await otherOrder());
    await js(`(() => {
      const from = document.querySelector('#grid .card[data-id="106"]');
      const to = document.querySelector('#grid .card[data-id="105"]');
      const dt = new DataTransfer();
      from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      const box = to.getBoundingClientRect();
      to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: box.left + 10, clientY: box.top + 50 }));
      window.__dragDt = dt;
    })()`);
    await wait(300);
    await shot(win, 'library-dragging');
    await js(`(() => {
      const to = document.querySelector('#grid .card[data-id="105"]');
      to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dragDt }));
      document.querySelector('#grid .card[data-id="106"]').dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    })()`);
    await wait(700);
    log('after dragging Zebra in front of Another:', await otherOrder(), '| sort now:', await js(`document.getElementById('library-sort').value`),
      '| saved order:', await js(`window.flagship.getSettings().then(s => s.customOrder.join(','))`));
    log('favorite also listed under Other games:', await js(`!!document.querySelector('#grid .card[data-id="104"]')`));
    ctx.library.remove('106');
    await js(`(() => { const r = document.getElementById('library-scale'); r.value = '1.5'; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); })()`);
    await wait(500);
    log('percentage box after slider:', await js(`document.getElementById('library-scale-value').value`));
    const typeScale = async (text: string, key: string) => {
      await js(`(() => { const b = document.getElementById('library-scale-value'); b.focus(); b.value = ${JSON.stringify(text)}; })()`);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: key });
      await wait(500);
      return js(`[document.getElementById('library-scale-value').value, document.getElementById('library-scale').value, getComputedStyle(document.getElementById('shelves')).getPropertyValue('--library-scale')].join(' / ')`);
    };
    log('typed 175 + Enter → box / slider / applied:', await typeScale('175', 'Enter'));
    await shot(win, 'library-typed-175');
    log('typed 999 + Enter → capped:', await typeScale('999', 'Enter'));
    log('typed 12 + Escape → unchanged:', await typeScale('12', 'Escape'));
    log('saved:', await js(`window.flagship.getSettings().then(s => s.libraryScale)`));
    await typeScale('150', 'Enter');
    log('card width at 150%:', await js(`Math.round(document.querySelector('#grid .card').getBoundingClientRect().width)`), '| saved:', await js(`window.flagship.getSettings().then(s => s.libraryScale)`));
    await shot(win, 'library-cards-150');
    await js(`(() => { const r = document.getElementById('library-scale'); r.value = '1'; r.dispatchEvent(new Event('change')); })()`);

    // Store curator tools: hidden until turned on; the dialog checks tags as you type.
    log('Add to Store hidden by default:', await js(`document.querySelector('.card[data-id="104"] [data-action="store"]').hidden`));
    await js(`window.flagship.setSettings({ storeCurator: true })`);
    await wait(600);
    log('…and shown with curator tools on:', await js(`!document.querySelector('.card[data-id="104"] [data-action="store"]').hidden`));
    await js(`document.querySelector('.card[data-id="104"] [data-action="store"]').click()`);
    await wait(400);
    await js(`(() => { const t = document.getElementById('store-tags'); t.value = 'Platformer, b@d'; t.dispatchEvent(new Event('input')); })()`);
    await wait(200);
    log('bad tag → button disabled:', await js(`document.getElementById('store-copy').disabled + ' | ' + document.getElementById('store-error').textContent`));
    await js(`(() => { const t = document.getElementById('store-tags'); t.value = 'platformer, controller'; t.dispatchEvent(new Event('input'));
      const n = document.getElementById('store-note'); n.value = 'Great with a controller'; n.dispatchEvent(new Event('input'));
      document.getElementById('store-recommended').checked = true; })()`);
    await wait(300);
    await shot(win, 'store-dialog');
    await js(`document.getElementById('store-cancel').click()`);
    await js(`window.flagship.setSettings({ storeCurator: false })`);
    await wait(300);

    // Custom settings while adding: Customize… → turn turbo on → Use these settings.
    await js(`document.getElementById('add-input').value = 'https://scratch.mit.edu/projects/106'`);
    await js(`document.getElementById('add-customize').click()`);
    await wait(600);
    await shot(win, 'add-customize');
    await js(`document.getElementById('game-settings-form-turbo').click()`);
    await wait(300);
    await js(`document.getElementById('game-settings-confirm').click()`);
    await wait(400);
    log('customize button active:', await js(`document.getElementById('add-customize').classList.contains('active')`));
    log('add dropdown after customizing:', await js(`document.getElementById('add-profile').selectedOptions[0].textContent + ' — ' + document.getElementById('add-profile').title`));

    // App icon follows the theme: switch to Midnight, then Dracula, then back.
    for (const theme of ['midnight', 'dracula', 'oled']) {
      await js(`window.flagship.setSettings({ theme: '${theme}' })`);
      await wait(600);
    }

    // Interface size: Ctrl + twice → 125%.
    for (let i = 0; i < 2; i++) {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: '=', modifiers: ['control'] });
      await wait(250);
    }
    await wait(500);
    log('interface size after Ctrl+ ×2:', win.webContents.getZoomFactor());
    await shot(win, 'library-125');
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: '0', modifiers: ['control'] });
    await wait(400);
    log('after Ctrl+0:', win.webContents.getZoomFactor());
    ctx.library.remove('105');
    win.webContents.send('library:changed');
    await wait(400);
  }

  // Settings: gear position must not move when the page gets a scrollbar.
  const gearX = () => js(`document.getElementById('nav-settings').getBoundingClientRect().x`);
  const before = await gearX();
  await js(`document.getElementById('nav-settings').click()`);
  await wait(800);
  log('gear x before/after opening settings:', before, await gearX());
  // The Store tab (real store.json from GitHub, or the sample Store with FLAGSHIP_STORE_FIXTURE).
  await js(`document.getElementById('tab-store').click()`);
  for (let i = 0; i < 30 && !(await js(`!!document.querySelector('#store-view .scard') || !document.getElementById('store-empty').hidden`)); i++) await wait(300);
  await wait(1500); // thumbnails
  log('store front page:', await js(`[document.querySelector('#store-hero .hero-title')?.textContent, ...[...document.querySelectorAll('#store-rows .srow-title, #store-rows .folder-text b')].map(h => h.textContent)].join(' | ')`));
  log('store thumbnail loaded:', await js(`(() => { const i = document.querySelector('#store-view .scard img'); return i ? i.complete && i.naturalWidth > 0 : 'no card'; })()`));
  await shot(win, 'store');
  const [w0, h0] = win.getSize();
  win.setSize(1900, 900);
  await wait(800);
  await shot(win, 'store-wide');
  win.setSize(w0, h0);
  await wait(400);
  await js(`window.scrollTo(0, 650)`);
  await wait(400);
  await shot(win, 'store-scrolled');
  await js(`window.scrollTo(0, 0)`);
  // Search as you type → Browse with results
  await js(`(() => { const s = document.getElementById('store-search'); s.value = 'cozy'; s.dispatchEvent(new Event('input')); })()`);
  await wait(500);
  log('search "cozy":', await js(`document.getElementById('browse-title').textContent + ' · ' + document.getElementById('browse-count').textContent`));
  await shot(win, 'store-search');
  await js(`document.getElementById('browse-back').click()`);
  await wait(300);
  // The All games folder
  await js(`document.querySelector('.folder-tile')?.click()`);
  await wait(500);
  log('all games folder:', await js(`document.getElementById('browse-title').textContent + ' · ' + document.getElementById('browse-count').textContent`), '| ✅ anywhere:', await js(`document.body.innerText.includes('Verified')`));
  await shot(win, 'store-browse');
  await js(`document.getElementById('browse-touch').click()`);
  await wait(300);
  log('browse, works with touch only:', await js(`document.getElementById('browse-title').textContent + ' · ' + document.getElementById('browse-count').textContent`));
  await shot(win, 'store-browse-touch');
  await js(`document.getElementById('browse-recommended').click()`);
  await wait(300);
  log('browse, recommended + touch:', await js(`document.getElementById('browse-title').textContent + ' · ' + document.getElementById('browse-count').textContent`));
  await js(`document.getElementById('browse-recommended').click()`);
  await js(`document.getElementById('browse-touch').click()`);
  // Details
  await js(`document.querySelector('#browse-grid .scard-art')?.click()`);
  await wait(500);
  log('details:', await js(`document.getElementById('details-title').textContent + ' · ' + document.getElementById('details-preset').textContent`));
  log('recommended: star badges on cards', await js(`document.querySelectorAll('.scard-recommended:not([hidden])').length`),
    '| See all on the row:', await js(`(() => { const row = [...document.querySelectorAll('.srow')].find((r) => /Recommended this week/.test(r.textContent)); const b = row?.querySelector('.srow-all'); if (!b || b.hidden) return 'none'; b.click(); return document.getElementById('browse-title').textContent + ' · ' + document.getElementById('browse-count').textContent; })()`));
  await js(`document.getElementById('browse-back').click()`);
  await wait(300);
  // ↻: the icon turns, then a note says what happened.
  await js(`document.getElementById('store-refresh').click()`);
  await wait(150);
  log('refresh: spinning', await js(`document.getElementById('store-refresh').classList.contains('spinning')`));
  await wait(900);
  log('refresh: note', await js(`document.getElementById('store-status').textContent`));
  await shot(win, 'store-refreshed');
  log('touch: badges on cards', await js(`document.querySelectorAll('.scard-touch:not([hidden])').length`),
    '| row:', await js(`[...document.querySelectorAll('.srow-title')].some((h) => /Works with touch/.test(h.textContent))`));
  log('Copy ID button shown (curator tools on?):', await js(`!document.getElementById('details-copy-id').hidden`), await js(`window.flagship && 'n/a'`));
  await shot(win, 'store-details');
  // The ✕ reacts to hover.
  const closeBox = await js(`(() => { const r = document.getElementById('details-close').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  const closeBefore = await js(`getComputedStyle(document.getElementById('details-close')).backgroundColor`);
  win.webContents.sendInputEvent({ type: 'mouseMove', x: closeBox.x, y: closeBox.y });
  await wait(300);
  log('details ✕ hover: background', closeBefore, '→', await js(`getComputedStyle(document.getElementById('details-close')).backgroundColor`));
  win.webContents.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 });
  // About this game: the creator's text from Scratch, plain text, long parts clamped with Show more.
  await wait(500);
  log('about:', await js(`[...document.querySelectorAll('#details-about .about-part h4')].map(h => h.textContent).join(' + ') || document.getElementById('details-about').textContent`),
    '| show more buttons:', await js(`[...document.querySelectorAll('#details-about .about-more')].filter(b => !b.hidden).length`),
    '| links clickable:', await js(`document.querySelectorAll('#details-about a').length`));
  await js(`document.querySelector('#store-details .about').scrollIntoView({ block: 'start' })`);
  await wait(300);
  await shot(win, 'store-details-about');
  await js(`document.querySelector('#details-about .about-more:not([hidden])')?.click()`);
  await wait(300);
  log('after Show more: expanded', await js(`!!document.querySelector('#details-about .about-text.open')`));
  await js(`document.getElementById('details-close').click()`);
  await js(`document.getElementById('browse-back').click()`);
  await wait(300);
  // Scrolled all the way down, the top bar stays at the top.
  await js(`window.scrollTo(0, document.body.scrollHeight)`);
  await wait(300);
  log('top bar stuck when scrolled:', await js(`Math.round(document.querySelector('.topbar').getBoundingClientRect().top) === 0`));
  await js(`window.scrollTo(0, 0)`);


  await js(`document.querySelector('.staff')?.scrollIntoView({ block: 'start' })`);
  await wait(500);
  log('staff pick:', await js(`(document.querySelector('.staff-info h3')?.textContent ?? 'none') + ' · ' + (document.querySelector('.staff-quote')?.textContent ?? '')`), '| signed:', await js(`document.querySelector('.staff-signed')?.textContent ?? 'none'`));
  await shot(win, 'store-staff');
  // Hovering the Staff pick lifts it (like the other cards) and sweeps a gold shine across.
  const staffBox = await js(`(() => { const r = document.querySelector('.staff-card').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  const staffBefore = await js(`getComputedStyle(document.querySelector('.staff-card')).transform`);
  win.webContents.sendInputEvent({ type: 'mouseMove', x: staffBox.x, y: staffBox.y });
  await wait(450);
  log('staff pick hover: transform', staffBefore, '→', await js(`getComputedStyle(document.querySelector('.staff-card')).transform`),
    '| shine moving:', await js(`getComputedStyle(document.querySelector('.staff-card'), '::after').transform`));
  await shot(win, 'store-staff-hover');
  win.webContents.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 });
  await js(`window.scrollTo(0, 0)`);
  await js(`document.getElementById('store-surprise').click()`);
  // Mid-roll: the dice is spinning, and its face changes; the details wait until it lands.
  const diceFrames: string[] = [];
  const diceBox = await js(`(() => { const r = document.getElementById('store-surprise').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }; })()`);
  await wait(120);
  const openEarly = await js(`document.getElementById('store-details').open`); // still rolling: not yet
  for (let i = 0; i < 4; i++) {
    await wait(110);
    diceFrames.push(await js(`(() => { const s = document.querySelector('#store-surprise svg'); return getComputedStyle(s).transform + ' ' + s.innerHTML.length; })()`));
    fs.writeFileSync(path.join(ctx.outDir, `dice-roll-${i}.png`), (await win.webContents.capturePage(diceBox)).toPNG());
  }
  log('dice while rolling:', [...new Set(diceFrames)].length, 'different frames of', diceFrames.length, '| details open mid-roll:', openEarly);
  await wait(500);
  const first = await js(`document.getElementById('details-title').textContent`);
  await js(`document.getElementById('details-another').click()`);
  await wait(900);
  log('surprise:', first, '→', await js(`document.getElementById('details-title').textContent + ' · ' + document.getElementById('details-badges').textContent`));
  await shot(win, 'store-surprise');
  // Clicking the creator's name in details → all their games
  await js(`document.querySelector('#details-author .author-link')?.click()`);
  await wait(500);
  log('creator:', await js(`document.getElementById('browse-title').textContent + ' · ' + document.getElementById('browse-count').textContent + ' · details closed: ' + !document.getElementById('store-details').open`));
  await shot(win, 'store-creator');
  await js(`document.getElementById('browse-back').click()`);
  await js(`document.getElementById('tab-library').click()`);
  await wait(300);
  await js(`document.getElementById('themed-icon').scrollIntoView({ block: 'center' })`);
  await wait(400);
  log('app menu hint shown (no menu entry yet):', await js(`!document.getElementById('themed-icon-menu-hint').hidden`));
  await shot(win, 'settings-icon');
  if (process.env.XDG_DATA_HOME) {
    await js(`window.flagship.setSettings({ theme: 'dracula' })`);
    await wait(500);
    await js(`document.getElementById('themed-icon-add-menu').click()`);
    await wait(800);
    const desktop = path.join(process.env.XDG_DATA_HOME, 'applications', 'flagship.desktop');
    log('app menu entry icon:', fs.existsSync(desktop) ? /^Icon=(.*)$/m.exec(fs.readFileSync(desktop, 'utf8'))?.[1] : 'no entry');
    await js(`window.flagship.setSettings({ theme: 'gruvbox' })`);
    await wait(800);
    log('after switching to Gruvbox:', /^Icon=(.*)$/m.exec(fs.readFileSync(desktop, 'utf8'))?.[1], '| hint hidden now:', await js(`document.getElementById('themed-icon-menu-hint').hidden`));
    await js(`window.flagship.removeFromMenu()`);
    await js(`window.flagship.setSettings({ theme: 'oled' })`);
    await wait(400);
  }

  // Profiles: duplicate Enhanced into a custom profile, rename it, turn on turbo.
  await js(`document.getElementById('profiles').scrollIntoView()`);
  await wait(300);
  await shot(win, 'settings-profiles-enhanced');
  await js(`document.getElementById('profile-duplicate').click()`);
  await wait(600);
  await js(`(() => { const n = document.getElementById('profile-name'); n.value = 'Speedy'; n.dispatchEvent(new Event('change')); })()`);
  await wait(400);
  await js(`(() => { const t = document.getElementById('profile-form-turbo'); t.checked = true; t.dispatchEvent(new Event('change')); })()`);
  await wait(400);
  await js(`document.getElementById('profiles').scrollIntoView()`);
  await wait(300);
  await shot(win, 'settings-profiles-custom');
  log('tabs:', await js(`[...document.querySelectorAll('.profile-tab')].map(t => t.textContent).join(' | ')`));

  // Close button returns to the library.
  await js(`document.getElementById('settings-close').click()`);
  await wait(400);
  log('library visible after Close:', await js(`!document.getElementById('library-view').hidden`));
  log('add-game profiles now:', await js(`[...document.querySelectorAll('#add-profile option')].map(o => o.textContent).join(' | ')`));

  // Remove asks with the system's own dialog (answered here, since a real one would wait for a person):
  // the right buttons, Cancel as the default, and Cancel keeps the game.
  const realBox = dialog.showMessageBox;
  let asked: Electron.MessageBoxOptions | null = null;
  (dialog as unknown as { showMessageBox: unknown }).showMessageBox = async (...args: unknown[]) => {
    asked = (args.length > 1 ? args[1] : args[0]) as Electron.MessageBoxOptions;
    return { response: 1, checkboxChecked: false };
  };
  await js(`document.querySelector('.card-menu').click()`);
  await js(`document.querySelector('[data-action="remove"]').click()`);
  await wait(500);
  (dialog as unknown as { showMessageBox: unknown }).showMessageBox = realBox;
  const removeBox = asked as Electron.MessageBoxOptions | null;
  log('remove asks natively:', removeBox ? `"${removeBox.message}" [${removeBox.buttons?.join(' / ')}] default=${removeBox.buttons?.[removeBox.defaultId ?? 0]}` : 'NO DIALOG',
    '| still in library after Cancel:', await js(`window.flagship.listGames().then((g) => g.some((x) => x.id === '104'))`));

  // View in Store: only for games in the Store (the test game isn't), and it opens that game's Store page.
  await js(`document.querySelector('.card-menu').click()`);
  await wait(400);
  log('View in Store shown for a game not in the Store:', await js(`!document.querySelector('[data-action="view-store"]').hidden`));
  await js(`document.body.click()`);

  // About & controls for a library game (saved when it was added).
  await js(`document.querySelector('.card-menu').click()`);
  await js(`document.querySelector('[data-action="about"]').click()`);
  await wait(400);
  log('library about:', await js(`document.getElementById('about-title').textContent + ' · ' + document.getElementById('about-body').textContent`));
  await shot(win, 'library-about');
  await js(`document.getElementById('about-done').click()`);

  // Per-game: switch the game to Vanilla, then one tweak on top.
  await js(`document.querySelector('.card-menu').click()`);
  await js(`document.querySelector('[data-action="settings"]').click()`);
  await wait(500);
  await js(`(() => { const s = document.getElementById('game-profile'); s.value = 'vanilla'; s.dispatchEvent(new Event('change')); })()`);
  await wait(400);
  await js(`(() => { const t = document.getElementById('game-settings-form-interpolation'); t.checked = true; t.dispatchEvent(new Event('change')); })()`);
  await wait(500);
  await shot(win, 'game-settings');
  const game = ctx.library.get('104')!;
  log('game config:', game.profile, JSON.stringify(game.settings));
  await js(`document.getElementById('game-settings-close').click()`);
  await wait(500);
  await shot(win, 'library-after');
  log('card badge:', await js(`document.querySelector('.card-badge').textContent`));

  // Deep Sea theme
  await js(`document.getElementById('nav-settings').click()`);
  await wait(500);
  await js(`[...document.querySelectorAll('.theme-card')].find(c => c.textContent.includes('Deep Sea')).click()`);
  await wait(600);
  await js(`window.scrollTo(0, 0)`);
  await wait(200);
  await shot(win, 'theme-deep-sea');
  await js(`document.getElementById('about').scrollIntoView()`);
  await wait(300);
  await shot(win, 'settings-about');
  log('update status:', await js(`document.getElementById('update-status').textContent`));
  log('menu before:', await js(`document.getElementById('menu-status').textContent`));
  await js(`document.getElementById('menu-add').click()`);
  await wait(600);
  log('menu after:', await js(`document.getElementById('menu-status').textContent`));
  await shot(win, 'settings-about');
  log('channel:', await js(`document.getElementById('update-channel').value + ' | ' + document.getElementById('update-channel-hint').textContent`));
  await js(`document.getElementById('update-channel').scrollIntoView({ block: 'center' })`);
  await wait(200);
  await shot(win, 'update-channel');
  await js(`document.getElementById('uninstall-open').click()`);
  await wait(400);
  log('uninstall plan:', await js(`document.getElementById('uninstall-summary').textContent`));
  await shot(win, 'uninstall-dialog');
  await js(`document.getElementById('uninstall-cancel').click()`);

  // Card hover: move the real mouse over the first card's art.
  await js(`document.getElementById('nav-library').click()`);
  await wait(300);
  const box = await js(`(() => { const r = document.querySelector('.card-art').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(box.x), y: Math.round(box.y) });
  await wait(500);
  await shot(win, 'card-hover');
  log('card triangle offset inside circle [x, y] px:', await js(`(() => {
    const c = document.querySelector('.card-play').getBoundingClientRect();
    const t = document.querySelector('.card-play path').getBoundingClientRect();
    return [+(t.x + t.width / 2 - (c.x + c.width / 2)).toFixed(1), +(t.y + t.height / 2 - (c.y + c.height / 2)).toFixed(1)];
  })()`));

  // Player on Enhanced (pause button on): click-to-play screen, then pause/resume.
  ctx.library.setConfig('104', { profile: 'enhanced', overrides: {} });
  const player = ctx.openPlayer('104');
  const pjs = (code: string) => player.webContents.executeJavaScript(code, true); // true = counts as a user click
  await wait(350);
  log('loading screen solid (no gray):', await pjs(`document.getElementById('overlay').classList.contains('solid') + ' bg=' + getComputedStyle(document.getElementById('overlay')).backgroundColor`));
  await shot(player, 'player-loading');
  for (let i = 0; i < 60 && (await pjs(`window.__flagshipState || ''`)) !== 'ready'; i++) await wait(250);
  await wait(1500); // let the software renderer catch up before the screenshot
  log('loading spinner hidden on click-to-play screen:', await pjs(`getComputedStyle(document.getElementById('loading')).display === 'none'`));
  await shot(player, 'player-click-to-play');
  const centerOff = (sel: string) => pjs(`(() => {
    const a = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
    const b = document.getElementById('stage-wrap').getBoundingClientRect();
    return [Math.round(a.x + a.width / 2 - (b.x + b.width / 2)), Math.round(a.y + a.height / 2 - (b.y + b.height / 2))];
  })()`);
  log('play circle offset from stage center [x, y] px:', await centerOff('.play-circle'));
  log('player triangle offset inside circle [x, y] px:', await pjs(`(() => {
    const c = document.querySelector('.play-circle').getBoundingClientRect();
    const t = document.querySelector('.play-circle path').getBoundingClientRect();
    return [+(t.x + t.width / 2 - (c.x + c.width / 2)).toFixed(1), +(t.y + t.height / 2 - (c.y + c.height / 2)).toFixed(1)];
  })()`));
  await pjs(`document.querySelector('.click-to-play').click()`);
  await wait(1500);
  log('pause button visible:', await pjs(`!document.getElementById('pause').hidden`), 'state:', await pjs(`window.__flagshipState`));
  const dir = () => pjs(`window.__flagshipVm.runtime.targets.find(t => !t.isStage).direction`);
  await pjs(`document.getElementById('pause').click()`);
  await wait(400);
  log('after pause:', await pjs(`window.__flagshipState`), '| vm.isPaused():', await pjs(`window.__flagshipVm.isPaused()`));
  await shot(player, 'player-paused');

  // Fullscreen: the whole window, top bar visible while paused, slides in at the top edge while playing.
  await pjs(`document.getElementById('fullscreen').click()`);
  await wait(1200);
  log('fullscreen:', await pjs(`document.documentElement.classList.contains('fullscreen')`), '| top bar shown while paused:', await pjs(`document.body.classList.contains('show-controls')`));
  await shot(player, 'player-fullscreen-paused');
  await pjs(`document.getElementById('resume').click()`);
  await pjs(`document.dispatchEvent(new MouseEvent('mousemove', { clientX: 400, clientY: 300 }))`);
  await wait(1300);
  log('fullscreen, playing, mouse in the middle → top bar shown:', await pjs(`document.body.classList.contains('show-controls')`));
  await pjs(`document.dispatchEvent(new MouseEvent('mousemove', { clientX: 400, clientY: 10 }))`);
  await wait(400);
  log('mouse 10px from the top → top bar shown (must be false):', await pjs(`document.body.classList.contains('show-controls')`));
  await pjs(`document.dispatchEvent(new MouseEvent('mousemove', { clientX: 400, clientY: 0 }))`);
  await wait(400);
  log('mouse at the top edge → top bar shown:', await pjs(`document.body.classList.contains('show-controls')`));
  await shot(player, 'player-fullscreen-topbar');
  await pjs(`document.getElementById('fullscreen').click()`); // leave fullscreen
  await wait(800);
  log('left fullscreen:', !player.isFullScreen(), await pjs(`!document.documentElement.classList.contains('fullscreen')`));
  await pjs(`window.__flagshipVm.setPaused(true)`);
  await wait(300);
  log('resume button offset from stage center [x, y] px:', await centerOff('#resume'));
  const d1 = await dir();
  await wait(800);
  const d2 = await dir();
  log('sprite direction while paused (must match):', d1, d2);
  await pjs(`document.getElementById('resume').click()`);
  await wait(400);
  log('after resume:', await pjs(`window.__flagshipState`), 'panel hidden:', await pjs(`document.getElementById('paused').hidden`));
  const d3 = await dir();
  await wait(500);
  log('sprite direction after resume (must change):', d3, await dir());
  await pjs(`document.getElementById('pause').click()`);
  await wait(300);
  await pjs(`document.getElementById('flag').click()`);
  await wait(400);
  log('green flag while paused ->', await pjs(`window.__flagshipState`));
  await shot(player, 'player-running');

  // Turbo mode: a real Shift+click on the green flag toggles it (without restarting), the ⚡ Turbo badge shows,
  // an unrelated settings change doesn't undo it, and clicking the badge turns it off.
  const flagBox = await pjs(`(() => { const r = document.getElementById('flag').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  player.webContents.sendInputEvent({ type: 'mouseDown', x: flagBox.x, y: flagBox.y, button: 'left', clickCount: 1, modifiers: ['shift'] });
  player.webContents.sendInputEvent({ type: 'mouseUp', x: flagBox.x, y: flagBox.y, button: 'left', clickCount: 1, modifiers: ['shift'] });
  await wait(400);
  log('after Shift+click on the flag: turbo', await pjs(`window.__flagshipVm.runtime.turboMode`), '| ⚡ badge shown:', await pjs(`!document.getElementById('turbo').hidden`), '| state:', await pjs(`window.__flagshipState`));
  await shot(player, 'player-turbo');
  player.webContents.send('game:settings-changed', { id: '104' }); // an unrelated settings save
  await wait(500);
  log('turbo still on after an unrelated settings change:', await pjs(`window.__flagshipVm.runtime.turboMode`));
  await pjs(`document.getElementById('turbo').click()`);
  await wait(300);
  log('after clicking ⚡ Turbo: turbo', await pjs(`window.__flagshipVm.runtime.turboMode`), '| badge hidden:', await pjs(`document.getElementById('turbo').hidden`));
  // Turning it on and then off again in the game's settings works live.
  ctx.library.setConfig('104', { profile: 'enhanced', overrides: { turbo: true } });
  player.webContents.send('game:settings-changed', { id: '104' });
  await wait(500);
  const onFromSettings = await pjs(`window.__flagshipVm.runtime.turboMode`);
  ctx.library.setConfig('104', { profile: 'enhanced', overrides: {} });
  player.webContents.send('game:settings-changed', { id: '104' });
  await wait(500);
  log('turbo from settings: on →', onFromSettings, '| off again →', await pjs(`window.__flagshipVm.runtime.turboMode`));
  await pjs(`document.getElementById('quit').click()`);
  await wait(800);
  log('Quit button closed the game window:', player.isDestroyed());
  if (!player.isDestroyed()) player.close();
  await wait(500);

  // Quit must work before the game has loaded (and so also when it fails to load).
  const early = ctx.openPlayer('104');
  await new Promise<void>((r) => early.webContents.once('dom-ready', () => r()));
  const stateAtClick = await early.webContents.executeJavaScript(
    `(() => { const s = window.__flagshipState; document.getElementById('quit').click(); return s; })()`, true);
  await wait(800);
  log('Quit while loading (state:', stateAtClick, ') closed the window:', early.isDestroyed());
  if (!early.isDestroyed()) early.close();
}
