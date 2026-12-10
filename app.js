// =====================================================================
// Aplikasi Navigasi Multi Lokasi
//   1. Peta
//   2. Data titik
//   3. Menambah titik
//   4. Jarak antar titik
//   5. Algoritma: Sesuai Urutan & Greedy
//   6. Menjalankan rute
//   7. Tombol lain
// =====================================================================

// ===== 1. PETA =======================================================
const map = L.map('map').setView([-7.28, 112.793], 14); // Surabaya
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors',
}).addTo(map);

const OSRM = 'https://router.project-osrm.org'; // layanan rute jalan (gratis)
const routeLayer = L.layerGroup().addTo(map);   // tempat garis rute

// ===== 2. DATA TITIK =================================================
// points[0]      = titik jemput (S)
// points[1..n]   = titik antar, sesuai urutan klik
let points = [];
let markers = [];

function label(i) {
  return i === 0 ? 'S' : String(i);
}

function setStatus(text) {
  document.getElementById('status').textContent = text;
}

// ===== 3. MENAMBAH TITIK =============================================
function addPoint(lat, lng) {
  const i = points.length;
  points.push({ lat: lat, lng: lng });

  const icon = L.divIcon({
    className: '',
    html: `<div class="pin ${i === 0 ? 'pin-start' : 'pin-stop'}">${label(i)}</div>`,
    iconSize: [30, 30],
  });
  markers.push(L.marker([lat, lng], { icon: icon }).addTo(map));

  routeLayer.clearLayers();
  setStatus(`${points.length - 1} titik antar dipilih.`);
}

map.on('click', (e) => addPoint(e.latlng.lat, e.latlng.lng));

// ===== 4. JARAK ANTAR TITIK ==========================================
// Hasilnya matriks: dist[i][j] = jarak dari titik i ke titik j (km).
// Ini adalah graph: titik = simpul, jarak = bobot sisi.

// Jarak garis lurus di permukaan bumi (rumus Haversine), dalam km.
function haversine(a, b) {
  const R = 6371;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 +
            Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Ubah daftar titik menjadi teks "lng,lat;lng,lat;..." untuk OSRM.
function toOsrm(list) {
  return list.map((p) => `${p.lng},${p.lat}`).join(';');
}

// Ambil jarak lewat jalan raya dari OSRM.
// Kalau gagal (misal offline), pakai jarak garis lurus.
async function getDistances() {
  try {
    const res = await fetch(`${OSRM}/table/v1/driving/${toOsrm(points)}?annotations=distance`);
    const data = await res.json();
    return data.distances.map((row) => row.map((meter) => meter / 1000));
  } catch (err) {
    return points.map((a) => points.map((b) => haversine(a, b)));
  }
}

// ===== 5. ALGORITMA ==================================================
// Sesuai Urutan: kunjungi 1, 2, 3, ... seperti urutan klik.
function sequentialOrder(n) {
  const order = [];
  for (let i = 1; i <= n; i++) order.push(i);
  return order;
}

// Greedy: dari posisi sekarang, selalu pergi ke titik TERDEKAT
// yang belum dikunjungi. Ulangi sampai semua titik dikunjungi.
function greedyOrder(dist, n) {
  const notVisited = sequentialOrder(n); // [1, 2, ..., n]
  const order = [];
  let current = 0; // mulai dari titik jemput S

  while (notVisited.length > 0) {
    // cari titik terdekat dari "current"
    let nearest = notVisited[0];
    for (const j of notVisited) {
      if (dist[current][j] < dist[current][nearest]) nearest = j;
    }
    // pergi ke sana
    order.push(nearest);
    notVisited.splice(notVisited.indexOf(nearest), 1);
    current = nearest;
  }
  return order;
}

// Total jarak sebuah rute, misal path = [0, 2, 1, 3].
function totalDistance(path, dist) {
  let total = 0;
  for (let k = 0; k < path.length - 1; k++) total += dist[path[k]][path[k + 1]];
  return total;
}

// ===== 6. MENJALANKAN RUTE ===========================================
// Ambil bentuk garis jalan dari OSRM. Kalau gagal, pakai garis lurus.
async function getRouteLine(path) {
  const list = path.map((i) => points[i]);
  try {
    const res = await fetch(`${OSRM}/route/v1/driving/${toOsrm(list)}?overview=full&geometries=geojson`);
    const data = await res.json();
    return data.routes[0].geometry.coordinates.map((c) => [c[1], c[0]]); // [lng,lat] -> [lat,lng]
  } catch (err) {
    return list.map((p) => [p.lat, p.lng]);
  }
}

async function run(mode) {
  if (points.length < 3) {
    setStatus('Pilih 1 titik jemput dan minimal 2 titik antar dulu.');
    return;
  }
  setStatus('Menghitung rute...');
  routeLayer.clearLayers();

  // 1) jarak, 2) urutan, 3) garis di peta, 4) tabel hasil
  const dist = await getDistances();
  const n = points.length - 1;
  const order = mode === 'greedy' ? greedyOrder(dist, n) : sequentialOrder(n);
  const path = [0, ...order];

  const color = mode === 'greedy' ? '#dc2626' : '#2563eb';
  L.polyline(await getRouteLine(path), { color: color, weight: 5 }).addTo(routeLayer);

  // label "ke-1", "ke-2", ... di atas titik sesuai urutan kunjungan
  order.forEach((i, k) => {
    L.tooltip({ permanent: true, direction: 'top', offset: [0, -12] })
      .setLatLng(points[i])
      .setContent(`ke-${k + 1}`)
      .addTo(routeLayer);
  });

  showResult(mode, path, dist);
  setStatus('Selesai.');
}

function showResult(mode, path, dist) {
  let rows = '';
  for (let k = 0; k < path.length - 1; k++) {
    const from = path[k];
    const to = path[k + 1];
    rows += `<tr><td>${label(from)} → ${label(to)}</td><td>${dist[from][to].toFixed(2)} km</td></tr>`;
  }

  document.getElementById('result').innerHTML = `
    <h2>${mode === 'greedy' ? 'Otomatis (Greedy)' : 'Sesuai Urutan'}</h2>
    <p>Urutan kunjungan: <b>${path.map(label).join(' → ')}</b></p>
    <table>
      <tr><th>Ruas</th><th>Jarak</th></tr>
      ${rows}
      <tr><th>Total</th><th>${totalDistance(path, dist).toFixed(2)} km</th></tr>
    </table>`;
}

async function compare() {
  if (points.length < 3) {
    setStatus('Pilih 1 titik jemput dan minimal 2 titik antar dulu.');
    return;
  }
  setStatus('Menghitung...');
  const dist = await getDistances();
  const n = points.length - 1;
  const seqPath = [0, ...sequentialOrder(n)];
  const greedyPath = [0, ...greedyOrder(dist, n)];
  const seqTotal = totalDistance(seqPath, dist);
  const greedyTotal = totalDistance(greedyPath, dist);

  document.getElementById('result').innerHTML = `
    <h2>Perbandingan</h2>
    <p>Sesuai Urutan: <b>${seqPath.map(label).join(' → ')}</b><br>Total: ${seqTotal.toFixed(2)} km</p>
    <p>Greedy: <b>${greedyPath.map(label).join(' → ')}</b><br>Total: ${greedyTotal.toFixed(2)} km</p>
    <p>Selisih: ${Math.abs(seqTotal - greedyTotal).toFixed(2)} km</p>`;
  setStatus('Selesai.');
}

// ===== 7. TOMBOL LAIN ================================================
function resetAll() {
  markers.forEach((m) => map.removeLayer(m));
  points = [];
  markers = [];
  routeLayer.clearLayers();
  document.getElementById('result').innerHTML = '';
  setStatus('Klik peta untuk memilih titik jemput.');
}

// Contoh titik di sekitar Surabaya, untuk mencoba dengan cepat.
function loadExample() {
  resetAll();
  addPoint(-7.2797, 112.7973); // S
  addPoint(-7.2650, 112.7990);
  addPoint(-7.2890, 112.7790);
  addPoint(-7.2700, 112.7800);
  addPoint(-7.2950, 112.8080);
  addPoint(-7.2600, 112.7860);
}
