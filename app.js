/* =====================================================================
   CAPODANNO IN PIGIAMA — app ospiti
   Parte 1: accesso, iscrizione, home, la mia famiglia, regole
   ===================================================================== */
(() => {
'use strict';

const C = window.CONFIG || {};
const configurata = C.SUPABASE_URL && !C.SUPABASE_URL.includes('XXXX') && C.SUPABASE_ANON_KEY && !C.SUPABASE_ANON_KEY.includes('INCOLLA');
const sb = configurata ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
}) : null;

const TITOLI = ['Re dei Ghiri', 'Principessa delle Pantofole', 'Campione di Coccole', 'Regina dei Sogni', 'Capitano Cuscino', 'Mago della Nanna'];
const FASI = {
  iscrizioni: 'Iscrizioni aperte', attesa: 'Arrivi', pronostici: 'Pronostici', votazioni: 'Votazioni',
  votazioni_chiuse: 'Votazioni chiuse', premiazione: 'Premiazione', fine: 'Fine serata'
};
const PRIVACY = [
  'Le foto che carichi (la tua e quella della tua famiglia) vengono conservate in uno spazio privato di ' + (C.ORGANIZZATORE || 'Salvatore') + ', visibile solo ai partecipanti della festa che hanno effettuato l\'accesso all\'app.',
  'Non verranno pubblicate né condivise online con nessuno.',
  'Qualche giorno dopo la festa tutte le foto saranno cancellate definitivamente.',
  'Puoi cambiare la tua foto e quella della famiglia in qualunque momento.'
];

const S = {
  screen: 'loading',          // loading | config | login | wizard | chiuse | main
  tab: 'home',
  session: null, me: null, fam: null, members: [], serata: null, categorie: [],
  login: { step: 'accedi', email: '', err: '', busy: false }, passkey: null,
  wiz: null, sheet: null, urls: {}, busy: false, channel: null, caricando: false
};
const app = document.getElementById('app');
function giaEntrato() { try { return localStorage.getItem('pigiama-gia') === '1'; } catch (e) { return false; } }

// ---------------------------------------------------------------- utilità
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const nomeVisto = p => p.soprannome || p.nome;
const nomeFamiglia = f => f ? `Famiglia ${f.cognome} – ${f.nickname}` : '';
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function toast(t) {
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = t; document.body.appendChild(d);
  setTimeout(() => d.remove(), 2800);
}
function erroreLeggibile(e) {
  if (e && typeof Event !== 'undefined' && e instanceof Event) e = new Error('FOTO_ILLEGGIBILE');
  const m = (e && (e.message || e.error_description || e.msg)) || String(e || '');
  if (/FOTO_ILLEGGIBILE/.test(m)) return 'Questa foto non si riesce a leggere. Riprova scattandola di nuovo, oppure scegline un\'altra (JPG o PNG).';
  if (m === '[object Event]' || m === '[object Object]') return 'Qualcosa è andato storto. Riprova.';
  if (/row-level security/i.test(m)) return 'Operazione non permessa.';
  if (/rate limit|too many/i.test(m)) return 'Troppi tentativi: aspetta un minuto e riprova.';
  if (/invalid login credentials/i.test(m)) return 'Nome utente o PIN sbagliati. Controlla il messaggio che ti ha mandato ' + (C.ORGANIZZATORE || 'Salvatore') + '.';
  if (/already registered|already been registered|user_already_exists/i.test(m)) return 'Questa email è già registrata: scegli "Ho già un account".';
  if (/password should be|weak_password|password.*characters/i.test(m)) return 'Il PIN deve avere 6 cifre.';
  if (/NotAllowedError|not allowed|aborted|cancel/i.test(m)) return 'Operazione annullata.';
  if (/passkey|webauthn|credential/i.test(m)) return 'Face ID / impronta non disponibile: entra con nome utente e PIN.';
  if (/not authorized|email address not authorized/i.test(m)) return 'L\'invio delle email non è ancora attivo: avvisa ' + (C.ORGANIZZATORE || 'l\'organizzatore') + '.';
  if (/failed to fetch|network/i.test(m)) return 'Connessione assente. Controlla la rete e riprova.';
  return m || 'Qualcosa è andato storto. Riprova.';
}
async function q(promessa) {
  const { data, error } = await promessa;
  if (error) throw error;
  return data;
}

// ---------------------------------------------------------------- foto
// Legge la foto in modo robusto: prova più metodi, perché ogni telefono e browser ne supporta di diversi
async function caricaImmagine(file, max) {
  if (window.createImageBitmap) {
    const tentativi = [
      { imageOrientation: 'from-image', resizeWidth: max * 2, resizeQuality: 'high' },
      { imageOrientation: 'from-image' },
      undefined
    ];
    for (const opz of tentativi) {
      try { return opz ? await createImageBitmap(file, opz) : await createImageBitmap(file); } catch (e) { /* prossimo tentativo */ }
    }
  }
  return await new Promise((ok, ko) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ko(new Error('FOTO_ILLEGGIBILE'));
    img.src = url;
  });
}
async function riduci(file, max = 1000) {
  try {
    const img = await caricaImmagine(file, max);
    const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
    const sc = Math.min(1, max / Math.max(w, h));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * sc)); cv.height = Math.max(1, Math.round(h * sc));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.82));
    if (blob && blob.size > 0) return blob;
  } catch (e) { /* sotto: piano B */ }
  // Piano B: se è già un JPG/PNG non troppo pesante lo carichiamo così com'è
  if (/^image\/(jpe?g|png|webp)$/i.test(file.type) && file.size < 8 * 1024 * 1024) return file;
  throw new Error('FOTO_ILLEGGIBILE');
}
async function caricaFoto(path, blob) {
  await q(sb.storage.from('foto').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: true }));
  return path;
}
async function rimuoviFoto(path) {
  if (!path) return;
  try { await sb.storage.from('foto').remove([path]); } catch (e) { /* non bloccante */ }
}
// ---------------------------------------------------------------- selfie della serata (pegno "Faccia da selfie")
S.selfieUrl = {};
async function inviaSelfie(file) {
  const blob = await riduci(file, 1400);
  const tv = (S.serata && S.serata.tv) || {}, sog = tv.selfie && tv.selfie.pid;
  const path = `${Date.now()}-${uuid().slice(0, 8)}.jpg`;
  await q(sb.storage.from('selfie').upload(path, blob, { contentType: 'image/jpeg' }));
  await q(sb.from('selfie').insert({ autore_id: S.me.id, soggetto_id: sog || null, path }));
}
// ---------------------------------------------------------------- foto e video della serata (galleria di tutti)
// Ogni elemento: { k: chiave unica, b: spazio ('ricordi' | 'selfie'), tipo, path, anteprima, autore_id, bytes, mime, id }
S.galUrl = {};   // 'spazio/percorso' → indirizzo firmato
const chiaveFile = (b, p) => b + '/' + p;
async function firma(b, paths) {
  const manca = [...new Set(paths.filter(p => p && !S.galUrl[chiaveFile(b, p)]))];
  for (let i = 0; i < manca.length; i += 100) {
    const d = await q(sb.storage.from(b).createSignedUrls(manca.slice(i, i + 100), 60 * 60 * 12));
    (d || []).forEach(x => { if (x.signedUrl) S.galUrl[chiaveFile(b, x.path)] = x.signedUrl; });
  }
}
async function caricaGalleria() {
  const [ric, sel] = await Promise.all([
    q(sb.from('ricordi').select('*').order('creata_il', { ascending: false })).catch(() => []),
    q(sb.from('selfie').select('*').order('creata_il', { ascending: false })).catch(() => [])
  ]);
  const el = [
    ...ric.map(r => ({ k: 'r' + r.id, id: r.id, b: 'ricordi', tipo: r.tipo, path: r.path, vista: r.vista || null, anteprima: r.anteprima || r.vista || (r.tipo === 'foto' ? r.path : null), autore_id: r.autore_id, bytes: r.bytes, mime: r.mime, quando: r.creata_il })),
    ...sel.map(r => ({ k: 's' + r.id, id: r.id, b: 'selfie', tipo: 'foto', path: r.path, anteprima: r.path, autore_id: r.autore_id, quando: r.creata_il }))
  ].sort((x, y) => (y.quando || '').localeCompare(x.quando || ''));
  await Promise.all([firma('ricordi', el.filter(x => x.b === 'ricordi').map(x => x.anteprima)), firma('selfie', el.filter(x => x.b === 'selfie').map(x => x.path))]);
  S.galleria = el;
  return el;
}
// ---------------------------------------------------------------- scarica tutto in un unico ZIP
// Lo ZIP lo costruisce il service worker mentre il browser lo scarica: arriva nei Download come un file
// normale, scritto man mano su disco, senza riempire la memoria del telefono (anche con centinaia di MB).
const pesoFile = x => x.bytes || (x.b === 'selfie' ? 400 * 1024 : (x.tipo === 'video' ? 30 : 3) * 1024 * 1024);
const mb = n => (n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',') + ' MB';
// quali file ha già scaricato questa persona (solo informativo: si può sempre riscaricare tutto)
S.scaricati = null;
async function caricaScaricati() {
  if (!S.me) return;
  try { const r = await q(sb.from('scaricati').select('file_key').eq('persona_id', S.me.id)); S.scaricati = new Set(r.map(x => x.file_key)); }
  catch (e) { console.warn('scaricati', e); if (!S.scaricati) S.scaricati = new Set(); }
}
async function segnaScaricati(chiavi) {
  if (!S.me || !chiavi.length) return;
  if (!S.scaricati) S.scaricati = new Set();
  chiavi.forEach(k => S.scaricati.add(k));
  const righe = chiavi.map(k => ({ persona_id: S.me.id, file_key: k }));
  for (let i = 0; i < righe.length; i += 200) {
    try { await q(sb.from('scaricati').upsert(righe.slice(i, i + 200), { onConflict: 'persona_id,file_key', ignoreDuplicates: true })); } catch (e) { console.warn('segna scaricati', e); }
  }
}
const giaScaricato = x => !!(S.scaricati && S.scaricati.has(x.k));
async function elencoZip(righe, solo) {
  const ord = [...righe].sort((x, y) => (x.quando || '').localeCompare(y.quando || ''));
  const scelti = ord.map((x, i) => ({ x, i })).filter(({ x }) => !solo || solo.has(x.k));
  await Promise.all(['ricordi', 'selfie'].map(b => firma(b, scelti.filter(({ x }) => x.b === b).map(({ x }) => x.path))));
  // la numerazione segue l'ordine di tutta la serata, così i file "nuovi" si mettono in fila con quelli già scaricati
  return scelti.map(({ x, i }) => ({ k: x.k, name: String(i + 1).padStart(3, '0') + '-' + nomeFile(x), url: S.galUrl[chiaveFile(x.b, x.path)], quando: x.quando || null })).filter(f => f.url);
}
async function zipConServiceWorker(file, nome) {
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller; if (!sw) return false;
  const id = uuid();
  const ok = await new Promise(res => {
    const ch = new MessageChannel(), t = setTimeout(() => res(false), 4000);
    ch.port1.onmessage = e => { clearTimeout(t); res(!!(e.data && e.data.ok)); };
    sw.postMessage({ tipo: 'zip', id, nome, file }, [ch.port2]);
  });
  if (!ok) return false;
  const fr = document.createElement('iframe'); fr.style.display = 'none'; fr.src = 'scarica-tutto.zip?id=' + encodeURIComponent(id);
  document.body.appendChild(fr); setTimeout(() => fr.remove(), 10 * 60 * 1000);
  return true;
}
async function zipInMemoria(file, nome) {   // riserva, se il service worker non c'è (es. prima apertura)
  const { downloadZip } = await import('./vendor/client-zip.js');
  async function* sorgenti() { for (const f of file) { const r = await fetch(f.url); if (r.ok) yield { name: f.name, lastModified: f.quando ? new Date(f.quando) : new Date(), input: r }; } }
  const blob = await downloadZip(sorgenti()).blob();
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = nome; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function scaricaTutto(righe, soloNuovi) {
  const solo = soloNuovi ? new Set(righe.filter(x => !giaScaricato(x)).map(x => x.k)) : null;
  const file = await elencoZip(righe, solo), nome = soloNuovi ? 'capodanno-in-pigiama-nuovi.zip' : 'capodanno-in-pigiama.zip';
  if (!file.length) throw new Error('Nessun file da scaricare');
  let come;
  if (await zipConServiceWorker(file, nome)) come = 'sw';
  else { await zipInMemoria(file, nome); come = 'memoria'; }
  segnaScaricati(file.map(f => f.k));
  return come;
}
const urlAnteprima = x => x && x.anteprima && S.galUrl[chiaveFile(x.b, x.anteprima)];
S.galBlob = {};
async function urlPieno(x) { await firma(x.b, [x.path]); return S.galUrl[chiaveFile(x.b, x.path)]; }
async function preparaFile(x) {
  // le foto e i video piccoli si preparano in memoria: così al tocco il telefono apre subito "Salva"
  if (S.galBlob[x.k] || (x.bytes && x.bytes > 120 * 1024 * 1024)) return;
  const u = await urlPieno(x); if (u) S.galBlob[x.k] = await (await fetch(u)).blob();
}
function nomeFile(x) {
  const est = (x.path.match(/\.(\w+)$/) || [])[1] || (x.tipo === 'video' ? 'mp4' : 'jpg');
  return `capodanno-in-pigiama-${(x.quando || '').slice(11, 19).replace(/:/g, '') || x.id.slice(0, 6)}.${est}`;
}
async function scaricaFile(x) {
  segnaScaricati([x.k]);
  if (!S.galBlob[x.k]) { try { await preparaFile(x); } catch (e) { /* sotto: link diretto */ } }
  const blob = S.galBlob[x.k];
  if (blob) {
    const file = new File([blob], nomeFile(x), { type: blob.type || (x.tipo === 'video' ? 'video/mp4' : 'image/jpeg') });
    // sul telefono si apre "Salva immagine / Salva video"; sul computer parte il download
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Capodanno in Pigiama' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = file.name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000);
    return;
  }
  // video molto grandi: link diretto con "scarica"
  const d = await q(sb.storage.from(x.b).createSignedUrl(x.path, 60 * 60, { download: nomeFile(x) }));
  const l = document.createElement('a'); l.href = d.signedUrl; l.target = '_blank'; l.rel = 'noopener'; document.body.appendChild(l); l.click(); l.remove();
}
const puoEliminare = x => !!(x && S.me && (S.me.is_admin || x.autore_id === S.me.id));
async function eliminaRicordo(x) {
  const tab = x.b === 'selfie' ? 'selfie' : 'ricordi';
  const tolte = await q(sb.from(tab).delete().eq('id', x.id).select('id'));
  if (!tolte || !tolte.length) throw new Error('Non hai il permesso di eliminare questa foto.');
  try { await sb.storage.from(x.b).remove([...new Set([x.path, x.anteprima, x.vista].filter(Boolean))]); } catch (e) { /* non bloccante */ }
  S.galleria = (S.galleria || []).filter(y => y.k !== x.k);
}

// ---- caricamento: foto ridotte (2400 px) con miniatura, video originali a pezzi da 6 MB (riprende se la rete cade)
S.up = { coda: [], fatti: 0, totale: 0, errori: 0, perc: 0, attivo: false };
function miniaturaVideo(file) {
  return new Promise(ok => {
    const v = document.createElement('video'), u = URL.createObjectURL(file);
    let fatto = false; const fine = b => { if (fatto) return; fatto = true; URL.revokeObjectURL(u); v.removeAttribute('src'); v.load(); ok(b); };
    setTimeout(() => fine(null), 8000);
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = u;
    v.onloadeddata = () => { try { v.currentTime = Math.min(1, (v.duration || 2) / 3); } catch (e) { fine(null); } };
    v.onseeked = () => {
      try {
        const w = v.videoWidth, h = v.videoHeight; if (!w || !h) return fine(null);
        const sc = Math.min(1, 640 / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.round(w * sc); c.height = Math.round(h * sc); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(b => fine(b && b.size ? b : null), 'image/jpeg', .8);
      } catch (e) { fine(null); }
    };
    v.onerror = () => fine(null);
  });
}
async function caricaGrande(bucket, path, file, tipo, avanzamento) {
  const PEZZO = 6 * 1024 * 1024;
  if (file.size <= PEZZO) {
    await q(sb.storage.from(bucket).upload(path, file, { contentType: tipo, upsert: false }));
    avanzamento(1); return;
  }
  const { data: { session } } = await sb.auth.getSession();
  const base = /^https:\/\/([a-z0-9]+)\.supabase\.co/.test(C.SUPABASE_URL) ? C.SUPABASE_URL.replace('.supabase.co', '.storage.supabase.co') : C.SUPABASE_URL;
  const b64 = s => btoa(unescape(encodeURIComponent(s)));
  const H = { authorization: 'Bearer ' + session.access_token, apikey: C.SUPABASE_ANON_KEY, 'tus-resumable': '1.0.0' };
  const r0 = await fetch(base + '/storage/v1/upload/resumable', { method: 'POST', headers: { ...H, 'upload-length': String(file.size), 'x-upsert': 'false',
    'upload-metadata': `bucketName ${b64(bucket)},objectName ${b64(path)},contentType ${b64(tipo)},cacheControl ${b64('3600')}` } });
  if (r0.status !== 201) throw new Error('Caricamento non partito (' + r0.status + '): ' + (await r0.text()).slice(0, 120));
  let dove = r0.headers.get('location'); if (!dove) throw new Error('Caricamento non partito');
  if (dove.startsWith('/')) dove = new URL(dove, base).href;
  let off = 0, tentativi = 0;
  while (off < file.size) {
    try {
      const r = await fetch(dove, { method: 'PATCH', headers: { ...H, 'upload-offset': String(off), 'content-type': 'application/offset+octet-stream' }, body: file.slice(off, off + PEZZO) });
      if (r.status !== 204) throw new Error('pezzo ' + r.status);
      off = +r.headers.get('upload-offset') || off + PEZZO; tentativi = 0; avanzamento(off / file.size);
    } catch (e) {
      if (++tentativi > 6) throw new Error('La connessione è caduta troppe volte: riprova più tardi.');
      await new Promise(ok => setTimeout(ok, 1500 * tentativi));
      // chiedo al server fin dove è arrivato, e riparto da lì
      try { const h = await fetch(dove, { method: 'HEAD', headers: H }); const o = h.headers.get('upload-offset'); if (o != null) off = +o; } catch (e2) { /* riprovo */ }
    }
  }
}
async function caricaRicordo(file) {
  const video = /^video\//.test(file.type) || /\.(mov|mp4|m4v|webm|3gp)$/i.test(file.name || '');
  const id = uuid(), cartella = `${S.me.famiglia_id}/${S.me.id}`;
  let path, anteprima = null, vista = null, tipo, blob = file;
  const prog = f => { S.up.perc = f; disegnaCaricamento(); };
  if (video) {
    const est = ((file.name || '').match(/\.(\w+)$/) || [])[1] || (file.type.split('/')[1] || 'mp4').replace('quicktime', 'mov');
    tipo = file.type || 'video/mp4'; path = `${cartella}/${id}.${est.toLowerCase()}`;
    const mini = await miniaturaVideo(file);
    if (mini) { anteprima = `${cartella}/${id}-mini.jpg`; await q(sb.storage.from('ricordi').upload(anteprima, mini, { contentType: 'image/jpeg' })); }
  } else {
    // l'originale resta intatto (per scaricarlo); per guardarla in app e sulla TV bastano due copie leggere
    const est = (((file.name || '').match(/\.(\w+)$/) || [])[1] || (file.type.split('/')[1] || 'jpg')).toLowerCase().replace('jpeg', 'jpg');
    tipo = file.type || 'image/jpeg'; path = `${cartella}/${id}.${est}`;
    const media = await riduci(file, 1600).catch(() => null);
    if (media && media !== file) { vista = `${cartella}/${id}-vista.jpg`; await q(sb.storage.from('ricordi').upload(vista, media, { contentType: 'image/jpeg' })); }
    const mini = await riduci(file, 600).catch(() => null);
    if (mini && mini !== file) { anteprima = `${cartella}/${id}-mini.jpg`; await q(sb.storage.from('ricordi').upload(anteprima, mini, { contentType: 'image/jpeg' })); }
  }
  await caricaGrande('ricordi', path, blob, tipo, prog);
  await q(sb.from('ricordi').insert({ id, autore_id: S.me.id, tipo: video ? 'video' : 'foto', path, anteprima, vista, mime: tipo, bytes: blob.size }));
}
async function aggiungiCoda(files) {
  const U = S.up;
  U.coda.push(...files); U.totale += files.length;
  if (U.attivo) return disegnaCaricamento();
  U.attivo = true; render();
  while (U.coda.length) {
    const f = U.coda.shift(); U.perc = 0; disegnaCaricamento();
    try { await caricaRicordo(f); U.fatti++; }
    catch (e) { U.errori++; console.warn('ricordo', e); toast((f.name ? f.name + ': ' : '') + erroreLeggibile(e)); }
  }
  const ok = U.fatti, ko = U.errori;
  Object.assign(U, { coda: [], fatti: 0, totale: 0, errori: 0, perc: 0, attivo: false });
  toast(ok ? `${ok === 1 ? 'Caricato' : ok + ' caricati'}! Grazie 📸${ko ? ` (${ko} non riusciti)` : ''}` : 'Caricamento non riuscito');
  try { await caricaGalleria(); } catch (e) { /* niente */ }
  render();
}
function testoCaricamento() {
  const U = S.up, n = U.fatti + U.errori + 1;
  return `Caricamento ${Math.min(n, U.totale)} di ${U.totale} · ${Math.round(U.perc * 100)}%`;
}
function disegnaCaricamento() {
  const el = document.getElementById('up-stato'); if (!el) return;
  el.querySelector('span').textContent = testoCaricamento();
  el.querySelector('i').style.width = Math.round(S.up.perc * 100) + '%';
}
function cardRicordi() {
  if (!S.me) return '';
  const U = S.up, ult = (S.galleria || []).filter(urlAnteprima).slice(0, 3);
  const n = (S.galleria || []).length;
  return `<div class="card ricordi">
    <div class="pila" aria-hidden="true">${(ult.length ? ult : [null, null, null]).map((x, i) => `<span class="pol" style="--r:${[-8, 5, -2][i]}deg">${x ? `<img src="${esc(urlAnteprima(x))}" alt="">${x.tipo === 'video' ? '<b>▶</b>' : ''}` : '<em>📸</em>'}</span>`).join('')}</div>
    <h3>Le foto della serata</h3>
    <p class="small">Scatta e carica foto e video della festa: <b>le foto compaiono sulla TV</b> come polaroid, e tutti possono rivederle e scaricarle.</p>
    ${U.attivo ? `<div class="up" id="up-stato"><span>${esc(testoCaricamento())}</span><div><i style="width:${Math.round(U.perc * 100)}%"></i></div><em class="tiny mute">Tieni l'app aperta finché finisce.</em></div>` : ''}
    <div class="row"><label class="btn filebtn grow">Scatta una foto<input type="file" accept="image/*" capture="environment" data-file="ricordo"></label><label class="btn filebtn grow">Gira un video<input type="file" accept="video/*" capture="environment" data-file="ricordo"></label></div>
    <label class="btn ghost full filebtn">Carica dalla galleria del telefono<input type="file" accept="image/*,video/*" multiple data-file="ricordo"></label>
    <button class="btn ghost full" data-a="galleria">${n ? `Guarda tutte (${n})` : 'Guarda la galleria'}</button></div>`;
}
function bottoneGalleria() { return `<button class="btn ghost full" data-a="galleria">Foto e video della serata</button>`; }
function cardSelfie() {
  const tv = (S.serata && S.serata.tv) || {};
  if (!tv.selfie || !S.me || !S.me.presente) return '';
  return `<div class="card col" style="text-align:center;border-color:var(--acc)"><div class="f" style="font-size:28px;color:var(--acc)">Faccia da selfie!</div>
    <p class="small">Fatti un selfie con <b>${esc(tv.selfie.nome || '')}</b>, con la smorfia scelta dai bimbi: la foto va subito sulla TV.</p>
    <label class="btn full filebtn">Scatta il selfie<input type="file" accept="image/*" capture="user" data-file="selfie"></label>
    <label class="btn ghost full filebtn">Scegli dalla galleria<input type="file" accept="image/*" data-file="selfie"></label></div>`;
}

async function preparaUrl(paths) {
  const mancanti = [...new Set(paths.filter(p => p && !S.urls[p]))];
  if (!mancanti.length) return;
  try {
    const data = await q(sb.storage.from('foto').createSignedUrls(mancanti, 60 * 60 * 6));
    (data || []).forEach(x => { if (x.signedUrl) S.urls[x.path] = x.signedUrl; });
  } catch (e) { console.warn('foto', e); }
}
function avatar(p, size) {
  const s = size || 44;
  const path = p && (p.tipo === 'bimbo' ? (p.viso_path || p.foto_path) : p.foto_path);
  const url = path && S.urls[path];
  const ini = esc((p ? nomeVisto(p) : '?')[0] || '?');
  return `<span class="av" style="width:${s}px;height:${s}px;font-size:${Math.round(s * .42)}px">${url ? `<img src="${esc(url)}" alt="">` : ini}</span>`;
}

// ---------------------------------------------------------------- dati
async function caricaTutto() {
  if (S.caricando) return;
  S.caricando = true;
  try {
    const { data: { session } } = await sb.auth.getSession();
    S.session = session;
    if (!session) { S.screen = 'login'; return; }
    try { localStorage.setItem('pigiama-gia', '1'); } catch (e) { /* niente */ }

    S.serata = await q(sb.from('serata').select('*').eq('id', 1).single());
    S.me = await q(sb.from('persone').select('*').eq('user_id', session.user.id).maybeSingle());

    if (!S.me) {
      if (!S.serata.iscrizioni_aperte) { S.screen = 'chiuse'; return; }
      if (!S.wiz) S.wiz = nuovoWizard(session.user.email);
      S.screen = 'wizard';
      return;
    }
    await caricaFamiglia();
    S.categorie = await q(sb.from('categorie').select('*').order('ordine'));
    if (!S.wiz || S.wiz.step >= 4) { S.screen = 'main'; S.wiz = null; }
    ascoltaSerata();
    await caricaFase();
    controllaPasskey().then(render);
    caricaGalleria().then(() => { if (!S.sheet) render(); }).catch(() => {});
    caricaSpese().then(() => { if (!S.sheet) render(); }).catch(e => console.warn('spese', e));
  } catch (e) {
    console.error(e);
    toast(erroreLeggibile(e));
    if (!S.session) S.screen = 'login';
  } finally {
    S.caricando = false;
    render();
  }
}
async function caricaFamiglia() {
  S.me = await q(sb.from('persone').select('*').eq('user_id', S.session.user.id).single());
  S.fam = await q(sb.from('famiglie').select('*').eq('id', S.me.famiglia_id).single());
  S.members = await q(sb.from('persone').select('*').eq('famiglia_id', S.me.famiglia_id).order('tipo').order('creata_il'));
  await preparaUrl([S.fam.foto_path, ...S.members.map(m => m.foto_path), ...S.members.map(m => m.viso_path)]);
  ominiCaricati = 0;   // al prossimo disegno gli omini prendono le facce aggiornate
}
function ascoltaSerata() {
  if (S.channel) return;
  S.channel = sb.channel('serata')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'serata' }, p => {
      const primaSp = S.serata && S.serata.spareggio_id, primaFase = S.serata && S.serata.fase;
      S.serata = p.new;
      if (p.new.spareggio_id && p.new.spareggio_id !== primaSp && !inRegia()) { S.tab = 'home'; S.sheet = null; try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) { /* niente */ } }
      if (p.new.fase !== primaFase && !inRegia()) S.tab = 'home';
      caricaFase().catch(e => console.warn(e)).finally(render);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ricordi' }, () => {
      // foto nuove: aggiorno la galleria (senza disturbare chi sta scrivendo)
      clearTimeout(S.galTimer);
      S.galTimer = setTimeout(async () => {
        try { await caricaGalleria(); } catch (e) { return; }
        const scrive = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
        if (S.sheet && S.sheet.tipo === 'galleria' && !S.sheet.apri) { S.sheet.righe = S.galleria; render(); }
        else if (!S.sheet && !scrive && S.tab === 'home') render();
      }, 2500);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'scontrini' }, () => {
      clearTimeout(S.speseTimer);
      S.speseTimer = setTimeout(async () => {
        try { await caricaSpese(); } catch (e) { return; }
        const scrive = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
        if (!S.sheet && !scrive && S.tab === 'home') render();
      }, 1500);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'spareggi' }, () => {
      caricaSpareggio().catch(e => console.warn(e)).finally(render);
    })
    .subscribe();
}

// ---------------------------------------------------------------- accesso (email + PIN, più Face ID / impronta)
const PASSKEY_OK = !!(window.PublicKeyCredential && navigator.credentials);
function leggiLogin() {
  const v = id => (document.getElementById(id)?.value || '').trim();
  if (document.getElementById('email')) S.login.email = v('email').toLowerCase().replace(/\s+/g, '');
  // nome utente creato dall'organizzatore (es. roberta.alaimo) → account @pigiama.it
  const email = S.login.email && !S.login.email.includes('@') ? S.login.email + '@pigiama.it' : S.login.email;
  return { email, pin: v('pin').replace(/\D/g, ''), pin2: v('pin2').replace(/\D/g, '') };
}
async function entra() {
  const L = S.login, d = leggiLogin();
  L.err = '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { L.err = L.step === 'nuovo' ? 'Scrivi un indirizzo email valido.' : 'Scrivi il nome utente (es. mario.rossi).'; return render(); }
  if (d.pin.length !== 6) { L.err = 'Il PIN deve avere 6 cifre.'; return render(); }
  if (L.step === 'nuovo' && d.pin !== d.pin2) { L.err = 'I due PIN non coincidono.'; return render(); }
  L.busy = true; render();
  try {
    if (L.step === 'nuovo') {
      const data = await q(sb.auth.signUp({ email: d.email, password: d.pin }));
      if (!data.session) throw new Error('Registrazione in attesa di conferma: avvisa ' + (C.ORGANIZZATORE || 'l\'organizzatore') + ' (va spenta l\'opzione "Confirm email" in Supabase).');
    } else {
      await q(sb.auth.signInWithPassword({ email: d.email, password: d.pin }));
    }
    S.screen = 'loading'; render();
    await caricaTutto();
  } catch (e) { L.err = erroreLeggibile(e); }
  L.busy = false; render();
}
async function entraConPasskey() {
  S.login.busy = true; S.login.err = ''; render();
  try {
    await q(sb.auth.signInWithPasskey());
    S.screen = 'loading'; render();
    await caricaTutto();
  } catch (e) { S.login.err = 'Face ID / impronta non riuscito o annullato. Entra con nome utente (o email) e PIN: poi potrai attivarlo su questo telefono.'; }
  S.login.busy = false; render();
}
async function controllaPasskey() {
  S.passkey = null;
  if (!PASSKEY_OK || !sb.auth.passkey) return;
  try { const l = await q(sb.auth.passkey.list()); S.passkey = Array.isArray(l) ? l.length : (l && l.passkeys ? l.passkeys.length : 0); }
  catch (e) { S.passkey = null; }
}
async function attivaPasskey() {
  try {
    await q(sb.auth.registerPasskey());
    S.passkey = (S.passkey || 0) + 1;
    try { localStorage.setItem('pigiama-passkey-' + S.session.user.id, '1'); } catch (e) { /* niente */ }
    toast('Fatto! La prossima volta entri con Face ID o impronta');
  } catch (e) { toast(erroreLeggibile(e)); }
  render();
}
function passkeyRifiutata() { try { return localStorage.getItem('pigiama-passkey-no-' + S.session.user.id) === '1'; } catch (e) { return false; } }
async function esci() {
  try { await sb.auth.signOut(); } catch (e) { /* ignora */ }
  if (S.channel) { sb.removeChannel(S.channel); S.channel = null; }
  Object.assign(S, { session: null, me: null, fam: null, members: [], wiz: null, sheet: null, tab: 'home', screen: 'login' });
  S.login = { step: 'accedi', email: S.login.email, err: '', busy: false };
  render();
}

// ---------------------------------------------------------------- iscrizione
function nuovoWizard(email) {
  return { step: 0, nome: '', cognome: '', soprannome: '', foto: null, fotoPrev: null, privacy: false, voce: null, kViso: null, kVisoPrev: null,
           mode: 'crea', famCognome: '', famNick: '', famId: null, famiglie: null,
           kNome: '', kEta: '', kTitolo: '', err: '', busy: false, email };
}
async function wizAvanti() {
  const w = S.wiz; w.err = '';
  if (w.step === 0) {
    if (!w.nome.trim() || !w.cognome.trim()) w.err = 'Nome e cognome sono obbligatori.';
    else if (!w.foto) w.err = 'Aggiungi una foto del viso: serve a riconoscerti nelle votazioni.';
    else if (!w.voce) w.err = 'Scegli la voce del tuo omino.';
    else if (!w.privacy) w.err = 'Per continuare spunta "Ho letto e accetto".';
    if (w.err) return render();
    if (!w.famCognome) w.famCognome = w.cognome.trim();
    w.step = 1; render();
    return;
  }
  if (w.step === 1) {
    if (w.mode === 'crea' && (!w.famCognome.trim() || !w.famNick.trim())) { w.err = 'Cognome e nickname della famiglia sono obbligatori.'; return render(); }
    if (w.mode === 'unisci' && !w.famId) { w.err = 'Scegli la tua famiglia dall\'elenco.'; return render(); }
    w.busy = true; render();
    try {
      const uid = S.session.user.id;
      let famId = w.famId;
      if (w.mode === 'crea') {
        famId = uuid();
        await q(sb.from('famiglie').insert({ id: famId, cognome: w.famCognome.trim(), nickname: w.famNick.trim(), creata_da: uid }));
      }
      const pid = uuid();
      await q(sb.from('persone').insert({
        id: pid, famiglia_id: famId, tipo: 'adulto', user_id: uid,
        nome: w.nome.trim(), cognome: w.cognome.trim(), soprannome: w.soprannome.trim() || null, voce: w.voce
      }));
      const path = await caricaFoto(`${famId}/${pid}-${Date.now()}.jpg`, w.foto);
      await q(sb.from('persone').update({ foto_path: path }).eq('id', pid));
      await caricaFamiglia();
      S.categorie = await q(sb.from('categorie').select('*').order('ordine'));
      ascoltaSerata();
      w.step = 2;
    } catch (e) { w.err = erroreLeggibile(e); }
    w.busy = false; render();
    return;
  }
  if (w.step === 2) { w.step = 3; return render(); }
  if (w.step === 3) { w.step = 4; return render(); }
  if (w.step === 4) { S.wiz = null; S.screen = 'main'; S.tab = 'home'; return render(); }
}
async function caricaFamiglieDisponibili() {
  try {
    S.wiz.famiglie = await q(sb.rpc('famiglie_disponibili'));
  } catch (e) { S.wiz.famiglie = []; S.wiz.err = erroreLeggibile(e); }
  render();
}

// ---------------------------------------------------------------- viso nell'ovale
async function prendiViso(dest, opz) {
  const titoli = { wiz: 'Il tuo viso', me: 'Il tuo viso', wizkid: 'Il viso del bimbo', sheetkid: 'Il viso del bimbo' };
  if (window.Omini && OM) OM.pausa(true);
  let blob = null;
  try { blob = await window.Viso.apri(Object.assign({ titolo: titoli[dest] || 'Il viso' }, opz)); }
  finally { if (OM) OM.pausa(false); aggiornaOmini(true); }
  if (!blob) return;
  const prev = URL.createObjectURL(blob);
  if (dest === 'wiz') { S.wiz.foto = blob; S.wiz.fotoPrev = prev; S.wiz.err = ''; }
  if (dest === 'wizkid') { S.wiz.kViso = blob; S.wiz.kVisoPrev = prev; }
  if (dest === 'me' && S.sheet) { S.sheet.foto = blob; S.sheet.fotoPrev = prev; }
  if (dest === 'sheetkid' && S.sheet) { S.sheet.viso = blob; S.sheet.visoPrev = prev; }
}

// ---------------------------------------------------------------- omini
let OM = null, ominiChiave = '', ominiCaricati = 0;
// mentre si scrive (tastiera aperta) gli omini si nascondono, così non coprono i campi
addEventListener('focusin', () => { if (OM && sb) aggiornaOmini(false); });
addEventListener('focusout', () => setTimeout(() => { if (OM && sb) aggiornaOmini(false); }, 50));
function ominoDa(p) {
  const path = p.tipo === 'bimbo' ? p.viso_path : p.foto_path;
  return { id: p.id, faccia: (path && S.urls[path]) || null, voce: p.tipo === 'bimbo' ? 'b' : (p.voce || 'm'), pigiama: p.pigiama || 0, bimbo: p.tipo === 'bimbo' };
}
function ominiFinti(n) {
  return Array.from({ length: Math.max(1, Math.min(n, 30)) }, (_, i) => ({ id: 'finto-' + i, faccia: null, voce: i % 2 ? 'f' : 'm', pigiama: (i * 3) % 8, bimbo: i % 5 === 4 }));
}
async function aggiornaOmini(forza) {
  if (!window.Omini) return;
  if (!OM) OM = window.Omini.crea(document.getElementById('omini'), {
    modo: 'app', max: 2, scala: .46,
    terra: () => window.innerHeight - ((document.querySelector('.nav') || {}).offsetHeight || 0) - 2,
    riquadri: () => [...document.querySelectorAll('#app .card')]
  });
  const scrive = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
  const pausa = !!S.sheet || inRegia() || S.screen === 'loading' || scrive;
  OM.pausa(pausa);
  const registrato = S.screen === 'main' && S.me;
  const chiave = registrato ? 'veri' : 'finti';
  if (!forza && chiave === ominiChiave && Date.now() - ominiCaricati < 60000) return;
  ominiChiave = chiave; ominiCaricati = Date.now();
  try {
    if (registrato) {
      const tutti = await q(sb.from('persone').select('id,tipo,foto_path,viso_path,voce,pigiama'));
      await preparaUrl([...tutti.map(p => p.foto_path), ...tutti.map(p => p.viso_path)]);
      const conFoto = tutti.map(ominoDa).filter(o => o.faccia);
      OM.persone(conFoto.length ? conFoto : ominiFinti(1));
    } else {
      let n = 1;
      try { n = await q(sb.rpc('conteggio_omini')); } catch (e) { n = 1; }
      OM.persone(ominiFinti(n || 1));
    }
  } catch (e) { console.warn('omini', e); }
}

// ---------------------------------------------------------------- figli
async function salvaFiglio(dati, id, viso) {
  const nome = (dati.nome || '').trim(), titolo = (dati.titolo || '').trim();
  const eta = parseInt(dati.eta, 10);
  if (!id && !viso) throw new Error('Aggiungi la foto del viso del bimbo: servirà per il suo omino.');
  if (!nome) throw new Error('Scrivi il nome del bimbo.');
  if (isNaN(eta) || eta < 0 || eta > 17) throw new Error('L\'età deve essere tra 0 e 17 anni.');
  if (!titolo) throw new Error('Scegli o scrivi un titolo buffo.');
  const kid = id || uuid(), auguri = (dati.auguri || '').trim().slice(0, 160) || null;
  if (id) await q(sb.from('persone').update({ nome, eta, titolo_buffo: titolo, auguri }).eq('id', id));
  else await q(sb.from('persone').insert({ id: kid, famiglia_id: S.me.famiglia_id, tipo: 'bimbo', nome, eta, titolo_buffo: titolo, auguri }));
  if (viso) {
    const vecchio = (S.members.find(m => m.id === kid) || {}).viso_path;
    const path = await caricaFoto(`${S.me.famiglia_id}/${kid}-viso-${Date.now()}.jpg`, viso);
    await q(sb.from('persone').update({ viso_path: path }).eq('id', kid));
    if (vecchio) await rimuoviFoto(vecchio);
  }
  await caricaFamiglia();
}
async function eliminaFiglio(id) {
  const k = S.members.find(m => m.id === id);
  await q(sb.from('persone').delete().eq('id', id));
  if (k && k.foto_path) await rimuoviFoto(k.foto_path);
  if (k && k.viso_path) await rimuoviFoto(k.viso_path);
  await caricaFamiglia();
}

// ---------------------------------------------------------------- foto famiglia / mia
async function cambiaFotoFamiglia(file) {
  const blob = await riduci(file, 1400);
  const vecchia = S.fam.foto_path;
  const path = await caricaFoto(`${S.fam.id}/famiglia-${Date.now()}.jpg`, blob);
  await q(sb.from('famiglie').update({ foto_path: path }).eq('id', S.fam.id));
  await rimuoviFoto(vecchia);
  await caricaFamiglia();
}
async function cambiaMiaFoto(blob) {
  const vecchia = S.me.foto_path;
  const path = await caricaFoto(`${S.fam.id}/${S.me.id}-${Date.now()}.jpg`, blob);
  await q(sb.from('persone').update({ foto_path: path }).eq('id', S.me.id));
  await rimuoviFoto(vecchia);
  await caricaFamiglia();
}

// ================================================================ VISTE
const ICONE = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>',
  famiglia: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M15 14.5c.6-.3 1.3-.5 2-.5 2.8 0 4 2 4 4.5"/></svg>',
  regole: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7M9 7h4"/></svg>',
  cruscotto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 17a8.5 8.5 0 1 1 17 0"/><path d="M12 17l4-5"/><circle cx="12" cy="17" r="1.4"/><path d="M6.2 11.2l1 .8M12 7.5v1.3M17.8 11.2l-1 .8"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg>',
  luna: '<svg class="moon" viewBox="0 0 100 100" aria-hidden="true"><defs><mask id="lunaM"><rect width="100" height="100" fill="#fff"/><circle cx="66" cy="44" r="29" fill="#000"/></mask><radialGradient id="lunaG" cx="35%" cy="65%" r="70%"><stop offset="0" stop-color="#FFE08A"/><stop offset="1" stop-color="#F7B733"/></radialGradient></defs><circle cx="48" cy="56" r="36" fill="url(#lunaG)" mask="url(#lunaM)"/><path d="M27 55q4 3.5 8 0" fill="none" stroke="#7A4A12" stroke-width="2" stroke-linecap="round"/><circle cx="29" cy="64" r="3.6" fill="#FF9EB1" opacity=".7"/><path d="M33 71q4 2.5 7-1" fill="none" stroke="#7A4A12" stroke-width="1.8" stroke-linecap="round"/><defs><linearGradient id="lunaC" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF6B7A"/><stop offset="1" stop-color="#D93248"/></linearGradient><linearGradient id="lunaP" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#EADFCB"/></linearGradient><radialGradient id="lunaB" cx="38%" cy="35%" r="70%"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E6DAC4"/></radialGradient></defs><path d="M19.80 28.77 L21.26 28.28 L22.52 27.65 L23.72 26.99 L24.91 26.34 L26.08 25.69 L27.25 25.06 L28.42 24.46 L29.61 23.88 L30.80 23.34 L32.00 22.82 L33.21 22.35 L34.43 21.91 L35.67 21.52 L36.91 21.16 L38.17 20.85 L39.43 20.57 L40.70 20.34 L41.97 20.15 L43.25 20.01 L44.52 19.90 L45.80 19.83 L47.08 19.81 L48.36 19.83 L49.64 19.88 L50.91 19.98 L52.20 20.01 L53.48 20.10 L54.75 20.26 L56.02 20.47 L57.28 20.76 L58.52 21.11 L59.73 21.53 L60.92 22.02 L62.08 22.59 L63.19 23.23 L64.26 23.94 L65.28 24.72 L66.24 25.58 L67.14 26.50 L67.96 27.49 L65.90 30.44 L64.75 30.18 L63.59 30.00 L62.41 29.93 L61.22 29.95 L60.03 30.06 L58.84 30.27 L57.68 30.56 L56.53 30.94 L55.41 31.41 L54.33 31.95 L53.29 32.57 L52.30 33.26 L51.35 34.01 L50.47 34.83 L49.64 35.69 L48.87 36.73 L48.18 37.83 L47.57 38.96 L47.04 40.14 L46.59 41.33 L46.22 42.55 L45.94 43.76 L45.74 44.98 L45.62 46.17 L45.58 47.34 L45.61 48.48 L45.70 49.57 L45.86 50.62 L46.07 51.60 L46.33 52.53 L46.62 53.38 L46.95 54.17 L47.31 54.88 L47.68 55.53 L48.07 56.09 L48.46 56.59 L48.86 57.03 L49.27 57.42 L49.71 57.77 L50.30 58.22Z" fill="url(#lunaC)"/><rect x="12.06" y="42.48" width="42.40" height="6.4" rx="3.2" transform="rotate(-145.0 33.26 45.68)" fill="#E0951C" opacity=".28" mask="url(#lunaM)"/><rect x="12.65" y="38.50" width="44.80" height="10" rx="5" transform="rotate(-136.0 35.05 43.50)" fill="url(#lunaP)"/><circle cx="66.93" cy="32.27" r="5.5" fill="url(#lunaB)"/></svg>'
};
function luci() {
  const c = ['#FFC857', '#FF6B6B', '#7FD8FF', '#FFF6E5', '#8EE07F'], n = 9;
  // filo che pende in due archi, lampadine appese lungo la curva
  const y = x => 6 + 14 * Math.sin(Math.PI * ((x * 2) % 1));
  const bulbi = Array.from({ length: n }, (_, i) => {
    const x = (i + .5) / n, col = c[i % 5];
    return `<i style="left:${(x * 100).toFixed(1)}%;top:${(y(x) + 3).toFixed(1)}px;background:${col};box-shadow:0 0 10px ${col},0 0 2px ${col};animation-delay:${(i * 0.37 % 2.4).toFixed(2)}s"></i>`;
  }).join('');
  return `<div class="lights" aria-hidden="true"><svg class="filo" viewBox="0 0 100 40" preserveAspectRatio="none"><path d="M0 6 Q25 34 50 6 Q75 34 100 6" fill="none" stroke="#2F4A3A" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>${bulbi}</div>`;
}
function contoAllaRovescia() {
  const ms = new Date(C.DATA_FESTA || '2026-12-31T20:00:00+01:00') - new Date();
  if (ms <= 0) return null;
  const g = Math.floor(ms / 864e5), o = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4), s = Math.floor(ms % 6e4 / 1e3);
  const due = v => String(v).padStart(2, '0');
  return [[g, g === 1 ? 'giorno' : 'giorni'], [due(o), o === 1 ? 'ora' : 'ore'], [due(m), 'minuti'], [due(s), 'secondi']];
}
// aggiorna i numeri del conto alla rovescia senza ridisegnare la pagina
setInterval(() => {
  const el = document.querySelector('.conta'); if (!el) return;
  const v = contoAllaRovescia(); if (!v) return;
  el.querySelectorAll('b').forEach((b, i) => { if (v[i] && b.textContent !== String(v[i][0])) b.textContent = v[i][0]; });
}, 1000);
function testata(dx) {
  return `<div class="head"><div class="logo">${ICONE.luna.replace('class="moon"', '')}<div>Capodanno <span>in Pigiama</span></div></div>${dx || ''}</div>`;
}

function togliAvvio() {
  const a = document.getElementById('avvio'); if (!a || a.dataset.via) return;
  a.dataset.via = '1';
  setTimeout(() => { a.classList.add('via'); setTimeout(() => a.remove(), 600); }, Math.max(0, (window.__avvioMs || 3000) - performance.now()));
}
function render() {
  if (S.screen !== 'loading') togliAvvio();
  const attivo = document.activeElement && document.activeElement.id;
  let h = '';
  switch (S.screen) {
    case 'loading': h = `<div class="center"><div class="spinner" role="status" aria-label="Caricamento"></div></div>`; break;
    case 'config': h = vistaConfig(); break;
    case 'login': h = vistaLogin(); break;
    case 'chiuse': h = vistaChiuse(); break;
    case 'wizard': h = vistaWizard(); break;
    case 'main': h = vistaMain(); break;
  }
  if (S.sheet) h += vistaSheet();
  app.innerHTML = h;
  // l'animazione d'ingresso solo quando cambia schermata, non a ogni tocco
  const chiave = S.screen + '|' + S.tab + '|' + (S.wiz ? S.wiz.step : '') + '|' + (S.adm ? S.adm.sez : '');
  if (chiave === render.ultima) app.querySelectorAll('.body.in').forEach(e => e.classList.remove('in'));
  render.ultima = chiave;
  // la finestra scivola su solo quando si apre, non a ogni tocco al suo interno
  const sh = app.querySelector('.sheet'), ov = app.querySelector('.overlay');
  if (sh) { if (render.sheet === S.sheet) { sh.style.animation = 'none'; ov.style.animation = 'none'; } render.sheet = S.sheet; } else render.sheet = null;
  if (sb) aggiornaOmini(false);
  allineaNav();
  if (attivo) { const el = document.getElementById(attivo); if (el && el.tagName === 'INPUT') { el.focus(); try { const v = el.value; el.value = ''; el.value = v; } catch (e) { /* number */ } } }
}

function vistaConfig() {
  return `${testata()}<div class="center"><h2>App non ancora collegata</h2><p class="mute">Compila <b>config.js</b> con l'indirizzo e la chiave del progetto Supabase.</p></div>`;
}

function vistaLogin() {
  // gli account li crea l'organizzatore: niente registrazione, solo nome utente e PIN
  const L = S.login; L.step = 'accedi';
  const org = esc(C.ORGANIZZATORE || 'Salvatore');
  const corpo = `
    <h3 style="margin:0">Entra nella festa</h3>
    <p class="small mute">Scrivi il nome utente e il PIN che ti ha mandato ${org}.</p>
    ${PASSKEY_OK ? `<button class="btn full" data-a="passkey" ${L.busy ? 'disabled' : ''}>Entra con Face ID / impronta</button>
      <p class="tiny mute" style="text-align:center">Funziona se l'hai attivato su questo telefono. Altrimenti usa nome utente e PIN.</p>` : ''}
    <div class="field"><label for="email">Nome utente</label>
      <input id="email" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(L.email)}" placeholder="es. mario.rossi"></div>
    <div class="field"><label for="pin">PIN</label>
      <input id="pin" class="otp" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="current-password" placeholder="••••••"></div>
    ${L.err ? `<div class="err" role="alert">${esc(L.err)}</div>` : ''}
    <button class="btn ${PASSKEY_OK ? 'ghost' : ''} full" data-a="entra" ${L.busy ? 'disabled' : ''}>${L.busy ? 'Un attimo…' : 'Entra'}</button>
    <p class="tiny mute">Non hai il nome utente o hai dimenticato il PIN? Chiedi a ${org}: te lo manda in un attimo.</p>`;
  return `${testata()}<div class="body in">
    <div class="hero">${ICONE.luna}<div class="t">Capodanno<br><span style="color:var(--acc)">in Pigiama!</span></div>
      <p class="mute" style="margin-top:8px">31 dicembre · a casa Caruso</p></div>
    ${luci()}
    <div class="card col">${corpo}</div>
  </div>`;
}

function vistaChiuse() {
  return `${testata()}<div class="center"><h2>Iscrizioni chiuse</h2><p class="mute">Chiedi a ${esc(C.ORGANIZZATORE || 'Salvatore')} di aggiungerti.</p><button class="btn ghost" data-a="esci">Esci</button></div>`;
}

// ---- iscrizione
function vistaWizard() {
  const w = S.wiz, n = 5;
  const dots = `<div class="dots" aria-label="Passo ${w.step + 1} di ${n}">${Array.from({ length: n }, (_, i) => `<i class="${i <= w.step ? 'on' : ''}"></i>`).join('')}</div>`;
  let b = '';
  if (w.step === 0) b = `
    <h2>Chi sei</h2>
    <div class="photo-pick">
      <div class="big">${w.fotoPrev ? `<img src="${w.fotoPrev}" alt="La tua foto">` : 'La tua<br>foto'}</div>
      <div class="col grow">
        <button class="btn ghost" data-a="visocam" data-v="wiz">Scatta un selfie</button>
        <label class="btn ghost filebtn">Scegli dalla galleria<input type="file" accept="image/*" data-file="visogal" data-dest="wiz"></label>
      </div>
    </div>
    <div class="field"><label for="w-nome">Nome</label><input id="w-nome" type="text" data-k="nome" autocomplete="given-name" value="${esc(w.nome)}"></div>
    <div class="field"><label for="w-cognome">Cognome</label><input id="w-cognome" type="text" data-k="cognome" autocomplete="family-name" value="${esc(w.cognome)}"></div>
    <div class="field"><label for="w-sopr">Soprannome (facoltativo)</label><input id="w-sopr" type="text" data-k="soprannome" value="${esc(w.soprannome)}" placeholder="es. Zio Pino"><span class="tiny mute">Se c'è, compare al posto del nome nelle votazioni e in classifica.</span></div>
    ${sceltaVoce(w.voce)}
    ${privacyBox(w.privacy)}`;
  if (w.step === 1) {
    if (w.mode === 'unisci' && w.famiglie === null) { w.famiglie = 'loading'; setTimeout(caricaFamiglieDisponibili, 0); }
    b = `<h2>La tua famiglia</h2>
    <div class="seg"><button class="${w.mode === 'crea' ? 'on' : ''}" data-a="wmode" data-v="crea">Crea la famiglia</button><button class="${w.mode === 'unisci' ? 'on' : ''}" data-a="wmode" data-v="unisci">Unisciti</button></div>
    ${w.mode === 'crea' ? `
      <p class="small mute">Sei il primo della tua famiglia a iscriverti? Creala tu: il partner poi si unirà.</p>
      <div class="field"><label for="w-fc">Cognome della famiglia</label><input id="w-fc" type="text" data-k="famCognome" value="${esc(w.famCognome)}"></div>
      <div class="field"><label for="w-fn">Nickname della squadra</label><input id="w-fn" type="text" data-k="famNick" value="${esc(w.famNick)}" placeholder="es. I Ghiri"></div>`
    : `
      <p class="small mute">Il tuo partner ha già creato la famiglia? Sceglila qui.</p>
      ${(w.famiglie === null || w.famiglie === 'loading') ? '<div class="center" style="padding:16px"><div class="spinner"></div></div>'
        : !w.famiglie.length ? '<div class="card small">Nessuna famiglia con posti liberi. Se sei il primo, scegli "Crea la famiglia".</div>'
        : w.famiglie.map(f => `<button class="opt ${w.famId === f.id ? 'on' : ''}" data-a="wfam" data-v="${f.id}"><span class="grow"><b>Famiglia ${esc(f.cognome)} – ${esc(f.nickname)}</b><br><span class="tiny mute">${f.adulti === 0 ? '2 posti liberi' : '1 posto libero'}</span></span></button>`).join('')}`}`;
  }
  if (w.step === 2) {
    const figli = S.members.filter(m => m.tipo === 'bimbo');
    b = `<h2>I tuoi figli</h2>
    <p class="small mute">Aggiungi i tuoi bimbi. Se il partner li ha già inseriti li trovi qui sotto. Niente figli? Vai avanti.</p>
    ${figli.map(k => `<div class="card row"><div class="grow"><b>${esc(k.nome)}</b><div class="tiny mute">${k.eta} anni · ${esc(k.titolo_buffo)}</div></div><button class="chip" data-a="kedit" data-v="${k.id}">Modifica</button></div>`).join('')}
    ${formFiglio('k', w.kNome, w.kEta, w.kTitolo, w.kVisoPrev, null, w.kAuguri)}
    <button class="btn ghost full" data-a="kadd" ${w.busy ? 'disabled' : ''}>+ Aggiungi questo bimbo</button>`;
  }
  if (w.step === 3) {
    const url = S.fam.foto_path && S.urls[S.fam.foto_path];
    b = `<h2>Foto di famiglia</h2>
    <p class="small mute">Una foto con tutti i membri della famiglia. Serve anche a riconoscere i bimbi. Puoi cambiarla quando vuoi.</p>
    <div class="famphoto">${url ? `<img src="${esc(url)}" alt="Foto di famiglia">` : 'Nessuna foto'}</div>
    <div class="row"><label class="btn ghost filebtn grow">Scatta<input type="file" accept="image/*" capture="environment" data-file="famfoto"></label><label class="btn ghost filebtn grow">Dalla galleria<input type="file" accept="image/*" data-file="famfoto"></label></div>`;
  }
  if (w.step === 4) {
    const figli = S.members.filter(m => m.tipo === 'bimbo');
    b = `<div class="hero">${ICONE.luna}<h2 style="color:var(--acc)">Iscrizione completata!</h2></div>
    <div class="card row">${avatar(S.me, 56)}<div class="grow"><b>${esc(S.me.nome)} ${esc(S.me.cognome)}</b><div class="small mute">${esc(nomeFamiglia(S.fam))}</div>${figli.length ? `<div class="tiny mute">Con ${figli.map(k => esc(k.nome)).join(', ')}</div>` : ''}</div></div>
    ${cardPasskey(false)}
    ${!isStandalone() ? guidaInstallazione() : ''}`;
  }
  const avanti = { 0: 'Avanti', 1: w.busy ? 'Salvataggio…' : 'Avanti', 2: S.members.some(m => m.tipo === 'bimbo') ? 'Avanti' : 'Non ho figli, avanti', 3: (S.fam && S.fam.foto_path) ? 'Avanti' : 'La carico dopo', 4: 'Vai all\'app' }[w.step];
  return `${testata()}<div class="body in">${dots}${b}
    ${w.err ? `<div class="err" role="alert">${esc(w.err)}</div>` : ''}
    <div class="row">${w.step === 0 ? `<button class="btn ghost" data-a="esci">Esci</button>` : w.step === 1 ? `<button class="btn ghost" data-a="windietro" ${w.busy ? 'disabled' : ''}>Indietro</button>` : ''}<button class="btn grow" data-a="wavanti" ${w.busy ? 'disabled' : ''}>${avanti}</button></div>
  </div>`;
}
function privacyBox(on) {
  return `<div class="card col"><h3>Le tue foto sono al sicuro</h3>${PRIVACY.map(t => `<p class="small mute">${esc(t)}</p>`).join('')}
    <label class="check ${on ? 'on' : ''}"><input type="checkbox" data-a="privacy" ${on ? 'checked' : ''}><span><b>Ho letto e accetto</b></span></label></div>`;
}
function sceltaVoce(v) {
  return `<div class="field"><label>Voce del tuo omino</label><div class="seg"><button class="${v === 'm' ? 'on' : ''}" data-a="voce" data-v="m">Maschile</button><button class="${v === 'f' ? 'on' : ''}" data-a="voce" data-v="f">Femminile</button></div>
    <span class="tiny mute">Nell'app gira un omino in pigiama con la tua faccia: se lo tocchi o lo lanci, urla con questa voce.</span></div>`;
}
function fotoFiglio(pre, prev, url) {
  const img = prev || url;
  return `<div class="photo-pick"><div class="big">${img ? `<img src="${esc(img)}" alt="">` : 'Viso<br>del bimbo'}</div>
    <div class="col grow"><button class="btn ghost" data-a="visocam" data-v="${pre === 's' ? 'sheetkid' : 'wizkid'}">Scatta</button><label class="btn ghost filebtn">Dalla galleria<input type="file" accept="image/*" data-file="visogal" data-dest="${pre === 's' ? 'sheetkid' : 'wizkid'}"></label></div></div>`;
}
function formFiglio(pre, nome, eta, titolo, prev, url, auguri) {
  const K = pre === 's' ? { n: 'nome', e: 'eta', t: 'titolo', a: 'auguri' } : { n: 'kNome', e: 'kEta', t: 'kTitolo', a: 'kAuguri' };
  return `<div class="card col">
    ${fotoFiglio(pre, prev, url)}
    <div class="field"><label for="${pre}-nome">Nome del bimbo</label><input id="${pre}-nome" type="text" data-k="${K.n}" value="${esc(nome)}"></div>
    <div class="field"><label for="${pre}-eta">Età (anni)</label><input id="${pre}-eta" type="number" inputmode="numeric" min="0" max="17" data-k="${K.e}" value="${esc(eta)}"></div>
    <div class="field"><label for="${pre}-tit">Titolo buffo</label><input id="${pre}-tit" type="text" data-k="${K.t}" value="${esc(titolo)}" placeholder="es. Re dei Ghiri"></div>
    <div class="chips">${TITOLI.map(t => `<button class="chip ${titolo === t ? 'on' : ''}" data-a="titolo" data-p="${pre}" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <div class="field"><label for="${pre}-aug">Messaggio di auguri del bimbo (facoltativo)</label><textarea id="${pre}-aug" data-k="${K.a}" maxlength="160" rows="2" placeholder="Compare sulla TV dopo la mezzanotte" style="width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:rgba(255,246,229,.06);color:var(--ink);font:inherit;resize:none">${esc(auguri || '')}</textarea></div>
  </div>`;
}
function guidaInstallazione() {
  return `<div class="card col"><h3>Metti l'app sul telefono</h3>
    ${isIOS()
      ? `<p class="small">1. Tocca <b>Condividi</b> (il quadrato con la freccia) in basso in Safari.<br>2. Scegli <b>Aggiungi alla schermata Home</b>.<br>3. Apri l'app dall'icona con la luna.</p>`
      : `<p class="small">1. Apri il menu del browser (i tre puntini).<br>2. Scegli <b>Installa app</b> o <b>Aggiungi a schermata Home</b>.<br>3. Apri l'app dall'icona con la luna.</p>`}
  </div>`;
}

// ---- app principale
function vistaMain() {
  let corpo = '';
  if (S.tab === 'home') corpo = vistaHome();
  if (S.tab === 'famiglia') corpo = vistaFamiglia();
  if (S.tab === 'regole') corpo = vistaRegole();
  if (S.tab === 'admin') corpo = vistaAdmin();
  if (S.tab === 'cruscotto') corpo = vistaCruscotto();
  const voci = [['home', 'Home'], ['famiglia', S.me.is_admin ? 'Famiglia' : 'La mia famiglia'], ['regole', 'Regole']];
  if (S.me.is_admin) voci.push(['cruscotto', 'Cruscotto'], ['admin', 'Regia']);
  const nav = voci
    .map(([k, l]) => `<button class="${S.tab === k ? 'on' : ''}" data-a="tab" data-v="${k}" aria-current="${S.tab === k ? 'page' : 'false'}">${ICONE[k]}${l}</button>`).join('');
  return `${testata(`<button data-a="tab" data-v="famiglia" style="background:none;border:0;padding:0" aria-label="La mia famiglia">${avatar(S.me, 38)}</button>`)}
    <div class="body in">${corpo}</div><nav class="nav">${nav}</nav>`;
}
function cardPasskey(compatta) {
  if (!PASSKEY_OK) return '';
  if (S.passkey) return compatta ? '' : `<div class="card row"><span class="grow"><b>Face ID / impronta attivo</b><div class="tiny mute">Su un altro telefono puoi entrare anche con nome utente e PIN.</div></span><button class="chip" data-a="attivapasskey">Aggiungi questo telefono</button></div>`;
  if (compatta && passkeyRifiutata()) return '';
  return `<div class="card col"><h3>Entra con Face ID o impronta</h3><p class="small mute">Attivalo ora: la prossima volta entri senza scrivere nome utente e PIN.</p>
    <button class="btn full" data-a="attivapasskey">Attiva Face ID / impronta</button>${compatta ? '<button class="btn ghost full" data-a="nopasskey">Non ora</button>' : ''}</div>`;
}
function cardAuguri() {
  if (!S.me || S.me.tipo !== 'adulto') return '';
  const mio = (S.me.auguri || '').trim(), apri = S.augModifica || !mio;
  return `<div class="card col"><h3>Il tuo messaggio di auguri</h3>
    <p class="small mute">Scrivi due righe di auguri per tutti. La sera della festa, dopo la mezzanotte, compariranno sulla TV con la tua foto, insieme a quelle degli altri. Fino ad allora restano una sorpresa.</p>
    ${apri ? `<textarea id="mio-auguri" maxlength="160" rows="3" placeholder="es. Che il 2027 vi porti pigiami comodi e tante risate!" style="width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:rgba(255,246,229,.06);color:var(--ink);font:inherit;resize:none">${esc(mio)}</textarea>
      <span class="tiny mute">Al massimo 160 caratteri.</span>
      <button class="btn full" data-a="salvaauguri">Salva il messaggio</button>`
    : `<div class="card" style="font-style:italic">“${esc(mio)}”</div><button class="btn ghost full" data-a="modauguri">Modifica il messaggio</button>`}
    ${(S.members || []).filter(m => m.tipo === 'bimbo').length ? `<h3 style="margin-top:8px">Gli auguri dei bimbi</h3>
      <p class="tiny mute">Scrivili tu per loro, oppure fatteli dettare: compaiono sulla TV con la loro foto.</p>
      ${S.members.filter(m => m.tipo === 'bimbo').map(k => `<div class="member" style="align-items:flex-start">${avatar(k, 38)}<div class="grow"><b>${esc(k.nome)}</b>
        <div class="tiny ${k.auguri ? '' : 'mute'}" style="${k.auguri ? 'font-style:italic' : ''}">${k.auguri ? '“' + esc(k.auguri) + '”' : 'Nessun messaggio'}</div></div>
        <button class="chip" data-a="augkid" data-v="${k.id}">${k.auguri ? 'Modifica' : 'Scrivi'}</button></div>`).join('')}` : ''}</div>`;
}
function promemoria() {
  const r = [];
  if (S.me.tipo === 'adulto' && !(S.me.auguri || '').trim()) r.push(['Scrivi il tuo messaggio di auguri', null]);
  if (!S.me.foto_path) r.push(['Carica la tua foto', 'famiglia']);
  if (!S.fam.foto_path) r.push(['Carica la foto di famiglia', 'famiglia']);
  if (S.members.filter(m => m.tipo === 'adulto').length < 2) r.push(['Il partner non si è ancora iscritto: mandagli il link', null]);
  return r;
}
function vistaHome() {
  const fase = S.serata ? S.serata.fase : 'iscrizioni';
  const primaTv = S.serata.tv && S.serata.tv.prima && !['premiazione', 'fine'].includes(fase)
    ? `${cardSelfie()}<div class="card" style="text-align:center;border-color:var(--acc)"><div class="f" style="font-size:26px;color:var(--acc)">Occhi sulla TV!</div><p class="small">Pegni e premiazione dei bimbi in corso.${fase === 'votazioni' ? ' Puoi continuare a votare qui sotto.' : ''}</p></div>` : '';
  if (fase !== 'iscrizioni') return primaTv + vistaSerata() + (['premiazione', 'fine'].includes(fase) ? '' : cardRicordi()) + (['attesa', 'pronostici', 'votazioni', 'votazioni_chiuse'].includes(fase) ? cardAuguri() : '') + cardSpese();
  {
    const v = contoAllaRovescia();
    const r = promemoria();
    return `<div class="card festa">${ICONE.luna}
        ${v ? `<div class="tit">Mancano</div>
        <div class="conta" role="timer" aria-label="Tempo che manca alla festa">${v.map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>
        <div class="sotto">al Capodanno in Pigiama!</div>`
        : `<div class="f" style="font-size:30px;color:var(--acc);margin-top:20px">Ci siamo!</div><p class="mute">Benvenuti alla festa: tra poco si parte.</p>`}
        ${luci()}
      </div>
      ${cardRicordi()}
      ${cardSpese()}
      <div class="card"><h3>Ciao ${esc(nomeVisto(S.me))}!</h3><p class="small mute">Fai parte della ${esc(nomeFamiglia(S.fam))}.</p></div>
      ${cardAuguri()}
      ${cardPasskey(true)}
      ${r.length ? `<div class="card"><h3>Promemoria</h3>${r.map(([t, tab]) => `<div class="reminder"><span class="grow">${esc(t)}</span>${tab ? `<button class="chip" data-a="tab" data-v="${tab}">Vai</button>` : ''}</div>`).join('')}</div>` : ''}
      ${!isStandalone() ? guidaInstallazione() : ''}
      <div class="card"><h3>Cosa succede la sera</h3><p class="small mute">Pronostici, votazioni dei pigiami, pegni per chi arriva vestito, premiazione dei bimbi e classifiche finali. Tutto da qui, dal tuo telefono.</p></div>`;
  }
}
function vistaFamiglia() {
  const url = S.fam.foto_path && S.urls[S.fam.foto_path];
  const aperte = S.serata && S.serata.iscrizioni_aperte;
  const adulti = S.members.filter(m => m.tipo === 'adulto'), figli = S.members.filter(m => m.tipo === 'bimbo');
  return `<div class="card col">
      <div class="famphoto">${url ? `<img src="${esc(url)}" alt="Foto di famiglia">` : 'Nessuna foto di famiglia'}</div>
      <div class="row"><label class="btn ghost filebtn grow">${url ? 'Cambia foto' : 'Carica foto'}<input type="file" accept="image/*" data-file="famfoto"></label></div>
      <div class="row"><div class="grow"><div class="f" style="font-size:22px">${esc(nomeFamiglia(S.fam))}</div></div><button class="chip" data-a="famedit">Modifica</button></div>
    </div>
    <div class="card"><h3>Adulti</h3>${adulti.map(p => `<div class="member">${avatar(p)}<div class="grow"><b>${esc(p.nome)} ${esc(p.cognome || '')}</b>${p.soprannome ? `<div class="tiny mute">detto ${esc(p.soprannome)}</div>` : ''}</div>${p.id === S.me.id ? `<button class="chip" data-a="meedit">Modifica</button>` : '<span class="tag">Partner</span>'}</div>`).join('')}
      ${adulti.length < 2 ? `<p class="tiny mute" style="margin-top:8px">Il partner si iscrive dal suo telefono e sceglie "Unisciti".</p>` : ''}</div>
    <div class="card"><h3>Bimbi</h3>${figli.length ? figli.map(k => { const fp = k.foto_path && S.urls[k.foto_path]; return `<div class="member" style="flex-wrap:wrap">${avatar(k)}<div class="grow"><b>${esc(k.nome)}</b><div class="tiny mute">${k.eta} anni · ${esc(k.titolo_buffo)}</div></div>${aperte ? `<button class="chip" data-a="kedit" data-v="${k.id}">Modifica</button>` : ''}
      <div class="kidpig">${fp ? `<img src="${esc(fp)}" alt="${esc(k.nome)} in pigiama">` : '<span>👕</span>'}<div class="grow"><b>Foto in pigiama</b><div class="tiny mute">${k.foto_path ? '✓ Caricata' : 'Serve per votare i pigiami'}</div></div>
        ${aperte ? `<label class="chip filebtn" style="${k.foto_path ? '' : 'background:var(--acc);color:#1B2346;border-color:var(--acc)'}">${k.foto_path ? 'Cambia' : 'Carica'}<input type="file" accept="image/*" data-file="kidfoto" data-id="${k.id}"></label>` : ''}</div></div>`; }).join('') : '<p class="small mute">Nessun bimbo.</p>'}
      ${aperte ? `<button class="btn ghost full" style="margin-top:10px" data-a="knew">+ Aggiungi un figlio</button>` : `<p class="tiny mute" style="margin-top:8px">Iscrizioni chiuse: per modifiche chiedi a ${esc(C.ORGANIZZATORE || 'Salvatore')}.</p>`}</div>
    ${cardPasskey(false)}
    <button class="btn ghost full" data-a="esci">Esci dall'account</button>`;
}
function vistaRegole() {
  const premi = S.categorie.length ? S.categorie.map(c => esc(c.nome)).join(' · ') : '';
  return `<div class="card"><h3>Dress code</h3><p class="small">Pigiama obbligatorio per tutti, grandi e piccini. Ciabatte consigliate! Chi arriva vestito paga 2 pegni, estratti con la ruota.</p></div>
    <div class="card"><h3>Premi</h3><p class="small">${premi}${premi ? ' · ' : ''}${esc(PREMIO_FAM)} · Diploma per ogni bimbo</p></div>
    <div class="card"><h3>Pronostici e jolly</h3><p class="small">Prima delle votazioni indovini chi vince ogni premio: +5 punti per pronostico giusto. Col jolly "Vinco io!" punti su te stesso in una categoria: +10 se vinci, −5 se perdi.</p></div>
    <div class="card"><h3>Come si vota</h3><p class="small">Pagelle: da 1 a 5 stelle ai pigiami delle altre famiglie, bimbi compresi. Premi: un adulto per premio, anche della tua famiglia, ma mai te stesso e mai la stessa persona per due premi. Puoi votare un po' alla volta e confermare quando vuoi.</p></div>
    <div class="card"><h3>Classifiche</h3><p class="small">Adulti: stelle ricevute + pronostici + jolly. Famiglie: media delle stelle di tutti i membri.</p></div>
    <div class="card col"><h3>Le tue foto sono al sicuro</h3>${PRIVACY.map(t => `<p class="small mute">${esc(t)}</p>`).join('')}</div>`;
}

// ---- finestre
function bottoniScarica(s) {
  const tutti = s.righe, nuovi = S.scaricati ? tutti.filter(y => !giaScaricato(y)) : tutti;
  const peso = l => mb(l.reduce((t, y) => t + pesoFile(y), 0)), dis = s.zipBusy ? 'disabled' : '';
  if (s.zipBusy) return `<button class="btn full" disabled>Preparo il download…</button>`;
  if (nuovi.length === tutti.length) return `<button class="btn full" data-a="galtutto" data-v="tutto" ${dis}>⬇️ Scarica tutto · ${tutti.length} file, circa ${peso(tutti)}</button>`;
  return `${nuovi.length ? `<button class="btn full" data-a="galtutto" data-v="nuovi" ${dis}>⬇️ Scarica i nuovi · ${nuovi.length} file, circa ${peso(nuovi)}</button>`
      : `<p class="small" style="color:var(--ok);font-weight:800;margin:4px 0">✓ Hai già scaricato tutto</p>`}
    <button class="btn ghost full" data-a="galtutto" data-v="tutto" ${dis}>Scarica di nuovo tutto · ${tutti.length} file</button>
    <p class="tiny mute">La spunta ✓ indica le foto e i video che hai già scaricato.</p>`;
}
function vistaGalleria(s) {
  const tit = '<h2>Foto e video della serata</h2>';
  if (!s.righe) return `${tit}<div class="center" style="padding:30px"><div class="spinner"></div></div>`;
  const x = s.apri && s.righe.find(y => y.k === s.apri);
  if (x) {
    const mio = puoEliminare(x), a = (S.g && S.g.tutti || []).find(p => p.id === x.autore_id) || (S.adm && S.adm.persone || []).find(p => p.id === x.autore_id);
    const u = S.galUrl[chiaveFile(x.b, x.vista || x.path)];
    return `${tit}${a ? `<p class="small mute">di ${esc(nomeVisto(a))}</p>` : ''}
      ${x.tipo === 'video' ? `<video src="${esc(u || '')}" poster="${esc(urlAnteprima(x) || '')}" controls playsinline preload="metadata" style="width:100%;max-height:60vh;border-radius:16px;background:#000"></video>`
        : `<img src="${esc(u || urlAnteprima(x) || '')}" alt="" style="width:100%;border-radius:16px">`}
      <button class="btn full" data-a="galscarica" data-v="${esc(x.k)}">${x.tipo === 'video' ? 'Scarica il video' : 'Scarica la foto'}</button>
      ${mio ? `<button class="btn ghost full" data-a="galelimina" data-v="${esc(x.k)}" style="color:var(--pink)">${s.conferma === x.k ? 'Tocca di nuovo per eliminare' : 'Elimina'}</button>` : ''}
      <button class="btn ghost full" data-a="galindietro">Tutte le foto e i video</button>`;
  }
  const nf = s.righe.filter(y => y.tipo === 'foto').length, nv = s.righe.length - nf;
  const elim = s.righe.filter(puoEliminare), sel = s.sel || null, nSel = sel ? Object.keys(sel).length : 0;
  const cella = y => {
    const scelto = sel && sel[y.k], bloccata = sel && !puoEliminare(y);
    return `<button data-a="${sel ? 'galsel' : 'galapri'}" data-v="${esc(y.k)}" ${bloccata ? 'disabled' : ''} style="position:relative;padding:0;border:0;background:var(--bg2);border-radius:10px;overflow:hidden;aspect-ratio:3/4;${bloccata ? 'opacity:.35' : ''}${scelto ? 'outline:3px solid var(--pink);outline-offset:-3px' : ''}">${urlAnteprima(y) ? `<img src="${esc(urlAnteprima(y))}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block">` : '<span style="font-size:26px">🎬</span>'}${y.tipo === 'video' ? '<b style="position:absolute;right:6px;bottom:6px;background:rgba(11,16,48,.7);color:#fff;border-radius:999px;width:26px;height:26px;display:grid;place-items:center;font-size:12px">▶</b>' : ''}${!sel && giaScaricato(y) ? '<b title="Già scaricato" style="position:absolute;left:6px;top:6px;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:13px;background:var(--ok);color:#1B2346;box-shadow:0 1px 4px rgba(0,0,0,.4)">✓</b>' : ''}${sel && !bloccata ? `<b style="position:absolute;left:6px;top:6px;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:15px;border:2px solid #fff;background:${scelto ? 'var(--pink)' : 'rgba(11,16,48,.45)'};color:#1B2346">${scelto ? '✓' : ''}</b>` : ''}</button>`;
  };
  const testa = sel
    ? `<p class="small mute">Tocca le foto e i video da eliminare${S.me.is_admin ? '' : ' (solo quelli caricati da te)'}.</p>`
    : `<p class="small mute">${s.righe.length ? `${nf} foto${nv ? ` e ${nv} video` : ''}. Tocca per aprire e scaricare.` : 'Ancora niente: carica la prima!'}</p>
       ${s.righe.length ? bottoniScarica(s) : ''}
       ${elim.length ? `<button class="btn ghost full" data-a="galselon" style="color:var(--pink)">Elimina foto o video…</button>` : ''}`;
  const piede = sel ? `<div class="row" style="position:sticky;bottom:-20px;background:var(--bg);padding:10px 0;gap:8px">
      <button class="btn ghost grow" data-a="galseloff">Annulla</button>
      <button class="btn grow" data-a="galselelimina" ${nSel && !s.busy ? '' : 'disabled'} style="background:var(--pink);color:#1B2346">${s.busy ? 'Elimino…' : s.confermaSel ? `Sicuro? Tocca per eliminare ${nSel}` : `Elimina ${nSel || ''}`}</button></div>` : '';
  return `${tit}${testa}
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">${s.righe.map(cella).join('')}</div>${piede}`;
}
function vistaSheet() {
  const s = S.sheet;
  if (s.tipo === 'augkid') return `<div class="overlay" data-a="chiudisheet"><div class="sheet" role="dialog" aria-modal="true"><h2>Auguri di ${esc(s.nome)}</h2>
    <p class="small mute">Compariranno sulla TV dopo la mezzanotte, con la foto di ${esc(s.nome)}.</p>
    <textarea id="aug-kid" data-k="auguri" maxlength="160" rows="3" placeholder="es. Buon anno a tutti! Più giochi e meno compiti!" style="width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:rgba(255,246,229,.06);color:var(--ink);font:inherit;resize:none">${esc(s.auguri || '')}</textarea>
    <span class="tiny mute">Al massimo 160 caratteri.</span>
    <button class="btn full" data-a="salvaaugkid" ${s.busy ? 'disabled' : ''}>Salva</button><button class="btn ghost full" data-a="chiudisheet">Annulla</button></div></div>`;
  if (s.tipo === 'galleria') return `<div class="overlay" data-a="chiudisheet"><div class="sheet" role="dialog" aria-modal="true">${vistaGalleria(s)}<button class="btn ghost full" data-a="chiudisheet">Chiudi</button></div></div>`;
  let b = '';
  if (s.tipo === 'figlio') b = `<h2>${s.id ? 'Modifica bimbo' : 'Nuovo bimbo'}</h2>${formFiglio('s', s.nome, s.eta, s.titolo, s.visoPrev, s.visoUrl, s.auguri)}
    ${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ''}
    <button class="btn full" data-a="ssalvafiglio" ${s.busy ? 'disabled' : ''}>Salva</button>
    ${s.id ? `<button class="btn danger full" data-a="seliminafiglio" ${s.busy ? 'disabled' : ''}>${s.conferma ? 'Tocca di nuovo per eliminare' : 'Elimina'}</button>` : ''}`;
  if (s.tipo === 'me') b = `<h2>Il tuo profilo</h2>
    <div class="photo-pick"><div class="big">${s.fotoPrev ? `<img src="${s.fotoPrev}" alt="">` : (S.me.foto_path && S.urls[S.me.foto_path] ? `<img src="${esc(S.urls[S.me.foto_path])}" alt="">` : 'Foto')}</div>
      <div class="col grow"><button class="btn ghost" data-a="visocam" data-v="me">Scatta un selfie</button><label class="btn ghost filebtn">Dalla galleria<input type="file" accept="image/*" data-file="visogal" data-dest="me"></label></div></div>
    ${sceltaVoce(s.voce)}
    <div class="field"><label for="s-nome">Nome</label><input id="s-nome" type="text" data-k="nome" value="${esc(s.nome)}"></div>
    <div class="field"><label for="s-cognome">Cognome</label><input id="s-cognome" type="text" data-k="cognome" value="${esc(s.cognome)}"></div>
    <div class="field"><label for="s-sopr">Soprannome (facoltativo)</label><input id="s-sopr" type="text" data-k="soprannome" value="${esc(s.soprannome)}"></div>
    ${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ''}
    <button class="btn full" data-a="ssalvame" ${s.busy ? 'disabled' : ''}>Salva</button>`;
  if (s.tipo === 'scontrino' || s.tipo === 'scontrinovedi') b = sheetSpese(s);
  if (s.tipo.startsWith('ad')) b = sheetAdmin(s);
  if (s.tipo === 'fam') b = `<h2>La tua famiglia</h2>
    <div class="field"><label for="s-fc">Cognome della famiglia</label><input id="s-fc" type="text" data-k="cognome" value="${esc(s.cognome)}"></div>
    <div class="field"><label for="s-fn">Nickname della squadra</label><input id="s-fn" type="text" data-k="nickname" value="${esc(s.nickname)}"></div>
    ${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ''}
    <button class="btn full" data-a="ssalvafam" ${s.busy ? 'disabled' : ''}>Salva</button>`;
  return `<div class="overlay" data-a="chiudisheet"><div class="sheet" role="dialog" aria-modal="true">${b}<button class="btn ghost full" data-a="chiudisheet">Annulla</button></div></div>`;
}

// ================================================================ SERATA: PRONOSTICI, VOTI, SPAREGGIO, CLASSIFICHE
S.g = { tutti: [], famiglie: [], pron: {}, pronFam: null, jolly: null, pag: {}, vp: {}, vtab: 'pagelle', sp: null, spVoto: null, ris: null, tick: null };
const FASI_SERATA = ['attesa', 'pronostici', 'votazioni', 'votazioni_chiuse', 'premiazione', 'fine'];
const pers = id => S.g.tutti.find(p => p.id === id) || {};
const fam = id => S.g.famiglie.find(f => f.id === id) || null;
const inGara = () => S.g.tutti.filter(p => p.tipo === 'adulto' && p.presente && !p.senza_pigiama);

async function caricaFase() {
  const f = S.serata && S.serata.fase;
  if (!FASI_SERATA.includes(f)) return;
  const [tutti, famiglie] = await Promise.all([
    q(sb.from('persone').select('*').order('creata_il')),
    q(sb.from('famiglie').select('*').order('cognome'))
  ]);
  S.g.tutti = tutti; S.g.famiglie = famiglie;
  const io = tutti.find(p => p.id === S.me.id); if (io) S.me = io;
  await preparaUrl([...tutti.map(p => p.foto_path), ...tutti.map(p => p.viso_path), ...famiglie.map(x => x.foto_path)]);
  if (f === 'pronostici') await caricaPronostici();
  if (f === 'votazioni' || f === 'votazioni_chiuse') await caricaVoti();
  if (f === 'fine') { try { S.g.ris = await q(sb.rpc('risultati')); } catch (e) { S.g.ris = null; } }
  await caricaSpareggio();
}
async function caricaPronostici() {
  const me = S.me.id;
  const [pr, pf, jo] = await Promise.all([
    q(sb.from('pronostici').select('*').eq('votante_id', me)),
    q(sb.from('pronostici_famiglia').select('*').eq('votante_id', me)),
    q(sb.from('jolly').select('*').eq('votante_id', me))
  ]);
  S.g.pron = {}; pr.forEach(x => { S.g.pron[x.categoria_id] = x.persona_id; });
  S.g.pronFam = pf[0] ? pf[0].famiglia_id : null;
  S.g.jolly = jo[0] ? jo[0].categoria_id : null;
}
// chi arriva (o viene segnato assente) mentre si vota compare da solo, senza ricaricare l'app
setInterval(async () => {
  if (!S.me || S.screen !== 'main' || !S.serata || !['pronostici', 'votazioni'].includes(S.serata.fase) || !S.g.tutti || document.visibilityState !== 'visible') return;
  try {
    const tutti = await q(sb.from('persone').select('*').order('creata_il'));
    const firma = l => l.map(p => [p.id, p.presente, p.senza_pigiama, p.assente].join(':')).join('|');
    if (firma(tutti) === firma(S.g.tutti)) return;
    S.g.tutti = tutti; const io = tutti.find(p => p.id === S.me.id); if (io) S.me = io;
    await preparaUrl([...tutti.map(p => p.foto_path), ...tutti.map(p => p.viso_path)]);
    const scrive = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (!S.sheet && !scrive && S.tab === 'home') render();
  } catch (e) { /* riprovo */ }
}, 12000);
async function caricaVoti() {
  const me = S.me.id;
  const [pg, vp] = await Promise.all([
    q(sb.from('pagelle').select('*').eq('votante_id', me)),
    q(sb.from('voti_premi').select('*').eq('votante_id', me))
  ]);
  S.g.pag = {}; pg.forEach(x => { S.g.pag[x.persona_id] = { s: x.stelle, conf: x.confermato }; });
  S.g.vp = {}; vp.forEach(x => { S.g.vp[x.categoria_id] = { pid: x.persona_id, conf: x.confermato }; });
}
async function caricaSpareggio() {
  const id = S.serata && S.serata.spareggio_id;
  if (!id) { S.g.sp = null; S.g.spVoto = null; fermaTick(); return; }
  S.g.sp = await q(sb.from('spareggi').select('*').eq('id', id).single());
  const v = await q(sb.from('voti_spareggio').select('*').eq('spareggio_id', id).eq('votante_id', S.me.id));
  S.g.spVoto = v[0] ? v[0].persona_id : null;
  avviaTick();
}
function avviaTick() { if (!S.g.tick) S.g.tick = setInterval(() => { if (S.g.sp && S.screen === 'main' && !S.sheet) render(); }, 1000); }
function fermaTick() { if (S.g.tick) { clearInterval(S.g.tick); S.g.tick = null; } }

// --- salvataggi (aggiornamento immediato sullo schermo, poi sul server)
async function salva(fn, annulla) {
  try { await fn(); } catch (e) { if (annulla) annulla(); toast(erroreLeggibile(e)); render(); }
}
async function scegliPronostico(cat, pid) {
  if (S.g.jolly === cat) return;
  if (Object.entries(S.g.pron).some(([k, x]) => +k !== cat && x === pid)) return;   // già scelto per un altro premio
  const prima = S.g.pron[cat]; S.g.pron[cat] = pid; render();
  await salva(() => q(sb.from('pronostici').upsert({ votante_id: S.me.id, categoria_id: cat, persona_id: pid }, { onConflict: 'votante_id,categoria_id' })),
    () => { S.g.pron[cat] = prima; });
}
async function scegliFamiglia(fid) {
  const prima = S.g.pronFam; S.g.pronFam = fid; render();
  await salva(() => q(sb.from('pronostici_famiglia').upsert({ votante_id: S.me.id, famiglia_id: fid }, { onConflict: 'votante_id' })),
    () => { S.g.pronFam = prima; });
}
async function cambiaJolly(cat) {
  const prima = { jolly: S.g.jolly, pron: { ...S.g.pron } };
  if (S.g.jolly === cat) {
    S.g.jolly = null; delete S.g.pron[cat]; render();
    await salva(async () => {
      await q(sb.from('jolly').delete().eq('votante_id', S.me.id));
      await q(sb.from('pronostici').delete().eq('votante_id', S.me.id).eq('categoria_id', cat));
    }, () => { S.g.jolly = prima.jolly; S.g.pron = prima.pron; });
    return;
  }
  const vecchia = S.g.jolly;
  // se avevi pronosticato te stesso in un altro premio, quel pronostico si toglie: una persona vale un solo premio
  const doppio = Object.entries(S.g.pron).find(([k, x]) => +k !== cat && +k !== vecchia && x === S.me.id);
  S.g.jolly = cat; S.g.pron[cat] = S.me.id;
  if (vecchia) delete S.g.pron[vecchia];
  if (doppio) delete S.g.pron[doppio[0]];
  render();
  await salva(async () => {
    if (vecchia) await q(sb.from('pronostici').delete().eq('votante_id', S.me.id).eq('categoria_id', vecchia));
    if (doppio) await q(sb.from('pronostici').delete().eq('votante_id', S.me.id).eq('categoria_id', +doppio[0]));
    await q(sb.from('jolly').upsert({ votante_id: S.me.id, categoria_id: cat }, { onConflict: 'votante_id' }));
    await q(sb.from('pronostici').upsert({ votante_id: S.me.id, categoria_id: cat, persona_id: S.me.id }, { onConflict: 'votante_id,categoria_id' }));
  }, () => { S.g.jolly = prima.jolly; S.g.pron = prima.pron; });
  toast('Jolly giocato: in bocca al lupo!');
}
async function daiStelle(pid, n) {
  const prima = S.g.pag[pid];
  if (prima && prima.s === n) {
    delete S.g.pag[pid]; render();
    await salva(() => q(sb.from('pagelle').delete().eq('votante_id', S.me.id).eq('persona_id', pid)), () => { S.g.pag[pid] = prima; });
    return;
  }
  S.g.pag[pid] = { s: n, conf: !!(prima && prima.conf) }; render();
  await salva(() => q(sb.from('pagelle').upsert({ votante_id: S.me.id, persona_id: pid, stelle: n }, { onConflict: 'votante_id,persona_id' })),
    () => { if (prima) S.g.pag[pid] = prima; else delete S.g.pag[pid]; });
}
async function votaPremio(cat, pid) {
  const prima = S.g.vp[cat];
  if (prima && prima.pid === pid) {
    delete S.g.vp[cat]; render();
    await salva(() => q(sb.from('voti_premi').delete().eq('votante_id', S.me.id).eq('categoria_id', cat)), () => { S.g.vp[cat] = prima; });
    return;
  }
  S.g.vp[cat] = { pid, conf: !!(prima && prima.conf) }; render();
  await salva(() => q(sb.from('voti_premi').upsert({ votante_id: S.me.id, categoria_id: cat, persona_id: pid }, { onConflict: 'votante_id,categoria_id' })),
    () => { if (prima) S.g.vp[cat] = prima; else delete S.g.vp[cat]; });
}
async function confermaVoti() {
  await q(sb.rpc('conferma_voti'));
  await caricaVoti();
  toast('Voti confermati!');
}
async function votaSpareggio(pid) {
  const sp = S.g.sp;
  if (!sp || S.g.spVoto) return;
  S.g.spVoto = pid; render();
  await salva(() => q(sb.from('voti_spareggio').insert({ spareggio_id: sp.id, votante_id: S.me.id, persona_id: pid })), () => { S.g.spVoto = null; });
}

// --- viste
function avatarGara(p, size) {
  if (p.tipo === 'bimbo' && !p.foto_path) {
    const f = fam(p.famiglia_id), url = f && f.foto_path && S.urls[f.foto_path];
    if (url) return `<span class="av" style="width:${size || 44}px;height:${size || 44}px"><img src="${esc(url)}" alt=""></span>`;
  }
  return avatar(p, size);
}
function chipPersona(p, on, attr, disabled, nota) {
  return `<button class="pchip ${on ? 'on' : ''}" ${attr} ${disabled ? 'disabled' : ''} aria-pressed="${on}">${avatarGara(p, 34)}<span>${esc(nomeVisto(p))}${nota ? `<small>${esc(nota)}</small>` : ''}</span></button>`;
}
function vistaSerata() {
  const f = S.serata.fase;
  if (S.g.sp) return vistaSpareggio();
  if (f === 'attesa') return `<div class="card" style="text-align:center;padding:24px">${ICONE.luna}<div class="f" style="font-size:28px">Benvenuti!</div><p class="mute">Tra poco si aprono i pronostici.</p>${luci()}</div>
    ${S.g.famiglie.map(x => `<div class="card row">${(() => { const u = x.foto_path && S.urls[x.foto_path]; return u ? `<span class="av" style="width:56px;height:56px;border-radius:14px"><img src="${esc(u)}" alt=""></span>` : ''; })()}<div class="grow"><b>${esc(nomeFamiglia(x))}</b><div class="tiny mute">${S.g.tutti.filter(p => p.famiglia_id === x.id).map(p => esc(nomeVisto(p))).join(', ')}</div></div></div>`).join('')}`;
  if (!S.me.presente && f !== 'fine') return `<div class="card" style="text-align:center;padding:24px"><h3>Non risulti ancora arrivato</h3><p class="small mute">Chiedi a ${esc(C.ORGANIZZATORE || 'Salvatore')} di segnarti presente.</p></div>`;
  if (f === 'pronostici') return vistaPronostici();
  if (f === 'votazioni') return vistaVotazioni();
  if (f === 'votazioni_chiuse') return `<div class="card" style="text-align:center;padding:30px"><div class="f" style="font-size:26px">Votazioni chiuse</div><p class="mute">I risultati sono segreti fino alla premiazione.</p></div>`;
  if (f === 'premiazione') return `${cardSelfie()}<div class="card" style="text-align:center;padding:44px 18px">${ICONE.luna}<div class="f" style="font-size:36px;color:var(--acc)">Occhi sulla TV!</div><p class="mute">La premiazione è iniziata.</p>${luci()}</div>${cardRicordi()}`;
  if (f === 'fine') return vistaFine() + cardRicordi();
  return '';
}
function vistaPronostici() {
  const g = inGara(), j = S.g.jolly, cats = S.categorie;
  const fatti = cats.filter(c => S.g.pron[c.id]).length + (S.g.pronFam ? 1 : 0);
  return `<div><div class="f" style="font-size:28px">Chi vince?</div><p class="small mute">Pronostico giusto <b>+${S.serata.punti_pronostico}</b>. Jolly "Vinco io!" su una sola categoria: <b>+${S.serata.punti_jolly_vinto}</b> se vinci, <b>${S.serata.punti_jolly_perso}</b> se perdi.</p></div>
    <div class="card row"><span class="grow small">Fatti <b>${fatti} / ${cats.length + 1}</b></span>${fatti === cats.length + 1 ? '<span class="tag" style="background:var(--ok);color:#0F3320">Completo</span>' : ''}</div>
    ${cats.map(c => {
      const mio = j === c.id;
      return `<div class="card"><div class="row" style="margin-bottom:10px"><b class="grow">${esc(c.nome)}</b>
        ${!S.me.senza_pigiama ? `<button class="chip ${mio ? 'on' : ''}" data-a="gjolly" data-v="${c.id}" ${j && !mio ? 'disabled style="opacity:.35"' : ''}>${mio ? 'Jolly giocato' : 'Vinco io!'}</button>` : ''}</div>
        ${mio ? `<p class="tiny mute" style="margin-bottom:8px">Hai puntato su te stesso. Tocca "Jolly giocato" per annullare.</p>` : ''}
        <div class="pchips">${g.map(p => {
          const altrove = Object.entries(S.g.pron).find(([k, x]) => +k !== c.id && x === p.id);
          const nota = altrove ? 'già scelto per ' + ((cats.find(k => k.id === +altrove[0]) || {}).nome || '') : '';
          return chipPersona(p, S.g.pron[c.id] === p.id, `data-a="gpron" data-c="${c.id}" data-v="${p.id}"`, (mio && p.id !== S.me.id) || !!altrove, nota);
        }).join('')}</div></div>`;
    }).join('')}
    <div class="card"><b>${esc(PREMIO_FAM)}</b><div class="pchips" style="margin-top:10px">${S.g.famiglie.filter(x => S.g.tutti.some(p => p.famiglia_id === x.id && p.presente)).map(x => `<button class="pchip ${S.g.pronFam === x.id ? 'on' : ''}" data-a="gpronfam" data-v="${x.id}" style="padding-left:14px"><span>${esc(x.nickname)}<small>Famiglia ${esc(x.cognome)}</small></span></button>`).join('')}</div></div>
    <p class="tiny mute">Ogni persona può essere scelta per un solo premio. Ogni scelta si salva da sola: puoi cambiare idea finché ${esc(C.ORGANIZZATORE || 'l\'organizzatore')} non chiude i pronostici.</p>`;
}
function vistaVotazioni() {
  const pag = S.g.pag, vp = S.g.vp, cats = S.categorie;
  const npag = Object.keys(pag).length, nvp = Object.keys(vp).length;
  const daConf = Object.values(pag).filter(x => !x.conf).length + Object.values(vp).filter(x => !x.conf).length;
  // voto completo = 4 premi + stelle a ogni pigiama in gara delle altre famiglie + nessuno ancora in arrivo
  const daStellare = S.g.tutti.filter(p => p.presente && !p.senza_pigiama && p.famiglia_id !== S.me.famiglia_id);
  const senzaStelle = daStellare.filter(p => !pag[p.id]);
  const inArrivo = S.g.tutti.filter(p => !p.presente && !p.assente);
  const completo = nvp === cats.length && !senzaStelle.length && !daConf && !inArrivo.length;
  const tuttiConf = completo;
  let corpo = '';
  if (S.g.vtab === 'pagelle') {
    const altre = S.g.famiglie.filter(x => x.id !== S.me.famiglia_id);
    corpo = `<p class="tiny mute">Da 1 a 5 stelle a ogni pigiama delle altre famiglie, bimbi compresi: per completare il voto servono le stelle a tutti. Tocca di nuovo la stessa stella per cambiare il voto.</p>
    ${altre.map(x => {
      const m = S.g.tutti.filter(p => p.famiglia_id === x.id && p.presente && !p.senza_pigiama);
      const attesi = S.g.tutti.filter(p => p.famiglia_id === x.id && !p.presente && !p.assente);
      if (!m.length) return attesi.length ? `<div class="card" style="opacity:.6"><b>${esc(nomeFamiglia(x))}</b><p class="small mute" style="margin-top:6px">In arrivo: ${attesi.map(p => esc(nomeVisto(p))).join(', ')}. Quando arrivano potrai dare le stelle anche a loro.</p></div>` : '';
      return `<div class="card"><b>${esc(nomeFamiglia(x))}</b>${m.map(p => {
        const v = pag[p.id];
        return `<div class="member" style="flex-wrap:wrap">${avatarGara(p, 46)}<div class="grow"><b>${esc(nomeVisto(p))}</b><div class="tiny mute">${p.tipo === 'bimbo' ? esc(p.titolo_buffo) : 'Adulto'}</div></div>${v && v.conf ? '<span class="tag">Confermato</span>' : ''}
          <div class="stars" style="flex-basis:100%">${[1, 2, 3, 4, 5].map(n => `<button class="star ${v && v.s >= n ? 'on' : ''}" data-a="gstella" data-p="${p.id}" data-v="${n}" aria-label="${n} stelle a ${esc(nomeVisto(p))}">★</button>`).join('')}</div></div>`;
      }).join('')}${attesi.length ? `<p class="tiny mute" style="margin-top:8px">In arrivo: ${attesi.map(p => esc(nomeVisto(p))).join(', ')}</p>` : ''}</div>`;
    }).join('')}`;
  } else {
    const g = inGara().filter(p => p.id !== S.me.id);
    corpo = `<p class="tiny mute">Un adulto per premio, anche della tua famiglia. Mai te stesso, mai la stessa persona per due premi.</p>
    ${cats.map(c => {
      const v = vp[c.id];
      return `<div class="card"><div class="row" style="margin-bottom:10px"><b class="grow">${esc(c.nome)}</b>${v && v.conf ? '<span class="tag">Confermato</span>' : ''}</div>
        <div class="pchips">${g.map(p => {
          const altrove = Object.entries(vp).find(([k, x]) => +k !== c.id && x.pid === p.id);
          const nota = altrove ? 'già votato per ' + ((cats.find(k => k.id === +altrove[0]) || {}).nome || '') : '';
          return chipPersona(p, !!(v && v.pid === p.id), `data-a="gvp" data-c="${c.id}" data-v="${p.id}"`, !!altrove, nota);
        }).join('')}</div></div>`;
    }).join('')}`;
  }
  const nStelle = daStellare.length - senzaStelle.length;
  const mancano = [nvp < cats.length ? `<b>${cats.length - nvp}</b> ${cats.length - nvp === 1 ? 'premio' : 'premi'}` : '', senzaStelle.length ? `le stelle a <b>${senzaStelle.length}</b> ${senzaStelle.length === 1 ? 'persona' : 'persone'}` : ''].filter(Boolean);
  const avvisoArrivo = inArrivo.length ? `<div class="small" style="color:var(--acc)">Ancora in arrivo: <b>${inArrivo.map(p => esc(nomeVisto(p))).join(', ')}</b>. Quando arrivano dovrai votare anche loro: il voto sarà completo solo dopo.</div>` : '';
  return `<div class="seg"><button class="${S.g.vtab === 'pagelle' ? 'on' : ''}" data-a="gvtab" data-v="pagelle">Stelle · ${nStelle}/${daStellare.length}</button><button class="${S.g.vtab === 'premi' ? 'on' : ''}" data-a="gvtab" data-v="premi">Premi · ${nvp}/${cats.length}</button></div>
    ${corpo}
    <div class="card col" style="position:sticky;bottom:64px;background:var(--bg2)">
      ${tuttiConf ? `<div class="row"><span class="grow"><b style="color:var(--ok)">✓ Hai votato tutto!</b><div class="tiny mute">Puoi ancora cambiare i voti finché le votazioni sono aperte.</div></span></div>`
        : `<div class="small">${daConf ? `<b>${daConf}</b> ${daConf === 1 ? 'voto da confermare' : 'voti da confermare'}` : 'Nessun voto nuovo da confermare'}${mancano.length ? ` · mancano ${mancano.join(' e ')}` : ''}</div>${avvisoArrivo}`}
      <button class="btn full" data-a="gconferma" ${daConf ? '' : 'disabled'}>Conferma voto</button>
      <p class="tiny mute">Anche dopo la conferma puoi cambiare i voti finché le votazioni sono aperte: ogni modifica si salva da sola.</p>
    </div>`;
}
function vistaSpareggio() {
  const sp = S.g.sp, cat = S.categorie.find(c => c.id === sp.categoria_id) || {};
  const resta = Math.max(0, Math.ceil((new Date(sp.fine) - new Date()) / 1000));
  const chiuso = resta === 0 || sp.vincitore_id;
  return `<div class="card" style="text-align:center;border-color:var(--pink)"><div class="f" style="font-size:30px;color:var(--pink)">Pareggio!</div><p class="small mute">${esc(cat.nome || '')}</p>
      <div class="big-num" style="${resta <= 5 ? 'color:var(--bad)' : ''}">${chiuso ? '–' : resta}</div><p class="tiny mute">${chiuso ? 'Spareggio chiuso: guarda la TV!' : 'secondi per votare'}</p></div>
    ${S.me.tipo !== 'adulto' || !S.me.presente ? '<p class="mute">Solo gli adulti presenti votano.</p>'
      : S.g.spVoto ? `<div class="card" style="text-align:center"><b>Hai votato ${esc(nomeVisto(pers(S.g.spVoto)))}</b><p class="tiny mute">Aspetta il risultato sulla TV.</p></div>`
      : `<div class="col">${sp.candidati.map(id => { const p = pers(id); const io = id === S.me.id; return `<button class="opt" data-a="gsp" data-v="${id}" ${chiuso || io ? 'disabled style="opacity:.4"' : ''}>${avatar(p, 56)}<span class="grow"><b style="font-size:18px">${esc(nomeVisto(p))}</b>${io ? '<br><span class="tiny mute">Non puoi votare te stesso</span>' : ''}</span></button>`; }).join('')}</div>`}`;
}
function vistaFine() {
  const R = S.g.ris;
  if (!R) return `<div class="card">Classifiche non disponibili. <button class="chip" data-a="gaggiorna">Riprova</button></div>`;
  const segno = x => x == null ? '–' : (x > 0 ? '+' : '') + x;
  const io = R.adulti.find(a => a.persona_id === S.me.id);
  const pos = R.adulti.findIndex(a => a.persona_id === S.me.id) + 1;
  return `${io ? `<div class="card"><h3>I tuoi punti · ${pos}° posto</h3><div class="row" style="justify-content:space-between;text-align:center">${[['Pigiama', io.pigiama], ['Pronostico', segno(io.pronostico)], ['Jolly', segno(io.jolly)], ['Totale', io.totale]].map(([l, v]) => `<div><div class="f" style="font-size:26px;color:var(--acc)">${v}</div><div class="tiny mute">${l}</div></div>`).join('')}</div></div>` : ''}
    <div class="card"><h3>Vincitori</h3>${R.premi.map(c => { const p = c.vincitore_id ? pers(c.vincitore_id) : null; return `<div class="member">${p ? avatar(p, 40) : ''}<div class="grow"><div class="tiny mute">${esc(c.nome)}</div><b>${p ? esc(nomeVisto(p)) + ' ' + esc(p.cognome || '') : 'Nessun vincitore'}</b></div></div>`; }).join('')}
      ${R.famiglia_vincitrice ? `<div class="member"><div class="grow"><div class="tiny mute">${esc(PREMIO_FAM)}</div><b>${esc(nomeFamiglia(fam(R.famiglia_vincitrice)))}</b></div></div>` : ''}</div>
    <div class="card" style="overflow-x:auto"><h3>Classifica adulti</h3><table class="tab"><tr><th>#</th><th>Nome</th><th class="n">Pig.</th><th class="n">Pron.</th><th class="n">Jolly</th><th class="n">Tot.</th></tr>
      ${R.adulti.map((a, i) => `<tr style="${a.persona_id === S.me.id ? 'color:var(--acc)' : ''}"><td>${i + 1}</td><td>${esc(nomeVisto(pers(a.persona_id)))}</td><td class="n">${a.pigiama}</td><td class="n">${segno(a.pronostico)}</td><td class="n">${segno(a.jolly)}</td><td class="n"><b>${a.totale}</b></td></tr>`).join('')}</table></div>`;
}

async function azioneSerata(a, v, el) {
  switch (a) {
    case 'gpron': await scegliPronostico(+el.dataset.c, v); return true;
    case 'gpronfam': await scegliFamiglia(v); return true;
    case 'gjolly': await cambiaJolly(+v); return true;
    case 'gstella': await daiStelle(el.dataset.p, +v); return true;
    case 'gvp': await votaPremio(+el.dataset.c, v); return true;
    case 'gvtab': S.g.vtab = v; window.scrollTo(0, 0); return true;
    case 'gconferma': await confermaVoti(); return true;
    case 'gsp': await votaSpareggio(v); return true;
    case 'gaggiorna': await caricaFase(); return true;
  }
  return false;
}

// ================================================================ ORGANIZZATORE
const FASI_ORDINE = ['iscrizioni', 'attesa', 'pronostici', 'votazioni', 'votazioni_chiuse', 'premiazione', 'fine'];
const FASI_SPIEGA = {
  iscrizioni: 'Gli amici si iscrivono dal link. Nessun voto possibile.',
  attesa: 'La sera della festa: segna arrivi e pigiami. Ti consiglio di chiudere anche le iscrizioni.',
  pronostici: 'Sui telefoni si apre "Chi vince?" con pronostici e jolly.',
  votazioni: 'I pronostici si chiudono e si aprono pagelle e premi.',
  votazioni_chiuse: 'Nessuno può più votare. I risultati restano segreti.',
  premiazione: 'Si sbloccano i risultati e parte la premiazione sulla TV.',
  fine: 'Le classifiche diventano visibili sui telefoni di tutti.'
};
const PREMIO_FAM = 'Famiglia col miglior pigiama';   // nome del premio famiglia
const SUPPORTI = { selfie: 'selfie in diretta sulla TV', timer60: 'timer 1 min', timer30: 'timer 30 s', pregi: 'conta pregi', karaoke: 'karaoke', mimo: 'carte film', canzone: 'carte canzoni', amore: 'canzone d\'amore in sottofondo' };
S.adm = { sez: 'arrivi', famiglie: [], persone: [], avz: null, pegni: [], carte: [], brani: [], cat: [], caricato: false, poll: null };

async function caricaAdmin() {
  const A = S.adm;
  const [famiglie, persone, pegni, carte, brani, cat, serata] = await Promise.all([
    q(sb.from('famiglie').select('*').order('cognome')),
    q(sb.from('persone').select('*').order('creata_il')),
    q(sb.from('pegni').select('*').order('id')),
    q(sb.from('carte').select('*').order('id')),
    q(sb.from('brani_karaoke').select('*').order('ordine')),
    q(sb.from('categorie').select('*').order('ordine')),
    q(sb.from('serata').select('*').eq('id', 1).single())
  ]);
  Object.assign(A, { famiglie, persone, pegni, carte, brani, cat, caricato: true });
  S.serata = serata;
  try { A.utenti = Object.fromEntries((await q(sb.rpc('accessi'))).map(r => [r.persona_id, r.utente])); }
  catch (e) { A.utenti = A.utenti || {}; console.warn('accessi', e); }
  await Promise.all([aggiornaAvanzamento(false), preparaUrl([...famiglie.map(f => f.foto_path), ...persone.map(p => p.foto_path), ...persone.map(p => p.viso_path)])]);
}
// ---- regia: nomi utente, PIN e foto di tutti
function utenteSuggerito(nome, cognome) {
  const pulito = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const base = [pulito(nome), pulito(cognome)].filter(Boolean).join('.') || 'invitato';
  const usati = new Set(Object.values(S.adm.utenti || {}));
  let u = base, i = 2; while (usati.has(u)) u = base + (i++);
  return u;
}
function pinCasuale() {
  const n = new Uint32Array(1);
  for (;;) { crypto.getRandomValues(n); const p = String(n[0] % 1e6).padStart(6, '0'); if (new Set(p).size >= 4) return p; }
}
// quali foto ha una persona o una famiglia: [campo, etichetta, forma]
function fotoDi(tipo, x) {
  if (tipo === 'f') return [['foto_path', 'Foto di famiglia', 'rett']];
  return x.tipo === 'bimbo' ? [['viso_path', 'Viso (per l\'omino)', 'ovale'], ['foto_path', 'Foto in pigiama', 'rett']] : [['foto_path', 'Viso', 'ovale']];
}
function sezioneFoto(tipo, x) {
  if (!x) return '<p class="tiny mute">Le foto si aggiungono dopo aver salvato.</p>';
  return `<div class="card col"><b>Foto</b>${fotoDi(tipo, x).map(([c, et, forma]) => {
    const path = x[c], url = path && S.urls[path], key = tipo + ':' + c;
    return `<div class="member" style="align-items:center;flex-wrap:wrap">
      <span class="av" style="width:64px;height:${forma === 'ovale' ? 80 : 64}px;border-radius:${forma === 'ovale' ? '50%' : '12px'};flex:none">${url ? `<img src="${esc(url)}" alt="" style="width:100%;height:100%;object-fit:cover">` : '<span class="tiny mute">nessuna</span>'}</span>
      <div class="grow col" style="gap:6px"><b class="small">${esc(et)}</b><div class="chips">
        ${url ? `<button class="chip" data-a="adfotoritocca" data-v="${key}">Ritocca / ruota</button>` : ''}
        <label class="chip filebtn">${path ? 'Sostituisci' : 'Aggiungi'}<input type="file" accept="image/*" data-file="adfoto" data-v="${key}"></label>
        ${path ? `<button class="chip" data-a="adfotodel" data-v="${key}" style="color:var(--pink)">${S.sheet && S.sheet.confFoto === key ? 'Sicuro? Tocca ancora' : 'Elimina'}</button>` : ''}
      </div></div></div>`;
  }).join('')}<span class="tiny mute">Ritocca: sposta, ingrandisci o rimpicciolisci, ruota e scegli il formato.</span></div>`;
}
async function fotoAdmin(key, file) {
  const s = S.sheet, [tipo, campo] = key.split(':');
  const x = tipo === 'f' ? famDi(s.id) : personaDi(s.id);
  const forma = fotoDi(tipo, x).find(f => f[0] === campo)[2];
  if (!file) { const r = await fetch(S.urls[x[campo]]); if (!r.ok) throw new Error('Non riesco a scaricare la foto'); file = await r.blob(); }
  const blob = await window.Viso.apri({ file, titolo: x.nome || nomeFamiglia(x), rettangolo: forma === 'rett', giaRitagliata: forma === 'ovale' && !!x[campo] && !s.fotoNuova });
  if (!blob) return false;
  toast('Salvataggio foto…');
  const famId = tipo === 'f' ? x.id : x.famiglia_id, vecchia = x[campo];
  const path = await caricaFoto(`${famId}/${x.id}-${campo === 'viso_path' ? 'viso-' : ''}${Date.now()}.jpg`, blob);
  await q(sb.from(tipo === 'f' ? 'famiglie' : 'persone').update({ [campo]: path }).eq('id', x.id));
  if (vecchia) await rimuoviFoto(vecchia);
  x[campo] = path; await preparaUrl([path]);
  if (S.me) await caricaFamiglia();
  toast('Foto salvata'); aggiornaOmini(true);
  return true;
}
async function aggiornaAvanzamento(ridisegna) {
  try { S.adm.avz = await q(sb.rpc('avanzamento')); } catch (e) { console.warn(e); }
  if (ridisegna && inRegia() && !(document.activeElement && document.activeElement.tagName === 'INPUT')) render();
}
function avviaPolling() {
  if (S.adm.poll) return;
  S.adm.poll = setInterval(() => {
    if (inRegia() && document.visibilityState === 'visible') aggiornaAvanzamento(true);
  }, 5000);
}
const membriDi = famId => S.adm.persone.filter(p => p.famiglia_id === famId).sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === 'adulto' ? -1 : 1));
const famDi = id => S.adm.famiglie.find(f => f.id === id);
const personaDi = id => S.adm.persone.find(p => p.id === id);

function vistaAdmin() {
  const A = S.adm;
  if (!A.caricato) return `<div class="center"><div class="spinner"></div></div>`;
  const sez = [['arrivi', 'Arrivi'], ['fasi', 'Fasi'], ['show', 'Show'], ['iscritti', 'Iscritti'], ['impost', 'Impost.']]
    .map(([k, l]) => `<button class="${A.sez === k ? 'on' : ''}" data-a="adsez" data-v="${k}">${l}</button>`).join('');
  let b = '';
  if (A.sez === 'arrivi') b = adminArrivi();
  if (A.sez === 'fasi') b = adminFasi();
  if (A.sez === 'iscritti') b = adminIscritti();
  if (A.sez === 'impost') b = adminImpostazioni();
  if (A.sez === 'show') b = vistaShow();
  return `<div class="seg">${sez}</div>${b}`;
}
// ---------------------------------------------------------------- cruscotto: bottoni grandi per guidare la serata
function vistaCruscotto() {
  const A = S.adm;
  if (!A.caricato) return `<div class="center"><div class="spinner"></div></div>`;
  const tv = S.serata.tv || {}, fase = S.serata.fase, z = A.avz || {};
  const iF = FASI_ORDINE.indexOf(fase), inPremi = ['premiazione', 'fine'].includes(fase) && tv.steps && !tv.prima;
  const passo = tv.steps && tv.steps[tv.i];
  const qui = (k, c) => passo && passo.k === k && (c == null || String(passo.c) === String(c));
  const ha = k => tv.steps && tv.steps.some(x => x.k === k);
  const bott = (testo, sotto, att, attivo, extra = '') => `<button class="cru ${attivo ? 'on' : ''}" ${att}${extra}><b>${testo}</b>${sotto ? `<span>${sotto}</span>` : ''}</button>`;
  const fasi = FASI_ORDINE.map((k, j) => bott(`${j + 1}. ${esc(FASI[k])}`, j === iF ? 'adesso' : (j < iF ? 'fatta' : ''), j === iF ? 'disabled' : `data-a="adfase" data-v="${k}"`, j === iF)).join('');
  // prima parte
  let prima;
  if (tv.prima) {
    prima = `<div class="crugrid">
      ${bott('🎬 Apertura', '', 'data-a="adsalta" data-v="intro"', qui('intro'))}
      ${bott('🎡 Pegni', S.adm.persone.some(p => p.presente && p.senza_pigiama) ? 'chi è senza pigiama' : 'tutti in pigiama', `data-a="adsalta" data-v="${ha('pegniIntro') ? 'pegniIntro' : 'pegno'}"`, qui('pegniIntro') || qui('pegno'))}
      ${ha('nopegni') ? bott('🎯 Ruota dei nomi', 'un pegno a sorpresa', 'data-a="adsalta" data-v="nopegni"', qui('nopegni')) : ''}
      ${ha('bimbiIntro') ? bott('🧸 Premiazione bimbi', '', 'data-a="adsalta" data-v="bimbiIntro"', qui('bimbiIntro') || qui('bimbo') || qui('bimbiFine')) : ''}
      </div>
      <button class="btn full" data-a="adprimafine" style="background:var(--ok);margin-top:10px">Fine pegni e bimbi · la TV torna alla serata</button>`;
  } else if (inPremi) {
    prima = `<p class="small mute">${tv.primaFatta ? 'Fatta ✓ · la premiazione è partita dai premi.' : 'Fa parte della premiazione in corso.'}</p>`;
  } else {
    prima = `${tv.primaFatta ? '<p class="small" style="color:var(--ok);font-weight:800">Fatta ✓ · alla premiazione si parte dai premi</p>' : ''}
      <button class="cru big" data-a="adprima"><b>▶ ${tv.primaFatta ? 'Rifai pegni e bimbi' : 'Avvia pegni e bimbi'}</b><span>Anche con le votazioni aperte: i telefoni continuano a votare</span></button>`;
  }
  // seconda parte
  let seconda;
  if (inPremi) {
    seconda = `<div class="crugrid">
      ${A.cat.map(c => bott('🏆 ' + esc(c.nome), '', `data-a="adsalta" data-v="catTitle" data-c="${c.id}"`, ['catTitle', 'catFinal', 'catWin'].some(k => qui(k, c.id)))).join('')}
      ${bott('👨‍👩‍👧 ' + esc(PREMIO_FAM), '', 'data-a="adsalta" data-v="famTitle"', qui('famTitle') || qui('famFinal') || qui('famWin'))}
      ${bott('📊 Classifica', 'podio chiamato da te', 'data-a="adsalta" data-v="clAd"', qui('clAd'))}
      ${bott('🎆 Buon anno!', 'auguri sulla TV', 'data-a="adsalta" data-v="fine"', qui('fine'))}
      </div>`;
  } else {
    const pronta = fase === 'votazioni_chiuse';
    seconda = `<p class="small mute">Voti confermati: <b>${z.voti_completi ?? '–'} / ${z.adulti_presenti ?? '–'}</b>. ${pronta ? 'Votazioni chiuse: puoi partire.' : 'Prima chiudi le votazioni.'}</p>
      ${pronta ? `<button class="cru big" data-a="adfase" data-v="premiazione"><b>▶ Avvia i premi</b><span>${tv.primaFatta ? 'si parte dal primo premio' : 'con pegni e bimbi all\'inizio'}</span></button>`
        : (fase === 'votazioni' ? `<button class="cru big" data-a="adfase" data-v="votazioni_chiuse"><b>🔒 Chiudi le votazioni</b><span>poi avvii i premi</span></button>` : '')}`;
  }
  const inOnda = (tv.prima || inPremi) && passo
    ? `<div class="card col" style="border-color:var(--acc)"><div class="tiny mute" style="font-weight:800">ORA SULLA TV · ${tv.i + 1} DI ${tv.steps.length}</div><div class="f" style="font-size:24px">${esc(etichettaPasso(passo))}</div>
        <div class="row"><button class="btn ghost" data-a="adindietro" ${tv.i === 0 ? 'disabled' : ''} style="min-width:96px">◀</button><button class="btn grow" data-a="adavanti" ${tv.i >= tv.steps.length - 1 || S.serata.spareggio_id ? 'disabled' : ''} style="font-size:20px">Avanti ▶</button></div>
        <button class="btn ghost full" data-a="adcrushow">Vai ai comandi di questo momento (ruota, timer, carte…) ›</button></div>`
    : `<div class="card"><div class="tiny mute" style="font-weight:800">ORA SULLA TV</div><div class="f" style="font-size:22px">${esc(FASI[fase])}</div></div>`;
  return `${inOnda}
    <div class="card col"><h3>Prima parte · pegni e bimbi</h3>${prima}</div>
    <div class="card col"><h3>Seconda parte · premi</h3>${seconda}</div>
    <div class="card col"><h3>Fasi della serata</h3><div class="crugrid">${fasi}</div></div>`;
}
function contatori() {
  const P = S.adm.persone;
  const pres = P.filter(p => p.presente).length, senza = P.filter(p => p.presente && p.senza_pigiama).length;
  return `<div class="card row" style="justify-content:space-around;text-align:center">
    <div><div class="f" style="font-size:28px;color:var(--acc)">${pres}/${P.length}</div><div class="tiny mute">Presenti</div></div>
    <div><div class="f" style="font-size:28px;color:var(--pink)">${senza}</div><div class="tiny mute">Senza pigiama</div></div>
    <div><div class="f" style="font-size:28px">${P.filter(p => !p.presente && !p.assente).length}</div><div class="tiny mute">In arrivo</div></div>
    ${P.some(p => p.assente) ? `<div><div class="f" style="font-size:28px;color:var(--bad)">${P.filter(p => p.assente).length}</div><div class="tiny mute">Assenti</div></div>` : ''}
    <div><div class="f" style="font-size:28px">${P.filter(p => p.tipo === 'bimbo' && p.presente && !p.foto_path).length}</div><div class="tiny mute">Foto bimbi mancanti</div></div></div>`;
}
function adminArrivi() {
  const A = S.adm;
  return `${contatori()}${A.famiglie.map(f => {
    const m = membriDi(f.id);
    return `<div class="card"><div class="row" style="margin-bottom:4px"><div class="grow"><b>${esc(nomeFamiglia(f))}</b></div>${m.some(p => !p.presente && !p.assente) ? `<button class="chip" data-a="adfampres" data-v="${f.id}">Tutti presenti</button>` : ''}</div>
      ${m.map(p => `<div class="member" style="flex-wrap:wrap">${avatar(p, 40)}<div class="grow"><b>${esc(nomeVisto(p))}</b><div class="tiny mute">${p.tipo === 'bimbo' ? `${p.eta} anni` : (p.user_id ? 'Adulto' : 'Adulto senza account')}</div></div>
        <div class="row" style="flex-basis:100%;justify-content:flex-end;gap:8px;flex-wrap:wrap">${p.assente ? '' : `<button class="chip ${p.presente ? 'on' : ''}" data-a="adpres" data-v="${p.id}" aria-pressed="${p.presente}">Presente</button>`}
        <button class="chip" style="${p.assente ? 'background:var(--bad);color:#fff;border-color:var(--bad)' : ''}" data-a="adassente" data-v="${p.id}" aria-pressed="${!!p.assente}">${p.assente ? 'Assente ✕' : 'Assente'}</button>
        ${p.assente ? '' : p.tipo === 'adulto'
          ? `<button class="chip" style="${p.senza_pigiama ? 'background:var(--pink);color:#2A1630;border-color:var(--pink)' : ''}" data-a="adsenza" data-v="${p.id}" aria-pressed="${p.senza_pigiama}">Senza pigiama</button>`
          : `<label class="chip filebtn" style="${p.foto_path ? 'background:var(--ok);color:#0F3320;border-color:var(--ok)' : ''}">${p.foto_path ? 'Foto ok' : 'Foto'}<input type="file" accept="image/*" capture="environment" data-file="kidfoto" data-id="${p.id}"></label>`}
      </div></div>`).join('')}</div>`;
  }).join('')}<p class="tiny mute">Chi non è presente non vota e non può essere votato. Chi è senza pigiama vota, ma non può essere votato, e paga 2 pegni. <b>Assente</b> = non viene più: non vota, non è votato, e gli altri possono completare il voto senza di lui (finché qualcuno è "in arrivo", nessun voto risulta completo).</p>`;
}
function adminFasi() {
  const A = S.adm, z = A.avz || {}, fase = S.serata.fase, i = FASI_ORDINE.indexOf(fase);
  const prox = FASI_ORDINE[i + 1];
  const mancanti = z.bimbi_senza_foto || [];
  return `<div class="card col"><div class="tiny mute" style="font-weight:800">FASE ATTUALE</div><div class="f" style="font-size:26px;color:var(--acc)">${esc(FASI[fase])}</div><p class="small mute">${esc(FASI_SPIEGA[fase])}</p>
      ${prox ? (prox === 'premiazione' && mancanti.length
        ? `<div class="err">Mancano le foto di: ${mancanti.map(k => esc(k.nome)).join(', ')}</div><button class="btn ghost full" data-a="adsez" data-v="arrivi">Vai agli arrivi per scattarle</button>`
        : `<button class="btn full" data-a="adfase" data-v="${prox}">Passa a: ${esc(FASI[prox])}</button>`) : ''}
    </div>
    <div class="card"><h3>Avanzamento</h3>
      <div class="member"><span class="grow">Presenti</span><b>${z.presenti ?? '–'} / ${z.iscritti ?? '–'}</b></div>
      <div class="member"><span class="grow">Senza pigiama</span><b>${z.senza_pigiama ?? '–'}</b></div>
      <div class="member"><span class="grow">Pronostici completi</span><b>${z.pronostici_completi ?? '–'} / ${z.adulti_presenti ?? '–'}</b></div>
      <div class="member"><span class="grow">In arrivo · assenti</span><b>${z.in_arrivo ?? '–'} · ${z.assenti ?? '–'}</b></div>
      <div class="member"><span class="grow">Voto completo (premi + stelle a tutti)</span><b>${z.voti_completi ?? '–'} / ${z.adulti_presenti ?? '–'}</b></div>
      ${z.in_arrivo ? '<p class="tiny mute">Finché qualcuno è in arrivo nessun voto risulta completo: segna gli arrivi, o "Assente" chi non viene più.</p>' : ''}
      <p class="tiny mute" style="margin-top:8px">Si aggiorna da solo ogni 5 secondi. Solo numeri: nemmeno tu vedi i risultati.</p></div>
    <div class="card"><h3>Iscrizioni</h3><p class="small mute" style="margin-bottom:10px">${S.serata.iscrizioni_aperte ? 'Aperte: gli amici possono iscriversi e modificare i figli.' : 'Chiuse: nuove persone le aggiungi solo tu.'}</p>
      <button class="btn ghost full" data-a="aditer">${S.serata.iscrizioni_aperte ? 'Chiudi le iscrizioni' : 'Riapri le iscrizioni'}</button></div>
    <div class="card"><h3>Tutte le fasi</h3>${FASI_ORDINE.map((k, j) => `<div class="member"><span class="tag" style="${j === i ? 'background:var(--acc);color:#1B2346' : ''}">${j + 1}</span><span class="grow" style="${j < i ? 'opacity:.5' : ''}">${esc(FASI[k])}</span>${j !== i ? `<button class="chip" data-a="adfase" data-v="${k}">${j < i ? 'Torna qui' : 'Vai'}</button>` : ''}</div>`).join('')}</div>`;
}
function adminIscritti() {
  const A = S.adm;
  return `<div class="card small mute">${A.famiglie.length} famiglie · ${A.persone.filter(p => p.tipo === 'adulto').length} adulti · ${A.persone.filter(p => p.tipo === 'bimbo').length} bimbi</div>
  ${A.famiglie.map(f => {
    const m = membriDi(f.id), adulti = m.filter(p => p.tipo === 'adulto').length;
    const avvisi = [];
    if (!f.foto_path) avvisi.push('foto di famiglia mancante');
    if (adulti < 2) avvisi.push(adulti === 0 ? 'nessun adulto' : 'manca il partner');
    m.filter(p => p.tipo === 'adulto' && !p.foto_path).forEach(p => avvisi.push('foto di ' + p.nome + ' mancante'));
    return `<div class="card"><div class="row"><div class="grow"><b>${esc(nomeFamiglia(f))}</b>${avvisi.length ? `<div class="tiny" style="color:var(--pink)">${avvisi.map(esc).join(' · ')}</div>` : ''}</div><button class="chip" data-a="adfamedit" data-v="${f.id}">Modifica</button></div>
      ${m.map(p => `<div class="member">${avatar(p, 38)}<div class="grow"><b>${esc(p.nome)} ${esc(p.cognome || '')}</b><div class="tiny mute">${p.tipo === 'bimbo' ? `${p.eta} anni · ${esc(p.titolo_buffo)}` : (p.soprannome ? 'detto ' + esc(p.soprannome) + ' · ' : '') + (p.user_id ? '👤 ' + esc((A.utenti || {})[p.id] || 'account') : 'senza account')}${p.is_admin ? ' · organizzatore' : ''}</div></div><button class="chip" data-a="adedit" data-v="${p.id}">Modifica</button></div>`).join('')}
      <div class="row" style="margin-top:8px">${adulti < 2 ? `<button class="chip grow" data-a="adnew" data-v="${f.id}" data-t="adulto">+ Adulto</button>` : ''}<button class="chip grow" data-a="adnew" data-v="${f.id}" data-t="bimbo">+ Bimbo</button></div></div>`;
  }).join('')}
  <button class="btn ghost full" data-a="adnewfam">+ Nuova famiglia</button>
  <p class="tiny mute">Tocca Modifica su chiunque per cambiare dati, foto, nome utente e PIN, o per eliminarlo.</p>`;
}
function adminImpostazioni() {
  const A = S.adm, s = S.serata;
  const lista = tipo => A.carte.filter(c => c.tipo === tipo).map(c => `<div class="member"><span class="grow small">${esc(c.testo)}</span><button class="chip" data-a="adcartadel" data-v="${c.id}" aria-label="Elimina">✕</button></div>`).join('') || '<p class="tiny mute">Nessuna carta.</p>';
  return `<div class="card col"><h3>Nomi dei premi</h3>${A.cat.map(c => `<input type="text" id="cat-${c.id}" value="${esc(c.nome)}" aria-label="Premio ${c.ordine}">`).join('')}<button class="btn ghost full" data-a="adsalvacat">Salva i nomi</button></div>
  <div class="card col"><h3>Punti</h3>
    <div class="row"><label class="grow small" for="pt-p">Pronostico giusto</label><input id="pt-p" type="number" style="width:90px" value="${s.punti_pronostico}"></div>
    <div class="row"><label class="grow small" for="pt-jv">Jolly vinto</label><input id="pt-jv" type="number" style="width:90px" value="${s.punti_jolly_vinto}"></div>
    <div class="row"><label class="grow small" for="pt-jp">Jolly perso</label><input id="pt-jp" type="number" style="width:90px" value="${s.punti_jolly_perso}"></div>
    <button class="btn ghost full" data-a="adsalvapunti">Salva i punti</button></div>
  <div class="card"><h3>Pegni sulla ruota</h3><p class="tiny mute" style="margin-bottom:6px">${A.pegni.filter(p => p.attivo).length} attivi. Tocca per attivare o disattivare.</p>
    ${A.pegni.map(p => `<button class="opt ${p.attivo ? 'on' : ''}" style="margin-bottom:6px" data-a="adpegno" data-v="${p.id}"><span class="grow small"><b>${esc(p.testo)}</b>${p.supporto ? `<br><span class="tiny mute">${esc(SUPPORTI[p.supporto] || p.supporto)}</span>` : ''}</span><span class="tag">${p.attivo ? 'Sì' : 'No'}</span></button>`).join('')}
    <div class="row" style="margin-top:8px"><input type="text" id="nuovo-pegno" placeholder="Nuovo pegno"><button class="btn" data-a="adpegnoadd">+</button></div></div>
  <div class="card"><h3>Carte del mimo (film)</h3>${lista('mimo')}<div class="row" style="margin-top:8px"><input type="text" id="nuova-mimo" placeholder="Titolo del film"><button class="btn" data-a="adcartaadd" data-v="mimo">+</button></div></div>
  <div class="card"><h3>Carte "Indovina la canzone"</h3>${lista('canzone')}<div class="row" style="margin-top:8px"><input type="text" id="nuova-canzone" placeholder="Titolo della canzone"><button class="btn" data-a="adcartaadd" data-v="canzone">+</button></div></div>
  <div class="card"><h3>Karaoke</h3>${A.brani.map(b => `<div class="member"><span class="grow small"><b>${esc(b.titolo)}</b><br><span class="tiny mute">${esc(b.url)}</span></span><button class="chip" data-a="adbranodel" data-v="${b.id}" aria-label="Elimina">✕</button></div>`).join('') || '<p class="tiny mute">Nessun brano.</p>'}
    <div class="col" style="margin-top:8px"><input type="text" id="brano-titolo" placeholder="Titolo (es. Jingle Bells)"><input type="text" id="brano-url" placeholder="Nome del file video (facoltativo)"><span class="tiny mute">Il video va nella cartella karaoke del portatile della TV. Se il file si chiama come la canzone (es. "Bella ciao.mp4") puoi lasciare vuoto il secondo campo.</span><button class="btn ghost full" data-a="adbranoadd">+ Aggiungi brano</button></div></div>
  <div class="card col"><h3>Foto e video della serata</h3><p class="small mute">Salva tutto (originali) in una cartella del computer. Va fatto dal computer, con Chrome o Edge.</p>
    ${S.adm.scarico ? `<div class="small"><b>${esc(S.adm.scarico)}</b></div>` : ''}
    <button class="btn ghost full" data-a="adscaricatutto">Salva tutto in una cartella</button></div>
  <div class="card col"><h3>Dopo la festa</h3><p class="small mute">Cancella definitivamente tutte le foto (visi, famiglie, bimbi).</p><button class="btn danger full" data-a="adcancellafoto">${S.adm.confermaFoto ? 'Tocca di nuovo per cancellare TUTTO' : 'Cancella tutte le foto'}</button></div>`;
}
function sheetAdmin(s) {
  if (s.tipo === 'adpersona') {
    const bimbo = s.ptipo === 'bimbo';
    const p = s.id && personaDi(s.id), utente = s.id && (S.adm.utenti || {})[s.id];
    return `<h2>${s.id ? 'Modifica' : 'Nuovo'} ${bimbo ? 'bimbo' : 'adulto'}</h2>
    ${sezioneFoto('p', p)}
    <div class="field"><label for="ap-nome">Nome</label><input id="ap-nome" type="text" data-k="nome" value="${esc(s.nome)}"></div>
    ${bimbo ? `<div class="field"><label for="ap-eta">Età</label><input id="ap-eta" type="number" inputmode="numeric" data-k="eta" value="${esc(s.eta)}"></div>
      <div class="field"><label for="ap-tit">Titolo buffo</label><input id="ap-tit" type="text" data-k="titolo" value="${esc(s.titolo)}"></div>
      <div class="field"><label for="ap-vid">Video alla premiazione (facoltativo)</label><input id="ap-vid" type="text" data-k="video" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(s.video || '')}" placeholder="es. video.mp4">
        <span class="tiny mute">Nome del file nella cartella dei video karaoke. Chi ha un video viene premiato per ultimo, e in Regia compare il pulsante per farlo partire.</span></div>`
    : `<div class="field"><label for="ap-cog">Cognome</label><input id="ap-cog" type="text" data-k="cognome" value="${esc(s.cognome)}"></div>
      <div class="field"><label for="ap-sop">Soprannome</label><input id="ap-sop" type="text" data-k="soprannome" value="${esc(s.soprannome)}"></div>
      ${sceltaVoce(s.voce).replace('Voce del tuo omino', 'Voce dell\'omino').replace('con la tua faccia', 'con la sua faccia').replace('urla con questa voce', 'urla con questa voce')}`}
    <div class="field"><label for="ap-aug">Messaggio di auguri</label><textarea id="ap-aug" data-k="auguri" maxlength="160" rows="2" style="width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:rgba(255,246,229,.06);color:var(--ink);font:inherit;resize:none">${esc(s.auguri || '')}</textarea></div>
    <div class="field"><label for="ap-fam">Famiglia</label><select id="ap-fam" data-k="famiglia_id" style="padding:13px;border-radius:12px;background:var(--bg2);border:1px solid var(--line);min-height:50px">${S.adm.famiglie.map(f => `<option value="${f.id}" ${f.id === s.famiglia_id ? 'selected' : ''}>${esc(nomeFamiglia(f))}</option>`).join('')}</select></div>
    <label class="check ${s.presente ? 'on' : ''}"><input type="checkbox" data-a="adspunta" data-v="presente" ${s.presente ? 'checked' : ''}><span>Presente alla festa</span></label>
    <label class="check ${s.senza_pigiama ? 'on' : ''}"><input type="checkbox" data-a="adspunta" data-v="senza_pigiama" ${s.senza_pigiama ? 'checked' : ''}><span>Senza pigiama</span></label>
    <label class="check ${s.assente ? 'on' : ''}"><input type="checkbox" data-a="adspunta" data-v="assente" ${s.assente ? 'checked' : ''}><span>Assente definitivo (non viene più)</span></label>
    ${!bimbo && !s.id ? `<div class="card col"><b>Account per entrare nell'app</b>
      <div class="field"><label for="ap-ut">Nome utente</label><input id="ap-ut" type="text" data-k="utente" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(s.utente || '')}" placeholder="lascia vuoto: niente account"></div>
      <div class="field"><label for="ap-pinn">PIN (6 cifre)</label><input id="ap-pinn" class="otp" type="text" inputmode="numeric" maxlength="6" data-k="pin" value="${esc(s.pin || '')}"></div>
      <span class="tiny mute">Se lasci vuoto il nome utente, l'adulto può essere votato ma non entra nell'app.</span></div>` : ''}
    ${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ''}
    <button class="btn full" data-a="adsalvapersona" ${s.busy ? 'disabled' : ''}>Salva</button>
    ${!bimbo && s.id ? `<div class="card col"><b>${utente ? 'Accesso all\'app' : 'Nessun account: crealo'}</b>
      <div class="field"><label for="ap-ut">Nome utente</label><input id="ap-ut" type="text" data-k="utente" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(s.utente || '')}"></div>
      <div class="field"><label for="ap-pinn">${utente ? 'Nuovo PIN (lascia vuoto per non cambiarlo)' : 'PIN (6 cifre)'}</label><input id="ap-pinn" class="otp" type="text" inputmode="numeric" maxlength="6" data-k="pin" value="${esc(s.pin || '')}"></div>
      ${s.errAcc ? `<div class="err" role="alert">${esc(s.errAcc)}</div>` : ''}
      <button class="btn ghost full" data-a="adaccesso" ${s.busy ? 'disabled' : ''}>${utente ? 'Salva nome utente e PIN' : 'Crea account'}</button>
      <span class="tiny mute">${s.isMe ? 'È il tuo account: se cambi il nome utente, entrerai con quello.' : 'Comunica nome utente e PIN alla persona: entrerà con quelli.'}</span></div>` : ''}
    ${s.id && !s.isMe ? `<button class="btn danger full" data-a="adeliminapersona" ${s.busy ? 'disabled' : ''}>${s.conferma ? 'Tocca di nuovo per eliminare' : 'Elimina'}</button>` : ''}`;
  }
  if (s.tipo === 'adfam') return `<h2>${s.id ? 'Modifica famiglia' : 'Nuova famiglia'}</h2>
    ${s.id ? sezioneFoto('f', famDi(s.id)) : ''}
    <div class="field"><label for="af-c">Cognome</label><input id="af-c" type="text" data-k="cognome" value="${esc(s.cognome)}"></div>
    <div class="field"><label for="af-n">Nickname</label><input id="af-n" type="text" data-k="nickname" value="${esc(s.nickname)}"></div>
    ${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ''}
    <button class="btn full" data-a="adsalvafam" ${s.busy ? 'disabled' : ''}>Salva</button>
    ${s.id ? `<button class="btn danger full" data-a="adeliminafam" ${s.busy ? 'disabled' : ''}>${s.conferma ? 'Tocca di nuovo: elimina la famiglia e tutti i suoi membri' : 'Elimina famiglia'}</button>` : ''}`;
  if (s.tipo === 'adfase') return `<h2>Passare a: ${esc(FASI[s.fase])}?</h2><p class="mute">${esc(FASI_SPIEGA[s.fase])}</p>
    ${s.fase === 'attesa' && S.serata.iscrizioni_aperte ? `<label class="check ${s.chiudi ? 'on' : ''}"><input type="checkbox" data-a="adchiudiiscr" ${s.chiudi ? 'checked' : ''}><span>Chiudi anche le iscrizioni</span></label>` : ''}
    ${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ''}
    <button class="btn full" data-a="adconfermafase" ${s.busy ? 'disabled' : ''}>Conferma</button>`;
  return '';
}

async function aggiornaPersona(id, campi) {
  const p = personaDi(id); const prima = { ...p };
  Object.assign(p, campi); render();
  try { await q(sb.from('persone').update(campi).eq('id', id)); }
  catch (e) { Object.assign(p, prima); toast(erroreLeggibile(e)); render(); }
  aggiornaAvanzamento(false);
}
async function cancellaTutteLeFoto() {
  const st = sb.storage.from('foto');
  const cartelle = await q(st.list('', { limit: 1000 }));
  const percorsi = [];
  for (const c of cartelle) {
    const dentro = await q(st.list(c.name, { limit: 1000 }));
    dentro.forEach(f => percorsi.push(`${c.name}/${f.name}`));
  }
  for (let i = 0; i < percorsi.length; i += 100) await q(st.remove(percorsi.slice(i, i + 100)));
  for (const p of S.adm.persone.filter(x => x.foto_path)) await q(sb.from('persone').update({ foto_path: null }).eq('id', p.id));
  for (const f of S.adm.famiglie.filter(x => x.foto_path)) await q(sb.from('famiglie').update({ foto_path: null }).eq('id', f.id));
  S.urls = {};
  return percorsi.length;
}

// ---------------------------------------------------------------- comandi della premiazione
function costruisciPassi() {
  const P = S.adm.persone, st = [{ k: 'intro' }, { k: 'pegniIntro' }];
  const senza = P.filter(p => p.tipo === 'adulto' && p.presente && p.senza_pigiama);
  if (!senza.length) st.push({ k: 'nopegni' });
  senza.forEach(p => { st.push({ k: 'pegno', pid: p.id, g: 1 }); st.push({ k: 'pegno', pid: p.id, g: 2 }); });
  const bimbi = P.filter(p => p.tipo === 'bimbo' && p.presente).sort((a, b) => (a.video_premio ? 1 : 0) - (b.video_premio ? 1 : 0) || a.eta - b.eta || a.nome.localeCompare(b.nome));   // chi ha un video è premiato per ultimo
  if (bimbi.length) { st.push({ k: 'bimbiIntro' }); bimbi.forEach(p => st.push({ k: 'bimbo', pid: p.id })); st.push({ k: 'bimbiFine' }); }
  S.adm.cat.forEach(c => { st.push({ k: 'catTitle', c: c.id }); st.push({ k: 'catFinal', c: c.id }); st.push({ k: 'catWin', c: c.id }); });
  st.push({ k: 'famTitle' }, { k: 'famFinal' }, { k: 'famWin' }, { k: 'clAd' }, { k: 'fine' });
  return st;
}
// prima parte (pegni e bimbi): tutto quello che viene prima del primo premio
const PRIMA_K = ['intro', 'pegniIntro', 'nopegni', 'pegno', 'bimbiIntro', 'bimbo', 'bimbiFine'];
function passiPrima() { return costruisciPassi().filter(s => PRIMA_K.includes(s.k)).map(s => s.k === 'intro' ? { k: 'intro', prima: true } : s); }
function inRegia() { return S.tab === 'admin' || S.tab === 'cruscotto'; }
function candidatiNomi(tv) {
  const via = new Set(tv.estratti || []);
  return S.adm.persone.filter(p => p.tipo === 'adulto' && p.presente && !via.has(p.id));
}
function etichettaPasso(s) {
  const c = s.c ? (S.adm.cat.find(x => x.id === s.c) || {}).nome : '';
  const n = s.pid ? nomeVisto(personaDi(s.pid) || { nome: '?' }) : '';
  return {
    intro: s.prima ? 'Apertura · pegni e bimbi' : 'Apertura della premiazione', pegniIntro: 'I pegni', nopegni: s.altro ? 'Ruota dei nomi · un altro giro?' : 'Tutti in pigiama · ruota dei nomi', pegno: s.extra ? `Pegno estratto · ${n}` : `Pegno ${s.g} di 2 · ${n}`,
    bimbiIntro: 'Chiamata dei bimbi', bimbo: `Bimbo sul palco · ${n}${s.pid && (personaDi(s.pid) || {}).video_premio ? ' · con video' : ''}`, bimbiFine: 'Tutti i bimbi insieme',
    catTitle: c, catFinal: `${c} · finalisti`, catWin: `${c} · vincitore`, famTitle: PREMIO_FAM, famFinal: PREMIO_FAM + ' · finaliste',
    famWin: PREMIO_FAM + ' · vincitrice', clAd: 'Classifica adulti', clFam: 'Classifica famiglie', fine: 'Buon anno!'
  }[s.k] || s.k;
}
async function aggiornaTv(patch, altri) {
  const tv = { ...(S.serata.tv || {}), ...patch };
  await q(sb.from('serata').update({ tv, ...(altri || {}) }).eq('id', 1));
  S.serata.tv = tv; Object.assign(S.serata, altri || {});
}
async function controllaPareggio() {
  const tv = S.serata.tv || {}, s = tv.steps && tv.steps[tv.i];
  S.adm.pareggio = null;
  if (!s || s.k !== 'catWin') return;
  try {
    const r = await q(sb.rpc('risultati'));
    const c = r.premi.find(x => x.categoria_id === s.c);
    if (c && c.pareggio && !c.vincitore_id) S.adm.pareggio = { cat: s.c, candidati: c.in_parita };
  } catch (e) { console.warn(e); }
}
function linkTv() { return new URL('tv.html', location.href).href; }
function vistaShow() {
  const tv = S.serata.tv || {}, fase = S.serata.fase, A = S.adm, z = A.avz || {};
  const mus = tv.musica || {}, cd = tv.countdown || {};
  const tvBox = `<div class="card col"><h3>Schermo TV</h3><p class="small mute">Sul portatile collegato alla TV apri questo indirizzo e accedi con la tua email:</p><div class="tag" style="word-break:break-all;font-size:13px;padding:8px 10px">${esc(linkTv())}</div><button class="btn ghost full" data-a="adcopiatv">Copia indirizzo</button></div>`;
  const musica = `<div class="card col"><h3>Musica sulla TV</h3>${(C.MUSICA && Object.values(C.MUSICA).some(l => l.length)) ? `
      <div class="row"><button class="btn ghost grow" data-a="admusica">${mus.on === false ? 'Accendi' : 'Spegni'}</button><button class="btn ghost grow" data-a="adbrano">Brano successivo</button></div>
      <div class="row"><button class="btn ghost" data-a="advol" data-v="-1" aria-label="Volume giù">−</button><span class="grow" style="text-align:center">Volume ${Math.round((mus.vol == null ? .6 : mus.vol) * 100)}%</span><button class="btn ghost" data-a="advol" data-v="1" aria-label="Volume su">+</button></div>`
    : '<p class="small mute">Nessun brano: aggiungi gli MP3 nella cartella "musica" e i loro nomi in config.js.</p>'}</div>`;
  const conto = `<div class="card col"><h3>Countdown di mezzanotte</h3><p class="small mute">Parte da solo sulla TV 60 secondi prima di mezzanotte, con l'ora ufficiale italiana (presa dal server, non dal portatile)${cd.rinvio ? `, spostato di ${cd.rinvio} min` : ''}, e interrompe qualsiasi schermata. Dopo "Buon anno!" la TV torna dov'era. "Prova ora" fa un conto alla rovescia di 10 secondi.</p>
    <div class="row"><button class="btn ghost grow" data-a="adcdora">Prova ora</button><button class="btn ghost grow" data-a="adcdrinvia">Rimanda 1 min</button></div>${cd.rinvio ? `<button class="chip" data-a="adcdazzera">Annulla il rinvio</button>` : ''}</div>`;
  if (!tv.prima && (!['premiazione', 'fine'].includes(fase) || !tv.steps)) {
    return `<div class="card"><h3>Premiazione</h3><p class="small mute">${tv.primaFatta ? 'Pegni e bimbi sono già fatti: quando passi alla fase "Premiazione" si parte dai premi.' : 'Pegni e bimbi puoi avviarli quando vuoi dal Cruscotto, anche durante le votazioni. Il resto parte con la fase "Premiazione".'}</p></div>${tvBox}${conto}${musica}`;
  }
  const s = tv.steps[tv.i], tot = tv.steps.length;
  let extra = '';
  if (s.k === 'clAd') {
    const pod = tv.podio || 0, posti = ['3°', '2°', '1°'];
    extra = `<div class="col" style="margin-top:12px">
      ${pod < 3 ? `<button class="btn full" data-a="adpodio">Svela il ${posti[pod]} posto</button><p class="tiny mute">Annuncia tu il nome: alla pressione parte il rullo e dopo 2 secondi il nome compare sulla TV.</p>` : '<p class="small">Podio completo!</p>'}
    </div>`;
  }
  if (s.k === 'nopegni') {
    const cand = candidatiNomi(tv), nm = tv.nomi, uscito = nm && personaDi(nm.pid);
    extra = `<div class="col" style="margin-top:12px">
      ${uscito ? `<div class="card" style="border-color:var(--acc)"><div class="tiny mute">La ruota ha scelto</div><b>${esc(nomeVisto(uscito))}</b></div>
        <button class="btn full" data-a="adnomivai" data-v="${uscito.id}">Vai alla ruota dei pegni per ${esc(nomeVisto(uscito))}</button>` : ''}
      <button class="btn ${uscito ? 'ghost ' : ''}full" data-a="adnomi" ${cand.length ? '' : 'disabled'}>${uscito ? 'Rigira la ruota dei nomi' : 'Gira la ruota dei nomi'}</button>
      ${cand.length ? `<div class="tiny mute">Oppure scegli tu chi paga:</div><div class="pchips">${cand.map(p => `<button class="pchip" data-a="adnomivai" data-v="${p.id}">${avatar(p, 30)}<span>${esc(nomeVisto(p))}</span></button>`).join('')}</div>` : '<p class="tiny mute">Sono già stati estratti tutti gli adulti presenti.</p>'}
      <p class="tiny mute">Dopo ogni pegno torni qui per un altro giro. Quando basta, premi Avanti.</p>
    </div>`;
  }
  if (s.k === 'pegno') {
    const chiave = s.pid + '-' + s.g, uscito = (tv.draws || {})[chiave], pg = uscito && A.pegni.find(x => x.id === uscito);
    extra = `<div class="col" style="margin-top:12px">
      ${pg ? `<div class="card" style="border-color:var(--acc)"><div class="tiny mute">Uscito</div><b>${esc(pg.testo)}</b></div>` : ''}
      ${!pg ? `<button class="btn full" data-a="adgira">Gira la ruota</button>` : `<button class="btn ghost full" data-a="adgira">Rigira</button>`}
      ${pg && pg.supporto === 'timer60' ? `<button class="btn ghost full" data-a="adtimer" data-v="60">Timer 1 minuto</button>` : ''}
      ${pg && pg.supporto === 'timer30' ? `<button class="btn ghost full" data-a="adtimer" data-v="30">Timer 30 secondi</button>` : ''}
      ${pg && pg.supporto === 'pregi' ? `<button class="btn ghost full" data-a="adtimer" data-v="30" data-t="10">Avvia 30 secondi</button><button class="btn full" data-a="adpiu" style="background:var(--ok)">+1 pregio${tv.timer ? ` (${tv.timer.count || 0}/10)` : ''}</button>` : ''}
      ${pg && ['mimo', 'canzone'].includes(pg.supporto) ? (tv.indovinato
        ? `<div class="card" style="border-color:var(--ok)"><div class="tiny mute">Indovinato! Sulla TV si vede il titolo</div><div class="f" style="font-size:24px">${esc(tv.indovinato.testo)}</div></div>
           <button class="btn ghost full" data-a="adcarta" data-v="${pg.supporto}">Un'altra carta</button>`
        : `${A.carta ? `<div class="card" style="border-color:var(--pink)"><div class="tiny mute">Solo tu vedi la carta</div><div class="f" style="font-size:24px">${esc(A.carta)}</div></div>` : ''}
           ${A.carta ? `<button class="btn full" data-a="adindovinato" style="background:var(--ok)">Ha indovinato! Mostra il titolo</button>
             <button class="btn ghost full" data-a="adcarta" data-v="${pg.supporto}">Nessuno indovina: cambia carta</button>`
           : `<button class="btn full" data-a="adcarta" data-v="${pg.supporto}">Pesca una carta</button>`}
           <button class="btn ghost full" data-a="adtimer" data-v="60">Timer 1 minuto</button>`) : ''}
      ${pg && (pg.supporto === 'selfie' || (!pg.supporto && /selfie/i.test(pg.testo))) ? (tv.selfie
        ? `<div class="card" style="border-color:var(--ok)"><b>Selfie aperti sui telefoni</b><div class="tiny mute">Ogni foto scattata compare subito sulla TV.</div></div>
           <label class="btn ghost full filebtn">Scatta anche tu<input type="file" accept="image/*" capture="user" data-file="selfie"></label>
           <button class="btn ghost full" data-a="adselfie" data-v="0">Chiudi i selfie</button>`
        : `<button class="btn full" data-a="adselfie" data-v="1">Apri i selfie sui telefoni</button><p class="tiny mute">Sui telefoni dei presenti compare il pulsante "Scatta il selfie": le foto arrivano sulla TV e restano nell'app (Foto della serata).</p>`) : ''}
      ${pg && (pg.supporto === 'amore' || (!pg.supporto && /dichiarazione d.?amore/i.test(pg.testo))) ? `
        <button class="btn full" data-a="adamorepiu" style="background:linear-gradient(180deg,#FF8FA6,#E8485A);color:#fff" ${(tv.amore || 0) >= 10 ? 'disabled' : ''}>+ amore · termometro ${Math.min(10, tv.amore || 0) * 10}%</button>
        <button class="btn ghost full" data-a="adcheamore" style="border-color:#FF9EB1;color:#FF9EB1">${tv.cheAmore ? 'Che amore! (di nuovo)' : 'Che amore! · fine dichiarazione'}</button>
        <p class="tiny mute">Sulla TV parte la canzone d'amore, la coppia compare con un cuore che batte e salgono i cuori. Tocca "+ amore" quando la dichiarazione scalda il pubblico: a 100% scatta la festa. A fine dichiarazione premi "Che amore!".</p>` : ''}
      ${pg && pg.supporto === 'karaoke' ? (A.brani.length
        ? (tv.karaoke ? (tv.karaokeAt
              ? `<div class="row"><button class="btn ghost grow" data-a="adkaraokepausa">${tv.karaokePausa ? 'Riprendi' : 'Pausa'}</button><button class="btn grow" data-a="adkaraokestop">Ferma e torna ai titoli</button></div>`
              : `<button class="btn full" data-a="adkaraokevia">Avvia il video: ${esc((A.brani.find(b => b.id === tv.karaoke) || {}).titolo || '')}</button>`) : '')
          + A.brani.map((b, i) => `<button class="opt ${tv.karaoke === b.id ? 'on' : ''}" data-a="adkaraoke" data-v="${b.id}"><span class="grow"><b>${i + 1}. ${esc(b.titolo)}</b></span>${tv.karaoke === b.id ? `<span class="tag">${tv.karaokeAt ? 'In onda' : 'Scelta'}</span>` : ''}</button>`).join('')
          + '<p class="tiny mute">Sulla TV ci sono tutti i titoli. 1) Tocca la canzone scelta: sulla TV si illumina. 2) Premi "Avvia il video": parte a tutto schermo. A fine canzone la TV torna ai titoli da sola.</p>'
        : '<p class="small mute">Nessun brano karaoke: aggiungili nelle Impostazioni.</p>') : ''}
    </div>`;
  }
  if (s.k === 'bimbo') {
    const pb = personaDi(s.pid), vs = tv.vspec, mio = vs && vs.pid === s.pid && vs.at;
    if (pb && pb.video_premio) extra = `<div class="col" style="margin-top:12px">
      <div class="card" style="border-color:var(--pink)"><div class="tiny mute">Video di ${esc(nomeVisto(pb))}</div><b style="word-break:break-all">${esc(pb.video_premio)}</b></div>
      ${mio ? `<div class="row"><button class="btn ghost grow" data-a="advspecpausa">${vs.pausa ? 'Riprendi' : 'Pausa'}</button><button class="btn grow" data-a="advspecstop">Ferma il video</button></div>
        <button class="btn ghost full" data-a="advspec">Fai ripartire da capo</button>`
      : `<button class="btn full" data-a="advspec" style="background:var(--pink);color:#2A1630">▶ Fai partire il video sulla TV</button>`}
      <p class="tiny mute">Il video si prende dalla cartella dei video karaoke collegata alla TV. Parte a tutto schermo, la musica si ferma e a fine video la TV torna su ${esc(nomeVisto(pb))}.</p>
    </div>`;
  }
  if (s.k === 'catWin') {
    if (S.serata.spareggio_id) extra = `<div class="card col" style="margin-top:12px;border-color:var(--pink)"><b>Spareggio in corso</b><div class="small">Hanno votato ${z.spareggio_votanti ?? 0} / ${z.adulti_presenti ?? 0}</div>
        ${S.g.sp && S.me.presente ? (S.g.spVoto ? `<div class="tiny mute">Hai votato ${esc(nomeVisto(pers(S.g.spVoto)))}</div>` : `<div class="tiny mute">Vota anche tu:</div><div class="pchips">${S.g.sp.candidati.filter(id => id !== S.me.id).map(id => `<button class="pchip" data-a="gsp" data-v="${id}">${avatar(pers(id), 30)}<span>${esc(nomeVisto(pers(id)))}</span></button>`).join('')}</div>`) : ''}
        <div class="row"><button class="btn ghost grow" data-a="adallunga">+15 secondi</button><button class="btn grow" data-a="adchiudisp">Chiudi spareggio</button></div></div>`;
    else if (A.pareggio && A.pareggio.cat === s.c) extra = `<div class="card col" style="margin-top:12px;border-color:var(--pink)"><b>Pareggio!</b><p class="small mute">Fai sfilare i candidati, poi avvia lo spareggio: compare da solo sui telefoni.</p><button class="btn full" data-a="adspareggio">Avvia spareggio (30 s)</button></div>`;
  }
  const finePrima = tv.prima && tv.i >= tot - 1 ? `<button class="btn full" data-a="adprimafine" style="margin-top:12px;background:var(--ok)">Fine pegni e bimbi · la TV torna a ${esc(FASI[fase] || '')}</button>` : '';
  return `<div class="card col">${tv.prima ? '<span class="tag" style="align-self:flex-start;background:var(--pink);color:#2A1630">Prima parte · pegni e bimbi</span>' : ''}<div class="tiny mute" style="font-weight:800">PASSO ${tv.i + 1} DI ${tot}</div><div class="f" style="font-size:24px">${esc(etichettaPasso(s))}</div>
      ${tv.steps[tv.i + 1] ? `<div class="tiny mute">Dopo: ${esc(etichettaPasso(tv.steps[tv.i + 1]))}</div>` : ''}
      <div class="row"><button class="btn ghost" data-a="adindietro" ${tv.i === 0 ? 'disabled' : ''}>Indietro</button><button class="btn grow" data-a="adavanti" ${tv.i >= tot - 1 || S.serata.spareggio_id ? 'disabled' : ''}>Avanti</button></div>${finePrima}${extra}</div>
    ${conto}${musica}${tvBox}`;
}
function scegliPegno(tv, s) {
  const attivi = S.adm.pegni.filter(p => p.attivo);
  const usati = Object.values(tv.draws || {});
  const altroMio = (tv.draws || {})[s.pid + '-' + (s.g === 1 ? 2 : 1)];
  const attuale = (tv.draws || {})[s.pid + '-' + s.g];
  let pool = attivi.filter(p => !usati.includes(p.id));
  if (!pool.length) pool = attivi.filter(p => p.id !== altroMio && p.id !== attuale);
  if (!pool.length) pool = attivi;
  return pool[Math.floor(Math.random() * pool.length)];
}
async function azioneShow(a, v, el) {
  const tv = S.serata.tv || {}, A = S.adm;
  const s = tv.steps && tv.steps[tv.i];
  switch (a) {
    case 'adprima': {
      // pegni e bimbi subito, anche se le votazioni non sono finite
      await caricaAdmin();
      const passi = passiPrima();
      const ripresa = !!tv.primaFatta;
      await aggiornaTv({ steps: passi, i: 0, prima: true, draws: tv.draws || {}, estratti: tv.estratti || [], spin: null, timer: null, card: null, karaoke: null, karaokeAt: null, vspec: null, indovinato: null, amore: 0, cheAmore: null, nomi: null, selfie: null, podio: 0 });
      A.carta = null; toast(ripresa ? 'Pegni e bimbi di nuovo sulla TV' : 'Pegni e bimbi sulla TV!');
      return true;
    }
    case 'adprimafine': {
      await aggiornaTv({ prima: false, primaFatta: true, steps: null, i: 0, spin: null, timer: null, card: null, karaoke: null, karaokeAt: null, indovinato: null, amore: 0, cheAmore: null, nomi: null, selfie: null });
      A.carta = null; toast('Fatto! La TV torna alla serata');
      return true;
    }
    case 'adsalta': {
      // dal cruscotto: salta direttamente a un punto dello show
      const i = tv.steps ? tv.steps.findIndex(x => x.k === v && (!el.dataset.c || String(x.c) === el.dataset.c)) : -1;
      if (i < 0) { toast('Questo momento non c\'è in scaletta'); return true; }
      A.carta = null; A.pareggio = null;
      const altri = {};
      if (tv.steps[i].k === 'fine') altri.fase = 'fine'; else if (S.serata.fase === 'fine') altri.fase = 'premiazione';
      await aggiornaTv({ i, spin: null, timer: null, card: null, karaoke: null, karaokeAt: null, indovinato: null, amore: 0, cheAmore: null, nomi: null, selfie: null, podio: 0 }, altri);
      await controllaPareggio();
      return true;
    }
    case 'adavanti': case 'adindietro': {
      const i = tv.i + (a === 'adavanti' ? 1 : -1);
      if (i < 0 || i >= tv.steps.length) return true;
      A.carta = null; A.pareggio = null;
      const altri = {};
      if (!tv.prima) {
        if (tv.steps[i].k === 'fine') altri.fase = 'fine';
        else if (S.serata.fase === 'fine') altri.fase = 'premiazione';
      }
      await aggiornaTv({ i, spin: null, timer: null, card: null, karaoke: null, karaokeAt: null, indovinato: null, amore: 0, cheAmore: null, nomi: null, selfie: null, podio: 0 }, altri);
      await controllaPareggio();
      return true;
    }
    case 'adnomi': {      // ruota dei nomi: estrae a caso tra gli adulti presenti non ancora estratti
      const cand = candidatiNomi(tv);
      if (!cand.length) { toast('Sono già stati estratti tutti'); return true; }
      const p = cand[Math.floor(Math.random() * cand.length)];
      await aggiornaTv({ nomi: { pid: p.id, at: Date.now(), lista: cand.map(x => x.id) } });
      toast('La ruota dei nomi gira sulla TV…'); return true;
    }
    case 'adnomivai': {   // aggiunge il pegno della persona estratta (e un altro giro di ruota dopo)
      const i = tv.i, steps = [...tv.steps];
      steps.splice(i + 1, 0, { k: 'pegno', pid: v, g: 1, extra: true }, { k: 'nopegni', altro: true });
      A.carta = null;
      await aggiornaTv({ steps, i: i + 1, estratti: [...(tv.estratti || []), v], nomi: null, spin: null, timer: null, card: null, karaoke: null, karaokeAt: null, indovinato: null, amore: 0, cheAmore: null, selfie: null });
      return true;
    }
    case 'adgira': {
      const p = scegliPegno(tv, s); if (!p) { toast('Nessun pegno attivo'); return true; }
      const draws = { ...(tv.draws || {}), [s.pid + '-' + s.g]: p.id };
      A.carta = null;
      await aggiornaTv({ draws, spin: { key: s.pid + '-' + s.g, pegno: p.id, at: Date.now() }, timer: null, card: null, karaoke: null, karaokeAt: null, indovinato: null, amore: 0, cheAmore: null });
      toast('La ruota gira sulla TV…');
      return true;
    }
    case 'adtimer': await aggiornaTv({ timer: { id: Date.now(), sec: +v, target: el.dataset.t ? +el.dataset.t : 0, count: 0 } }); return true;
    case 'adpiu': {
      if (!tv.timer) { toast('Avvia prima il timer'); return true; }
      await aggiornaTv({ timer: { ...tv.timer, count: (tv.timer.count || 0) + 1 } }); return true;
    }
    case 'adcarta': {
      const libere = A.carte.filter(c => c.tipo === v && !c.usata && c.testo !== A.carta);
      const pool = libere.length ? libere : A.carte.filter(c => c.tipo === v && c.testo !== A.carta);
      if (!pool.length) { toast('Nessuna carta: aggiungile nelle Impostazioni'); return true; }
      const c = pool[Math.floor(Math.random() * pool.length)];
      A.carta = c.testo; c.usata = true;
      q(sb.from('carte').update({ usata: true }).eq('id', c.id)).catch(() => {});
      await aggiornaTv({ card: Date.now(), indovinato: null }); return true;
    }
    case 'adselfie': await aggiornaTv({ selfie: v === '1' ? { pid: s.pid, nome: nomeVisto(personaDi(s.pid) || { nome: '' }), at: Date.now() } : null }); return true;
    case 'adpodio': await aggiornaTv({ podio: Math.min(3, (tv.podio || 0) + 1) }); return true;
    case 'adamorepiu': await aggiornaTv({ amore: Math.min(10, (tv.amore || 0) + 1) }); return true;
    case 'adcheamore': await aggiornaTv({ cheAmore: Date.now() }); return true;
    case 'adindovinato': {
      if (!A.carta) return true;
      await aggiornaTv({ indovinato: { testo: A.carta, at: Date.now() }, timer: null });
      toast('Titolo svelato sulla TV'); return true;
    }
    case 'adkaraoke': await aggiornaTv({ karaoke: +v, karaokeAt: null, karaokePausa: false }); return true;
    case 'adkaraokevia': await aggiornaTv({ karaokeAt: Date.now(), karaokePausa: false }); toast('Il video parte sulla TV'); return true;
    case 'adkaraokepausa': await aggiornaTv({ karaokePausa: !tv.karaokePausa }); return true;
    case 'advspec': { const st = (tv.steps || [])[tv.i], pb = st && personaDi(st.pid); if (!pb || !pb.video_premio) return true;
      await aggiornaTv({ vspec: { pid: pb.id, file: pb.video_premio, at: Date.now(), pausa: false } }); toast('Il video parte sulla TV'); return true; }
    case 'advspecpausa': if (tv.vspec) await aggiornaTv({ vspec: { ...tv.vspec, pausa: !tv.vspec.pausa } }); return true;
    case 'advspecstop': await aggiornaTv({ vspec: null }); return true;
    case 'adkaraokestop': await aggiornaTv({ karaoke: null, karaokeAt: null, karaokePausa: false }); return true;
    case 'adspareggio': {
      const p = A.pareggio; if (!p) return true;
      await q(sb.rpc('avvia_spareggio', { p_categoria: p.cat, p_candidati: p.candidati, p_secondi: 30 }));
      S.serata.spareggio_id = 'in-corso'; toast('Spareggio avviato sui telefoni'); aggiornaAvanzamento(false); return true;
    }
    case 'adallunga': await q(sb.rpc('allunga_spareggio', { p_secondi: 15 })); toast('+15 secondi'); return true;
    case 'adchiudisp': {
      await q(sb.rpc('chiudi_spareggio'));
      S.serata.spareggio_id = null; A.pareggio = null; toast('Spareggio chiuso: il vincitore appare sulla TV'); return true;
    }
    case 'adcdora': await aggiornaTv({ countdown: { ...(tv.countdown || {}), ora: Date.now() } }); toast('Countdown di prova sulla TV'); return true;
    case 'adcdrinvia': await aggiornaTv({ countdown: { ...(tv.countdown || {}), rinvio: ((tv.countdown || {}).rinvio || 0) + 1 } }); return true;
    case 'adcdazzera': await aggiornaTv({ countdown: { ...(tv.countdown || {}), rinvio: 0 } }); return true;
    case 'admusica': { const m = tv.musica || {}; await aggiornaTv({ musica: { ...m, on: m.on === false } }); return true; }
    case 'adbrano': await aggiornaTv({ musica: { ...(tv.musica || {}), next: Date.now() } }); return true;
    case 'advol': { const m = tv.musica || {}, vol = Math.min(1, Math.max(0, Math.round(((m.vol == null ? .6 : m.vol) + (+v) * .1) * 10) / 10)); await aggiornaTv({ musica: { ...m, vol } }); return true; }
    case 'adcopiatv': try { await navigator.clipboard.writeText(linkTv()); toast('Indirizzo copiato'); } catch (e) { toast(linkTv()); } return true;
  }
  return false;
}

// Restituisce true se l'azione era dell'organizzatore
async function azioneAdmin(a, v, el) {
  const A = S.adm, s = S.sheet;
  const rs = await azioneShow(a, v, el); if (rs) return rs;
  switch (a) {
    case 'adcrushow': S.tabPrima = 'cruscotto'; S.tab = 'admin'; A.sez = 'show'; await controllaPareggio(); window.scrollTo(0, 0); return true;
    case 'adsez': A.sez = v; A.confermaFoto = false; if (v === 'fasi') aggiornaAvanzamento(true); if (v === 'show') await controllaPareggio(); return true;
    case 'adpres': { const p = personaDi(v); await aggiornaPersona(v, p.presente ? { presente: false, senza_pigiama: false } : { presente: true }); return true; }
    case 'adsenza': { const p = personaDi(v); await aggiornaPersona(v, p.senza_pigiama ? { senza_pigiama: false } : { senza_pigiama: true, presente: true }); return true; }
    case 'adfampres': for (const p of membriDi(v).filter(x => !x.presente && !x.assente)) await aggiornaPersona(p.id, { presente: true }); return true;
    case 'adassente': { const p = personaDi(v); await aggiornaPersona(v, p.assente ? { assente: false } : { assente: true, presente: false, senza_pigiama: false }); toast(p.assente ? `${nomeVisto(p)}: di nuovo invitato` : `${nomeVisto(p)} segnato assente`); return true; }
    case 'adfase': S.sheet = { tipo: 'adfase', fase: v, chiudi: true, err: '' }; return true;
    case 'adconfermafase': {
      s.busy = true; render();
      try {
        if (s.fase === 'premiazione' && !(S.serata.tv || {}).primaFatta) {
          await aggiornaAvanzamento(false);
          const m = (A.avz && A.avz.bimbi_senza_foto) || [];
          if (m.length) throw new Error('Mancano le foto di: ' + m.map(k => k.nome).join(', '));
        }
        const campi = { fase: s.fase, aggiornato_il: new Date().toISOString() };
        if (s.fase === 'premiazione') {
          await caricaAdmin();
          const vecchio = S.serata.tv || {};
          const passi = costruisciPassi(), primo = passi.findIndex(x => x.k === 'catTitle');
          const salta = vecchio.primaFatta && primo > 0;
          campi.tv = { musica: vecchio.musica, countdown: vecchio.countdown, steps: passi, i: salta ? primo : 0, draws: salta ? (vecchio.draws || {}) : {}, spin: null, timer: null, card: null, karaoke: null, estratti: salta ? (vecchio.estratti || []) : [], nomi: null, primaFatta: !!vecchio.primaFatta, prima: false };
        }
        if (s.fase === 'attesa' && S.serata.iscrizioni_aperte && s.chiudi) campi.iscrizioni_aperte = false;
        await q(sb.from('serata').update(campi).eq('id', 1));
        Object.assign(S.serata, campi);
        S.sheet = null; toast('Fase: ' + FASI[s.fase]);
        if (s.fase === 'premiazione') A.sez = 'show';
        aggiornaAvanzamento(false);
      } catch (e) { s.err = erroreLeggibile(e); s.busy = false; }
      return true;
    }
    case 'aditer': {
      const nuovo = !S.serata.iscrizioni_aperte;
      await q(sb.from('serata').update({ iscrizioni_aperte: nuovo }).eq('id', 1));
      S.serata.iscrizioni_aperte = nuovo; toast(nuovo ? 'Iscrizioni riaperte' : 'Iscrizioni chiuse');
      return true;
    }
    case 'adedit': {
      const p = personaDi(v);
      const ut = (S.adm.utenti || {})[p.id];
      S.sheet = { tipo: 'adpersona', id: p.id, ptipo: p.tipo, nome: p.nome, cognome: p.cognome || '', soprannome: p.soprannome || '', eta: p.eta == null ? '' : String(p.eta), titolo: p.titolo_buffo || '', famiglia_id: p.famiglia_id, isMe: p.id === S.me.id, haAccount: !!p.user_id, voce: p.voce || null, auguri: p.auguri || '', presente: !!p.presente, senza_pigiama: !!p.senza_pigiama, assente: !!p.assente, video: p.video_premio || '',
        utente: ut || (p.tipo === 'adulto' && !p.user_id ? utenteSuggerito(p.nome, p.cognome) : ''), pin: ut ? '' : (p.tipo === 'adulto' ? pinCasuale() : ''), err: '' };
      return true;
    }
    case 'adnew': S.sheet = { tipo: 'adpersona', id: null, ptipo: el.dataset.t, nome: '', cognome: famDi(v).cognome, soprannome: '', eta: '', titolo: '', famiglia_id: v, presente: false, senza_pigiama: false, utente: '', pin: el.dataset.t === 'adulto' ? pinCasuale() : '', err: '' }; return true;
    case 'adspunta': s[v] = !s[v]; return true;
    case 'adaccesso': {
      const pin = (s.pin || '').replace(/\D/g, ''), ut = (s.utente || '').trim().toLowerCase();
      s.errAcc = '';
      if (!ut) { s.errAcc = 'Scrivi il nome utente.'; return true; }
      if (pin && pin.length !== 6) { s.errAcc = 'Il PIN deve avere 6 cifre.'; return true; }
      if (!s.haAccount && !pin) { s.errAcc = 'Per creare l\'account serve un PIN di 6 cifre.'; return true; }
      s.busy = true; render();
      try {
        await q(sb.rpc('imposta_accesso', { p_persona: s.id, p_utente: ut, p_pin: pin || null }));
        await caricaAdmin();
        const p = personaDi(s.id); s.haAccount = !!(p && p.user_id); s.utente = S.adm.utenti[s.id] || ut; s.pin = '';
        toast(pin ? `Accesso pronto: ${s.utente} · PIN ${pin}` : 'Nome utente aggiornato: ' + s.utente);
      } catch (e) { s.errAcc = erroreLeggibile(e); }
      s.busy = false; return true;
    }
    case 'adfotoritocca': {
      try { await fotoAdmin(v); } catch (e) { toast(erroreLeggibile(e)); }
      return true;
    }
    case 'adfotodel': {
      if (s.confFoto !== v) { s.confFoto = v; return true; }
      s.confFoto = null;
      const [tipo, campo] = v.split(':'), x = tipo === 'f' ? famDi(s.id) : personaDi(s.id);
      try {
        await q(sb.from(tipo === 'f' ? 'famiglie' : 'persone').update({ [campo]: null }).eq('id', x.id));
        await rimuoviFoto(x[campo]); x[campo] = null;
        if (S.me) await caricaFamiglia();
        toast('Foto eliminata'); aggiornaOmini(true);
      } catch (e) { toast(erroreLeggibile(e)); }
      return true;
    }
    case 'adsalvapersona': {
      const bimbo = s.ptipo === 'bimbo';
      const campi = { nome: s.nome.trim(), famiglia_id: s.famiglia_id, auguri: (s.auguri || '').trim().slice(0, 160) || null, presente: !s.assente && !!s.presente, senza_pigiama: !s.assente && !!s.senza_pigiama, assente: !!s.assente };
      const nuovoUt = !bimbo && !s.id ? (s.utente || '').trim().toLowerCase() : '', nuovoPin = (s.pin || '').replace(/\D/g, '');
      if (nuovoUt && nuovoPin.length !== 6) { s.err = 'Il PIN dell\'account deve avere 6 cifre.'; return true; }
      if (!campi.nome) { s.err = 'Il nome è obbligatorio.'; return true; }
      if (bimbo) {
        campi.eta = parseInt(s.eta, 10); campi.titolo_buffo = s.titolo.trim(); campi.video_premio = (s.video || '').trim() || null;
        if (isNaN(campi.eta) || campi.eta < 0 || campi.eta > 17) { s.err = 'Età tra 0 e 17 anni.'; return true; }
        if (!campi.titolo_buffo) { s.err = 'Il titolo buffo è obbligatorio.'; return true; }
      } else {
        campi.cognome = s.cognome.trim(); campi.soprannome = s.soprannome.trim() || null; campi.voce = s.voce || null;
        if (!campi.cognome) { s.err = 'Il cognome è obbligatorio.'; return true; }
      }
      s.busy = true; render();
      try {
        let msg = 'Salvato';
        if (s.id) await q(sb.from('persone').update(campi).eq('id', s.id));
        else {
          const nid = uuid();
          await q(sb.from('persone').insert({ id: nid, tipo: s.ptipo, ...campi }));
          if (nuovoUt) {
            try { await q(sb.rpc('imposta_accesso', { p_persona: nid, p_utente: nuovoUt, p_pin: nuovoPin })); msg = `Salvato · entra con ${nuovoUt} e PIN ${nuovoPin}`; }
            catch (e) { msg = 'Salvato, ma account non creato: ' + erroreLeggibile(e); }
          }
        }
        await caricaAdmin(); if (S.me) await caricaFamiglia();
        S.sheet = null; toast(msg);
      } catch (e) { s.err = erroreLeggibile(e); s.busy = false; }
      return true;
    }
    case 'adeliminapersona': {
      if (!s.conferma) { s.conferma = true; return true; }
      s.busy = true; render();
      try {
        const p = personaDi(s.id);
        await q(sb.rpc('elimina_persona', { p_persona: s.id }));
        if (p && p.foto_path) await rimuoviFoto(p.foto_path);
        if (p && p.viso_path) await rimuoviFoto(p.viso_path);
        await caricaAdmin(); S.sheet = null; toast('Eliminato');
      } catch (e) { s.err = erroreLeggibile(e); s.busy = false; }
      return true;
    }
    case 'adpin': {
      const pin = (document.getElementById('ap-pin').value || '').replace(/\D/g, '');
      if (pin.length !== 6) { toast('Il PIN deve avere 6 cifre'); return 'fatto'; }
      try { await q(sb.rpc('reimposta_pin', { p_persona: s.id, p_pin: pin })); toast('PIN reimpostato: ' + pin); }
      catch (e) { toast(erroreLeggibile(e)); }
      return 'fatto';
    }
    case 'adscaricatutto': {
      if (!window.showDirectoryPicker) { toast('Apri la Regia dal computer con Chrome o Edge per salvare tutto in una cartella'); return 'fatto'; }
      let dir; try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch (e) { return 'fatto'; }
      const el = await caricaGalleria(), A = S.adm; let n = 0, ko = 0;
      for (const x of el) {
        A.scarico = `Salvataggio ${n + ko + 1} di ${el.length}…`; render();
        try {
          const u = await urlPieno(x), r = await fetch(u); if (!r.ok) throw new Error(r.status);
          const p = A.persone.find(y => y.id === x.autore_id), chi = p ? (p.nome + (p.cognome ? '-' + p.cognome : '')).replace(/[^\w-]+/g, '') : 'ospite';
          const nome = `${(x.quando || '').slice(0, 19).replace(/[T:]/g, '-')}_${chi}_${x.id.slice(0, 6)}.${nomeFile(x).split('.').pop()}`;
          const fh = await dir.getFileHandle(nome, { create: true }), ws = await fh.createWritable();
          await r.body.pipeTo(ws); n++;
        } catch (e) { ko++; console.warn('salva', e); }
      }
      A.scarico = `Fatto: ${n} file salvati${ko ? `, ${ko} non riusciti (riprova: quelli già salvati vengono sovrascritti)` : ''}.`;
      return true;
    }
    case 'adfamedit': { const f = famDi(v); S.sheet = { tipo: 'adfam', id: f.id, cognome: f.cognome, nickname: f.nickname, err: '' }; return true; }
    case 'adnewfam': S.sheet = { tipo: 'adfam', id: null, cognome: '', nickname: '', err: '' }; return true;
    case 'adsalvafam': {
      if (!s.cognome.trim() || !s.nickname.trim()) { s.err = 'Cognome e nickname sono obbligatori.'; return true; }
      s.busy = true; render();
      try {
        const campi = { cognome: s.cognome.trim(), nickname: s.nickname.trim() };
        if (s.id) await q(sb.from('famiglie').update(campi).eq('id', s.id));
        else await q(sb.from('famiglie').insert({ id: uuid(), ...campi, creata_da: S.session.user.id }));
        await caricaAdmin(); if (S.me) await caricaFamiglia();
        S.sheet = null; toast('Salvato');
      } catch (e) { s.err = erroreLeggibile(e); s.busy = false; }
      return true;
    }
    case 'adeliminafam': {
      if (s.id === S.me.famiglia_id) { s.err = 'Non puoi eliminare la tua famiglia.'; return true; }
      if (!s.conferma) { s.conferma = true; return true; }
      s.busy = true; render();
      try {
        const f = famDi(s.id), foto = [f && f.foto_path, ...membriDi(s.id).flatMap(p => [p.foto_path, p.viso_path])].filter(Boolean);
        await q(sb.rpc('elimina_famiglia', { p_famiglia: s.id }));
        for (const x of foto) await rimuoviFoto(x);
        await caricaAdmin(); S.sheet = null; toast('Famiglia eliminata');
      }
      catch (e) { s.err = erroreLeggibile(e); s.busy = false; }
      return true;
    }
    case 'adsalvacat': {
      for (const c of A.cat) {
        const nome = (document.getElementById('cat-' + c.id).value || '').trim();
        if (nome && nome !== c.nome) { await q(sb.from('categorie').update({ nome }).eq('id', c.id)); c.nome = nome; }
      }
      S.categorie = A.cat.map(c => ({ ...c })); toast('Nomi dei premi salvati'); return true;
    }
    case 'adsalvapunti': {
      const campi = { punti_pronostico: +document.getElementById('pt-p').value, punti_jolly_vinto: +document.getElementById('pt-jv').value, punti_jolly_perso: +document.getElementById('pt-jp').value };
      if (Object.values(campi).some(x => isNaN(x))) { toast('Scrivi dei numeri'); return true; }
      await q(sb.from('serata').update(campi).eq('id', 1)); Object.assign(S.serata, campi); toast('Punti salvati'); return true;
    }
    case 'adpegno': { const p = A.pegni.find(x => x.id === +v); p.attivo = !p.attivo; render(); await q(sb.from('pegni').update({ attivo: p.attivo }).eq('id', p.id)); return true; }
    case 'adpegnoadd': {
      const t = document.getElementById('nuovo-pegno').value.trim(); if (!t) return true;
      await q(sb.from('pegni').insert({ testo: t })); A.pegni = await q(sb.from('pegni').select('*').order('id')); toast('Pegno aggiunto'); return true;
    }
    case 'adcartaadd': {
      const inp = document.getElementById('nuova-' + v), t = inp.value.trim(); if (!t) return true;
      await q(sb.from('carte').insert({ tipo: v, testo: t })); A.carte = await q(sb.from('carte').select('*').order('id'));
      render(); setTimeout(() => document.getElementById('nuova-' + v)?.focus(), 30); return 'fatto';
    }
    case 'adcartadel': await q(sb.from('carte').delete().eq('id', +v)); A.carte = A.carte.filter(c => c.id !== +v); return true;
    case 'adbranoadd': {
      const t = document.getElementById('brano-titolo').value.trim(), u = document.getElementById('brano-url').value.trim();
      if (!t) { toast('Scrivi il titolo della canzone'); return true; }
      await q(sb.from('brani_karaoke').insert({ titolo: t, url: u, ordine: A.brani.length + 1 }));
      A.brani = await q(sb.from('brani_karaoke').select('*').order('ordine')); toast('Brano aggiunto'); return true;
    }
    case 'adbranodel': await q(sb.from('brani_karaoke').delete().eq('id', +v)); A.brani = A.brani.filter(b => b.id !== +v); return true;
    case 'adcancellafoto': {
      if (!A.confermaFoto) { A.confermaFoto = true; return true; }
      A.confermaFoto = false; toast('Cancellazione in corso…');
      const n = await cancellaTutteLeFoto(); await caricaAdmin(); await caricaFamiglia();
      toast(`${n} foto cancellate`); return true;
    }
  }
  return false;
}

// ================================================================ EVENTI
document.addEventListener('input', e => {
  const k = e.target.dataset && e.target.dataset.k;
  if (!k) return;
  const dest = S.sheet || S.wiz;
  if (dest) dest[k] = e.target.value;
  if (k === 'importo' && S.sheet) S.sheet.toccato = true;
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (['email', 'pin', 'pin2'].includes(e.target.id)) entra();
});

document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.a === 'privacy') { S.wiz.privacy = t.checked; return render(); }
  if (t.dataset.a === 'adchiudiiscr') { S.sheet.chiudi = t.checked; return render(); }
  const tipo = t.dataset.file;
  if (!tipo || !t.files || !t.files[0]) return;
  const file = t.files[0];
  if (tipo === 'visogal') { t.value = ''; await prendiViso(t.dataset.dest, { file }); render(); return; }
  if (tipo === 'adfoto') { t.value = ''; S.sheet.fotoNuova = true; try { await fotoAdmin(t.dataset.v, file); } catch (err) { toast(erroreLeggibile(err)); } S.sheet && (S.sheet.fotoNuova = false); render(); return; }
  if (tipo === 'ricordo') { const fs = [...t.files]; t.value = ''; aggiungiCoda(fs); return; }
  if (tipo === 'scontrino') { t.value = ''; nuovoScontrino(file); return; }
  if (tipo === 'selfie') { t.value = ''; toast('Invio del selfie…'); try { await inviaSelfie(file); toast('Il tuo selfie è sulla TV!'); } catch (err) { toast(erroreLeggibile(err)); } return; }
  try {
    if (tipo === 'wizfoto') {
      const blob = await riduci(file, 900);
      S.wiz.foto = blob; S.wiz.fotoPrev = URL.createObjectURL(blob); S.wiz.err = '';
      render();
    }
    if (tipo === 'famfoto') {
      toast('Caricamento foto…');
      await cambiaFotoFamiglia(file);
      toast('Foto di famiglia aggiornata'); render();
    }
    if (tipo === 'kidfoto') {
      const p = (S.adm && S.adm.persone && personaDi(t.dataset.id)) || (S.members || []).find(m => m.id === t.dataset.id);
      if (!p) return;
      toast('Caricamento foto di ' + p.nome + '…');
      const blob = await riduci(file, 1000), vecchia = p.foto_path;
      const path = await caricaFoto(`${p.famiglia_id}/${p.id}-${Date.now()}.jpg`, blob);
      await q(sb.from('persone').update({ foto_path: path }).eq('id', p.id));
      await rimuoviFoto(vecchia);
      p.foto_path = path; await preparaUrl([path]); if (S.adm) aggiornaAvanzamento(false);
      const mio = (S.members || []).find(m => m.id === p.id); if (mio && mio !== p) mio.foto_path = path;
      toast('Foto di ' + p.nome + ' salvata'); render();
    }
    if (tipo === 'mefoto') {
      const blob = await riduci(file, 900);
      S.sheet.foto = blob; S.sheet.fotoPrev = URL.createObjectURL(blob);
      render();
    }
  } catch (err) { toast(erroreLeggibile(err)); }
});

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const a = el.dataset.a, v = el.dataset.v;
  if (a === 'chiudisheet' && e.target !== el) return;   // clic dentro la finestra
  if (a === 'privacy' || a === 'adchiudiiscr') return;  // gestiti da change
  try {
    switch (a) {
      case 'entra': return entra();
      case 'passkey': return entraConPasskey();
      case 'logintab': leggiLogin(); S.login.step = v; S.login.err = ''; break;
      case 'attivapasskey': return attivaPasskey();
      case 'nopasskey': try { localStorage.setItem('pigiama-passkey-no-' + S.session.user.id, '1'); } catch (err) { /* niente */ } break;
      case 'esci': return esci();
      case 'tab':
        S.tab = v; S.tabPrima = null; S.sheet = null; window.scrollTo(0, 0);
        if (v === 'admin' || v === 'cruscotto') { render(); await caricaAdmin(); avviaPolling(); if (v === 'cruscotto') await controllaPareggio(); }
        break;

      case 'wavanti': return wizAvanti();
      case 'windietro': S.wiz.step = Math.max(0, S.wiz.step - 1); S.wiz.err = ''; break;
      case 'wmode': S.wiz.mode = v; S.wiz.err = ''; if (v === 'unisci') S.wiz.famiglie = null; break;
      case 'wfam': S.wiz.famId = v; S.wiz.err = ''; break;
      case 'titolo': {
        const dest = el.dataset.p === 's' ? S.sheet : S.wiz;
        dest[el.dataset.p === 's' ? 'titolo' : 'kTitolo'] = v;
        break;
      }
      case 'kadd': {
        const w = S.wiz; w.busy = true; w.err = ''; render();
        try {
          await salvaFiglio({ nome: w.kNome, eta: w.kEta, titolo: w.kTitolo, auguri: w.kAuguri }, null, w.kViso);
          w.kNome = ''; w.kEta = ''; w.kTitolo = ''; w.kAuguri = ''; w.kViso = null; w.kVisoPrev = null;
          toast('Bimbo aggiunto');
        } catch (err) { w.err = erroreLeggibile(err); }
        w.busy = false; break;
      }

      case 'knew': S.sheet = { tipo: 'figlio', id: null, nome: '', eta: '', titolo: '', err: '' }; break;
      case 'voce': (S.sheet || S.wiz).voce = v; break;
      case 'modauguri': S.augModifica = true; break;
      case 'augkid': { const k = S.members.find(m => m.id === v); if (k) S.sheet = { tipo: 'augkid', id: k.id, nome: k.nome, auguri: k.auguri || '' }; break; }
      case 'salvaaugkid': {
        const s = S.sheet, testo = (s.auguri || '').trim().slice(0, 160) || null;
        s.busy = true; render();
        try { await q(sb.from('persone').update({ auguri: testo }).eq('id', s.id)); const k = S.members.find(m => m.id === s.id); if (k) k.auguri = testo; S.sheet = null; toast('Auguri salvati'); }
        catch (err) { toast(erroreLeggibile(err)); s.busy = false; }
        break;
      }
      case 'salvaauguri': {
        const testo = ((document.getElementById('mio-auguri') || {}).value || '').trim().slice(0, 160);
        try { await q(sb.from('persone').update({ auguri: testo || null }).eq('id', S.me.id)); S.me.auguri = testo || null; S.augModifica = false; toast(testo ? 'Messaggio salvato: sorpresa a mezzanotte!' : 'Messaggio tolto'); }
        catch (err) { toast(erroreLeggibile(err)); }
        break;
      }
      case 'galleria': {
        S.sheet = { tipo: 'galleria' }; render();
        try { const [righe] = await Promise.all([caricaGalleria(), caricaScaricati()]); if (S.sheet && S.sheet.tipo === 'galleria') S.sheet.righe = righe; } catch (err) { toast(erroreLeggibile(err)); S.sheet = null; }
        break;
      }
      case 'galapri': {
        const x = S.sheet && (S.sheet.righe || []).find(y => y.k === v); if (!x) break;
        S.sheet.apri = v; S.sheet.conferma = null;
        try { if (x.vista) await firma(x.b, [x.vista]); else await urlPieno(x); } catch (err) { /* resta l'anteprima */ }
        if (x.tipo === 'foto') preparaFile(x).catch(() => {});
        break;
      }
      case 'galindietro': if (S.sheet) S.sheet.apri = null; break;
      case 'galtutto': {
        const s = S.sheet; if (!s || s.zipBusy || !s.righe) break;
        s.zipBusy = true; render();
        try {
          const nuovi = v === 'nuovi', come = await scaricaTutto(s.righe, nuovi);
          const nome = nuovi ? 'capodanno-in-pigiama-nuovi.zip' : 'capodanno-in-pigiama.zip';
          toast(come === 'sw' ? `Download partito: trovi "${nome}" nei Download` : 'ZIP pronto: controlla i Download');
        } catch (err) { toast('Download non riuscito: ' + erroreLeggibile(err)); }
        s.zipBusy = false; break;
      }
      case 'galscarica': { const x = (S.galleria || []).find(y => y.k === v); if (x) try { await scaricaFile(x); } catch (err) { toast(erroreLeggibile(err)); } break; }
      case 'galelimina': {
        const x = (S.galleria || []).find(y => y.k === v); if (!x || !S.sheet) break;
        if (S.sheet.conferma !== v) { S.sheet.conferma = v; break; }
        try { await eliminaRicordo(x); S.sheet.righe = S.galleria; S.sheet.apri = null; toast('Eliminato'); } catch (err) { toast(erroreLeggibile(err)); }
        break;
      }
      case 'galselon': if (S.sheet) { S.sheet.sel = {}; S.sheet.confermaSel = false; } break;
      case 'galseloff': if (S.sheet) { S.sheet.sel = null; S.sheet.confermaSel = false; } break;
      case 'galsel': {
        const s = S.sheet; if (!s || !s.sel) break;
        const x = (s.righe || []).find(y => y.k === v); if (!puoEliminare(x)) break;
        if (s.sel[v]) delete s.sel[v]; else s.sel[v] = true; s.confermaSel = false;
        break;
      }
      case 'galselelimina': {
        const s = S.sheet; if (!s || !s.sel || s.busy) break;
        const scelti = (S.galleria || []).filter(y => s.sel[y.k]); if (!scelti.length) break;
        if (!s.confermaSel) { s.confermaSel = true; break; }
        s.busy = true; render();
        let ok = 0, err = null;
        for (const x of scelti) { try { await eliminaRicordo(x); ok++; } catch (e) { err = e; } }
        s.busy = false; s.sel = null; s.confermaSel = false; s.righe = S.galleria;
        toast(err ? `${ok ? `Eliminati ${ok}. ` : ''}${erroreLeggibile(err)}` : ok === 1 ? 'Eliminato' : `Eliminati ${ok}`);
        break;
      }
      case 'visocam': await prendiViso(v, { modo: 'camera' }); break;
      case 'kedit': {
        const k = S.members.find(m => m.id === v);
        S.sheet = { tipo: 'figlio', id: k.id, nome: k.nome, eta: String(k.eta), titolo: k.titolo_buffo, auguri: k.auguri || '', err: '', visoUrl: k.viso_path && S.urls[k.viso_path] };
        break;
      }
      case 'ssalvafiglio': {
        const s = S.sheet; s.busy = true; s.err = ''; render();
        try { await salvaFiglio(s, s.id, s.viso); S.sheet = null; toast('Salvato'); }
        catch (err) { s.err = erroreLeggibile(err); s.busy = false; }
        break;
      }
      case 'seliminafiglio': {
        const s = S.sheet;
        if (!s.conferma) { s.conferma = true; break; }
        s.busy = true; render();
        try { await eliminaFiglio(s.id); S.sheet = null; toast('Bimbo eliminato'); }
        catch (err) { s.err = erroreLeggibile(err); s.busy = false; }
        break;
      }
      case 'meedit': S.sheet = { tipo: 'me', nome: S.me.nome, cognome: S.me.cognome || '', soprannome: S.me.soprannome || '', voce: S.me.voce || null, err: '' }; break;
      case 'ssalvame': {
        const s = S.sheet;
        if (!s.nome.trim() || !s.cognome.trim()) { s.err = 'Nome e cognome sono obbligatori.'; break; }
        s.busy = true; render();
        try {
          await q(sb.from('persone').update({ nome: s.nome.trim(), cognome: s.cognome.trim(), soprannome: s.soprannome.trim() || null, voce: s.voce || null }).eq('id', S.me.id));
          if (s.foto) await cambiaMiaFoto(s.foto); else await caricaFamiglia();
          S.sheet = null; toast('Profilo aggiornato');
        } catch (err) { s.err = erroreLeggibile(err); s.busy = false; }
        break;
      }
      case 'famedit': S.sheet = { tipo: 'fam', cognome: S.fam.cognome, nickname: S.fam.nickname, err: '' }; break;
      case 'ssalvafam': {
        const s = S.sheet;
        if (!s.cognome.trim() || !s.nickname.trim()) { s.err = 'Cognome e nickname sono obbligatori.'; break; }
        s.busy = true; render();
        try {
          await q(sb.from('famiglie').update({ cognome: s.cognome.trim(), nickname: s.nickname.trim() }).eq('id', S.fam.id));
          await caricaFamiglia(); S.sheet = null; toast('Famiglia aggiornata');
        } catch (err) { s.err = erroreLeggibile(err); s.busy = false; }
        break;
      }
      case 'chiudisheet': S.sheet = null; break;
      default: {
        if (a.startsWith('sc') && S.me) { if (!(await azioneSpese(a, v))) return; break; }
        if (a.startsWith('g') && S.me) { const r = await azioneSerata(a, v, el); if (!r) return; break; }
        if (!a.startsWith('ad') || !S.me || !S.me.is_admin) return;
        const r = await azioneAdmin(a, v, el);
        if (!r || r === 'fatto') return;
      }
    }
  } catch (err) { toast(erroreLeggibile(err)); }
  render();
});

// Quando l'app torna in primo piano, aggiorna i dati (es. il partner ha aggiunto i figli)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.screen === 'main' && inRegia()) { caricaAdmin().then(render).catch(() => {}); return; }
  if (document.visibilityState === 'visible' && S.screen === 'main') {
    Promise.all([
      caricaFamiglia(),
      caricaSpese().catch(() => {}),
      q(sb.from('serata').select('*').eq('id', 1).single()).then(x => { S.serata = x; })
    ]).then(caricaFase).then(render).catch(() => {});
  }
});

// ================================================================ TASTO INDIETRO DEL TELEFONO
// Ogni livello aperto (scheda diversa dalla Home, finestra, foto aperta, editor del viso) ha una voce nella
// cronologia: il tasto indietro chiude il livello più in alto invece di uscire dall'app.
const NAV = { g: 0, salta: 0, uscita: 0 };
function livelli() {
  if (S.screen !== 'main') return 0;
  let d = 0;
  if (S.tab !== 'home') d++;
  if (S.tab === 'admin' && S.tabPrima === 'cruscotto') d++;
  if (S.sheet) { d++; if (S.sheet.apri || S.sheet.sel) d++; }
  if (document.querySelector('.vz')) d++;
  return d;
}
function chiudiLivello() {
  const vz = document.querySelector('.vz');
  if (vz && vz._chiudi) { vz._chiudi(); return true; }
  if (S.sheet && S.sheet.apri) { S.sheet.apri = null; S.sheet.conferma = null; return true; }
  if (S.sheet && S.sheet.sel) { S.sheet.sel = null; S.sheet.confermaSel = false; return true; }
  if (S.sheet) { S.sheet = null; return true; }
  if (S.screen !== 'main') return false;
  if (S.tab === 'admin' && S.tabPrima === 'cruscotto') { S.tabPrima = null; S.tab = 'cruscotto'; window.scrollTo(0, 0); return true; }
  if (S.tab !== 'home') { S.tab = 'home'; S.tabPrima = null; window.scrollTo(0, 0); return true; }
  return false;
}
function allineaNav() {
  const d = livelli();
  if (d > NAV.g) {
    // una voce per tocco: Chrome ignora le voci aggiunte senza un tocco dell'utente
    const attivo = !navigator.userActivation || navigator.userActivation.isActive;
    if (attivo) { try { history.pushState({ pigiama: NAV.g + 1 }, ''); NAV.g++; } catch (e) { /* niente */ } }
  } else if (d < NAV.g) {
    const n = NAV.g - d; NAV.g = d; NAV.salta++;
    try { history.go(-n); } catch (e) { NAV.salta--; }
  }
}
window.allineaNav = allineaNav;
addEventListener('popstate', () => {
  if (NAV.salta > 0) { NAV.salta--; return; }
  NAV.g = Math.max(0, NAV.g - 1);
  if (chiudiLivello()) { render(); return; }
  // già sulla Home: il prossimo indietro chiude l'app
  if (S.screen === 'main' && Date.now() - NAV.uscita > 2500) { NAV.uscita = Date.now(); toast('Premi ancora indietro per uscire'); }
});

// ================================================================ AVVIO
if (!sb) { S.screen = 'config'; render(); return; }
sb.auth.onAuthStateChange((evento) => {
  if (evento === 'SIGNED_OUT') { S.screen = 'login'; render(); }
});
caricaTutto();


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
  // importi tipo 12,34 · 1.040,98 · 12.34 · 12, 34 (l'OCR a volte mette spazi o legge O al posto di 0)
  const RE = /(\d{1,3}(?:[.' ]\d{3})+|\d{1,5})\s?[,.]\s?(\d[\dO]|[O]\d)(?![\d])/g;
  const importi = r => {
    const out = []; let m; RE.lastIndex = 0;
    const s = r.replace(/€|EUR(?:O)?/g, ' ');
    while ((m = RE.exec(s))) {
      const intero = m[1].replace(/[.' ]/g, ''), cent = m[2].replace(/O/g, '0');
      const v = Number(intero + '.' + cent);
      if (isFinite(v) && v > 0 && v < 100000) out.push(v);
    }
    return out;
  };
  // cifre con la virgola sbiadita, tipo "24 20": prendo l'ultima della riga
  const RE2 = /(?:^|[^\d])(\d{1,4})(?:[,.]\s?|\s)(\d{2})(?!\d)(?!\s\d{2}(?!\d))/g;
  const fine = r => { let m, ult = null; RE2.lastIndex = 0; while ((m = RE2.exec(r))) { ult = Number(m[1] + '.' + m[2]); RE2.lastIndex = m.index + m[0].length - 2; } return ult && ult > 0 ? [ult] : []; };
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
    for (const [re, p] of pesi) {
      if (!re.test(r)) continue;
      if (p >= 3) vistoTotale = true;
      let v = importi(r);
      for (let j = i + 1; !v.length && j <= i + 2 && righe[j]; j++) if (!brutta(righe[j])) v = importi(righe[j]);
      if (!v.length && p >= 3) for (let j = i; !v.length && j <= i + 2 && righe[j]; j++) if (j === i || !brutta(righe[j])) v = fine(righe[j]);
      if (!v.length) break;
      const val = v[v.length - 1];
      if (!migliore || p > migliore.p || (p === migliore.p && val > migliore.v)) migliore = { v: val, p };
      break;
    }
  });
  if (migliore && migliore.p >= 3) return migliore.v;
  // foto difficili: il totale compare più volte (totale, pagamento, importo pagato) ed è la cifra ripetuta più alta.
  // Qui si accettano anche le cifre in fondo alla riga con la virgola sbiadita ("24 20").
  const conta = {};
  righe.filter(r => !brutta(r)).forEach(r => { new Set([...importi(r), ...fine(r)].map(v => v.toFixed(2))).forEach(k => { conta[k] = (conta[k] || 0) + 1; }); });
  const ripetute = Object.keys(conta).filter(k => conta[k] >= 2 && Number(k) > 0).map(Number);
  if (ripetute.length) return Math.max(...ripetute);
  if (migliore && !vistoTotale) return migliore.v;
  if (vistoTotale) return null;   // c'è scritto "totale" ma la cifra non si legge: meglio chiederla
  // niente parola "totale": prendo l'importo più grande, esclusi resto, contanti e IVA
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

})();
