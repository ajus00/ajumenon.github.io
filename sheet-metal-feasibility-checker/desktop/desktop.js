// Loaded before the app's own code. APP is set by server.go.
{
  const post = (path, body) => fetch(path, { method: 'POST', headers: { 'X-App': '1' }, body });
  if (APP.window) {
    // the app has its own "Save as" window, and sources open in the user's browser
    window.smfDesktop = {
      opened: APP.opened,
      async save({ filename, data }) {
        const r = await post('api/save?name=' + encodeURIComponent(filename), data);
        if (!r.ok) throw Object.assign(new Error(await r.text()), { code: 'failed' });
        const a = await r.json();
        if (a.cancelled) throw Object.assign(new Error('cancelled'), { code: 'declined' });
        if (a.error) throw Object.assign(new Error(a.error), { code: 'failed' });
        return a.path;
      },
    };
    document.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (a && a.origin !== location.origin && /^https?:$/.test(a.protocol)) { e.preventDefault(); post('api/link', a.href); }
    }, true);
  } else {
    // in a browser window: files download as usual, and the program ends when this page closes
    window.smfDesktop = { opened: APP.opened };
    fetch('api/alive').then(r => r.text()).catch(() => {});
  }
  // SheetMetalChecker.exe --self-test: go through the sample tray, save the strip and the die, report
  if (APP.selfTest) window.addEventListener('load', async () => {
    const $ = q => document.querySelector(q), text = q => $(q).textContent, out = { agent: navigator.userAgent, errors: [] };
    window.addEventListener('error', e => out.errors.push(e.message)); window.addEventListener('unhandledrejection', e => out.errors.push(String(e.reason)));
    const until = async (what, f, ms = 90000) => { for (const t = Date.now(); !f();) { if (Date.now() - t > ms) throw new Error('waited too long for ' + what); await new Promise(r => setTimeout(r, 100)); } };
    try {
      const t = performance.now(); await until('the die', () => !$('#die').hidden && !$('#dieBody').hidden); out.ready_ms = Math.round(performance.now() - t);
      Object.assign(out, { file: $('#sampleNote').textContent, strip: text('#stripTitle'), die: text('#dieTitle'), lead: text('#dieLead'), view3d: !!$('#dieView canvas') && $('#dieNoView').hidden, font: document.fonts.check('17px Inter'), view: [innerWidth, innerHeight, devicePixelRatio], screen: [screen.width, screen.height] });
      out.saved = []; for (const [bar, kind] of [['#stripBody .actions', 'strip'], ['#dieBody .actions', 'die'], ['#dlButtons', 'report']]) {
        const note = bar === '#dlButtons' ? $('#dlMsg') : $(bar + ' [data-msg]'); note.textContent = ''; $(`${bar} [data-dl=${kind}]`).click(); await until('saving the ' + kind, () => note.textContent, 30000); out.saved.push(note.textContent);
      }
    } catch (e) { out.errors.push(e.message); }
    post('api/self-test', JSON.stringify(out));
  });
}
