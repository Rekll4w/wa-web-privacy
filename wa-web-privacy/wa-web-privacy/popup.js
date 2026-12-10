const $ = (s) => document.querySelector(s);
const power = $('#power');
const blurVal = $('#blurVal');

function setPower(on) {
  document.body.classList.toggle('off', !on);
  power.setAttribute('aria-pressed', String(on));
  $('#state').textContent = on ? 'ativa' : 'desativada';
}

chrome.storage.sync.get(DEFAULTS).then((s) => {
  setPower(!!s.enabled);
  blurVal.textContent = s.blur + 'px';
  document.querySelectorAll('[data-key]').forEach((el) => {
    const key = el.dataset.key;
    if (el.type === 'checkbox') el.checked = !!s[key]; else el.value = s[key];
    el.addEventListener('input', () => {
      const value = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value.trim();
      if (key === 'blur') blurVal.textContent = value + 'px';
      chrome.storage.sync.set({ [key]: value });
    });
  });
});

// Botão liga/desliga (também reage ao atalho Alt+H)
power.addEventListener('click', async () => {
  const { enabled } = await chrome.storage.sync.get({ enabled: true });
  chrome.storage.sync.set({ enabled: !enabled });
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.enabled) setPower(!!changes.enabled.newValue);
  if (area === 'local') renderStatus();
});

async function renderStatus() {
  const s = await chrome.storage.local.get(['remote', 'bundled', 'lastCheck', 'lastError', 'broken']);
  const version = Math.max(s.remote ? s.remote.version : 0, s.bundled ? s.bundled.version : 0);
  let text = `Seletores v${version}`;
  if (s.lastCheck) text += ` · verificado em ${new Date(s.lastCheck).toLocaleString('pt-BR')}`;
  if (s.lastError) text += ` · erro: ${s.lastError}`;
  $('#status').textContent = text;
  const broken = s.broken || [];
  $('#warn').hidden = !broken.length;
  $('#warn').textContent = `⚠ Possivelmente desatualizados: ${broken.join(', ')}. Atualize o selectors.json online.`;
}

$('#update').addEventListener('click', async () => {
  $('#status').textContent = 'Atualizando…';
  await chrome.runtime.sendMessage({ type: 'update-now' });
  renderStatus();
});
renderStatus();

// Diagnóstico da aba ativa
$('#diag').addEventListener('click', async () => {
  const out = $('#diagOut'); out.hidden = false; $('#copy').hidden = true;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/web\.whatsapp\.com/.test(tab.url || '')) { out.textContent = 'Abra o WhatsApp Web nesta aba e tente de novo.'; return; }
  try {
    const r = await chrome.tabs.sendMessage(tab.id, { type: 'diag' });
    out.textContent = JSON.stringify(r, null, 2).replace(/\\n/g, '\n');
    $('#copy').hidden = false;
  } catch {
    out.textContent = 'A aba não respondeu: a extensão não está ativa nela.\nRecarregue a página do WhatsApp Web (F5) e tente de novo.';
  }
});
$('#copy').addEventListener('click', () => navigator.clipboard.writeText($('#diagOut').textContent));
