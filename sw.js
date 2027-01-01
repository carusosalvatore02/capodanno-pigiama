// Service worker: tiene in memoria i file dell'app per aprirla subito.
// Cambia VERSIONE a ogni aggiornamento dell'app.
const VERSIONE = 'pigiama-v68';
importScripts('./vendor/client-zip-worker.js');   // downloadZip(): crea lo ZIP di "Scarica tutto"

const FILE = [
  './', './index.html', './app.js', './config.js', './vendor/supabase.js', './vendor/qrcode.js', './tv.html', './tv.js', './omini.js', './cielo.js', './viso.js', './polaroid.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/splash-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIONE).then(c => c.addAll(FILE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSIONE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// "Scarica tutto": la pagina manda l'elenco dei file, poi apre scarica-tutto.zip?id=…
// e lo ZIP viene costruito mentre il browser lo scarica (scritto su disco man mano).
const ZIP_ATTESA = new Map();
self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.tipo !== 'zip' || !d.id || !Array.isArray(d.file)) return;
  ZIP_ATTESA.set(d.id, d); setTimeout(() => ZIP_ATTESA.delete(d.id), 10 * 60 * 1000);
  if (e.ports && e.ports[0]) e.ports[0].postMessage({ ok: true });
});
async function* sorgentiZip(file) {
  for (const f of file) {
    try { const r = await fetch(f.url); if (r.ok) yield { name: f.name, lastModified: f.quando ? new Date(f.quando) : new Date(), input: r }; }
    catch (err) { /* un file irraggiungibile non blocca lo ZIP */ }
  }
}
function rispostaZip(d) {
  const z = downloadZip(sorgentiZip(d.file));
  const nome = String(d.nome || 'capodanno-in-pigiama.zip').replace(/[^\w.-]/g, '_');
  return new Response(z.body, { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="' + nome + '"', 'Cache-Control': 'no-store' } });
}

// Prima la rete (così gli aggiornamenti arrivano subito), poi la copia salvata.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin === location.origin && url.pathname.endsWith('/scarica-tutto.zip')) {
    const d = ZIP_ATTESA.get(url.searchParams.get('id'));
    if (d) { ZIP_ATTESA.delete(d.id); e.respondWith(rispostaZip(d)); return; }
    e.respondWith(new Response('Download scaduto: torna nell\'app e tocca di nuovo "Scarica tutto".', { status: 410, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache' })   // chiede sempre al server se c'è una versione nuova
      .then(r => {
        const copia = r.clone();
        caches.open(VERSIONE).then(c => c.put(e.request, copia));
        return r;
      })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
