// Opslag, reservekopie, offline gebruik en installatiehulp van de Hyrox website-app.
// Alles blijft op dit toestel: er gaat niets naar een server.
(() => {
  const FIRST = {'settings/app': {division: 'women', raceDate: '2027-04-01', place: 'Rotterdam Ahoy', partner: '', goal: 0, base: 0}};
  const subs = [], bus = 'BroadcastChannel' in window ? new BroadcastChannel('hyrox') : null;
  let D = {}, link = null, ready = null;

  /* IndexedDB: één record per training, meting of instelling */
  const open = () => link ||= new Promise((ok, no) => {
    const q = indexedDB.open('hyrox', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('docs');
    q.onsuccess = () => { q.result.onclose = q.result.onversionchange = () => { link = null; }; ok(q.result); };
    q.onerror = () => { link = null; no(q.error); };
  });
  const tx = async (mode, work, again = true) => {
    try {
      const db = await open();
      return await new Promise((ok, no) => {
        const t = db.transaction('docs', mode, {durability: 'strict'}), r = work(t.objectStore('docs'));
        t.oncomplete = () => ok(r); t.onabort = t.onerror = () => no(t.error);
      });
    } catch (e) { // iOS verbreekt de verbinding soms op de achtergrond: één keer opnieuw
      link = null; if (again && e?.name !== 'QuotaExceededError') return tx(mode, work, false); throw e;
    }
  };
  const readAll = async () => {
    const r = await tx('readonly', s => [s.getAllKeys(), s.getAll()]), o = {};
    r[0].result.forEach((k, i) => o[k] = r[1].result[i]);
    D = {...FIRST, ...o};
  };
  const shot = c => ({docs: Object.keys(D).filter(k => k.startsWith(c + '/')).map(k => ({id: k.slice(c.length + 1), exists: true, data: () => D[k]})), metadata: {fromCache: false, hasPendingWrites: false}});
  const tell = c => { for (const [name, fn] of subs) if (!c || name === c) fn(shot(name)); };
  const write = async (path, value) => {
    const v = value && JSON.parse(JSON.stringify(value));
    try { await tx('readwrite', s => { v ? s.put(v, path) : s.delete(path); }); } catch (e) { throw {code: 'unavailable', message: String(e)}; }
    if (v) D[path] = v; else delete D[path];
    bus?.postMessage(1); tell(path.split('/')[0]);
  };
  if (bus) bus.onmessage = () => readAll().then(() => tell(), () => {});

  const db = {doc: p => ({set: d => write(p, d), delete: () => write(p, null)}), collection: c => ({onSnapshot: fn => { subs.push([c, fn]); setTimeout(() => fn(shot(c)), 0); }})};
  window.hyroxApp = 'web';
  window.claude = {use: async n => { if (n !== 'db') return null; await (ready ||= readAll()); navigator.storage?.persist?.().catch(() => {}); return db; }};

  /* Reservekopie */
  window.hyroxWeb = {
    last(d) { try { if (d) localStorage.setItem('hx-copy', d); return localStorage.getItem('hx-copy') || ''; } catch { return ''; } },
    async replace(o) { await tx('readwrite', s => { s.clear(); for (const k in o) s.put(o[k], k); }); await readAll(); bus?.postMessage(1); tell(); },
    async save(text, name) {
      const f = new File([text], name, {type: 'application/json'});
      if (navigator.maxTouchPoints > 0 && navigator.canShare?.({files: [f]})) {
        try { await navigator.share({files: [f]}); return true; } catch (e) { if (e?.name === 'AbortError') return false; }
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
    },
    pick(fn) {
      document.getElementById('hx-file')?.remove();
      const i = document.createElement('input'); i.type = 'file'; i.id = 'hx-file'; i.accept = '.json,application/json'; i.hidden = true;
      i.onchange = async () => { const f = i.files[0]; i.remove(); if (f) fn(f.size < 2e7 ? await f.text().catch(() => '') : ''); };
      document.body.append(i); i.click();
    }
  };

  /* Offline en updates: een nieuwe versie gaat in zodra de app even naar de achtergrond gaat */
  if ('serviceWorker' in navigator) {
    let had = !!navigator.serviceWorker.controller, reg, fresh = false;
    navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(r => reg = r, () => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { fresh ||= had; had = true; });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return void reg?.update().catch(() => {});
      if (fresh && !document.querySelector('dialog[open]') && document.getElementById('live')?.hidden) location.reload();
    });
  }

  /* In Safari op de iPhone eerst uitleggen hoe de app op het beginscherm komt */
  const home = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (home && navigator.maxTouchPoints) {
    const el = document.documentElement, vv = window.visualViewport; el.classList.add('home');
    if (vv) { // het invoerscherm eindigt boven het toetsenbord
      let most = vv.height;
      vv.addEventListener('resize', () => {
        most = Math.max(most, vv.height); const kb = most - vv.height, on = kb > 120;
        el.classList.toggle('kb', on); el.style.setProperty('--kb', on ? kb + 'px' : '0px');
        if (on) requestAnimationFrame(() => { scrollTo(0, 0); document.activeElement?.scrollIntoView?.({block: 'nearest'}); });
      });
    }
  }
  addEventListener('DOMContentLoaded', () => {
    if (home || !('standalone' in navigator) || !navigator.maxTouchPoints || sessionStorage.getItem('hx-hier')) return;
    const b = document.createElement('section'); b.id = 'install'; b.setAttribute('aria-label', 'Op je beginscherm zetten');
    b.innerHTML = `<img src="icon-180.png" width="88" height="88" alt=""><h2>Zet Hyrox op je beginscherm</h2>
      <ol><li>Tik onderin op het menu met de streepjes, links van het adres, en kies <b>Deel</b>. Zie je al een vierkantje met een pijl omhoog, tik dan daarop.</li><li>Kies <b>Zet op beginscherm</b>. Staat het er niet bij, tik dan eerst rechtsonder op het pijltje omlaag.</li><li>Tik op <b>Voeg toe</b> en open Hyrox voortaan met het icoon.</li></ol>
      <p>Begin pas met invullen in de app op je beginscherm. Wat je hier in Safari invult, komt daar niet in terecht.</p><button type="button">Toch hier bekijken</button>`;
    b.querySelector('button').onclick = () => { try { sessionStorage.setItem('hx-hier', '1'); } catch {} b.remove(); };
    document.body.append(b);
  });
})();
