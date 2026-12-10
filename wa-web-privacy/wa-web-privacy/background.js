importScripts('defaults.js');

const ALARM = 'wah-update';

async function loadBundled() {
  const res = await fetch(chrome.runtime.getURL('selectors.json'));
  await chrome.storage.local.set({ bundled: await res.json() });
}

function validShape(d) {
  return d && typeof d.version === 'number' && d.selectors && typeof d.selectors === 'object' &&
    Object.values(d.selectors).every(def =>
      def && Array.isArray(def.rules) &&
      def.rules.every(r => typeof r.scope === 'string' && (r.targets === undefined || Array.isArray(r.targets))));
}

async function update() {
  const { selectorsUrl } = await chrome.storage.sync.get({ selectorsUrl: '' });
  if (!selectorsUrl) return;
  try {
    const res = await fetch(selectorsUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!validShape(data)) throw new Error('formato inválido');
    await chrome.storage.local.set({ remote: data, lastError: '', lastCheck: Date.now() });
  } catch (e) {
    await chrome.storage.local.set({ lastError: String(e.message || e), lastCheck: Date.now() });
  }
}

loadBundled().catch(() => {});

function schedule() { chrome.alarms.create(ALARM, { periodInMinutes: 360 }); }

chrome.runtime.onInstalled.addListener(async () => { await loadBundled(); schedule(); update(); });
chrome.runtime.onStartup.addListener(async () => { await loadBundled(); schedule(); update(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARM) update(); });
chrome.storage.onChanged.addListener((c, area) => { if (area === 'sync' && c.selectorsUrl) update(); });

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'update-now') {
    update().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === 'broken' && sender.tab) {
    chrome.action.setBadgeBackgroundColor({ color: '#d93025', tabId: sender.tab.id });
    chrome.action.setBadgeText({ text: msg.count ? '!' : '', tabId: sender.tab.id });
  }
});
