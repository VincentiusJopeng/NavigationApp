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

Fitur tambahan: tombol **Bandingkan** (total jarak kedua cara + selisihnya). Jika server routing tidak bisa dihubungi, aplikasi otomatis memakai jarak **garis lurus** (Haversine).

## Demo

▶️ [Tonton video demo (demo.mp4)](demo.mp4)

Video memperlihatkan: memilih titik jemput dan titik antar di peta, lalu menjalankan rute **Otomatis (Greedy)** beserta urutan kunjungan dan tabel jaraknya.

## Cara menjalankan

Tidak perlu install apa pun. Pilih salah satu:

1. **Langsung:** buka `index.html` di browser.
2. **Server lokal** (disarankan, karena server peta OSM kadang menolak halaman `file://`):
   ```
   python -m http.server 8000
   ```
   lalu buka <http://localhost:8000>.
3. **GitHub Pages:** di repo GitHub → *Settings → Pages* → *Deploy from branch* → `main` / root. Aplikasi akan online di `https://<username>.github.io/<nama-repo>/`.

Cara pakai: klik peta sekali untuk titik jemput **S**, klik lagi (minimal 2×) untuk titik antar **1, 2, 3, …**, lalu tekan **Sesuai Urutan**, **Otomatis (Greedy)**, atau **Bandingkan**. Tombol **Contoh titik** langsung mengisi 1 titik jemput dan 5 titik antar. Tombol **Ulang** menghapus semua titik.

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


