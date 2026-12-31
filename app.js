const $ = id => document.getElementById(id);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let m15 = [], h1 = [], tf = 1, news = store.get('news', []), lastSeen = store.get('lastSeen', 0), busy = false;
const fmt = t => new Date(t).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });

async function candles(interval, ms) {
  const url = 'https://api.twelvedata.com/time_series?symbol=XAU/USD&timezone=UTC&order=ASC&outputsize=5000' +
    `&interval=${interval}&apikey=${encodeURIComponent($('key').value.trim())}`;
  const j = await (await fetch(url)).json();
  if (!j.values) throw new Error(j.message || 'Data tidak tersedia');
  return j.values.map(v => ({ t: Date.parse(v.datetime.replace(' ', 'T') + 'Z'), o: +v.open, h: +v.high, l: +v.low, c: +v.close, ms }));
}

async function load() {
  if (!$('key').value.trim() || busy) return;
  busy = true;
  $('status').textContent = 'Memuat...';
  try {
    [m15, h1] = await Promise.all([candles('15min', M15), candles('1h', H1)]);
    render();
  } catch (e) {
    $('status').textContent = 'Gagal: ' + e.message;
    $('signal').textContent = 'Data tidak terbaru, jangan gunakan sinyal.';
  }
  busy = false;
}

function render() {
  if (!m15.length) return;
  const now = Date.now(), closed = a => a.filter(c => c.t + c.ms <= now);
  const data = closed(m15), last = m15[m15.length - 1];
  const trades = run(data, closed(h1), { cost: +$('cost').value || 0, news });
  const stale = now - last.t > 2 * M15;
  $('price').textContent = last.c.toFixed(2);
  $('status').textContent = `Candle terakhir ${fmt(last.t)}` + (stale ? ' (data lama / pasar tutup)' : '');

  const a = [...trades].reverse().find(t => t.status === 'AKTIF');
  $('signal').innerHTML = !a || stale ? 'Tidak ada sinyal. Tunggu.' :
    `<b class="${a.side}">${a.side}</b> ${fmt(a.time)}<br>Entry ${a.entry.toFixed(2)}<br>` +
    `SL ${a.sl.toFixed(2)}${a.tp1Hit ? ' (pindah ke entry)' : ''}<br>TP1 ${a.tp1.toFixed(2)}${a.tp1Hit ? ' ✓' : ''}<br>` +
    `TP2 ${a.tp2.toFixed(2)}<br><small>${a.reason}</small>`;
  if (a && !stale) { $('sldist').value = a.risk.toFixed(2); calc(); }

  const s = stats(trades);
  $('stats').textContent = `${s.n} posisi | win rate ${s.winRate.toFixed(1)}% | profit factor ${s.pf === null ? '-' : s.pf.toFixed(2)} | hasil ${s.net.toFixed(1)}R | drawdown ${s.dd.toFixed(1)}R (sejak ${fmt(data[0].t)})`;
  $('history').innerHTML = trades.slice(-20).reverse().map(t =>
    `<tr><td>${fmt(t.time)}</td><td class="${t.side}">${t.side}</td><td>${t.entry.toFixed(2)}</td><td>${t.status}</td><td>${t.status === 'AKTIF' ? '' : t.r.toFixed(2) + 'R'}</td></tr>`).join('');

  notify(a, stale);
  draw();
}

async function notify(a, stale) {
  if (!a || stale) return;
  const id = a.time + (a.tp1Hit ? 1 : 0);
  if (id <= lastSeen) return;
  lastSeen = id; store.set('lastSeen', id);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification(a.tp1Hit ? 'TP1 tercapai' : `Sinyal ${a.side} XAUUSD`,
    { body: `Entry ${a.entry.toFixed(2)} SL ${a.sl.toFixed(2)} TP1 ${a.tp1.toFixed(2)}`, icon: 'icon-192.png' });
}

function draw() {
  const src = tf === 1 ? m15 : h1, step = tf === 16 ? 4 * H1 : null;
  let list = src;
  if (step) {
    list = [];
    for (const c of src) {
      const t = Math.floor(c.t / step) * step, p = list[list.length - 1];
      if (p && p.t === t) { p.h = Math.max(p.h, c.h); p.l = Math.min(p.l, c.l); p.c = c.c; }
      else list.push({ ...c, t });
    }
  }
  list = list.slice(-70);
  const ctx = $('chart').getContext('2d'), hi = Math.max(...list.map(c => c.h)), lo = Math.min(...list.map(c => c.l));
  const y = v => 10 + (hi - v) / (hi - lo || 1) * 200;
  ctx.clearRect(0, 0, 560, 220);
  list.forEach((c, i) => {
    ctx.fillStyle = c.c >= c.o ? '#3ddc84' : '#ff5c5c';
    ctx.fillRect(i * 8 + 3, y(c.h), 1, y(c.l) - y(c.h));
    ctx.fillRect(i * 8 + 1, y(Math.max(c.o, c.c)), 5, Math.max(1, Math.abs(y(c.o) - y(c.c))));
  });
}

function calc() {
  const money = $('balance').value * $('risk').value / 100, lot = money / ($('sldist').value * 100);
  $('lot').textContent = !(lot > 0 && isFinite(lot)) ? 'Isi angka yang benar.' :
    lot < 0.01 ? 'Lot di bawah 0,01: risiko terlalu besar untuk modal ini, lewati.' :
    `Lot: ${(Math.floor(lot * 100) / 100).toFixed(2)} (risiko maks. $${money.toFixed(2)})`;
}

const showNews = () => $('newsList').textContent = news.map(fmt).join(' | ');
$('key').value = store.get('key', '');
$('cost').value = store.get('cost', 0.4);
$('save').onclick = () => { store.set('key', $('key').value.trim()); store.set('cost', +$('cost').value); load(); };
$('addNews').onclick = () => { const t = Date.parse($('news').value); if (t) { news.push(t); store.set('news', news); showNews(); render(); } };
$('clearNews').onclick = () => { news = []; store.set('news', news); showNews(); render(); };
$('notif').onclick = () => 'Notification' in window ? Notification.requestPermission() : alert('Browser ini belum mendukung notifikasi.');
['balance', 'risk', 'sldist'].forEach(id => $(id).oninput = calc);
document.querySelectorAll('[data-tf]').forEach(b => b.onclick = () => { tf = +b.dataset.tf; if (m15.length) draw(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
showNews(); calc(); load();
setInterval(load, 5 * 60000);
