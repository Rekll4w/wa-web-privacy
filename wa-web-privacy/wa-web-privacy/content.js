const root = document.documentElement;
let cfg = { ...DEFAULTS };
let store = {};          // { remote, bundled }
let lastBroken = [];

const styleEl = document.createElement('style');
styleEl.id = 'wah-style';
(document.head || root).appendChild(styleEl);

// Usa os seletores mais novos entre o arquivo online (remote) e o incluído na extensão (bundled)
function pickSelectors() {
  const { remote, bundled } = store;
  if (remote && (!bundled || remote.version >= bundled.version)) return remote;
  return bundled;
}

// Seletores vindos da internet são validados antes de virarem CSS
const BAD = /[{};@]|url\(/i;
function valid(sel) {
  if (typeof sel !== 'string' || !sel.trim() || BAD.test(sel)) return false;
  try { document.querySelector(sel); return true; } catch { return false; }
}
const join = (scope, t = '') => `${scope} ${t}`.trim();

function build() {
  const data = pickSelectors();
  const blur = [], reveal = [];
  if (data && data.selectors && cfg.enabled) {
    for (const [key, def] of Object.entries(data.selectors)) {
      if (!cfg[key]) continue;
      for (const { scope, targets = [''] } of def.rules || []) {
        if (!valid(scope)) continue;
        for (const t of targets) {
          const base = join(scope, t);
          if (!valid(base)) continue;
          blur.push(base);
          reveal.push(join(scope + ':hover', t));
        }
      }
    }
  }
  let css = '';
  if (blur.length) css += `${blur.join(',')}{filter:blur(${cfg.blur}px);transition:filter .15s ease}`;
  if (cfg.hover && reveal.length) css += `${reveal.join(',')}{filter:none}`;
  css += 'html.wah-away #app{filter:blur(20px)!important;transition:filter .15s ease}';
  styleEl.textContent = css;
  console.info('[WA Web Privacy] ativo · seletores v' + (data ? data.version : '?') + ' · ' + blur.length + ' regras');

  // envia opções de privacidade e nomes de funções (hooks) para o inject.js
  window.postMessage({ wah: {
    hideOnline: cfg.enabled && cfg.hideOnline, hideTyping: cfg.enabled && cfg.hideTyping, hideRead: cfg.enabled && cfg.hideRead,
    hooks: data && data.hooks, modules: data && data.modules
  } }, '*');
}

// Aviso quando um grupo de seletores deixou de encontrar elementos com a tela visível
function health() {
  const data = pickSelectors();
  if (!data || !data.selectors || !cfg.enabled) return;
  const q = (s) => { try { return document.querySelector(s); } catch { return null; } };
  const broken = [];
  for (const [key, def] of Object.entries(data.selectors)) {
    if (!cfg[key] || !def.probe || !q(def.probe)) continue;
    const hit = (def.rules || []).some(({ scope, targets = [''] }) => targets.some(t => q(join(scope, t))));
    if (!hit) broken.push(key);
  }
  const confirmed = broken.filter(k => lastBroken.includes(k)); // 2 verificações seguidas
  lastBroken = broken;
  chrome.storage.local.set({ broken: confirmed });
  chrome.runtime.sendMessage({ type: 'broken', count: confirmed.length }).catch(() => {});
}

chrome.storage.sync.get(DEFAULTS).then((s) => { cfg = s; build(); });
chrome.storage.local.get(['remote', 'bundled']).then((s) => { store = s; build(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync') for (const [k, v] of Object.entries(changes)) cfg[k] = v.newValue;
  if (area === 'local') for (const k of ['remote', 'bundled']) if (changes[k]) store[k] = changes[k].newValue;
  build();
});
setInterval(health, 15000);

// Janela sem foco: desfoca tudo
window.addEventListener('blur', () => { if (cfg.enabled && cfg.unfocus) root.classList.add('wah-away'); });
window.addEventListener('focus', () => root.classList.remove('wah-away'));

// Alt+H liga/desliga
window.addEventListener('keydown', (e) => {
  if (e.altKey && e.key.toLowerCase() === 'h') chrome.storage.sync.set({ enabled: !cfg.enabled });
});

// ---------- Detecta o painel da conversa aberta ----------
// Marca o painel com [data-wah-main] e o cabeçalho com [data-wah-header]; o selectors.json usa esses marcadores.
function pickComposer() {
  let best = null, bw = 0;
  for (const el of document.querySelectorAll('[contenteditable]:not([contenteditable="false"])')) {
    if (el.closest('#side, #pane-side')) continue;           // ignora a busca da lista de conversas
    const w = el.getBoundingClientRect().width;
    if (w > bw) { best = el; bw = w; }
  }
  return best;
}

function setMark(name, el) {
  document.querySelectorAll(`[${name}]`).forEach(n => { if (n !== el) n.removeAttribute(name); });
  if (el && !el.hasAttribute(name)) el.setAttribute(name, '');
}

function mark() {
  let main = document.querySelector('#main');
  if (!main) {
    let el = pickComposer();
    while (el && el.parentElement && el.offsetHeight < innerHeight * 0.85) el = el.parentElement;
    main = el && el !== document.body && el !== root ? el : null;
    if (main && main.querySelector('#pane-side')) main = null; // nunca marcar a coluna da lista
  }
  const header = main && (main.querySelector('header') || main.firstElementChild);
  setMark('data-wah-main', main);
  setMark('data-wah-header', header);
}

let markTimer = 0;
new MutationObserver(() => {
  if (!markTimer) markTimer = setTimeout(() => { markTimer = 0; mark(); }, 300);
}).observe(root, { childList: true, subtree: true });
mark();

// ---------- Diagnóstico (usado pelo botão do popup) ----------
function skeleton(el, d = 0, max = 7) {
  if (!el || d > max) return '';
  const attrs = ['role', 'data-testid', 'dir', 'title', 'aria-label', 'aria-colindex', 'tabindex']
    .filter(a => el.hasAttribute(a))
    .map(a => (a === 'title' || a === 'aria-label') ? a : `${a}="${el.getAttribute(a)}"`).join(' ');
  const kids = [...el.children].slice(0, 5).map(c => skeleton(c, d + 1, max)).join('');
  return `${'  '.repeat(d)}<${el.tagName.toLowerCase()}${attrs ? ' ' + attrs : ''}>\n${kids}`;
}

function diagnose() {
  const data = pickSelectors();
  const count = (s) => { try { return document.querySelectorAll(s).length; } catch { return -1; } };
  const groups = {};
  for (const [key, def] of Object.entries((data && data.selectors) || {})) {
    groups[key] = {
      ligado: !!cfg[key],
      rules: (def.rules || []).map(({ scope, targets = [''] }) => `${scope} → ${targets.map(t => count(join(scope, t))).join('/')}`)
    };
  }
  const pane = document.querySelector('#pane-side');
  const row = pane && (pane.querySelector('[role="listitem"],[role="row"],[data-testid="cell-frame-container"]') ||
    (() => { const i = pane.querySelector('img'); return i && (i.closest('[tabindex]') || i.parentElement.parentElement.parentElement); })());
  const main = document.querySelector('[data-wah-main]');
  const msg = main && main.querySelector('.message-in, .message-out, [data-id], [role="row"]');
  return {
    extensaoAtiva: cfg.enabled, seletoresVersao: data ? data.version : null,
    fonte: store.remote && data === store.remote ? 'online' : (store.bundled ? 'incluida' : 'nenhuma'),
    cssChars: styleEl.textContent.length, paneSide: !!pane, 
    marcadores: { main: !!main, header: !!document.querySelector('[data-wah-header]') },
    grupos: groups, estruturaConversa: skeleton(row), estruturaPainel: skeleton(main, 0, 3), estruturaMensagem: skeleton(msg)
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'diag') sendResponse(diagnose());
});
