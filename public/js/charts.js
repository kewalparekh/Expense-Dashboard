// Small, thin-lined SVG charts. No libraries.
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const compact = n => Math.abs(n) >= 1000 ? (Math.round(n / 100) / 10) + 'k' : String(Math.round(n));
const nice = v => { const p = 10 ** Math.floor(Math.log10(v)), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };
const small = () => innerWidth < 560;
const legend = s => `<div class="leg">${s.map(x => `<span><i class="sw" style="background:${x.color}"></i>${esc(x.name)}</span>`).join('')}</div>`;

function frame(W, H, L, R, T, B, max, fs) {
  let g = `<g font-size="${fs}" fill="#8a94a6" font-weight="300">`;
  for (let i = 0; i <= 4; i++) { const y = T + (H - T - B) * (1 - i / 4); g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#eceff3"/><text x="${L - 6}" y="${y + fs / 3}" text-anchor="end">${compact(max * i / 4)}</text>`; }
  return g;
}

export function line({ labels, series, fmt }) {
  const W = 720, H = small() ? 300 : 240, L = small() ? 64 : 38, R = 22, T = 10, B = small() ? 36 : 26, n = labels.length, fs = small() ? 25 : 11;
  const max = nice(Math.max(1, ...series.flatMap(s => s.values)));
  const X = i => L + (W - L - R) * (n > 1 ? i / (n - 1) : .5), Y = v => T + (H - T - B) * (1 - v / max);
  const step = Math.ceil(n / (small() ? 4 : 12));
  let g = frame(W, H, L, R, T, B, max, fs);
  labels.forEach((l, i) => { if (i % step === 0) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`; });
  g += '</g>';
  series.forEach(s => {
    g += `<path d="${s.values.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' ')}" fill="none" stroke="${s.color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
    s.values.forEach((v, i) => { g += `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${i === n - 1 ? 3.5 : 9}" fill="${i === n - 1 ? s.color : 'transparent'}"><title>${esc(s.name)} · ${esc(labels[i])} · ${fmt(v)}</title></circle>`; });
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg>` + legend(series);
}

export function bars({ labels, series, fmt }) {
  const W = 720, H = small() ? 280 : 220, L = small() ? 64 : 38, R = 6, T = 10, B = small() ? 36 : 26, n = labels.length, k = series.length, fs = small() ? 25 : 11;
  const max = nice(Math.max(1, ...series.flatMap(s => s.values))), slot = (W - L - R) / n, bw = slot * .78 / k;
  let g = frame(W, H, L, R, T, B, max, fs);
  labels.forEach((l, i) => { g += `<text x="${L + slot * (i + .5)}" y="${H - 6}" text-anchor="middle">${esc(small() ? l[0] : l)}</text>`; });
  g += '</g>';
  series.forEach((s, j) => s.values.forEach((v, i) => {
    const h = v / max * (H - T - B);
    if (h > 0) g += `<rect x="${(L + i * slot + slot * .11 + j * bw).toFixed(1)}" y="${(H - B - h).toFixed(1)}" width="${(bw * .9).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${s.color}"><title>${esc(s.name)} · ${esc(labels[i])} · ${fmt(v)}</title></rect>`;
  }));
  return `<svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg>` + legend(series);
}

export function donut(items, total, fmt, label) {
  const r = 70, c = 2 * Math.PI * r; let off = 0, g = '';
  items.forEach(it => {
    const len = total > 0 ? Math.max(0, it.v) / total * c : 0;
    g += `<circle data-k="${esc(it.k)}" cx="100" cy="100" r="${r}" fill="none" stroke="${it.color}" stroke-width="18" stroke-dasharray="${Math.max(0, len - 1.5).toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 100 100)"><title>${esc(it.k)} · ${fmt(it.v)}</title></circle>`;
    off += len;
  });
  return `<svg class="donut" viewBox="0 0 200 200" role="img"><circle cx="100" cy="100" r="${r}" fill="none" stroke="#eceff3" stroke-width="18"/>${g}<text x="100" y="102" text-anchor="middle" font-size="22" font-weight="200" fill="#1f2937">${fmt(total)}</text><text x="100" y="122" text-anchor="middle" font-size="10" fill="#8a94a6">${esc(label)}</text></svg>`;
}
