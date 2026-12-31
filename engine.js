// Mesin sinyal GoldSignal. Waktu candle (t) = waktu buka, dalam milidetik UTC.
const M15 = 900000, H1 = 3600000;

function ema(v, n) {
  const out = Array(v.length).fill(null);
  if (v.length < n) return out;
  let e = v.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = e;
  const k = 2 / (n + 1);
  for (let i = n; i < v.length; i++) out[i] = e = v[i] * k + e * (1 - k);
  return out;
}

function rsi(close, n = 14) {
  const out = Array(close.length).fill(null);
  let g = 0, l = 0;
  for (let i = 1; i < close.length; i++) {
    const d = close[i] - close[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= n) { g += up / n; l += dn / n; }
    else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; }
    if (i >= n) out[i] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);
  }
  return out;
}

function atr(c, n = 14) {
  const out = Array(c.length).fill(null);
  let a = 0;
  for (let i = 1; i < c.length; i++) {
    const tr = Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c));
    if (i <= n) a += tr / n; else a = (a * (n - 1) + tr) / n;
    if (i >= n) out[i] = a;
  }
  return out;
}

const bullEngulf = (p, c) => p.c < p.o && c.c > c.o && c.c >= p.o && c.o <= p.c;
const bearEngulf = (p, c) => p.c > p.o && c.c < c.o && c.c <= p.o && c.o >= p.c;

// Memperbarui posisi terbuka dengan satu candle. SL diperiksa lebih dulu (konservatif).
function updateTrade(t, c, cost) {
  const buy = t.side === 'BUY';
  const hit = (level, favorable) => (buy === favorable ? c.h >= level : c.l <= level);
  const stop = t.tp1Hit ? t.entry : t.sl;
  const close = (status, r) => Object.assign(t, { status, r: r - cost / t.risk, closedAt: c.t + M15 });
  if (hit(stop, false)) return t.tp1Hit ? close('TP1 lalu BE', 0.5) : close('SL', -1);
  if (!t.tp1Hit && hit(t.tp1, true)) t.tp1Hit = true;
  if (t.tp1Hit && hit(t.tp2, true)) close('TP2', 1.5);
}

// m15 dan h1 harus berisi candle yang SUDAH CLOSE saja.
function run(m15, h1, { cost = 0.4, news = [] } = {}) {
  const hc = h1.map(x => x.c), e50 = ema(hc, 50), e200 = ema(hc, 200);
  const r = rsi(m15.map(x => x.c)), a = atr(m15);
  const trades = [];
  let open = null, j = -1;
  for (let i = 1; i < m15.length; i++) {
    const c = m15[i], end = c.t + M15;
    while (j + 1 < h1.length && h1[j + 1].t + H1 <= end) j++; // tanpa lookahead
    if (open) {
      updateTrade(open, c, cost);
      if (open.status !== 'AKTIF') open = null;
      continue;
    }
    if (j < 0 || e200[j] === null || r[i - 1] === null || !a[i]) continue;
    if (news.some(n => Math.abs(end - n) <= 1800000)) continue;
    const up = h1[j].c > e200[j] && e50[j] > e200[j];
    const down = h1[j].c < e200[j] && e50[j] < e200[j];
    let side = null;
    if (up && r[i - 1] <= 40 && r[i] > 40 && bullEngulf(m15[i - 1], c)) side = 'BUY';
    if (down && r[i - 1] >= 60 && r[i] < 60 && bearEngulf(m15[i - 1], c)) side = 'SELL';
    if (!side) continue;
    const d = side === 'BUY' ? 1 : -1, risk = 1.5 * a[i];
    open = {
      side, time: end, entry: c.c, risk, sl: c.c - d * risk, tp1: c.c + d * risk, tp2: c.c + d * 2 * risk,
      status: 'AKTIF', tp1Hit: false, r: 0,
      reason: `Tren H1 ${up ? 'naik' : 'turun'}, RSI ${r[i - 1].toFixed(0)} ke ${r[i].toFixed(0)}, ${side === 'BUY' ? 'bullish' : 'bearish'} engulfing`
    };
    trades.push(open);
  }
  return trades;
}

function stats(trades) {
  const done = trades.filter(t => t.status !== 'AKTIF');
  let eq = 0, peak = 0, dd = 0, win = 0, gain = 0, loss = 0;
  for (const t of done) {
    eq += t.r; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq);
    if (t.r > 0) { win++; gain += t.r; } else loss -= t.r;
  }
  return {
    n: done.length, winRate: done.length ? win / done.length * 100 : 0,
    pf: loss ? gain / loss : null, net: eq, dd
  };
}

if (typeof module !== 'undefined') module.exports = { ema, rsi, atr, run, stats, updateTrade, bullEngulf };
