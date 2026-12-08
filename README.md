# Proyek 2 — Aplikasi Navigasi Multi Lokasi

**Mata kuliah:** Struktur Data dan Analisa Algoritma (EC234303)  
**Nama:** Vincentius Johman Putra Jopeng  
**NRP:** 5024251120

Aplikasi web untuk mencari rute **satu titik jemput → beberapa titik antar**, mirip fitur multi tujuan di Grab/Gojek. Pengguna memilih titik di peta, lalu aplikasi menampilkan rute yang harus ditempuh dengan dua cara:

| Cara | Penjelasan |
|---|---|
| **Sesuai Urutan** | Titik antar dikunjungi persis sesuai urutan klik pengguna. |
| **Otomatis (Greedy)** | Urutan pengguna diabaikan. Dari posisi sekarang, kurir selalu menuju titik **terdekat** yang belum dikunjungi, lalu mengulanginya sampai semua titik dikunjungi. |

Untuk kedua cara, aplikasi menampilkan:
- garis rute di peta (mengikuti jalan raya),
- urutan kunjungan (label `ke-1`, `ke-2`, … di peta dan teks `S → 2 → 1 → 3` di panel),
- jarak tiap ruas dan jarak total.

Fitur tambahan: tombol **Bandingkan** (dua rute sekaligus + selisih jarak), **catatan langkah greedy** (titik mana saja yang dibandingkan di tiap langkah), **animasi kurir** 🛵 yang berjalan di sepanjang rute, dan mode **garis lurus** (Haversine) jika ingin tanpa internet ke server routing.

## Demo

> _Tempel GIF / link video demo di sini._
> Contoh: `![demo](demo.gif)` atau link YouTube.

## Cara menjalankan

Tidak perlu install apa pun. Pilih salah satu:

1. **Langsung:** buka `index.html` di browser.
2. **Server lokal** (disarankan, karena server peta OSM kadang menolak halaman `file://`):
   ```
   python -m http.server 8000
   ```
   lalu buka <http://localhost:8000>.
3. **GitHub Pages:** di repo GitHub → *Settings → Pages* → *Deploy from branch* → `main` / root. Aplikasi akan online di `https://<username>.github.io/<nama-repo>/`.

Cara pakai: klik peta sekali untuk titik jemput **S**, klik lagi (minimal 2×) untuk titik antar **1, 2, 3, …**, lalu tekan **Sesuai Urutan**, **Otomatis (Greedy)**, atau **Bandingkan**. Tombol **Contoh titik** langsung mengisi 1 titik jemput dan 5 titik antar.

## Stack yang digunakan

| Bagian | Teknologi | Kegunaan |
|---|---|---|
| Tampilan | HTML + CSS biasa | Struktur halaman dan gaya |
| Logika | JavaScript biasa (tanpa framework) | Semua algoritma ditulis sendiri |
| Peta | [Leaflet 1.9](https://leafletjs.com) | Menampilkan peta, penanda, garis, label |
| Data peta | [OpenStreetMap](https://www.openstreetmap.org) | Gambar ubin (tile) peta, gratis |
| Jarak & bentuk jalan | [OSRM](https://project-osrm.org) (server demo publik) | Jarak lewat jalan raya dan bentuk garis rute |

## Struktur file

```
index.html   → struktur halaman: peta, panel, tombol
style.css    → tampilan (warna, tombol, penanda, tabel)
app.js       → seluruh logika aplikasi
README.md    → penjelasan proyek (file ini)
```

## Penjelasan kode (`app.js`)

`app.js` dibagi menjadi 9 bagian yang ditandai komentar `// ===== n. ... =====`.

### 1. Setup peta
`L.map('map')` membuat peta di elemen `<div id="map">`, lalu `L.tileLayer(...)` memasang gambar peta dari OpenStreetMap. `MODES` menyimpan nama dan warna tiap cara (biru = Sesuai Urutan, oranye = Greedy).

### 2. State
- `points` adalah **array**: `points[0]` = titik jemput S, `points[1..n]` = titik antar sesuai urutan klik. Tiap elemen berisi `{ lat, lng, marker }`.
- `routeLayer` adalah wadah semua garis dan label rute, sehingga bisa dihapus sekaligus dengan `clearLayers()`.
- `matrixCache` menyimpan matriks jarak terakhir supaya tidak meminta ulang ke server jika titik tidak berubah.

### 3. Menambah / menghapus titik
`map.on('click', ...)` dipanggil setiap peta diklik → `addPoint(lat, lng)`. Klik pertama menjadi S (kuning), berikutnya menjadi titik antar bernomor (merah). Setiap perubahan titik memanggil `onPointsChanged()` yang menghapus rute lama dan cache.

### 4. Jarak → matriks jarak (graph)
Semua titik dianggap sebagai **simpul (vertex)** dari sebuah **graph lengkap berbobot**: setiap titik terhubung ke semua titik lain, dan bobot sisinya adalah jarak. Graph ini disimpan sebagai **adjacency matrix**:

```
matrix[i][j] = jarak dari titik i ke titik j (km)
```

`getMatrix()` mengisi matriks dengan dua kemungkinan:
- **Jalan raya:** satu permintaan ke OSRM `/table` yang mengembalikan jarak lewat jalan sungguhan untuk semua pasangan titik. Matriks ini bisa **tidak simetris** (A→B ≠ B→A) karena ada jalan satu arah — jadi graph-nya sebenarnya **graph berarah**.
- **Garis lurus:** jika checkbox dimatikan atau server gagal, dipakai rumus **Haversine** (jarak dua titik di permukaan bola bumi):

  ```
  h = sin²(Δlat/2) + cos(lat1)·cos(lat2)·sin²(Δlng/2)
  d = 2 · R · asin(√h),   R = 6371 km
  ```

### 5. Algoritma
**`sequentialOrder(n)`** — mengembalikan `[1, 2, …, n]`, yaitu urutan klik pengguna.

**`greedyOrder(matrix, n)`** — algoritma **Nearest Neighbor** (greedy):

```
current ← S
unvisited ← {1, 2, …, n}
selama unvisited tidak kosong:
    best ← titik di unvisited dengan matrix[current][titik] paling kecil
    tambahkan best ke order
    hapus best dari unvisited
    current ← best
```

- `unvisited` memakai struktur data **Set** agar menghapus titik cepat.
- Setiap langkah dicatat di `log` sehingga panel bisa menampilkan perbandingan jarak yang dipertimbangkan (pilihan yang diambil diberi warna kuning).
- **Kompleksitas:** ada n langkah, tiap langkah memeriksa ≤ n titik → **O(n²)**.

**`buildPlan(order, matrix)`** — mengubah urutan menjadi daftar ruas `S→a, a→b, …` beserta jarak tiap ruas (diambil dari matriks) dan menjumlahkan totalnya.

### 6. Bentuk garis rute
`getLegShapes(path)` meminta OSRM `/route` sekali untuk seluruh perjalanan (S → … → titik terakhir). Respons OSRM berisi `legs` (satu per ruas) dan tiap `leg` berisi `steps` dengan koordinat jalan; koordinat ini digabung menjadi garis per ruas. Catatan: OSRM memberi koordinat `[lng, lat]`, sedangkan Leaflet memakai `[lat, lng]`, jadi urutannya ditukar. Jika gagal, ruas digambar sebagai garis lurus.

### 7. Menggambar rute + animasi
- `drawRoute()` menggambar `L.polyline` tiap ruas, label jarak di tengah ruas, dan label `ke-k` di atas titik sesuai urutan kunjungan.
- `animateCourier()` menggerakkan ikon kurir dengan `requestAnimationFrame`. Jarak kumulatif (`cum`) dihitung di setiap titik garis supaya kecepatan kurir konstan; posisi di antara dua titik dihitung dengan **interpolasi linear**.

### 8. Menampilkan hasil
`renderSingle()` membuat teks urutan, tabel jarak tiap ruas + total, dan (khusus greedy) daftar langkah greedy. `renderCompare()` membuat tabel perbandingan dua cara beserta selisihnya.

### 9. Menjalankan & tombol
`runMode('seq' | 'greedy')` menjalankan alurnya: **matriks jarak → urutan → rencana ruas → bentuk jalan → gambar + tabel + animasi**. `withBusy()` mengunci tombol selama proses agar pengguna tidak menekan tombol dua kali, dan menangkap error. `updateUI()` mengaktifkan tombol hanya jika ada titik jemput dan minimal 2 titik antar.

## Analisa: apakah greedy selalu terbaik?

**Tidak.** Greedy hanya melihat langkah berikutnya (optimal lokal), tidak seluruh perjalanan. Contoh: titik terdekat dari S mungkin berada di arah yang berlawanan dengan titik-titik lain, sehingga kurir harus balik jauh di akhir. Karena itu tombol **Bandingkan** kadang menunjukkan urutan pengguna lebih pendek daripada greedy.

Hasil dengan tombol **Contoh titik** (mode jalan raya):

| Cara | Urutan | Total |
|---|---|---|
| Sesuai Urutan | S → 1 → 2 → 3 → 4 → 5 | 25.32 km |
| Greedy | S → 1 → 3 → 2 → 4 → 5 | 22.01 km |

_(Angka bisa sedikit berbeda karena data jalan OSRM diperbarui.)_

Rute terpendek yang **pasti optimal** adalah masalah **Travelling Salesman Problem (TSP)** versi tanpa kembali. Brute force harus mencoba semua n! urutan (8 titik → 40.320 urutan), jauh lebih lambat dari greedy O(n²). Greedy dipilih karena cepat dan hasilnya biasanya cukup baik.

## Kaitan dengan materi EAS

| Materi | Di proyek ini |
|---|---|
| **Graph** | Titik-titik = simpul, jarak = bobot sisi, disimpan sebagai adjacency matrix (`matrix[i][j]`). Jaringan jalan OpenStreetMap sendiri juga graph (persimpangan = simpul, ruas jalan = sisi). |
| **Tree** | Urutan pilihan greedy membentuk satu jalur (path) — kasus khusus tree. Semua kemungkinan urutan kunjungan dapat digambarkan sebagai tree keputusan (akar S, tiap cabang = titik berikutnya); greedy hanya menelusuri satu cabang. |
| **BFS / DFS** | Menjelajahi tree keputusan di atas secara lengkap (DFS/backtracking) akan memberikan solusi TSP optimal, tapi dengan biaya n!. |
| **Greedy** | `greedyOrder()` — Nearest Neighbor. |
| **Dijkstra** | Jarak jalan raya dari OSRM dihitung dengan algoritma shortest path keluarga Dijkstra (OSRM memakai Contraction Hierarchies / Multi-Level Dijkstra) di atas graph jalan OpenStreetMap. |

## Catatan
- Server OSRM demo gratis dan memiliki batas pemakaian; jika lambat/gagal, aplikasi otomatis beralih ke jarak garis lurus.
- Data peta © OpenStreetMap contributors.
