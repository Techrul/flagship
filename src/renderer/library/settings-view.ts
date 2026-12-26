// The Settings page, the per-game settings dialog, profile pickers, and update checks.
import { chordLabel, pickKey } from '../shared/key-picker';
import { DEFAULT_SCREENSHOT_KEY } from '../../shared/keys';
import { ask, tell } from '../shared/dialogs';
import { api, Game } from '../shared/api';
import { applyTheme } from '../shared/theme-runtime';
import { renderSettingsForm } from './settings-form';
import { BUILT_IN_THEMES, ThemeInfo } from '../../shared/themes';
import { AppSettings, PlayerSettings, Profile, UI_SCALES, UpdateChannel, effectiveChannel, effectiveSettings, resolveProfile } from '../../shared/settings';
import type { UpdateState } from '../../shared/updates';

const SCREENSHOT_NOTE = 'Saves a picture of the game while you play. Click the button, then press the key you want.';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let current: AppSettings;
let themeReloadCounter = 0;
let selectedProfileId = 'enhanced';

export const getSettings = () => current;

/** Fills a <select> with profiles. With includeDefault, the first option ("") means "use the default profile". */
export function fillProfileSelect(select: HTMLSelectElement, selected: string | null, includeDefault: boolean): void {
  const options: HTMLOptionElement[] = [];
  if (includeDefault) {
    const def = resolveProfile(current, null);
    options.push(new Option(`Default (${def.name})`, '', false, selected === null));
  }
  for (const profile of current.profiles) {
    options.push(new Option(profile.name, profile.id, false, selected === profile.id));
  }
  select.replaceChildren(...options);
  // A game whose profile was deleted shows "Default", which is what it actually uses.
  if (!options.some((o) => o.selected)) select.value = includeDefault ? '' : current.defaultProfile;
}

export async function initSettings(opts: { onClose(): void; onChange(): void }): Promise<AppSettings> {
  current = await api.getSettings();
  applyTheme(current);

  api.onSettingsChanged((settings) => {
    current = settings;
    applyTheme(settings, String(themeReloadCounter));
    if (!$('settings-view').hidden) renderSettingsPage();
    opts.onChange();
  });

  $('settings-close').addEventListener('click', opts.onClose);
  $('open-themes-folder').addEventListener('click', () => api.openThemesFolder());
  $('reload-themes').addEventListener('click', () => {
    themeReloadCounter++;
    applyTheme(current, String(themeReloadCounter));
    renderSettingsPage();
  });

  $<HTMLInputElement>('store-curator').addEventListener('change', (event) => {
    api.setSettings({ storeCurator: (event.target as HTMLInputElement).checked }); // library re-renders on settings change
  });
  $('store-repo-link').addEventListener('click', (event) => {
    event.preventDefault();
    api.openStore('repo');
  });
  $('themed-icon-add-menu').addEventListener('click', async () => {
    const res = await api.addToMenu();
    if (!res.ok) void tell(res.error);
    renderSettingsPage(); // updates this hint and the App menu row
  });
  $<HTMLInputElement>('themed-icon').addEventListener('change', (event) => {
    api.setSettings({ themedIcon: (event.target as HTMLInputElement).checked });
  });
  $<HTMLSelectElement>('ui-scale').addEventListener('change', (event) => {
    api.setSettings({ uiScale: Number((event.target as HTMLSelectElement).value) });
  });
  const accentToggle = $<HTMLInputElement>('accent-toggle');
  const accentPicker = $<HTMLInputElement>('accent-picker');
  accentToggle.addEventListener('change', () => {
    api.setSettings({ accent: accentToggle.checked ? accentPicker.value : null });
  });
  accentPicker.addEventListener('input', () => {
    // Preview instantly while dragging; save when the picker closes.
    if (accentToggle.checked) applyTheme({ ...current, accent: accentPicker.value });
  });
  accentPicker.addEventListener('change', () => {
    if (accentToggle.checked) api.setSettings({ accent: accentPicker.value });
  });

  $<HTMLInputElement>('username-input').addEventListener('change', (event) => {
    api.setSettings({ username: (event.target as HTMLInputElement).value });
  });

  $('screenshot-key').addEventListener('click', async () => {
    const say = (message: string) => { $('screenshot-key-note').textContent = message || SCREENSHOT_NOTE; };
    $('screenshot-key').textContent = 'Press a key…';
    const key = await pickKey(say);
    if (key) await api.setSettings({ screenshotKey: key });
    $('screenshot-key').textContent = chordLabel(key ?? current.screenshotKey);
  });
  $('screenshot-key-reset').addEventListener('click', () => { api.setSettings({ screenshotKey: DEFAULT_SCREENSHOT_KEY }); });
  $('screenshot-key-note').textContent = SCREENSHOT_NOTE;

  initProfileButtons();
  initUpdates();
  initAppMenu();
  initUninstall();
  initChannel();
  api.getVersion().then((v) => { $('app-version').textContent = `v${v}`; });
  return current;
}

// ---------- Appearance ----------

function themeCard(theme: { id: string; name: string; preview?: ThemeInfo['preview'] }, custom = false) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = `theme-card${current.theme === theme.id ? ' selected' : ''}`;
  card.setAttribute('aria-pressed', String(current.theme === theme.id));

  const swatch = document.createElement('div');
  swatch.className = 'theme-swatch';
  if (theme.preview) {
    const [bg, surface, accent, text] = theme.preview;
    swatch.style.background = bg;
    swatch.innerHTML = '<span class="sw-card"></span><span class="sw-line"></span><span class="sw-dot"></span>';
    (swatch.querySelector('.sw-card') as HTMLElement).style.background = surface;
    (swatch.querySelector('.sw-line') as HTMLElement).style.background = text;
    (swatch.querySelector('.sw-dot') as HTMLElement).style.background = accent;
  } else {
    swatch.classList.add('custom');
    swatch.textContent = '{ }';
  }

  const name = document.createElement('span');
  name.className = 'theme-name';
  name.textContent = theme.name;
  card.append(swatch, name);
  if (custom) card.title = 'Custom theme from your themes folder';
  card.addEventListener('click', () => api.setSettings({ theme: theme.id }));
  return card;
}

export async function renderSettingsPage(): Promise<void> {
  const customs = await api.listCustomThemes();
  $('theme-grid').replaceChildren(
    ...BUILT_IN_THEMES.map((t) => themeCard(t)),
    ...customs.map((t) => themeCard(t, true)),
  );
  // If the selected custom theme file was deleted, say so instead of silently showing OLED.
  $('theme-missing').hidden = !(current.theme.startsWith('custom:') && !customs.some((t) => t.id === current.theme));

  $<HTMLInputElement>('themed-icon').checked = current.themedIcon;
  $<HTMLInputElement>('store-curator').checked = current.storeCurator;
  if (navigator.userAgent.includes('Linux')) {
    api.getMenuStatus().then((res) => {
      $('themed-icon-menu-hint').hidden = !(res.ok && res.result.supported && !res.result.installed && current.themedIcon);
    });
  }
  const scale = $<HTMLSelectElement>('ui-scale');
  const scales = UI_SCALES.includes(current.uiScale) ? UI_SCALES : [...UI_SCALES, current.uiScale].sort((a, b) => a - b);
  scale.replaceChildren(...scales.map((s) => new Option(`${Math.round(s * 100)}%${s === 1 ? ' (default)' : ''}`, String(s), false, s === current.uiScale)));

  const accentToggle = $<HTMLInputElement>('accent-toggle');
  const accentPicker = $<HTMLInputElement>('accent-picker');
  accentToggle.checked = current.accent !== null;
  accentPicker.disabled = current.accent === null;
  accentPicker.value = current.accent ?? (getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2ee6c8');

  const username = $<HTMLInputElement>('username-input');
  if (document.activeElement !== username) username.value = current.username;
  $('screenshot-key').textContent = chordLabel(current.screenshotKey);
  $('screenshot-key-reset').hidden = current.screenshotKey === DEFAULT_SCREENSHOT_KEY;

  renderProfiles();
}

// ---------- Profiles ----------

function selectedProfile(): Profile {
  return current.profiles.find((p) => p.id === selectedProfileId) ?? resolveProfile(current, null);
}

function renderProfiles(): void {
  const profile = selectedProfile();
  selectedProfileId = profile.id;

  $('profile-tabs').replaceChildren(...current.profiles.map((p) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = `profile-tab${p.id === profile.id ? ' selected' : ''}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(p.id === profile.id));
    tab.textContent = p.name;
    if (p.id === current.defaultProfile) {
      const star = document.createElement('span');
      star.className = 'tab-default';
      star.textContent = '★';
      star.title = 'Default profile';
      tab.prepend(star);
    }
    tab.addEventListener('click', () => { selectedProfileId = p.id; renderProfiles(); });
    return tab;
  }));

  const nameInput = $<HTMLInputElement>('profile-name');
  nameInput.hidden = profile.builtIn;
  if (document.activeElement !== nameInput) nameInput.value = profile.name;
  $('profile-name-static').hidden = !profile.builtIn;
  $('profile-name-static').textContent = profile.name;
  $('profile-builtin').hidden = !profile.builtIn;
  $('profile-default').hidden = profile.id !== current.defaultProfile;
  $('profile-make-default').hidden = profile.id === current.defaultProfile;
  $('profile-delete').hidden = profile.builtIn;
  $('profile-description').textContent = profile.builtIn
    ? `${profile.description} Built-in profiles can't be changed. Hit Duplicate to make your own version.`
    : 'Your own profile. Changes apply to every game using it, including games that are open right now.';

  renderSettingsForm($('profile-form'), {
    values: profile.settings,
    disabled: profile.builtIn,
    onChange: async (key, value) => {
      const res = await api.updateProfile(profile.id, { settings: { [key]: value } });
      if (!res.ok) void tell(res.error);
    },
  });
}

function initProfileButtons(): void {
  $('profile-new').addEventListener('click', async () => {
    const res = await api.createProfile('', current.defaultProfile);
    if (res.ok) { selectedProfileId = res.result; renderProfiles(); } else void tell(res.error);
  });
  $('profile-duplicate').addEventListener('click', async () => {
    const source = selectedProfile();
    const res = await api.createProfile(`${source.name} copy`, source.id);
    if (res.ok) { selectedProfileId = res.result; renderProfiles(); } else void tell(res.error);
  });
  $('profile-make-default').addEventListener('click', () => api.setSettings({ defaultProfile: selectedProfile().id }));
  $('profile-delete').addEventListener('click', async () => {
    const profile = selectedProfile();
    if (!(await ask(`Delete the "${profile.name}" profile?`, { detail: 'Games using it will switch to your default profile.', confirm: 'Delete', danger: true }))) return;
    selectedProfileId = current.defaultProfile === profile.id ? 'enhanced' : current.defaultProfile;
    await api.deleteProfile(profile.id);
  });
  $<HTMLInputElement>('profile-name').addEventListener('change', (event) => {
    api.updateProfile(selectedProfile().id, { name: (event.target as HTMLInputElement).value });
  });
}

// ---------- Per-game dialog ----------

export interface GameConfig {
  profile: string | null;
  overrides: Partial<PlayerSettings>;
}

/** Settings for a game already in the library: every change saves right away. */
export async function openGameSettings(game: Game): Promise<void> {
  await openSettingsDialog({
    kicker: 'Game settings',
    title: game.title,
    config: { profile: game.profile, overrides: game.settings },
    username: game.username,
    save: (config) => api.setGameConfig(game.id, config).then(() => {}),
  });
}

/** Settings for a game that's about to be added: nothing is saved; resolves with the choice, or null if cancelled. */
export function chooseNewGameSettings(start: GameConfig, what: string): Promise<GameConfig | null> {
  return openSettingsDialog({ kicker: 'Settings for the game you\'re adding', title: what || 'New game', config: start });
}

function openSettingsDialog(opts: {
  kicker: string;
  title: string;
  config: GameConfig;
  username?: string | null; // existing games only: their own username (null = the one in Settings)
  save?: (config: GameConfig & { username: string | null }) => Promise<void>; // live mode; without it the dialog is a draft with Cancel / Use
}): Promise<GameConfig | null> {
  const dialog = $<HTMLDialogElement>('game-settings');
  const draft = !opts.save;
  let profileChoice: string | null = opts.config.profile;
  let overrides: Partial<PlayerSettings> = { ...opts.config.overrides };
  const profileSelect = $<HTMLSelectElement>('game-profile');
  let username: string | null = opts.username ?? null;
  const save = () => opts.save?.({ profile: profileChoice, overrides, username }) ?? Promise.resolve();

  // Per-game username (existing games only; a new game can get one once it's downloaded).
  const usernameInput = $<HTMLInputElement>('game-username');
  $('game-username-row').hidden = draft;
  usernameInput.value = username ?? '';
  const renderUsername = () => {
    const global = current.username;
    usernameInput.placeholder = global || 'Nobody';
    $('game-username-note').textContent = username
      ? 'This game sees you as this name. Clear it to use the username from Settings.'
      : `What this game sees as your Scratch username. Blank uses the one from Settings${global ? ` (${global})` : ''}.`;
  };
  let usernameTimer: number | undefined;
  usernameInput.oninput = () => {
    window.clearTimeout(usernameTimer);
    usernameTimer = window.setTimeout(async () => {
      username = usernameInput.value.trim() || null;
      await save();
      render();
    }, 400);
  };

  $('game-settings-kicker').textContent = opts.kicker;
  $('game-settings-title').textContent = opts.title;
  $('game-settings-live-note').hidden = draft;
  $('game-settings-cancel').hidden = !draft;
  $('game-settings-confirm').hidden = !draft;
  $('game-settings-reset').textContent = draft ? 'Clear changes' : 'Clear this game\'s changes';

  const render = () => {
    const profile = resolveProfile(current, profileChoice);
    fillProfileSelect(profileSelect, profileChoice, true);
    const values = effectiveSettings(profile.settings, overrides);
    const overridden = new Set(Object.keys(overrides) as (keyof PlayerSettings)[]);
    const changes = overridden.size + (username ? 1 : 0);
    renderUsername();
    $('game-settings-summary').textContent = changes
      ? `${changes} setting${changes === 1 ? '' : 's'} changed just for this game. Everything else follows ${profile.name}.`
      : `This game follows the ${profile.name} profile. Change anything below to adjust it just for this game.`;
    renderSettingsForm($('game-settings-form'), {
      values,
      defaults: profile.settings,
      defaultsLabel: profile.name,
      overridden,
      onChange: async (key, value) => {
        overrides = { ...overrides, [key]: value };
        // Matching the profile again removes the override, so the game keeps following the profile.
        if (profile.settings[key] === value) delete overrides[key];
        await save();
        render();
      },
      onReset: async (key) => {
        delete overrides[key];
        await save();
        render();
      },
    });
  };

  profileSelect.onchange = async () => {
    profileChoice = profileSelect.value || null;
    // Drop overrides that now match the new profile, so they don't show as changes for no reason.
    const profile = resolveProfile(current, profileChoice);
    for (const key of Object.keys(overrides) as (keyof PlayerSettings)[]) {
      if (profile.settings[key] === overrides[key]) delete overrides[key];
    }
    await save();
    render();
  };
  $('game-settings-reset').onclick = async () => {
    overrides = {};
    window.clearTimeout(usernameTimer);
    username = null;
    usernameInput.value = '';
    await save();
    render();
  };

  return new Promise((resolve) => {
    let result: GameConfig | null = null;
    $('game-settings-close').onclick = () => dialog.close();
    // A name typed just before closing still gets saved.
    dialog.addEventListener('close', () => {
      if (usernameTimer === undefined || draft) return;
      window.clearTimeout(usernameTimer);
      const typed = usernameInput.value.trim() || null;
      if (typed !== username) { username = typed; void save(); }
    }, { once: true });
    $('game-settings-cancel').onclick = () => dialog.close();
    $('game-settings-confirm').onclick = () => {
      result = { profile: profileChoice, overrides };
      dialog.close();
    };
    dialog.addEventListener('close', () => resolve(result), { once: true }); // ✕, Cancel, Esc or confirm
    render();
    dialog.showModal();
  });
}

// ---------- Updates ----------

let updateDismissed = false;

function setUpdateUi(text: string, canApply: boolean, busy = false) {
  $('update-status').textContent = text;
  $('update-apply').hidden = !canApply;
  $<HTMLButtonElement>('update-apply').disabled = busy;
  $<HTMLButtonElement>('update-check').disabled = busy;
}

export async function checkForUpdates(silent: boolean): Promise<void> {
  if (!silent) setUpdateUi('Checking for updates…', false, true);
  const res = await api.checkForUpdates();
  if (!res.ok) {
    setUpdateUi(res.error, false);
    return;
  }
  const info = res.result;
  if (!info.supported) {
    setUpdateUi(info.reason, false);
    return;
  }
  if (info.kind === 'auto') {
    // AppImage / Windows installer / .pacman .deb .rpm: electron-updater does the work; progress arrives as events.
    updateMode = 'auto';
    renderAutoState(info.state);
    return;
  }
  if (info.kind === 'release') {
    // Can't update itself (macOS, portable, tar.gz, Scoop, AUR): say how to update this install.
    updateMode = 'release';
    $('update-apply').textContent = info.command ? 'Copy command' : 'Download update';
    $('update-banner-button').textContent = info.command ? 'Copy command' : 'Download';
    // Scoop: up to date on the right package means nothing to run now, just how it'll go next time.
    const idle = info.command && !info.newer && !info.switching;
    const how = idle ? ` Scoop updates this copy: ${info.command}` : info.hint ? ` ${info.hint}${info.command ? ` ${info.command}` : ''}` : '';
    if (!info.newer) {
      setUpdateUi(`You're up to date (v${info.current}).${how}`, Boolean(info.command && info.switching));
      $('update-banner').hidden = true;
      return;
    }
    setUpdateUi(`Flagship v${info.latest} is out (you have v${info.current}).${how}`, true);
    showBanner(`🚩 Flagship v${info.latest} is out`);
    return;
  }
  showGitBranch(info.branch);
  if (info.behind === 0) {
    setUpdateUi(`You're up to date (${info.branch} @ ${info.current}).`, false);
    $('update-banner').hidden = true;
    return;
  }
  const what = `${info.behind} new update${info.behind === 1 ? '' : 's'} on ${info.branch}`;
  const latest = info.latestMessage ? `: "${info.latestMessage}"` : '';
  setUpdateUi(`${what}${latest}.`, true);
  showBanner(`🚩 ${what}${latest}`);
}

let updateMode: 'git' | 'release' | 'auto' = 'git';

/** Turns the auto-updater's state into the banner + settings text. */
function renderAutoState(state: UpdateState): void {
  const v = state.version ? `v${state.version}` : 'the update';
  const needsPassword = state.kind === 'system';
  const button = $<HTMLButtonElement>('update-banner-button');
  const apply = $<HTMLButtonElement>('update-apply');
  button.hidden = false;
  button.disabled = false;
  switch (state.phase) {
    case 'idle':
    case 'checking':
      setUpdateUi('Checking for updates…', false, true);
      return;
    case 'none':
      setUpdateUi(`You're up to date (v${state.current}).`, false);
      $('update-banner').hidden = true;
      return;
    case 'available':
      apply.textContent = 'Update';
      button.textContent = 'Update';
      setUpdateUi(`Flagship ${v} is out (you have v${state.current}). It downloads when you click Update${needsPassword ? ', then installing asks for your password' : ', then installs when you close Flagship'}.`, true);
      showBanner(`🚩 Flagship ${v} is out`);
      return;
    case 'downloading':
      setUpdateUi(`Downloading Flagship ${v}… ${state.percent ?? 0}%`, false, true);
      button.hidden = true;
      showBanner(`⬇️ Downloading Flagship ${v}… ${state.percent ?? 0}%`);
      return;
    case 'ready':
      if (needsPassword) {
        apply.textContent = 'Install (asks for password)';
        button.textContent = 'Install';
        setUpdateUi(`Flagship ${v} is downloaded. Installing it needs your password, then Flagship restarts.`, true);
        showBanner(`🚩 Flagship ${v} is ready to install`);
      } else {
        apply.textContent = 'Restart & update';
        button.textContent = 'Restart now';
        setUpdateUi(`Flagship ${v} is ready. It installs automatically when you close Flagship, or restart now.`, true);
        showBanner(`🚩 Flagship ${v} is ready: it installs when you close Flagship`);
      }
      return;
    case 'installing':
      setUpdateUi(needsPassword ? 'Installing… enter your password in the popup.' : 'Installing and restarting…', false, true);
      button.disabled = true;
      $('update-banner-text').textContent = needsPassword ? 'Installing… enter your password in the popup' : 'Installing…';
      return;
    case 'error':
      setUpdateUi(state.error ?? 'Update failed.', false);
      $('update-banner').hidden = true; // don't nag; the details are in Settings
      return;
  }
}

function showBanner(text: string) {
  if (updateDismissed) return;
  $('update-banner-text').textContent = text;
  $('update-banner').hidden = false;
}

async function applyUpdate(): Promise<void> {
  if (updateMode !== 'git') {
    // release: opens the download page · auto: installs + restarts (progress arrives via onUpdateState)
    const res = await api.applyUpdate();
    if (!res.ok) setUpdateUi(res.error, true);
    else if ((res.result as { copied?: boolean } | null)?.copied) {
      const copied = 'Copied! Close Flagship, paste it into PowerShell and press Enter.';
      setUpdateUi(copied, true);
      $('update-banner-text').textContent = copied;
    }
    return;
  }
  setUpdateUi('Starting update…', true, true);
  $('update-banner').hidden = false;
  $('update-banner-text').textContent = 'Updating…';
  $<HTMLButtonElement>('update-banner-button').disabled = true;
  const res = await api.applyUpdate();
  if (!res.ok) {
    setUpdateUi(res.error, true);
    $('update-banner-text').textContent = `Update failed: ${res.error}`;
    $<HTMLButtonElement>('update-banner-button').disabled = false;
  }
  // On success the app restarts by itself.
}

function initUpdates(): void {
  api.onUpdateProgress((stage) => {
    setUpdateUi(`${stage}…`, true, true);
    $('update-banner-text').textContent = `${stage}…`;
  });
  api.onUpdateState((state) => {
    updateMode = 'auto';
    renderAutoState(state);
  });
  const autoDownload = $<HTMLInputElement>('update-auto-download');
  autoDownload.checked = current.autoDownloadUpdates;
  api.onSettingsChanged((s) => (autoDownload.checked = s.autoDownloadUpdates));
  autoDownload.addEventListener('change', async () => {
    current = await api.setSettings({ autoDownloadUpdates: autoDownload.checked });
    if (autoDownload.checked && updateMode === 'auto') checkForUpdates(false); // grab one that's waiting
  });
  $('update-check').addEventListener('click', () => checkForUpdates(false));
  // Long sessions (e.g. big picture left running) still pick up updates.
  setInterval(() => checkForUpdates(true), 6 * 60 * 60 * 1000);
  $('update-apply').addEventListener('click', applyUpdate);
  $('update-banner-button').addEventListener('click', applyUpdate);
  $('update-banner-dismiss').addEventListener('click', () => {
    updateDismissed = true;
    $('update-banner').hidden = true;
  });
}

// ---------- App menu shortcut ----------

function showMenuStatus(res: Awaited<ReturnType<typeof api.getMenuStatus>>): void {
  const add = $<HTMLButtonElement>('menu-add');
  const remove = $<HTMLButtonElement>('menu-remove');
  const text = $('menu-status');
  add.hidden = true;
  remove.hidden = true;
  if (!res.ok) { text.textContent = res.error; add.hidden = false; return; }
  const s = res.result;
  if (!s.supported) { text.textContent = s.reason; return; }
  if (!s.installed) {
    text.textContent = 'Add Flagship to your app menu so you can open it like any other app.';
    add.hidden = false;
    add.textContent = 'Add to app menu';
  } else if (s.stale) {
    text.textContent = 'Your app menu shortcut points to an old location (did you move the Flagship folder?). Fix it to open this copy.';
    add.hidden = false;
    add.textContent = 'Fix shortcut';
    remove.hidden = false;
  } else {
    text.textContent = 'Flagship is in your app menu. ✓';
    remove.hidden = false;
  }
}

function initAppMenu(): void {
  api.getMenuStatus().then(showMenuStatus);
  $('menu-add').addEventListener('click', async () => showMenuStatus(await api.addToMenu()));
  $('menu-remove').addEventListener('click', async () => showMenuStatus(await api.removeFromMenu()));
}

// ---------- Uninstall ----------

function initUninstall(): void {
  const dialog = $<HTMLDialogElement>('uninstall-dialog');
  const confirmButton = $<HTMLButtonElement>('uninstall-confirm');
  const deleteData = $<HTMLInputElement>('uninstall-delete-data');
  const error = $('uninstall-error');

  $('uninstall-open').addEventListener('click', async () => {
    const plan = await api.uninstallPlan();
    $('uninstall-summary').textContent = plan.summary;
    $('uninstall-manual-row').hidden = !plan.manual || plan.mode === 'run';
    $('uninstall-manual').textContent = plan.manual ?? '';
    $('uninstall-data-path').textContent = plan.dataFolder;
    deleteData.checked = false;
    error.hidden = true;
    confirmButton.hidden = plan.mode !== 'run';
    confirmButton.disabled = false;
    confirmButton.textContent = 'Uninstall';
    deleteData.hidden = plan.mode !== 'run';
    $('uninstall-data-label').textContent = plan.mode === 'run'
      ? 'Also delete my library, notes, screenshots, saves and settings'
      : 'Your library, notes, screenshots and settings are kept here. Delete this folder too if you want them gone:';
    $('uninstall-cancel').textContent = plan.mode === 'run' ? 'Cancel' : 'Close';
    dialog.showModal();
  });

  const close = () => dialog.close();
  $('uninstall-close').addEventListener('click', close);
  $('uninstall-cancel').addEventListener('click', close);
  $('uninstall-show-data').addEventListener('click', () => api.showDataFolder());
  $('uninstall-copy').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('uninstall-manual').textContent ?? '');
    $('uninstall-copy').textContent = 'Copied!';
    setTimeout(() => ($('uninstall-copy').textContent = 'Copy'), 1500);
  });
  confirmButton.addEventListener('click', async () => {
    if (deleteData.checked && !(await ask('Delete your whole library, notes, screenshots and settings?', { detail: "This can't be undone.", confirm: 'Delete everything', danger: true }))) return;
    confirmButton.disabled = true;
    confirmButton.textContent = 'Uninstalling…';
    error.hidden = true;
    const res = await api.uninstall(deleteData.checked);
    // On success Flagship quits, so we only get here on failure.
    if (!res.ok) {
      error.textContent = res.error;
      error.hidden = false;
      confirmButton.disabled = false;
      confirmButton.textContent = 'Uninstall';
    }
  });
}

// ---------- Update channel ----------
// Installed copies: Beta also takes pre-releases (a test build of every change pushed to the beta branch).
// Git clones: the channel is the branch, main = Stable, beta = Beta.

let installKind: Awaited<ReturnType<typeof api.installKind>> = 'manual';
let appVersion = '';
let gitBranch = '';

const CHANNEL_HINTS: Record<UpdateChannel, string> = {
  stable: 'Tested releases only.',
  beta: 'A test build of every change, about 15 minutes after it\'s made. Newer, but can be buggy.',
};

function channelSelect(): HTMLSelectElement {
  return $<HTMLSelectElement>('update-channel');
}

function showGitBranch(branch: string): void {
  gitBranch = branch;
  const select = channelSelect();
  const known = branch === 'main' || branch === 'beta';
  const other = select.querySelector<HTMLOptionElement>('option[value="other"]')!;
  other.hidden = known;
  other.textContent = `Other branch (${branch})`;
  select.value = branch === 'main' ? 'stable' : branch === 'beta' ? 'beta' : 'other';
  $('update-channel-hint').textContent = known
    ? `${CHANNEL_HINTS[select.value as UpdateChannel]} This copy follows the ${branch} branch; switching restarts Flagship.`
    : `This copy is on the "${branch}" branch. Pick Stable or Beta to switch to main or beta.`;
}

function renderChannel(): void {
  if (installKind === 'git') return; // shown from the git check instead
  const value = effectiveChannel(current.updateChannel, appVersion);
  channelSelect().value = value;
  let hint = CHANNEL_HINTS[value];
  if (value === 'stable' && appVersion.includes('-')) {
    hint += ` You're on a beta (v${appVersion}), so you'll move to the next stable release when it's out, or use Back to stable now.`;
  }
  $('update-channel-hint').textContent = hint;
}

async function initChannel(): Promise<void> {
  [installKind, appVersion] = await Promise.all([api.installKind(), api.getVersion()]);
  // Only copies that update themselves (AppImage, Windows installer, .deb/.rpm/.pacman) download anything.
  $('auto-download-row').hidden = !['appimage', 'nsis', 'system'].includes(installKind);
  renderChannel();
  api.onSettingsChanged((settings) => {
    current = settings;
    renderChannel();
  });

  // Beta builds only. (Git clones go back by picking Stable, which switches to main right away.)
  $('downgrade-row').hidden = !appVersion.includes('-') || installKind === 'git';
  $('downgrade').addEventListener('click', async () => {
    if (!(await ask('Go back to the last stable release now?', { detail: "Your library and settings are backed up first, and you'll be on the Stable channel from now on.", confirm: 'Go back to stable' }))) return;
    const button = $<HTMLButtonElement>('downgrade');
    button.disabled = true;
    $('downgrade-hint').textContent = 'Finding the last stable release…';
    const res = await api.downgrade();
    button.disabled = false;
    if (!res.ok) {
      $('downgrade-hint').textContent = res.error;
      return;
    }
    const { mode, version, backup, command } = res.result;
    const backedUp = ` (Backup: ${backup})`;
    $('downgrade-hint').textContent = mode === 'scoop'
      ? `Close Flagship, then run this in PowerShell: ${command}${backedUp}`
      : mode === 'auto'
      ? `Downloading v${version}… it installs when you close Flagship, or click Restart now when it's ready.${backedUp}`
      : command
        ? `Opened the v${version} download. Download the .rpm, then run: ${command}${backedUp}`
        : `Opened the v${version} download page: install it like you installed this copy.${backedUp}`;
  });

  channelSelect().addEventListener('change', async () => {
    const choice = channelSelect().value as UpdateChannel;
    if (installKind !== 'git') {
      await api.setSettings({ updateChannel: choice });
      checkForUpdates(false);
      return;
    }
    const branch = choice === 'stable' ? 'main' : 'beta';
    if (!(await ask(`Switch this copy to the ${branch} branch?`, { detail: 'Flagship rebuilds and restarts (takes a minute).', confirm: 'Switch' }))) {
      showGitBranch(gitBranch);
      return;
    }
    channelSelect().disabled = true;
    setUpdateUi(`Switching to ${branch}…`, false, true);
    const res = await api.switchBranch(branch);
    if (!res.ok) {
      channelSelect().disabled = false;
      setUpdateUi(res.error, false);
      showGitBranch(gitBranch);
    }
    // On success Flagship restarts.
  });
}
