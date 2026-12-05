# JSTORE — Roblox & Growtopia Top-up Website

Website storefront JSTORE dengan tema hitam/ungu neon, katalog Roblox dan Growtopia, checkout QRIS melalui Midtrans, dan panel admin untuk mengatur harga serta melihat pesanan. **Pengiriman produk dilakukan manual oleh admin** setelah pembayaran terverifikasi.

## Persyaratan
- Node.js 18+
- Akun Midtrans dan kredensial Sandbox untuk uji coba
- Domain HTTPS publik untuk notifikasi Midtrans saat deployment

## Menjalankan lokal
1. Ekstrak ZIP.
2. Jalankan `npm install`.
3. Salin `.env.example` menjadi `.env`.
4. Isi `ADMIN_PASSWORD`, `MIDTRANS_SERVER_KEY`, dan `MIDTRANS_CLIENT_KEY`.
5. Biarkan `MIDTRANS_IS_PRODUCTION=false` untuk pengujian sandbox.
6. Jalankan `npm start`.
7. Buka `http://localhost:3000`.

## Pembayaran QRIS
- Daftarkan URL notifikasi Midtrans: `https://DOMAIN-ANDA/api/midtrans/notification`.
- Atur `BASE_URL` ke URL HTTPS website yang aktif.
- Pastikan QRIS aktif pada akun Midtrans.
- Uji pembayaran sandbox sebelum memakai kredensial produksi.

## Alur pengiriman manual
1. Pembeli memilih Roblox atau Growtopia, mengisi ID tujuan, lalu membayar QRIS.
2. Server menerima notifikasi Midtrans dan memverifikasi signature.
3. Setelah status pesanan `paid`, admin membuka panel Admin di website.
4. Admin melihat ID tujuan dan detail paket, lalu mengirim produk secara manual melalui game.
5. Setelah selesai, admin menekan tombol **Tandai sudah dikirim**.

## Panel admin
Buka bagian **Admin Panel** di halaman utama dan login memakai `ADMIN_PASSWORD` dari `.env`. Admin dapat mengatur nama paket, harga, status aktif, melihat pesanan, dan menandai pesanan yang sudah dikirim.

## Catatan sebelum produksi
- Harga paket awal Rp0 sebagai placeholder; atur harga dan nama paket terlebih dahulu.
- Data produk dan pesanan saat ini disimpan di memori server; restart akan menghapus data. Gunakan database permanen sebelum menerima transaksi sungguhan.
- Tambahkan autentikasi admin berbasis session, rate limiting, CSRF protection, audit log, dan kebijakan refund sebelum dibuka ke publik.
- Jangan pernah meminta password akun Roblox atau Growtopia pembeli. Minta hanya informasi tujuan yang memang diperlukan untuk pengiriman.
