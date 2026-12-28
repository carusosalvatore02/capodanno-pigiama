// ================================================================ SPESE DELLA FESTA (scontrini)
// Ognuno fotografa lo scontrino: l'app legge il totale (OCR sul telefono, nessun servizio esterno),
// lo fa confermare e divide il totale tra le famiglie. Usa le funzioni globali di app.js (S, sb, q, esc, …).

const euro = n => (Number(n) || 0).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const cifra = n => (Number(n) || 0).toFixed(2).replace('.', ',');

async function caricaSpese() {
  const [sc, fa, pe] = await Promise.all([
    q(sb.from('scontrini').select('*').order('creata_il', { ascending: false })),
    q(sb.from('famiglie').select('id,cognome,nickname').order('cognome')),
    q(sb.from('persone').select('id,nome,soprannome,famiglia_id,assente,tipo'))
  ]);
  S.spese = { righe: sc, famiglie: fa, persone: pe };
  try { await firma('scontrini', sc.map(x => x.path)); } catch (e) { /* le foto si vedono più tardi */ }
  return S.spese;
}
function contiSpese() {
  const d = S.spese; if (!d) return null;
  // contano le famiglie con almeno una persona che viene alla festa
  const attive = d.famiglie.filter(f => d.persone.some(p => p.famiglia_id === f.id && !p.assente));
  const fams = attive.length ? attive : d.famiglie;
  const totale = d.righe.reduce((s, x) => s + Number(x.importo), 0);
  const quota = fams.length ? totale / fams.length : 0;
  const perFam = fams.map(f => {
    const speso = d.righe.filter(x => x.famiglia_id === f.id).reduce((s, x) => s + Number(x.importo), 0);
    return { f, speso, saldo: speso - quota };
  }).sort((a, b) => b.saldo - a.saldo);
  return { totale, quota, n: fams.length, perFam };
}
const autoreSpesa = x => (S.spese && S.spese.persone.find(p => p.id === x.autore_id)) || {};
const famSpesa = id => (S.spese && S.spese.famiglie.find(f => f.id === id)) || null;
const puoModificareSpesa = x => !!(x && S.me && (S.me.is_admin || x.autore_id === S.me.id));

function cardSpese() {
  if (!S.me) return '';
  const c = contiSpese(), d = S.spese;
  const conti = !c ? `<div class="center" style="padding:14px"><div class="spinner"></div></div>` : `
    <div class="spese-tot">
      <div><span>Totale speso</span><b>${euro(c.totale)}</b></div>
      <div><span>Quota a famiglia</span><b>${euro(c.quota)}</b><em>diviso ${c.n} famiglie</em></div>
    </div>
    ${c.totale > 0 ? `<details class="spese-fam"><summary>Chi ha speso quanto</summary>
      ${c.perFam.map(({ f, speso, saldo }) => `<div class="spese-riga"><span class="grow"><b>${esc(f.nickname || f.cognome)}</b><em>${euro(speso)} spesi</em></span>
        ${Math.abs(saldo) < .005 ? '<span class="tag">in pari</span>' : saldo > 0 ? `<span class="tag ok">riceve ${euro(saldo)}</span>` : `<span class="tag ko">deve ${euro(-saldo)}</span>`}</div>`).join('')}
    </details>` : ''}
    ${d.righe.length ? `<div class="spese-lista">${d.righe.map(x => {
      const a = autoreSpesa(x), u = x.path && S.galUrl[chiaveFile('scontrini', x.path)];
      return `<button class="spese-sc" data-a="scapri" data-v="${x.id}">${u ? `<img src="${esc(u)}" alt="" loading="lazy">` : '<i>🧾</i>'}
        <span class="grow"><b>${euro(x.importo)}</b><em>${esc(x.descrizione || 'Scontrino')} · ${esc(a.nome ? nomeVisto(a) : '')}</em></span></button>`;
    }).join('')}</div>` : `<p class="tiny mute" style="margin-top:8px">Ancora nessuno scontrino: carica il primo!</p>`}`;
  return `<div class="card spese">
    <h3>🧾 Spese della festa</h3>
    <p class="small">Hai comprato qualcosa per la festa? Fotografa lo scontrino: l'app legge il totale e divide le spese tra tutte le famiglie.</p>
    <div class="row"><label class="btn filebtn grow">Carica scontrino<input type="file" accept="image/*" capture="environment" data-file="scontrino"></label>
      <label class="btn ghost filebtn">Galleria<input type="file" accept="image/*" data-file="scontrino"></label></div>
    ${conti}
  </div>`;
}

// ---------------------------------------------------------------- lettura del totale (OCR)
let ocrWorker = null;
function caricaScript(src) {
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Lettura automatica non disponibile')); document.head.appendChild(s); });
}
async function workerOcr(perc) {
  if (ocrWorker) return ocrWorker;
  if (!window.Tesseract) await caricaScript('vendor/ocr/tesseract.min.js');
  const base = new URL('vendor/ocr/', location.href).href;
  ocrWorker = await Tesseract.createWorker('ita', 1, {
    workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true,
    logger: m => { if (m && typeof m.progress === 'number') perc(m.status === 'recognizing text' ? .35 + m.progress * .65 : m.progress * .35); }
  });
  return ocrWorker;
}
// foto più grande, in bianco e nero, con contrasto tirato: l'OCR legge molto meglio
async function preparaPerOcr(file) {
  const img = await caricaImmagine(file, 2000);
  const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
  const sc = Math.min(2.2, 2000 / Math.max(w, h));
  const cv = document.createElement('canvas'); cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, cv.width, cv.height);
  const id = cx.getImageData(0, 0, cv.width, cv.height), p = id.data, ist = new Uint32Array(256);
  for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 77 + p[i + 1] * 150 + p[i + 2] * 29) >> 8; p[i] = g; ist[g]++; }
  const tot = p.length / 4; let lo = 0, hi = 255, s = 0;
  while (lo < 254 && (s += ist[lo]) < tot * .02) lo++;
  s = 0; while (hi > lo + 1 && (s += ist[hi]) < tot * .02) hi--;
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < p.length; i += 4) { const g = Math.max(0, Math.min(255, (p[i] - lo) * k)); p[i] = p[i + 1] = p[i + 2] = g; }
  cx.putImageData(id, 0, 0);
  return cv;
}
// trova il totale nel testo letto dallo scontrino
function leggiTotale(testo) {
  const righe = String(testo || '').toUpperCase().split(/\n+/).map(r => r.trim()).filter(Boolean);
  const RE = /(\d{1,3}(?:[.' ]\d{3})+|\d{1,5})\s?[,.]\s?(\d[\dO]|[O]\d)(?![\d])/g;
  const importi = r => {
    const out = []; let m; RE.lastIndex = 0;
    const s = r.replace(/€|EUR(?:O)?/g, ' ');
    while ((m = RE.exec(s))) {
      const v = Number(m[1].replace(/[.' ]/g, '') + '.' + m[2].replace(/O/g, '0'));
      if (isFinite(v) && v > 0 && v < 100000) out.push(v);
    }
    return out;
  };
  const brutta = r => /RESTO|CONTANT|IVA|RESID|SCONTO|BUONO|PUNTI|RISPARM|ARTICOL|PEZZI|N\.\s?PZ/.test(r);
  const pesi = [
    [/TOTALE\s*(COMPLESSIVO|DOCUMENTO|DA\s*PAGARE|EURO|EUR|€)/, 5],
    [/IMPORTO\s*(PAGATO|TOTALE)|TOTALE\s*PAGATO|DA\s*PAGARE/, 4],
    [/(^|\s)TOTALE(\s|$|:)|(^|\s)TOT\.?(\s|:)|TOTAL(\s|$)|TOTALE/, 3],
    [/PAGAMENTO\s*(ELETTRONICO|CARTA|POS)|CARTA\s*DI\s*CREDITO|CARTA\s*DI\s*DEBITO|BANCOMAT|POS(\s|$)/, 2],
  ];
  let migliore = null, vistoTotale = false;
  righe.forEach((r, i) => {
    if (/SUB\s*TOT/.test(r) || brutta(r)) return;
    for (const [re, peso] of pesi) {
      if (!re.test(r)) continue;
      if (peso >= 3) vistoTotale = true;
      let v = importi(r);
      if (!v.length && righe[i + 1] && !brutta(righe[i + 1])) v = importi(righe[i + 1]);
      if (!v.length) break;
      const val = v[v.length - 1];
      if (!migliore || peso > migliore.p || (peso === migliore.p && val > migliore.v)) migliore = { v: val, p: peso };
      break;
    }
  });
  if (migliore && (migliore.p >= 3 || !vistoTotale)) return migliore.v;
  if (vistoTotale) return null;   // c'è scritto "totale" ma la cifra non si legge: meglio chiederla
  const tutti = righe.filter(r => !brutta(r)).flatMap(importi);
  return tutti.length ? Math.max(...tutti) : null;
}
function statoOcr(testo, perc) {
  const el = document.getElementById('sc-stato'); if (!el) return;
  el.querySelector('span').textContent = testo;
  const b = el.querySelector('i'); if (b) b.style.width = Math.round((perc || 0) * 100) + '%';
}
async function nuovoScontrino(file) {
  let blob;
  try { blob = await riduci(file, 1600); } catch (e) { toast(erroreLeggibile(e)); return; }
  const s = S.sheet = { tipo: 'scontrino', blob, prev: URL.createObjectURL(blob), stato: 'leggo', perc: 0, importo: '', descrizione: '' };
  render();
  try {
    const cv = await preparaPerOcr(file);
    const w = await workerOcr(p => { if (S.sheet === s) { s.perc = p; statoOcr(p < .35 ? 'Preparo la lettura…' : 'Leggo il totale…', p); } });
    const { data } = await w.recognize(cv);
    if (S.sheet !== s) return;
    const v = leggiTotale(data && data.text);
    s.stato = v ? 'letto' : 'nonletto';
    if (v && !s.toccato) s.importo = cifra(v);
  } catch (e) {
    console.warn('ocr', e);
    if (S.sheet !== s) return;
    s.stato = 'nonletto';
  }
  const scrive = document.activeElement && document.activeElement.id === 'sc-desc';
  if (scrive) { const el = document.getElementById('sc-imp'); if (el && !s.toccato) el.value = s.importo; const st = document.getElementById('sc-stato'); if (st) st.outerHTML = esitoOcr(s); }
  else render();
}
function esitoOcr(s) {
  if (s.stato === 'leggo') return `<div class="up" id="sc-stato"><span>Preparo la lettura…</span><div><i style="width:${Math.round(s.perc * 100)}%"></i></div></div>`;
  if (s.stato === 'letto') return `<p class="small" id="sc-stato" style="color:var(--ok)">✓ Ho letto il totale: controlla che sia giusto.</p>`;
  return `<p class="small" id="sc-stato" style="color:var(--pink)">Non riesco a leggere il totale: scrivilo tu qui sotto.</p>`;
}
function importoValido(t) {
  const v = Number(String(t || '').replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return isFinite(v) && v > 0 && v < 100000 ? Math.round(v * 100) / 100 : null;
}
function sheetSpese(s) {
  if (s.tipo === 'scontrino') return `<h2>Nuovo scontrino</h2>
    <img src="${esc(s.prev)}" alt="Foto dello scontrino" class="sc-foto">
    ${esitoOcr(s)}
    <div class="field"><label for="sc-imp">Totale dello scontrino (€)</label><input id="sc-imp" type="text" inputmode="decimal" autocomplete="off" data-k="importo" value="${esc(s.importo)}" placeholder="es. 35,50" style="font-size:22px;font-weight:700"></div>
    <div class="field"><label for="sc-desc">Cosa hai comprato? (facoltativo)</label><input id="sc-desc" type="text" maxlength="80" data-k="descrizione" value="${esc(s.descrizione)}" placeholder="es. spumante e panettoni"></div>
    ${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ''}
    <button class="btn full" data-a="scsalva" ${s.busy ? 'disabled' : ''}>${s.busy ? 'Salvo…' : 'Salva lo scontrino'}</button>`;
  // scheda di uno scontrino già caricato
  const x = S.spese && S.spese.righe.find(y => y.id === s.id); if (!x) return '<p class="small mute">Scontrino non trovato.</p>';
  const a = autoreSpesa(x), f = famSpesa(x.famiglia_id), u = x.path && S.galUrl[chiaveFile('scontrini', x.path)], mio = puoModificareSpesa(x);
  return `<h2>${euro(x.importo)}</h2>
    <p class="small mute">${esc(x.descrizione || 'Scontrino')} · caricato da ${esc(a.nome ? nomeVisto(a) : '?')}${f ? ` (${esc(f.nickname || f.cognome)})` : ''}</p>
    ${u ? `<img src="${esc(u)}" alt="Foto dello scontrino" class="sc-foto grande">` : ''}
    ${mio ? `<div class="field"><label for="sc-imp">Totale (€)</label><input id="sc-imp" type="text" inputmode="decimal" data-k="importo" value="${esc(s.importo)}"></div>
      <div class="field"><label for="sc-desc">Cosa hai comprato?</label><input id="sc-desc" type="text" maxlength="80" data-k="descrizione" value="${esc(s.descrizione)}"></div>
      ${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ''}
      <button class="btn full" data-a="scmodifica" ${s.busy ? 'disabled' : ''}>Salva le modifiche</button>
      <button class="btn danger full" data-a="scelimina" ${s.busy ? 'disabled' : ''}>${s.conferma ? 'Tocca di nuovo per eliminare' : 'Elimina lo scontrino'}</button>` : ''}`;
}
async function azioneSpese(a, v) {
  const s = S.sheet;
  if (a === 'scapri') {
    const x = S.spese && S.spese.righe.find(y => y.id === v); if (!x) return true;
    S.sheet = { tipo: 'scontrinovedi', id: x.id, importo: cifra(x.importo), descrizione: x.descrizione || '' };
    return true;
  }
  if (a === 'scsalva') {
    const imp = importoValido(s.importo);
    if (!imp) { s.err = 'Scrivi il totale dello scontrino, per esempio 35,50.'; return true; }
    s.busy = true; s.err = ''; render();
    try {
      const id = uuid(), path = `${S.me.famiglia_id}/${id}.jpg`;
      await q(sb.storage.from('scontrini').upload(path, s.blob, { contentType: 'image/jpeg' }));
      await q(sb.from('scontrini').insert({ id, autore_id: S.me.id, famiglia_id: S.me.famiglia_id, importo: imp, descrizione: (s.descrizione || '').trim().slice(0, 80) || null, path }));
      await caricaSpese(); S.sheet = null; toast('Scontrino salvato: ' + euro(imp));
    } catch (err) { s.err = erroreLeggibile(err); s.busy = false; }
    return true;
  }
  if (a === 'scmodifica') {
    const imp = importoValido(s.importo);
    if (!imp) { s.err = 'Scrivi il totale, per esempio 35,50.'; return true; }
    s.busy = true; render();
    try {
      const r = await q(sb.from('scontrini').update({ importo: imp, descrizione: (s.descrizione || '').trim().slice(0, 80) || null }).eq('id', s.id).select('id'));
      if (!r || !r.length) throw new Error('Non hai il permesso di modificare questo scontrino.');
      await caricaSpese(); S.sheet = null; toast('Scontrino aggiornato');
    } catch (err) { s.err = erroreLeggibile(err); s.busy = false; }
    return true;
  }
  if (a === 'scelimina') {
    if (!s.conferma) { s.conferma = true; return true; }
    s.busy = true; render();
    try {
      const x = S.spese.righe.find(y => y.id === s.id);
      const tolte = await q(sb.from('scontrini').delete().eq('id', s.id).select('id'));
      if (!tolte || !tolte.length) throw new Error('Non hai il permesso di eliminare questo scontrino.');
      if (x && x.path) { try { await sb.storage.from('scontrini').remove([x.path]); } catch (e) { /* non bloccante */ } }
      await caricaSpese(); S.sheet = null; toast('Scontrino eliminato');
    } catch (err) { s.err = erroreLeggibile(err); s.busy = false; }
    return true;
  }
  return false;
}
