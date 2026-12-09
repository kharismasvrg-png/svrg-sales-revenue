/* SVRG Sales Revenue dashboard. Semua angka dibaca dari folder data/. */
(function () {
  const MN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const MS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const COLORS = {Digital: '#2563eb', Offline: '#ea580c', Total: '#0d9488', muted: '#c3c8d0'};
  const MONTH_COLORS = ['#cbd5e1', '#94a3b8', '#7c3aed', '#2563eb'];
  const L = d3.formatLocale({decimal: ',', thousands: '.', grouping: [3], currency: ['Rp ', '']});
  const f0 = L.format(',.0f'), f1 = L.format(',.1f'), f2 = L.format(',.2f'), fp = L.format('.1%');
  const ok = (v) => v != null && v !== '' && isFinite(+v);
  const F = {
    rp: (v) => ok(v) ? 'Rp ' + f0(+v) : '—',
    short: (v) => {
      if (!ok(v)) return '—';
      v = +v; const a = Math.abs(v);
      if (a >= 1e9) return 'Rp ' + f2(v / 1e9) + ' M';
      if (a >= 1e6) return 'Rp ' + f1(v / 1e6) + ' jt';
      if (a >= 1e3) return 'Rp ' + f0(v / 1e3) + ' rb';
      return 'Rp ' + f0(v);
    },
    pct: (v) => ok(v) ? fp(+v) : '—',
    spct: (v) => ok(v) ? (+v > 0 ? '+' : '') + fp(+v) : '—',
    num: (v) => ok(v) ? f0(+v) : '—',
    mult: (v) => ok(v) ? f1(+v) + '×' : '—'
  };
  const noRp = (v) => F.short(v).replace('Rp ', '');
  const unitName = (u) => u === 'Digital' ? 'Online (Digital)' : u;
  const utc = (s) => new Date(s + 'T00:00:00Z');
  const dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const fmtDate = (d) => d.getUTCDate() + ' ' + MS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();

  // ---------- model ----------
  function model(raw) {
    const {daily, channels, targets, marketing, meta} = raw;
    const asOf = utc(meta.as_of);
    const keys = [...new Set(channels.map((r) => r.month))].sort();
    const months = keys.map((k) => {
      const [y, m] = k.split('-').map(Number);
      const full = dim(y, m - 1);
      const sameMonth = asOf.getUTCFullYear() === y && asOf.getUTCMonth() === m - 1;
      const days = sameMonth ? asOf.getUTCDate() : full;
      const partial = days < full;
      return {key: k, y, m, full, days, partial, name: MN[m - 1], short: MS[m - 1],
        label: MN[m - 1] + (partial ? ` (1–${days})` : ''), shortLabel: MS[m - 1] + (partial ? ` (1–${days})` : '')};
    });
    const last = months[months.length - 1], prev = months[months.length - 2];
    const units = ['Total', 'Digital', 'Offline'];
    const um = {};
    for (const u of units) {
      um[u] = months.map((mo) => {
        const gmv = d3.sum(channels.filter((r) => r.month === mo.key && (u === 'Total' || r.unit === u)), (r) => +r.gmv || 0);
        const avg = gmv / mo.days;
        return {month: mo, gmv, avg, proj: avg * mo.full};
      });
      um[u].forEach((r, i) => { r.growth = i ? r.avg / um[u][i - 1].avg - 1 : null; });
    }
    const totLast = um.Total[um.Total.length - 1].gmv;
    const unitShare = {};
    for (const u of ['Digital', 'Offline']) unitShare[u] = um[u][um[u].length - 1].gmv / totLast;

    const chNames = [];
    for (const r of channels) if (!chNames.find((c) => c.channel === r.channel)) chNames.push({channel: r.channel, unit: r.unit});
    const chan = chNames.map(({channel, unit}) => {
      const per = months.map((mo) => {
        const r = channels.find((x) => x.month === mo.key && x.channel === channel);
        const gmv = r ? +r.gmv || 0 : 0;
        return {month: mo, gmv, avg: gmv / mo.days};
      });
      per.forEach((p, i) => { p.growth = i && per[i - 1].avg > 0 ? p.avg / per[i - 1].avg - 1 : null; });
      const lp = per[per.length - 1];
      const unitLast = um[unit][um[unit].length - 1].gmv;
      return {channel, unit, per, last: lp, proj: lp.avg * last.full, share: unitLast ? lp.gmv / unitLast : null};
    });

    let quarter = null;
    if (targets.length) {
      const t0 = targets[0];
      const end = utc(t0.end);
      const daysLeft = Math.max(0, Math.round((end - asOf) / 864e5));
      const rows = targets.map((t) => ({unit: t.unit, target: +t.target, realisasi: +t.realisasi}));
      rows.push({unit: 'Total', target: d3.sum(rows, (r) => r.target), realisasi: d3.sum(rows, (r) => r.realisasi)});
      rows.forEach((r) => {
        r.pct = r.realisasi / r.target; r.gap = r.target - r.realisasi;
        r.need = daysLeft ? r.gap / daysLeft : null;
        const run = um[r.unit] ? um[r.unit][um[r.unit].length - 1].avg : null;
        r.run = run; r.mult = r.need != null && run ? r.need / run : null;
      });
      quarter = {name: t0.quarter, start: utc(t0.start), end, daysLeft, rows};
    }

    const dRows = daily.map((r) => ({date: utc(r.date), gmv: +r.gmv, orders: +r.orders, note: r.note || ''}));
    const clean = dRows.filter((r) => !r.note);
    clean.forEach((r, i) => { r.ma7 = i >= 6 ? d3.mean(clean.slice(i - 6, i + 1), (w) => w.gmv) : null; });
    const orders = months.map((mo) => {
      const rs = dRows.filter((r) => r.date.getUTCFullYear() === mo.y && r.date.getUTCMonth() === mo.m - 1);
      const gmv = d3.sum(rs, (r) => r.gmv), n = d3.sum(rs, (r) => r.orders);
      return {month: mo, gmv, orders: n, perDay: n / mo.days, aov: n ? gmv / n : null};
    }).filter((r) => r.orders > 0);

    const mkt = marketing.map((r) => {
      const mo = months.find((m) => m.key === r.month);
      const gmv = mo ? um.Total.find((x) => x.month === mo).gmv : null;
      return {month: mo, label: mo ? mo.label : r.month, budget: +r.budget, realisasi: +r.realisasi, usage: +r.realisasi / +r.budget, gmv, ratio: gmv ? +r.realisasi / gmv : null};
    });

    const first = dRows.length ? dRows[0].date : utc(keys[0] + '-01');
    return {meta, asOf, months, last, prev, um, unitShare, chan, quarter, daily: dRows, orders, mkt, first};
  }

  // ---------- DOM helpers ----------
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
    return e;
  };
  const tone = (v) => ok(v) ? (+v > 0 ? 'up' : +v < 0 ? 'down' : '') : '';
  const delta = (v) => h('span', {class: tone(v)}, F.spct(v));
  const card = (...kids) => h('div', {class: 'card'}, ...kids);
  const kpi = (label, value, sub) => h('div', {class: 'card kpi'}, h('div', {class: 'kl'}, label), h('div', {class: 'kv'}, value), sub ? h('div', {class: 'kd'}, sub) : null);
  const legend = (items) => h('div', {class: 'legend'}, items.map(([c, t, ghost]) => h('span', null, h('i', {class: 'sw' + (ghost ? ' ghost' : ''), style: ghost ? '' : 'background:' + c}), t)));

  function tip(box) {
    const t = h('div', {class: 'tip', hidden: true}); box.append(t);
    return {
      show(ev, lines) {
        t.replaceChildren(...lines.map((l, i) => h('div', null, i ? l : h('b', null, l))));
        t.hidden = false;
        const r = box.getBoundingClientRect();
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        t.style.left = Math.max(0, Math.min(box.clientWidth - t.offsetWidth, x + 12)) + 'px';
        t.style.top = Math.max(0, y - t.offsetHeight - 10) + 'px';
      },
      hide() { t.hidden = true; }
    };
  }

  function columns(groups, labelFn) {
    const box = h('div', {class: 'chart'});
    const tp = tip(box);
    const max = d3.max(groups.flatMap((g) => g.bars.map((b) => Math.max(b.v || 0, b.ghost || 0)))) || 1;
    const cols = h('div', {class: 'cols'});
    for (const g of groups) {
      const gd = h('div', {class: 'colg'});
      for (const b of g.bars) {
        const top = Math.max(b.v || 0, b.ghost || 0);
        const col = h('div', {class: 'col', style: `height:${top / max * 100}%`});
        if (b.ghost && b.ghost > b.v) {
          col.append(h('div', {class: 'ghostpart', style: `flex:${b.ghost - b.v}`}), h('div', {style: `flex:${b.v};background:${b.color}`}));
        } else col.style.background = b.color;
        col.append(h('span', {class: 'cv'}, labelFn(b)));
        col.addEventListener('pointermove', (ev) => tp.show(ev, b.tip));
        col.addEventListener('pointerleave', () => tp.hide());
        gd.append(col);
      }
      cols.append(gd);
    }
    box.prepend(cols, h('div', {class: 'xl'}, groups.map((g) => h('span', null, g.label))));
    return box;
  }

  function table(head, rows, opts) {
    opts = opts || {};
    return h('div', {class: 'tw'}, h('table', {class: 'tbl'},
      h('thead', null, h('tr', null, head.map((c) => h('th', null, c)))),
      h('tbody', null, rows.map((r) => h('tr', {class: r.cls || ''}, r.cells.map((c) => h('td', null, c)))))));
  }

  // ---------- views ----------
  let M, view = 'ringkasan', selCh = null;
  const main = () => document.getElementById('view');

  function viewRingkasan() {
    const {last, prev, um, quarter, unitShare} = M;
    const T = um.Total, D = um.Digital, O = um.Offline, n = T.length;
    const out = [h('h2', {class: 'h2'}, 'Ringkasan')];
    const k = h('div', {class: 'kpis'});
    k.append(kpi('GMV ' + last.label, F.short(T[n - 1].gmv), last.partial ? ['Proyeksi akhir bulan ', h('b', null, F.short(T[n - 1].proj))] : null));
    k.append(kpi('Online ' + last.label, F.short(D[n - 1].gmv), prev ? ['Rata-rata/hari vs ' + prev.short + ' ', delta(D[n - 1].growth)] : null));
    k.append(kpi('Offline ' + last.label, F.short(O[n - 1].gmv), prev ? ['Rata-rata/hari vs ' + prev.short + ' ', delta(O[n - 1].growth)] : null));
    if (prev) k.append(kpi('GMV ' + prev.label, F.short(T[n - 2].gmv), n > 2 ? ['vs ' + M.months[n - 3].short + ' ', delta(T[n - 2].growth), ' (rata-rata/hari)'] : null));
    if (quarter) { const q = quarter.rows.find((r) => r.unit === 'Total'); k.append(kpi('Pencapaian target ' + quarter.name, F.pct(q.pct), 'Sisa ' + F.short(q.gap))); }
    out.push(k);

    const avgChart = columns(M.months.map((mo, i) => ({label: mo.label, bars: ['Digital', 'Offline'].map((u) => {
      const r = um[u][i];
      return {v: r.avg, color: COLORS[u], tip: [mo.label + ' · ' + unitName(u), 'Rata-rata/hari ' + F.rp(r.avg), 'Total ' + F.short(r.gmv) + ' (' + mo.days + ' hari)']};
    })})), (b) => noRp(b.v));
    const totChart = columns(M.months.map((mo, i) => {
      const r = T[i];
      return {label: mo.name, bars: [{v: r.gmv, ghost: mo.partial ? r.proj : null, color: COLORS.Total,
        tip: mo.partial ? [mo.name, 'Realisasi 1–' + mo.days + ' ' + F.rp(r.gmv), 'Proyeksi ' + mo.full + ' hari ' + F.rp(r.proj)] : [mo.name, 'Total ' + F.rp(r.gmv)]}]};
    }), (b) => b.ghost ? noRp(b.v) + ' → ' + noRp(b.ghost) : noRp(b.v));
    out.push(h('div', {class: 'grid2'},
      card(h('h3', {class: 'h3'}, 'Rata-rata GMV per hari, per bulan'),
        h('p', {class: 'note'}, 'GMV dibagi jumlah hari tercatat (' + M.months.map((m) => m.short + ' ' + m.days).join(', ') + '), supaya bulan berjalan bisa dibandingkan adil.'),
        legend([[COLORS.Digital, 'Online (Digital)'], [COLORS.Offline, 'Offline']]), avgChart),
      card(h('h3', {class: 'h3'}, 'Total GMV per bulan'),
        h('p', {class: 'note'}, last.partial ? last.name + ': realisasi 1–' + last.days + ', kotak putus-putus = proyeksi ' + last.full + ' hari dengan rata-rata harian saat ini.' : 'Total GMV per bulan.'),
        legend([[COLORS.Total, 'Realisasi'], [null, 'Proyeksi bulan berjalan', true]]), totChart)));

    const head = ['Unit', ...M.months.map((m) => m.label), 'Proyeksi ' + last.short, ...M.months.slice(1).map((m, i) => m.short + ' vs ' + M.months[i].short), 'Porsi ' + last.short];
    const rows = ['Total', 'Digital', 'Offline'].map((u) => ({cls: u === 'Total' ? 'tot' : '', cells: [
      unitName(u), ...um[u].map((r) => F.rp(r.gmv)), F.rp(um[u][n - 1].proj), ...um[u].slice(1).map((r) => delta(r.growth)),
      u === 'Total' ? F.pct(1) : F.pct(unitShare[u])]}));
    out.push(card(h('h3', {class: 'h3'}, 'Online vs Offline per bulan'), table(head, rows), h('p', {class: 'note'}, 'Pertumbuhan dihitung dari rata-rata GMV per hari, bukan total bulan.')));
    return out;
  }

  function dailyChart() {
    const box = h('div', {class: 'chart', style: 'min-height:300px'});
    requestAnimationFrame(() => {
      const rows = M.daily, W = Math.max(280, box.clientWidth), H = 300, m = {t: 12, r: 12, b: 26, l: 62};
      const x = d3.scaleUtc().domain(d3.extent(rows, (r) => r.date)).range([m.l, W - m.r]);
      const y = d3.scaleLinear().domain([0, d3.max(rows.filter((r) => !r.note), (r) => r.gmv) * 1.08]).nice().range([H - m.b, m.t]);
      const svg = d3.select(box).append('svg').attr('class', 'svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Grafik GMV harian dan rata-rata 7 hari');
      svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(W < 500 ? 4 : 8).tickFormat((d) => d.getUTCDate() + ' ' + MS[d.getUTCMonth()]).tickSizeOuter(0));
      svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(noRp)).call((g) => g.select('.domain').remove());
      for (const mo of M.months.slice(1)) {
        const bx = x(utc(mo.key + '-01'));
        svg.append('line').attr('x1', bx).attr('x2', bx).attr('y1', m.t).attr('y2', H - m.b).attr('stroke', '#9aa1ac').attr('stroke-dasharray', '3,3');
      }
      const clean = rows.filter((r) => !r.note);
      svg.append('path').datum(clean).attr('fill', 'none').attr('stroke', COLORS.Digital).attr('stroke-width', 1.4).attr('opacity', .8)
        .attr('d', d3.line().defined((r, i, a) => i === 0 || (r.date - a[i - 1].date) <= 864e5).x((r) => x(r.date)).y((r) => y(r.gmv)));
      svg.append('path').datum(clean).attr('fill', 'none').attr('stroke', COLORS.Offline).attr('stroke-width', 2.4)
        .attr('d', d3.line().defined((r) => r.ma7 != null).x((r) => x(r.date)).y((r) => y(r.ma7)));
      svg.selectAll('circle.cb').data(rows.filter((r) => r.note)).join('circle').attr('r', 4).attr('cx', (r) => x(r.date)).attr('cy', (r) => y(Math.min(r.gmv, y.domain()[1]))).attr('fill', '#fff').attr('stroke', COLORS.Digital).attr('stroke-width', 1.5);
      const hl = svg.append('circle').attr('r', 4).attr('fill', COLORS.Digital).attr('opacity', 0);
      const tp = tip(box);
      svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
        .on('pointermove', (ev) => {
          const t = x.invert(d3.pointer(ev)[0]);
          const r = rows.reduce((a, b) => Math.abs(b.date - t) < Math.abs(a.date - t) ? b : a);
          hl.attr('cx', x(r.date)).attr('cy', y(Math.min(r.gmv, y.domain()[1]))).attr('opacity', 1);
          tp.show(ev, [r.note ? r.note : fmtDate(r.date), 'GMV ' + F.rp(r.gmv), 'Order ' + F.num(r.orders)].concat(r.ma7 != null ? ['Rata-rata 7 hari ' + F.rp(r.ma7)] : []));
        })
        .on('pointerleave', () => { hl.attr('opacity', 0); tp.hide(); });
    });
    return box;
  }

  function viewHarian() {
    const out = [h('h2', {class: 'h2'}, 'Tren Harian')];
    const combined = M.daily.filter((r) => r.note);
    out.push(card(h('h3', {class: 'h3'}, 'GMV harian, ' + fmtDate(M.daily[0].date) + ' – ' + fmtDate(M.daily[M.daily.length - 1].date)),
      legend([[COLORS.Digital, 'GMV harian'], [COLORS.Offline, 'Rata-rata 7 hari']]), dailyChart(),
      combined.length ? h('p', {class: 'note'}, 'Titik kosong = baris gabungan (' + combined.map((r) => r.note).join('; ') + '), tidak masuk rata-rata 7 hari.') : null));
    out.push(card(h('h3', {class: 'h3'}, 'Order dan nilai per order'),
      table(['Bulan', 'GMV', 'Total order', 'Order/hari', 'Nilai per order'], M.orders.map((r) => ({cells: [r.month.label, F.rp(r.gmv), F.num(r.orders), F.num(r.perDay), F.rp(r.aov)]})))));
    return out;
  }

  function viewTarget() {
    const q = M.quarter;
    if (!q) return [h('h2', {class: 'h2'}, 'Target'), card(h('p', {class: 'note'}, 'Belum ada data target.'))];
    const bars = h('div', {class: 'hbars'});
    const tp = tip(bars); bars.style.position = 'relative';
    for (const r of q.rows) {
      const bar = h('div', {class: 'prog'}, h('i', {style: `width:${Math.min(100, r.pct * 100)}%;background:${COLORS[r.unit]}`}));
      bar.addEventListener('pointermove', (ev) => tp.show(ev, [unitName(r.unit), 'Realisasi ' + F.rp(r.realisasi), 'Target ' + F.rp(r.target), 'Sisa ' + F.rp(r.gap)]));
      bar.addEventListener('pointerleave', () => tp.hide());
      bars.append(h('div', null, h('div', {class: 'progh'}, h('span', null, unitName(r.unit)), h('span', {class: 'hval'}, F.short(r.realisasi) + ' dari ' + F.short(r.target) + ' · ' + F.pct(r.pct))), bar));
    }
    return [h('h2', {class: 'h2'}, 'Target ' + q.name),
      card(h('h3', {class: 'h3'}, 'Realisasi vs target'), bars),
      card(h('h3', {class: 'h3'}, 'Kebutuhan per hari untuk kejar target'),
        table(['Unit', 'Target', 'Realisasi', 'Capaian', 'Sisa', 'Butuh/hari', 'Laju ' + M.last.short + '/hari', 'Kelipatan'],
          q.rows.map((r) => ({cls: r.unit === 'Total' ? 'tot' : '', cells: [unitName(r.unit), F.rp(r.target), F.rp(r.realisasi), F.pct(r.pct), F.rp(r.gap), F.rp(r.need), F.rp(r.run), h('span', {class: r.mult > 1 ? 'down' : 'up'}, F.mult(r.mult))]}))),
        h('p', {class: 'note'}, 'Sisa ' + q.daysLeft + ' hari sampai ' + fmtDate(q.end) + '. Kelipatan = butuh per hari ÷ rata-rata harian ' + M.last.label + '. Realisasi diambil dari tabel kuartal laporan Finance.'))];
  }

  function viewUnit(unit) {
    const n = M.months.length, u = M.um[unit];
    const out = [h('h2', {class: 'h2'}, unitName(unit) + ' — per channel')];
    out.push(h('div', {class: 'kpis'}, M.months.map((mo, i) => kpi(unitName(unit).split(' ')[0] + ' ' + mo.label, F.short(u[i].gmv), i ? ['vs ' + M.months[i - 1].short + ' ', delta(u[i].growth)] : null))));
    const rows = M.chan.filter((c) => c.unit === unit).sort((a, b) => d3.sum(b.per.slice(-2), (p) => p.avg) - d3.sum(a.per.slice(-2), (p) => p.avg));
    const max = d3.max(rows, (r) => d3.max(r.per, (p) => p.avg)) || 1;
    const mc = M.months.map((_, i) => MONTH_COLORS[MONTH_COLORS.length - n + i] || MONTH_COLORS[0]);
    mc[n - 1] = COLORS[unit];
    const bars = h('div', {class: 'hbars'}); bars.style.position = 'relative';
    const tp = tip(bars);
    for (const r of rows) {
      const row = h('div', {class: 'hrow', onclick: () => go('channel', r.channel)},
        h('div', {class: 'hname'}, r.channel),
        h('div', {class: 'hstack'}, r.per.map((p, i) => h('div', {class: 'hline'},
          h('div', {class: 'hbar', style: `width:calc(${p.avg / max * 100}% - ${p.avg / max * 70}px);background:${mc[i]}`}), h('span', {class: 'hval'}, noRp(p.avg))))));
      row.addEventListener('pointermove', (ev) => tp.show(ev, [r.channel, ...r.per.map((p) => p.month.label + ': ' + F.rp(p.avg) + '/hari')]));
      row.addEventListener('pointerleave', () => tp.hide());
      bars.append(row);
    }
    out.push(card(h('h3', {class: 'h3'}, 'Rata-rata GMV per hari per channel'), h('p', {class: 'note'}, 'Klik nama channel untuk detail.'),
      legend(M.months.map((mo, i) => [mc[i], mo.label])), bars));
    const head = ['Channel', ...M.months.map((m) => m.label), 'Proyeksi ' + M.last.short, ...M.months.slice(1).map((m, i) => m.short + ' vs ' + M.months[i].short), 'Porsi ' + M.last.short];
    out.push(card(h('h3', {class: 'h3'}, 'Breakdown pencapaian ' + unitName(unit)),
      table(head, M.chan.filter((c) => c.unit === unit).map((c) => ({cells: [c.channel, ...c.per.map((p) => F.rp(p.gmv)), F.rp(c.proj), ...c.per.slice(1).map((p) => delta(p.growth)), F.pct(c.share)]}))),
      h('p', {class: 'note'}, 'Pertumbuhan dari rata-rata per hari. Porsi = bagian dari GMV ' + unitName(unit) + ' ' + M.last.label + '.')));
    return out;
  }

  function viewChannel(name) {
    const c = M.chan.find((x) => x.channel === name) || M.chan[0];
    const n = c.per.length;
    const out = [h('h2', {class: 'h2'}, c.channel), h('p', {class: 'note'}, unitName(c.unit) + ' · GMV dan rata-rata per hari')];
    const k = h('div', {class: 'kpis'});
    c.per.forEach((p, i) => k.append(kpi(p.month.label, F.short(p.gmv), i ? ['vs ' + c.per[i - 1].month.short + ' (per hari) ', delta(p.growth)] : null)));
    k.append(kpi('Proyeksi ' + M.last.name, F.short(c.proj)));
    k.append(kpi('Porsi GMV unit (' + M.last.short + ')', F.pct(c.share)));
    out.push(k);
    out.push(card(h('h3', {class: 'h3'}, 'Rata-rata GMV per hari'),
      columns(c.per.map((p, i) => ({label: p.month.label, bars: [{v: p.avg, color: i === n - 1 ? COLORS[c.unit] : COLORS.muted, tip: [p.month.label, F.rp(p.avg) + ' per hari', 'Total ' + F.rp(p.gmv)]}]})), (b) => noRp(b.v))));
    return out;
  }

  function viewMarketing() {
    return [h('h2', {class: 'h2'}, 'Marketing Expense'),
      card(table(['Bulan', 'Budget', 'Realisasi', 'Serapan budget', 'GMV periode', 'Biaya / GMV'],
        M.mkt.map((r) => ({cells: [r.label, F.rp(r.budget), F.rp(r.realisasi), F.pct(r.usage), F.rp(r.gmv), F.pct(r.ratio)]}))),
        h('p', {class: 'note'}, 'Bulan yang tidak muncul belum ada angkanya di laporan Finance.'))];
  }

  // ---------- shell ----------
  function sidebar() {
    const nav = document.getElementById('side');
    const btn = (target, label, ch, sub) => h('button', {class: 'nav' + (sub ? ' sub' : ''), 'data-target': target, 'data-ch': ch || null, onclick: () => go(target, ch)}, label);
    const short = (s) => s.replace(/\s*\((svarga\w*|Dashboard TikTok)\)/i, '').replace(/\s+\+\s*Others$/, '').trim();
    nav.replaceChildren(...[h('div', {class: 'brand'}, 'SVRG'),
      btn('ringkasan', 'Ringkasan'), btn('harian', 'Tren Harian'), btn('target', 'Target ' + (M.quarter ? M.quarter.name.split(' ')[0] : '')),
      h('div', {class: 'grp'}, 'Online (Digital)'), btn('Digital', 'Semua Online'),
      M.chan.filter((c) => c.unit === 'Digital').map((c) => btn('channel', short(c.channel), c.channel, true)),
      h('div', {class: 'grp'}, 'Offline'), btn('Offline', 'Semua Offline'),
      M.chan.filter((c) => c.unit === 'Offline').map((c) => btn('channel', short(c.channel), c.channel, true)),
      h('div', {class: 'grp'}, 'Biaya'), btn('marketing', 'Marketing Expense')].flat(Infinity));
  }

  function header() {
    const {um, last, prev, unitShare, quarter, meta} = M;
    const T = um.Total, n = T.length;
    document.getElementById('title').textContent = 'SVRG Sales Revenue' + (quarter ? ' — ' + quarter.name : '');
    document.getElementById('sub').textContent = 'GMV ' + fmtDate(M.first) + ' – ' + fmtDate(M.asOf) + ' · laporan Finance ' + fmtDate(utc(meta.report_date));
    const lede = document.getElementById('lede');
    lede.replaceChildren(...['Rata-rata GMV per hari di ', last.label, ' ', h('b', null, F.short(T[n - 1].avg)),
      prev ? [', ', h('b', {class: tone(T[n - 1].growth)}, F.spct(T[n - 1].growth)), ' dibanding rata-rata harian ', prev.name, ' (', h('b', null, F.short(T[n - 2].avg)), ')'] : null,
      '. Online menyumbang ', h('b', null, F.pct(unitShare.Digital)), ' GMV ', last.name,
      quarter ? [', dan pencapaian target ', quarter.name, ' ', h('b', null, F.pct(quarter.rows.find((r) => r.unit === 'Total').pct)), '.'] : '.'].flat(Infinity).filter((x) => x != null));
    const foot = document.getElementById('foot');
    foot.replaceChildren(h('div', null, 'Sumber: ' + meta.source + '.'), ...(meta.notes || []).map((t) => h('div', null, '• ' + t)));
  }

  function render() {
    const v = view;
    const parts = v === 'ringkasan' ? viewRingkasan() : v === 'harian' ? viewHarian() : v === 'target' ? viewTarget()
      : v === 'Digital' || v === 'Offline' ? viewUnit(v) : v === 'channel' ? viewChannel(selCh) : viewMarketing();
    main().replaceChildren(...parts);
    document.querySelectorAll('#side .nav').forEach((b) => {
      const on = b.dataset.target === v && (v !== 'channel' || b.dataset.ch === selCh);
      b.classList.toggle('on', on);
    });
  }

  function go(target, ch) {
    view = target; if (ch) selCh = ch;
    try { history.replaceState(null, '', '#' + (target === 'channel' ? 'ch=' + encodeURIComponent(selCh) : target)); } catch (e) {}
    render();
    window.scrollTo({top: 0});
  }

  async function start() {
    const bust = '?v=' + Date.now();
    try {
      const [daily, channels, targets, marketing, meta] = await Promise.all([
        d3.csv('data/daily.csv' + bust), d3.csv('data/channels.csv' + bust), d3.csv('data/targets.csv' + bust),
        d3.csv('data/marketing.csv' + bust), d3.json('data/meta.json' + bust)]);
      M = model({daily, channels, targets, marketing, meta});
    } catch (e) {
      main().replaceChildren(h('p', {class: 'err'}, 'Data gagal dimuat: ' + e.message));
      return;
    }
    sidebar(); header();
    const hs = decodeURIComponent((location.hash || '').slice(1));
    if (hs.startsWith('ch=')) { view = 'channel'; selCh = hs.slice(3); }
    else if (['ringkasan', 'harian', 'target', 'Digital', 'Offline', 'marketing'].includes(hs)) view = hs;
    render();
    let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(render, 150); });
  }
  start();
})();
