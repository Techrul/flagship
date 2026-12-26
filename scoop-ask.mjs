// Asks the running app what it would tell a Scoop user, on each channel.
const pages = await (await fetch('http://127.0.0.1:9333/json')).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let n = 0;
const run = (expression) => new Promise((resolve) => { const id = ++n; ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id === id) resolve(m.result.result?.value ?? JSON.stringify(m.result)); }); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
for (const c of ['beta', 'stable']) {
  console.log(`  app says on ${c}:`, await run(`(async () => { await flagship.setSettings({ updateChannel: '${c}' }); const r = await flagship.checkForUpdates(); return JSON.stringify([r.result?.current, r.result?.latest, r.result?.newer, r.result?.switching, r.result?.command ?? r.error]); })()`));
}
console.log('  uninstall:', await run(`flagship.uninstallPlan().then((p) => p.manual)`));
ws.close();
