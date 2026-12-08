/* =========================================================================
 * Aplikasi Navigasi Multi Lokasi
 * -------------------------------------------------------------------------
 * Bagian:
 *   1. Setup peta (Leaflet + OpenStreetMap)
 *   2. State aplikasi (titik jemput & titik antar)
 *   3. Menambah / menghapus titik
 *   4. Jarak: matriks jarak (OSRM atau Haversine)
 *   5. Algoritma: Sesuai Urutan & Greedy (Nearest Neighbor)
 *   6. Bentuk garis rute di peta
 *   7. Menggambar rute + animasi kurir
 *   8. Menampilkan hasil di panel
 *   9. Tombol-tombol
 * ========================================================================= */

// ===== 1. SETUP PETA =====================================================
const map = L.map('map').setView([-7.2800, 112.7930], 14); // area Surabaya
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);

const OSRM = 'https://router.project-osrm.org'; // server routing gratis (demo)
const MAX_STOPS = 8;

const MODES = {
  seq:    { name: 'Sesuai Urutan',      color: '#2563eb' },
  greedy: { name: 'Otomatis (Greedy)',  color: '#e4572e' },
};

// ===== 2. STATE ==========================================================
// points[0] = titik jemput (S), points[1..n] = titik antar sesuai urutan klik.
// Setiap titik: { lat, lng, marker }
const points = [];
const routeLayer = L.layerGroup().addTo(map); // semua garis rute & label
let animId = null;      // id requestAnimationFrame untuk animasi kurir
let busy = false;       // true saat sedang menghitung (tombol dikunci)
let matrixCache = null; // { key, matrix, source } agar tidak hitung ulang

const el = (id) => document.getElementById(id);
const label = (i) => (i === 0 ? 'S' : String(i));
const km = (x) => x.toFixed(2) + ' km';

// ===== 3. MENAMBAH / MENGHAPUS TITIK =====================================
function makeIcon(text, cls) {
  return L.divIcon({
    className: '',
    html: `<div class="pin ${cls}">${text}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

function addPoint(lat, lng) {
  const isStart = points.length === 0;
  if (!isStart && points.length - 1 >= MAX_STOPS) {
    setStatus(`Maksimal ${MAX_STOPS} titik antar.`);
    return;
  }
  const i = points.length;
  const marker = L.marker([lat, lng], {
    icon: makeIcon(label(i), isStart ? 'pin-start' : 'pin-stop'),
  }).addTo(map);
  points.push({ lat, lng, marker });
  onPointsChanged();
}

function removeLastPoint() {
  const p = points.pop();
  if (p) map.removeLayer(p.marker);
  onPointsChanged();
}

function resetAll() {
  while (points.length) map.removeLayer(points.pop().marker);
  onPointsChanged();
}

function onPointsChanged() {
  matrixCache = null; // titik berubah -> matriks lama tidak berlaku
  clearRoute();
  el('result').innerHTML = '';
  updateUI();
}

map.on('click', (e) => {
  if (!busy) addPoint(e.latlng.lat, e.latlng.lng);
});

// ===== 4. JARAK ==========================================================
// Jarak garis lurus di permukaan bumi (rumus Haversine), hasil dalam km.
function haversine(a, b) {
  const R = 6371; // jari-jari bumi (km)
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 +
            Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const coordString = (pts) => pts.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
const useRoads = () => el('useRoads').checked;

// Matriks jarak: matrix[i][j] = jarak dari titik i ke titik j (km).
// Ini adalah GRAPH LENGKAP berbobot: setiap titik terhubung ke semua titik lain.
// Mode jalan: OSRM /table (jarak lewat jalan sungguhan, bisa tidak simetris
// karena jalan satu arah). Jika gagal/offline: Haversine.
async function getMatrix() {
  const key = coordString(points) + '|' + useRoads();
  if (matrixCache && matrixCache.key === key) return matrixCache;

  let result = null;
  if (useRoads()) {
    try {
      const res = await fetch(`${OSRM}/table/v1/driving/${coordString(points)}?annotations=distance`);
      const data = await res.json();
      const ok = data.code === 'Ok' && data.distances.every((row) => row.every((v) => v !== null));
      if (ok) {
        result = { matrix: data.distances.map((row) => row.map((m) => m / 1000)), source: 'jalan raya (OSRM)' };
      }
    } catch (err) {
      console.warn('OSRM table gagal, pakai Haversine:', err);
    }
  }
  if (!result) {
    result = {
      matrix: points.map((a) => points.map((b) => haversine(a, b))),
      source: 'garis lurus (Haversine)',
    };
  }
  matrixCache = { key, ...result };
  return matrixCache;
}

// ===== 5. ALGORITMA ======================================================
// 5a. Sesuai Urutan: kunjungi 1, 2, 3, ... persis seperti urutan klik.
function sequentialOrder(n) {
  return Array.from({ length: n }, (_, i) => i + 1);
}

// 5b. Greedy (Nearest Neighbor):
//     mulai dari S; selama masih ada titik yang belum dikunjungi,
//     pilih titik TERDEKAT dari posisi sekarang, pindah ke sana, ulangi.
//     Kompleksitas O(n^2). Cepat, tapi TIDAK selalu menghasilkan rute terpendek.
function greedyOrder(matrix, n) {
  const unvisited = new Set(sequentialOrder(n));
  const order = [];
  const log = []; // catatan tiap langkah, untuk ditampilkan
  let current = 0; // mulai dari titik jemput

  while (unvisited.size > 0) {
    let best = null;
    for (const j of unvisited) {
      if (best === null || matrix[current][j] < matrix[current][best]) best = j;
    }
    log.push({
      from: current,
      options: [...unvisited].map((j) => ({ to: j, dist: matrix[current][j] })),
      chosen: best,
    });
    order.push(best);
    unvisited.delete(best);
    current = best;
  }
  return { order, log };
}

// Ubah urutan kunjungan menjadi daftar ruas (leg) beserta jaraknya.
function buildPlan(order, matrix) {
  const path = [0, ...order]; // S, lalu titik-titik antar
  const legs = [];
  for (let k = 0; k < path.length - 1; k++) {
    const from = path[k], to = path[k + 1];
    legs.push({ from, to, dist: matrix[from][to] });
  }
  const total = legs.reduce((sum, leg) => sum + leg.dist, 0);
  return { path, legs, total };
}

// ===== 6. BENTUK GARIS RUTE ==============================================
// Satu permintaan OSRM /route untuk seluruh perjalanan; geometri tiap ruas
// diambil dari langkah-langkah (steps) di ruas tersebut.
// Jika gagal: garis lurus antar titik.
async function getLegShapes(path) {
  const pts = path.map((i) => points[i]);
  if (useRoads()) {
    try {
      const url = `${OSRM}/route/v1/driving/${coordString(pts)}?overview=false&steps=true&geometries=geojson`;
      const data = await (await fetch(url)).json();
      if (data.code === 'Ok') {
        return data.routes[0].legs.map((leg) =>
          leg.steps.flatMap((s) => s.geometry.coordinates.map(([lng, lat]) => [lat, lng])));
      }
    } catch (err) {
      console.warn('OSRM route gagal, pakai garis lurus:', err);
    }
  }
  return path.slice(1).map((to, k) => {
    const a = pts[k], b = points[to];
    return [[a.lat, a.lng], [b.lat, b.lng]];
  });
}

// ===== 7. MENGGAMBAR RUTE + ANIMASI ======================================
function clearRoute() {
  if (animId) cancelAnimationFrame(animId);
  animId = null;
  routeLayer.clearLayers();
}

function drawRoute(plan, shapes, color, { dashed = false, labels = true } = {}) {
  shapes.forEach((line, k) => {
    L.polyline(line, { color, weight: 5, opacity: 0.85, dashArray: dashed ? '8 8' : null }).addTo(routeLayer);
    if (labels) {
      // Label jarak di tengah ruas
      const mid = line[Math.floor(line.length / 2)];
      const midLatLng = line.length === 2
        ? [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2]
        : mid;
      L.tooltip({ permanent: true, direction: 'center', className: 'leg-label' })
        .setLatLng(midLatLng)
        .setContent(km(plan.legs[k].dist))
        .addTo(routeLayer);
    }
  });

  if (labels) {
    // Label "ke-1", "ke-2", ... di atas titik sesuai urutan kunjungan
    plan.path.slice(1).forEach((i, k) => {
      L.tooltip({ permanent: true, direction: 'top', offset: [0, -16], className: 'order-label' })
        .setLatLng([points[i].lat, points[i].lng])
        .setContent(`ke-${k + 1}`)
        .addTo(routeLayer);
    });
  }
}

// Kurir bergerak sepanjang rute dengan kecepatan konstan.
function animateCourier(line) {
  if (line.length < 2) return;
  const cum = [0]; // jarak kumulatif di tiap titik garis
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + map.distance(line[i - 1], line[i]));
  const total = cum[cum.length - 1];
  const duration = Math.min(12000, Math.max(5000, total / 2)); // ms

  const courier = L.marker(line[0], { icon: makeIcon('🛵', 'pin-courier'), interactive: false }).addTo(routeLayer);
  const t0 = performance.now();
  let seg = 0;

  function frame(now) {
    const d = Math.min((now - t0) / duration, 1) * total;
    while (seg < cum.length - 2 && cum[seg + 1] < d) seg++;
    const f = (d - cum[seg]) / (cum[seg + 1] - cum[seg] || 1);
    const [a, b] = [line[seg], line[seg + 1]];
    courier.setLatLng([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    animId = d < total ? requestAnimationFrame(frame) : null;
  }
  animId = requestAnimationFrame(frame);
}

// ===== 8. MENAMPILKAN HASIL ==============================================
function orderText(path) {
  return path.map(label).join(' → ');
}

function legTable(plan) {
  const rows = plan.legs.map((leg, k) => `
    <tr><td>${k + 1}</td><td>${label(leg.from)} → ${label(leg.to)}</td><td class="num">${km(leg.dist)}</td></tr>`).join('');
  return `
    <table>
      <thead><tr><th>#</th><th>Ruas</th><th class="num">Jarak</th></tr></thead>
      <tbody>${rows}
        <tr class="total"><td></td><td>Total</td><td class="num">${km(plan.total)}</td></tr>
      </tbody>
    </table>`;
}

function greedyLog(log) {
  const items = log.map((step) => {
    const opts = step.options
      .map((o) => {
        const t = `${label(o.to)} (${o.dist.toFixed(2)})`;
        return o.to === step.chosen ? `<span class="chosen">${t}</span>` : t;
      })
      .join(', ');
    return `<li>Dari <b>${label(step.from)}</b>: ${opts} → pilih <b>${label(step.chosen)}</b></li>`;
  }).join('');
  return `<h3>Langkah greedy</h3><ol class="log">${items}</ol>`;
}

function renderSingle(mode, plan, source, log) {
  el('result').innerHTML = `
    <h2><span class="swatch" style="background:${MODES[mode].color}"></span>${MODES[mode].name}</h2>
    <p class="note">Jarak dihitung lewat ${source}.</p>
    <p>Urutan kunjungan:</p>
    <p class="order">${orderText(plan.path)}</p>
    ${legTable(plan)}
    ${log ? greedyLog(log) : ''}`;
}

function renderCompare(seq, greedy, source) {
  const diff = seq.total - greedy.total;
  let verdict;
  if (Math.abs(diff) < 0.005) verdict = 'Kedua cara menghasilkan jarak yang sama.';
  else if (diff > 0) verdict = `Greedy lebih pendek <b>${km(diff)}</b> (${((diff / seq.total) * 100).toFixed(1)}%).`;
  else verdict = `Urutan Anda lebih pendek <b>${km(-diff)}</b>. Greedy tidak selalu optimal!`;

  el('result').innerHTML = `
    <h2>Perbandingan</h2>
    <p class="note">Jarak dihitung lewat ${source}.</p>
    <table>
      <thead><tr><th>Cara</th><th>Urutan</th><th class="num">Total</th></tr></thead>
      <tbody>
        <tr><td><span class="swatch" style="background:${MODES.seq.color}"></span>Sesuai Urutan</td>
            <td>${orderText(seq.path)}</td><td class="num">${km(seq.total)}</td></tr>
        <tr><td><span class="swatch" style="background:${MODES.greedy.color}"></span>Greedy</td>
            <td>${orderText(greedy.path)}</td><td class="num">${km(greedy.total)}</td></tr>
      </tbody>
    </table>
    <p>${verdict}</p>
    <h3>Rincian Sesuai Urutan</h3>${legTable(seq)}
    <h3>Rincian Greedy</h3>${legTable(greedy)}`;
}

// ===== 9. MENJALANKAN & TOMBOL ===========================================
async function withBusy(message, task) {
  busy = true;
  updateUI();
  setStatus(message);
  clearRoute();
  try {
    await task();
  } catch (err) {
    console.error(err);
    setStatus('Terjadi kesalahan: ' + err.message);
  } finally {
    busy = false;
    updateUI(false);
  }
}

function runMode(mode) {
  return withBusy('Menghitung rute...', async () => {
    const n = points.length - 1;
    const { matrix, source } = await getMatrix();
    let order, log = null;
    if (mode === 'seq') order = sequentialOrder(n);
    else ({ order, log } = greedyOrder(matrix, n));

    const plan = buildPlan(order, matrix);
    const shapes = await getLegShapes(plan.path);
    drawRoute(plan, shapes, MODES[mode].color);
    renderSingle(mode, plan, source, log);
    animateCourier(shapes.flat());
    setStatus(`${MODES[mode].name}: total ${km(plan.total)}.`);
  });
}

function runCompare() {
  return withBusy('Membandingkan dua cara...', async () => {
    const n = points.length - 1;
    const { matrix, source } = await getMatrix();
    const seq = buildPlan(sequentialOrder(n), matrix);
    const greedy = buildPlan(greedyOrder(matrix, n).order, matrix);

    const seqShapes = await getLegShapes(seq.path);
    const greedyShapes = await getLegShapes(greedy.path);
    drawRoute(seq, seqShapes, MODES.seq.color, { dashed: true, labels: false });
    drawRoute(greedy, greedyShapes, MODES.greedy.color, { labels: false });
    renderCompare(seq, greedy, source);
    setStatus('Biru putus-putus = Sesuai Urutan, oranye = Greedy.');
  });
}

// Contoh titik di sekitar Surabaya timur, untuk mencoba dengan cepat.
function loadDemo() {
  resetAll();
  [
    [-7.2797, 112.7973], // S
    [-7.2650, 112.7990],
    [-7.2890, 112.7790],
    [-7.2700, 112.7800],
    [-7.2950, 112.8080],
    [-7.2600, 112.7860],
  ].forEach(([lat, lng]) => addPoint(lat, lng));
  map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])).pad(0.2));
}

function setStatus(text) {
  el('status').textContent = text;
}

function updateUI(refreshStatus = true) {
  const stops = points.length - 1;
  const ready = stops >= 2 && !busy;
  ['btnSeq', 'btnGreedy', 'btnCompare'].forEach((id) => (el(id).disabled = !ready));
  ['btnDemo', 'btnUndo', 'btnReset'].forEach((id) => (el(id).disabled = busy));
  if (!refreshStatus || busy) return;

  if (points.length === 0) setStatus('Klik peta untuk memilih titik jemput (S).');
  else if (stops < 2) setStatus(`Klik peta untuk menambah titik antar (minimal 2, sekarang ${stops}).`);
  else setStatus(`${stops} titik antar dipilih. Pilih cara menjalankan rute.`);
}

el('btnSeq').onclick = () => runMode('seq');
el('btnGreedy').onclick = () => runMode('greedy');
el('btnCompare').onclick = runCompare;
el('btnDemo').onclick = loadDemo;
el('btnUndo').onclick = removeLastPoint;
el('btnReset').onclick = resetAll;
el('useRoads').onchange = () => { matrixCache = null; clearRoute(); el('result').innerHTML = ''; updateUI(); };

updateUI();
