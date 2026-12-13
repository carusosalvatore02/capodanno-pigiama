/* =====================================================================
   POLAROID — le foto della serata che salgono piano ai lati della TV
   Si aggiunge sopra le scene della TV senza toccarle: un livello a parte,
   trasparente ai tocchi, che compare solo nelle fasi giuste.
   Legge sb, q, esc e T da tv.js (window.TVPIGIAMA), senza modificarli.
   ===================================================================== */
(() => {
'use strict';
const FASI_OK = ['iscrizioni', 'attesa', 'pronostici', 'votazioni', 'votazioni_chiuse', 'fine'];
const MAX_IN_SCENA = 3, OGNI = 6000, DURATA = 19000;
let sb, q, esc, T;
const P = { foto: [], url: {}, nuove: [], recenti: [], inScena: 0, visibile: false, ultimo: 0 };

const css = `
#polaroid{position:absolute;inset:0;z-index:16;pointer-events:none;overflow:hidden;opacity:0;transition:opacity 1.2s ease}
#polaroid.on{opacity:1}
.ptv{position:absolute;top:0;left:0;width:140px;padding:8px 8px 0;background:#FFF8EC;border-radius:4px;
  box-shadow:0 14px 30px rgba(5,8,25,.55),0 2px 0 rgba(255,255,255,.6) inset;will-change:transform,opacity}
.ptv img{display:block;width:124px;height:142px;object-fit:cover;background:#E9E1D3;border-radius:1px}
.ptv span{display:block;height:34px;line-height:34px;text-align:center;font:600 16px 'Fredoka',system-ui,sans-serif;color:#4A3F35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 4px}
.ptv b{position:absolute;left:50%;top:79px;transform:translate(-50%,-50%);width:38px;height:38px;border-radius:50%;background:rgba(11,16,48,.65);color:#fff;font-size:15px;display:grid;place-items:center}
.ptv.nuova{box-shadow:0 0 0 3px #FFC857,0 0 34px rgba(255,200,87,.75),0 14px 30px rgba(5,8,25,.55)}
.ptv.nuova::after{content:'nuova!';position:absolute;top:-12px;right:-12px;background:#FF6B6B;color:#fff;font:700 13px 'Fredoka',sans-serif;padding:4px 9px;border-radius:99px;transform:rotate(8deg);box-shadow:0 4px 10px rgba(0,0,0,.3)}
`;

function strato() {
  let el = document.getElementById('polaroid');
  if (el) return el;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  el = document.createElement('div'); el.id = 'polaroid'; el.setAttribute('aria-hidden', 'true');
  document.getElementById('stage').appendChild(el);
  return el;
}

// quando si vedono: solo nelle fasi scelte e negli auguri dopo mezzanotte; mai sopra video, conto alla rovescia o spareggio
function siVede() {
  if (!T || !T.serata) return false;
  const start = document.getElementById('start'), cd = document.getElementById('cd'), vid = document.getElementById('video');
  if (start && getComputedStyle(start).display !== 'none') return false;
  if (vid && vid.style.display && vid.style.display !== 'none') return false;
  if (cd && cd.style.display === 'flex') return cd.dataset.modo === 'auguri';
  if (T.sp) return false;
  if (T.serata.tv && T.serata.tv.prima) return false;   // pegni e bimbi in corso: niente polaroid
  return FASI_OK.includes(T.serata.fase);
}

function nomeDi(id) {
  const p = (T.persone || []).find(x => x.id === id);
  return p ? (p.soprannome || p.nome) : '';
}
async function firma(b, paths) {
  const manca = [...new Set(paths.filter(p => p && !P.url[b + '/' + p]))];
  for (let i = 0; i < manca.length; i += 100) {
    try {
      const d = await q(sb.storage.from(b).createSignedUrls(manca.slice(i, i + 100), 60 * 60 * 12));
      (d || []).forEach(x => { if (x.signedUrl) P.url[b + '/' + x.path] = x.signedUrl; });
    } catch (e) { console.warn('polaroid', e); }
  }
}
const daRicordo = r => ({ id: 'r' + r.id, b: 'ricordi', img: r.anteprima || (r.tipo === 'foto' ? r.path : null), video: r.tipo === 'video', autore: r.autore_id });
const daSelfie = r => ({ id: 's' + r.id, b: 'selfie', img: r.path, video: false, autore: r.autore_id });

async function carica() {
  P.caricato = Date.now();
  try {
    const [ric, sel] = await Promise.all([
      q(sb.from('ricordi').select('*').order('creata_il')).catch(() => []),
      q(sb.from('selfie').select('*').order('creata_il')).catch(() => [])
    ]);
    const lista = [...ric.map(daRicordo), ...sel.map(daSelfie)].filter(x => x.img);
    await firma('ricordi', lista.filter(x => x.b === 'ricordi').map(x => x.img));
    await firma('selfie', lista.filter(x => x.b === 'selfie').map(x => x.img));
    P.foto = lista;
  } catch (e) { console.warn('polaroid', e); }
}
async function arrivata(r, b) {
  const x = b === 'selfie' ? daSelfie(r) : daRicordo(r);
  if (!x.img || P.foto.some(y => y.id === x.id)) return;
  await firma(x.b, [x.img]);
  P.foto.push(x); P.nuove.push(x);
  if (P.visibile && P.inScena < MAX_IN_SCENA + 1) lancia();   // una foto appena scattata sale subito
}

function scegli() {
  if (P.nuove.length) return { x: P.nuove.shift(), nuova: true };
  const pronte = P.foto.filter(x => P.url[x.b + '/' + x.img]);
  if (!pronte.length) return null;
  const libere = pronte.filter(x => !P.recenti.includes(x.id));
  const lista = libere.length ? libere : pronte;
  return { x: lista[Math.floor(Math.random() * lista.length)], nuova: false };
}

let corsia = 0;
function lancia() {
  const s = scegli(); if (!s) return;
  const { x, nuova } = s, url = P.url[x.b + '/' + x.img]; if (!url) return;
  P.recenti.push(x.id); if (P.recenti.length > Math.min(8, Math.max(1, P.foto.length - 1))) P.recenti.shift();
  const img = new Image();
  img.onload = () => {
    if (!P.visibile && !nuova) return;
    const el = document.createElement('div');
    el.className = 'ptv' + (nuova ? ' nuova' : '');
    const chi = nomeDi(x.autore);
    el.innerHTML = `<img alt="">${x.video ? '<b>▶</b>' : ''}<span>${esc(chi ? '📸 ' + chi : 'Capodanno in Pigiama')}</span>`;
    el.firstChild.src = url;
    strato().appendChild(el);
    P.inScena++;
    // corsie ai lati, alternate, per non coprire il centro della scena
    corsia = 1 - corsia;
    const x0 = corsia ? 18 + Math.random() * 110 : 1280 - 158 - Math.random() * 110;
    const dx = (corsia ? 1 : -1) * (20 + Math.random() * 40), r0 = (Math.random() * 14 - 7), r1 = r0 + (Math.random() * 10 - 5);
    const k = [
      { transform: `translate(${x0}px,760px) rotate(${r0}deg) scale(${nuova ? .7 : 1})`, opacity: 0, offset: 0 },
      { transform: `translate(${x0 + dx * .3}px,560px) rotate(${r1}deg) scale(1)`, opacity: 1, offset: .12 },
      { transform: `translate(${x0 - dx * .4}px,280px) rotate(${r0}deg) scale(1)`, opacity: 1, offset: .5 },
      { transform: `translate(${x0 + dx * .5}px,20px) rotate(${r1}deg) scale(1)`, opacity: 1, offset: .86 },
      { transform: `translate(${x0}px,-260px) rotate(${r0}deg) scale(1)`, opacity: 0, offset: 1 }
    ];
    const a = el.animate(k, { duration: DURATA * (nuova ? 1.15 : 1) * (.9 + Math.random() * .2), easing: 'linear' });
    a.onfinish = () => { el.remove(); P.inScena = Math.max(0, P.inScena - 1); };
  };
  img.onerror = () => { /* la foto non si carica: la salto */ };
  img.src = url;
}

function giro() {
  // rilegge l'elenco: subito, poi ogni 10 minuti (ogni 30 secondi finché è vuoto)
  if (!P.caricato || Date.now() - P.caricato > (P.foto.length ? 600000 : 30000)) carica();
  const v = siVede();
  if (v !== P.visibile) { P.visibile = v; strato().classList.toggle('on', v); }
  if (!v) return;
  if (P.nuove.length && P.inScena < MAX_IN_SCENA + 1) { lancia(); P.ultimo = Date.now(); return; }
  if (Date.now() - P.ultimo >= OGNI && P.inScena < MAX_IN_SCENA) { lancia(); P.ultimo = Date.now(); }
}

function avvia() {
  const G = window.TVPIGIAMA;
  if (!G || !document.getElementById('stage')) return setTimeout(avvia, 1000);
  ({ sb, q, esc, T } = G);
  // aspetto che la TV abbia fatto l'accesso: prima le foto non sono leggibili
  if (!T.serata) return setTimeout(avvia, 1000);
  strato();
  try {
    sb.channel('polaroid')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ricordi' }, p => arrivata(p.new, 'ricordi'))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'ricordi' }, p => { const id = 'r' + (p.old && p.old.id); P.foto = P.foto.filter(x => x.id !== id); P.nuove = P.nuove.filter(x => x.id !== id); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'selfie' }, p => { const x = daSelfie(p.new); if (!P.foto.some(y => y.id === x.id)) firma('selfie', [x.img]).then(() => P.foto.push(x)); })
      .subscribe();
  } catch (e) { console.warn('polaroid', e); }
  setInterval(giro, 1000);
}
avvia();
})();
