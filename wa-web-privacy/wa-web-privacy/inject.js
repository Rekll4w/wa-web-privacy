// Roda no contexto da página (world: MAIN). Melhor esforço: depende de módulos internos do WhatsApp Web.
// Nomes de módulos/funções vêm do selectors.json (atualizável online). Veja "[WA Web Privacy]" no console (F12).
(() => {
  let cfg = {};
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.wah) cfg = e.data.wah;
  });

  function wrap(mod, fnName, ruleKey, modName) {
    const orig = mod[fnName];
    if (typeof orig !== 'function' || orig.__wah) return;
    const wrapped = function (...args) {
      if (cfg[ruleKey]) return Promise.resolve();
      return orig.apply(this, args);
    };
    wrapped.__wah = true;
    try { mod[fnName] = wrapped; }
    catch { try { Object.defineProperty(mod, fnName, { value: wrapped, configurable: true, writable: true }); } catch { return; } }
    if (mod[fnName] === wrapped) console.info('[WA Web Privacy] interceptado:', modName + '.' + fnName);
  }

  function scan() {
    if (!cfg.hooks || !cfg.modules) return;
    let req, map, filter;
    try { filter = new RegExp(cfg.modules, 'i'); req = window.require; map = req && req('__debug') && req('__debug').modulesMap; } catch { return; }
    if (!map) return;
    for (const modName of Object.keys(map)) {
      if (!filter.test(modName)) continue;
      let mod;
      try { mod = req(modName); } catch { continue; }
      if (!mod) continue;
      for (const [ruleKey, fns] of Object.entries(cfg.hooks)) {
        for (const fn of fns) if (fn in mod) wrap(mod, fn, ruleKey, modName);
      }
    }
  }

  setInterval(scan, 10000);
})();
