"use strict";
/* =====================================================
   AdopsiPohon — frontend
   Mode REMOTE : Login Google + data di Google Sheets (Apps Script)
   Mode DEMO   : tanpa Google, data di localStorage browser
   ===================================================== */
const CFG = window.CONFIG || {};
const REMOTE = !!(CFG.GOOGLE_CLIENT_ID && CFG.SCRIPT_URL);

/* ===== Util ===== */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const rupiah = n => "Rp" + Math.round(n).toLocaleString("id-ID");
const clone = o => JSON.parse(JSON.stringify(o));
const store = {
  get(k, d){ try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const sess = {
  get(k){ try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set(k, v){ try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k){ try { sessionStorage.removeItem(k); } catch {} }
};
let toastT;
function toast(m){ const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2400); }
const KOMISI = 0.15, ONGKIR_BIBIT = 15000;
const fmtTgl = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("id-ID", {day:"numeric", month:"long", year:"numeric"}); };

/* ===== Data contoh (mode demo & cadangan) ===== */
const SEED = [
  {id:1, tipe:"pohon", nama:"Apel Manalagi", jenis:"Apel", emoji:"🍎", harga:750000, stok:6, lokasi:"Batu, Malang", petani:"Pak Slamet", bulan:6, kg:25, desc:"Apel manis renyah dari kebun dataran tinggi. Pohon berumur 5 tahun dan rutin berbuah."},
  {id:2, tipe:"pohon", nama:"Mangga Gedong Gincu", jenis:"Mangga", emoji:"🥭", harga:600000, stok:8, lokasi:"Majalengka", petani:"Bu Wati", bulan:5, kg:40, desc:"Mangga beraroma harum dengan warna merah merona. Panen sekali setahun."},
  {id:3, tipe:"pohon", nama:"Alpukat Mentega", jenis:"Alpukat", emoji:"🥑", harga:850000, stok:3, lokasi:"Lembang, Bandung", petani:"Pak Dedi", bulan:7, kg:30, desc:"Daging buah tebal, creamy, dan minim serat."},
  {id:4, tipe:"pohon", nama:"Jeruk Keprok Kintamani", jenis:"Jeruk", emoji:"🍊", harga:500000, stok:10, lokasi:"Kintamani, Bali", petani:"Pak Wayan", bulan:8, kg:35, desc:"Jeruk manis segar dengan kulit tipis, mudah dikupas."},
  {id:5, tipe:"pohon", nama:"Jambu Kristal", jenis:"Jambu", emoji:"🍐", harga:350000, stok:2, lokasi:"Bogor", petani:"Bu Siti", bulan:4, kg:20, desc:"Hampir tanpa biji, renyah, dan tebal. Berbuah cepat."},
  {id:6, tipe:"pohon", nama:"Durian Montong", jenis:"Durian", emoji:"🌳", harga:1500000, stok:0, lokasi:"Pati, Jawa Tengah", petani:"Pak Joko", bulan:12, kg:50, desc:"Durian daging tebal dan manis. Slot terbatas, saat ini penuh."},
  {id:7, tipe:"bibit", nama:"Bibit Apel Manalagi", jenis:"Apel", emoji:"🍎", harga:65000, stok:40, tinggi:60, desc:"Bibit okulasi siap tanam. Cocok untuk dataran tinggi."},
  {id:8, tipe:"bibit", nama:"Bibit Mangga Gedong Gincu", jenis:"Mangga", emoji:"🥭", harga:55000, stok:35, tinggi:70, desc:"Bibit sambung pucuk, mulai berbuah sekitar 3 tahun."},
  {id:9, tipe:"bibit", nama:"Bibit Alpukat Mentega", jenis:"Alpukat", emoji:"🥑", harga:85000, stok:20, tinggi:80, desc:"Bibit unggul hasil okulasi dengan perakaran kuat."},
  {id:10,tipe:"bibit", nama:"Bibit Jambu Kristal", jenis:"Jambu", emoji:"🍐", harga:30000, stok:60, tinggi:45, desc:"Bibit cangkok, cepat berbuah dalam 1 sampai 2 tahun."}
];
const TAHAP = [
  [0.25, "🌱", "Tunas baru tumbuh dan akar mulai kuat"],
  [0.5,  "🌿", "Daun semakin lebat, pohon sehat"],
  [0.75, "🌸", "Pohon mulai berbunga"],
  [1,    "🍏", "Buah mulai terbentuk dan membesar"]
];
function tahapDari(bulan, total){
  if (bulan >= total) return ["🧺", "Buah matang, siap dipanen!"];
  const r = bulan / total, t = TAHAP.find(x => r < x[0]) || TAHAP[3];
  return [t[1], t[2]];
}

/* ===== State ===== */
let produk = [];
let pesanan = [];
let user = null;            // {email,name,picture,credential,admin}
let pilihId = null;

/* ===== Backend: REMOTE (Google Apps Script + Sheets) ===== */
async function panggil(aksi, data = {}){
  const res = await fetch(CFG.SCRIPT_URL, {
    method: "POST",
    headers: {"Content-Type": "text/plain;charset=utf-8"},   // hindari preflight CORS
    body: JSON.stringify({aksi, token: user && user.credential, ...data})
  });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || "Terjadi kesalahan");
  return j;
}
const remote = {
  async produk(){
    const res = await fetch(CFG.SCRIPT_URL);
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || "Gagal memuat produk");
    return j.produk;
  },
  buat: async d => (await panggil("buat", d)).pesanan,
  saya: async () => (await panggil("saya")).pesanan,
  bayar: async kode => (await panggil("bayar", {kode})).pesanan,
  maju: async kode => (await panggil("majuBulan", {kode})).pesanan,
  panen: async kode => (await panggil("panen", {kode})).pesanan,
  tambah: async item => { await panggil("tambahProduk", {item}); },
  stok: async (id, d) => { await panggil("ubahStok", {id, d}); },
  hapus: async id => { await panggil("hapusProduk", {id}); }
};

/* ===== Backend: DEMO (localStorage) ===== */
const lokal = {
  async produk(){
    let p = store.get("ap_produk", null);
    if (!Array.isArray(p) || !p.length) { p = clone(SEED); store.set("ap_produk", p); }
    return p;
  },
  _pesanan: () => store.get("ap_pesanan", []),
  async buat(d){
    const list = await lokal.produk();
    const p = list.find(x => x.id === Number(d.itemId));
    if (!p) throw new Error("Produk tidak ditemukan");
    const q = p.tipe === "pohon" ? 1 : Math.floor(Number(d.qty) || 0);
    if (q < 1) throw new Error("Jumlah tidak valid");
    if (q > p.stok) throw new Error("Stok tidak mencukupi");
    p.stok -= q; store.set("ap_produk", list);
    const o = {
      kode: "AP-" + Date.now().toString(36).toUpperCase().slice(-6), waktu: new Date().toISOString(),
      pemilik: d.pemilik, tipe: p.tipe, itemId: p.id, nama: p.nama, emoji: p.emoji, jenis: p.jenis,
      lokasi: p.lokasi || "", petani: p.petani || "", namaPohon: p.tipe === "pohon" ? (d.namaPohon || "") : "",
      qty: q, total: p.harga * q + (p.tipe === "bibit" ? ONGKIR_BIBIT : 0),
      statusBayar: "Menunggu pembayaran", status: p.tipe === "pohon" ? "Tumbuh" : "Sedang dikemas",
      totalBulan: p.tipe === "pohon" ? p.bulan : 0, bulan: 0,
      linimasa: p.tipe === "pohon" ? [{bulan:0, ikon:"🌱", teks:"Adopsi dimulai"}] : []
    };
    const all = lokal._pesanan(); all.unshift(o); store.set("ap_pesanan", all);
    return o;
  },
  async saya(){ return lokal._pesanan(); },
  _ubah(kode, fn){
    const all = lokal._pesanan(), o = all.find(x => x.kode === kode);
    if (!o) throw new Error("Pesanan tidak ditemukan");
    fn(o); store.set("ap_pesanan", all); return o;
  },
  async bayar(kode){ return lokal._ubah(kode, o => { if (o.statusBayar === "Menunggu pembayaran") o.statusBayar = "Menunggu verifikasi"; }); },
  async maju(kode){
    return lokal._ubah(kode, o => {
      if (o.bulan >= o.totalBulan) throw new Error("Pohon sudah siap panen");
      o.bulan++;
      const [ikon, teks] = tahapDari(o.bulan, o.totalBulan);
      o.linimasa.push({bulan:o.bulan, ikon, teks});
      if (o.bulan >= o.totalBulan) o.status = "Siap panen";
    });
  },
  async panen(kode){
    return lokal._ubah(kode, o => {
      o.status = "Dikirim";
      o.linimasa.push({bulan:o.bulan, ikon:"🚚", teks:"Buah dipanen dan dikirim ke " + o.pemilik});
    });
  },
  async tambah(item){
    const list = await lokal.produk();
    item.id = Math.max(0, ...list.map(p => p.id)) + 1;
    list.push(item); store.set("ap_produk", list);
  },
  async stok(id, d){
    const list = await lokal.produk(), p = list.find(x => x.id === id);
    p.stok = Math.max(0, p.stok + d); store.set("ap_produk", list);
  },
  async hapus(id){ store.set("ap_produk", (await lokal.produk()).filter(p => p.id !== id)); }
};
const api = REMOTE ? remote : lokal;

/* Jalankan aksi API dengan penanganan error seragam */
async function jalankan(fn, sukses){
  try { const r = await fn(); if (sukses) toast(sukses); return r; }
  catch (e) {
    if (e.message === "unauth") { keluarAkun(true); mintaLogin("Sesi Anda berakhir. Silakan masuk lagi dengan Google."); }
    else toast("⚠️ " + e.message);
    return undefined;
  }
}

/* ===== Modal ===== */
function showModal(html, lebar){ $("modal").innerHTML = html; $("modal").classList.toggle("lebar", !!lebar); $("modal").classList.add("show"); $("overlay").classList.add("show"); }
function closeModal(){ $("modal").classList.remove("show"); $("overlay").classList.remove("show"); }
$("overlay").onclick = closeModal;
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

/* ===== Login Google ===== */
function decodeJwt(t){
  const p = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(decodeURIComponent(atob(p).split("").map(c => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2)).join("")));
}
function tombolMasuk(el){
  if (!el) return;
  if (REMOTE) {
    if (window.google && google.accounts && google.accounts.id) {
      google.accounts.id.renderButton(el, {theme:"outline", size:"medium", text:"signin_with", shape:"pill", locale:"id"});
    } else el.textContent = "Memuat Google…";
  } else {
    el.innerHTML = `<button class="btn btn-hijau btn-kecil" data-act="masukdemo">Masuk (demo)</button> <span class="demo-tag">DEMO</span>`;
  }
}
function renderAuth(){
  const box = $("authBox");
  if (user) {
    box.innerHTML = `${user.picture ? `<img src="${esc(user.picture)}" alt="" referrerpolicy="no-referrer">` : ""}
      <span class="nm" title="${esc(user.email)}">${esc(user.name)}</span>
      <button class="btn btn-abu btn-kecil" data-act="keluar" style="padding:6px 12px">Keluar</button>`;
  } else {
    box.innerHTML = `<span id="gbtn"></span>`;
    tombolMasuk($("gbtn"));
  }
  $("menuKelola").hidden = !(user && user.admin);
  renderNote();
}
function renderNote(){
  $("noteLogin").innerHTML = user ? "" :
    `<div class="info-login">🔒 Masuk dengan akun Google terlebih dahulu untuk mengadopsi. ${REMOTE ? "" : "<b>(Mode demo: tombol masuk hanya simulasi.)</b>"}</div>`;
}
function mintaLogin(teks){
  showModal(`<div class="tengah"><h2>Masuk dengan Google</h2>
    <p>${esc(teks || "Masuk dulu untuk melanjutkan adopsi dan memantau pohon Anda.")}</p>
    <div class="qr" id="gbtn2"></div>
    <button class="btn btn-abu" style="width:100%" data-act="tutup">Nanti saja</button></div>`);
  tombolMasuk($("gbtn2"));
}
async function onCred(resp){
  try {
    const p = decodeJwt(resp.credential);
    user = {email:p.email, name:p.name || p.email, picture:p.picture || "", credential:resp.credential, admin:false};
    const me = await panggil("me");                 // diverifikasi server
    user.admin = !!me.admin; user.name = me.name || user.name;
    sess.set("ap_user", user);
    renderAuth(); closeModal();
    toast("Halo, " + user.name + " 👋");
    await muatSaya(); route();
  } catch (e) { user = null; sess.del("ap_user"); renderAuth(); toast("Gagal masuk: " + e.message); }
}
function masukDemo(){
  user = {email:"demo@lokal", name:"Pengguna Demo", picture:"", credential:"", admin:true};
  sess.set("ap_user", user);
  renderAuth(); closeModal(); toast("Masuk sebagai pengguna demo");
  muatSaya().then(route);
}
function keluarAkun(diam){
  user = null; pesanan = []; sess.del("ap_user");
  try { if (REMOTE && window.google) google.accounts.id.disableAutoSelect(); } catch {}
  updateBadge(); renderAuth();
  if (!diam) { toast("Anda sudah keluar"); route(); }
}
function pulihUser(){
  const u = sess.get("ap_user");
  if (!u) return;
  if (REMOTE) {
    try { if (decodeJwt(u.credential).exp * 1000 < Date.now()) { sess.del("ap_user"); return; } } catch { sess.del("ap_user"); return; }
  }
  user = u;
}
function initGoogle(){
  if (!REMOTE) return;
  if (!(window.google && google.accounts && google.accounts.id)) { setTimeout(initGoogle, 300); return; }
  google.accounts.id.initialize({client_id: CFG.GOOGLE_CLIENT_ID, callback: onCred, auto_select: false});
  renderAuth();
}

/* ===== Pembayaran & kuesioner ===== */
const KUESIONER = [
  {src:"qr1.jpg", t:"Kuesioner 1"},
  {src:"qr2.jpg", t:"Kuesioner 2"},
  {src:"qr3.jpg", t:"Kuesioner 3"}
];
const bayarOk = x => x.statusBayar !== "Menunggu pembayaran";
const statusTampil = x => !bayarOk(x) ? "Menunggu pembayaran"
  : x.statusBayar === "Menunggu verifikasi" ? "Menunggu verifikasi · " + x.status : x.status;
function kuesionerHtml(){
  return `<p>Pindai QR Code di bawah dengan kamera HP untuk mengisi kuesioner.</p>
    <div class="qrgrid">${KUESIONER.map(k =>
      `<figure><img src="${k.src}" alt="QR Code ${k.t}" width="200" height="200"><figcaption>${k.t}</figcaption></figure>`).join("")}</div>`;
}
function showBayar(kode){
  const x = pesanan.find(o => o.kode === kode); if (!x) return;
  showModal(`<h2>Pembayaran</h2>
    <p>Kode: <b>${esc(x.kode)}</b><br>${esc(x.nama)} × ${x.qty}</p>
    <div class="harga" style="font-size:1.5rem">${rupiah(x.total)}</div>
    <div class="tengah" style="margin:14px 0">
      <img src="qris.jpg" alt="QRIS pembayaran AdopsiPohon (Annisa, Retail)" style="width:100%;max-width:300px;height:auto;border:1px solid var(--border);border-radius:12px">
    </div>
    <ol class="meta" style="padding-left:18px;margin-bottom:8px">
      <li>Buka aplikasi m-banking atau e-wallet yang berlogo QRIS.</li>
      <li>Pindai QRIS di atas, lalu masukkan nominal sebesar <b>${rupiah(x.total)}</b>.</li>
      <li>Selesaikan pembayaran, lalu tekan tombol di bawah.</li>
    </ol>
    <p class="meta">Tombol di bawah hanya menandai bahwa Anda sudah membayar. Penjual mengecek pembayaran masuk secara manual, lalu statusnya menjadi Lunas.</p><br>
    <button class="btn btn-hijau" style="width:100%" data-act="sudahbayar" data-kode="${esc(x.kode)}">Saya Sudah Membayar</button><br><br>
    <button class="btn btn-abu" style="width:100%" data-act="tutup">Bayar nanti</button>`);
}
async function sudahBayar(kode){
  const o = await jalankan(() => api.bayar(kode));
  if (!o) return;
  ganti(o);
  if (!$("v-pohonku").hidden) renderSaya();
  showModal(`<div class="tengah"><div class="besar">🎉</div>
    <h2>${o.tipe === "pohon" ? "Adopsi Berhasil!" : "Pesanan Berhasil!"}</h2>
    <p>Terima kasih, <b>${esc(o.pemilik)}</b>. Pembayaran Anda sedang diverifikasi penjual.</p>
    <p>Kode: <b>${esc(o.kode)}</b> · Total: <b>${rupiah(o.total)}</b></p>
    <h3 style="margin-top:14px;color:var(--hijau-tua)">Isi Kuesioner</h3>
    ${kuesionerHtml()}
    <a class="btn btn-hijau" href="#pohonku" style="display:block">Lihat Pohon Saya</a><br>
    <button class="btn btn-abu" style="width:100%" data-act="tutup">Tutup</button></div>`, true);
}
function showKuesioner(){
  showModal(`<div class="tengah"><h2>Kuesioner AdopsiPohon</h2>${kuesionerHtml()}
    <button class="btn btn-abu" style="width:100%" data-act="tutup">Tutup</button></div>`, true);
}
function ganti(o){
  const i = pesanan.findIndex(x => x.kode === o.kode);
  if (i >= 0) pesanan[i] = o; else pesanan.unshift(o);
  updateBadge();
}

/* ===== Router ===== */
const views = ["beranda","katalog","adopsi","pohonku","kelola"];
function route(){
  let v = location.hash.replace("#", "");
  if (!views.includes(v)) v = "beranda";
  if (v === "kelola" && !(user && user.admin)) {
    v = "beranda"; history.replaceState(null, "", "#beranda");
    toast("Halaman Kelola khusus admin");
  }
  views.forEach(x => $("v-" + x).hidden = x !== v);
  document.querySelectorAll(".menu a").forEach(a => a.classList.toggle("aktif", a.dataset.v === v));
  $("menu").classList.remove("buka"); closeModal();
  if (v === "katalog") renderKatalog();
  if (v === "adopsi") renderAdopsi();
  if (v === "pohonku") { renderSaya(); if (user) muatSaya().then(renderSaya); }
  if (v === "kelola") renderKelola();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
$("burger").onclick = () => $("menu").classList.toggle("buka");

/* ===== Katalog ===== */
const kat = {tab:"semua", q:"", sort:"baru"};
function renderKatalog(){
  let list = produk.filter(p => (kat.tab === "semua" || p.tipe === kat.tab) &&
    (p.nama + " " + p.jenis).toLowerCase().includes(kat.q.toLowerCase()));
  if (kat.sort === "murah") list.sort((a, b) => a.harga - b.harga);
  if (kat.sort === "mahal") list.sort((a, b) => b.harga - a.harga);
  if (kat.sort === "baru")  list.sort((a, b) => b.id - a.id);
  $("kGrid").innerHTML = list.length ? list.map(p => {
    const habis = p.stok <= 0, pohon = p.tipe === "pohon";
    return `<article class="card">
      <span class="tag ${pohon ? "" : "bibit"}">${pohon ? "Pohon" : "Bibit"}</span>
      <div class="foto" data-act="detail" data-id="${p.id}">${esc(p.emoji)}</div>
      <div class="info">
        <small>${esc(p.jenis)}${pohon ? " · " + esc(p.lokasi) : ""}</small>
        <h3>${esc(p.nama)}</h3>
        <div class="harga">${rupiah(p.harga)}${pohon ? " <small>/ musim</small>" : ""}</div>
        <div class="meta">${pohon ? `Petani: ${esc(p.petani)} · Panen ±${p.bulan} bln` : `Tinggi ±${p.tinggi} cm`}</div>
        <div class="meta slot ${p.stok > 0 && p.stok <= 3 ? "sedikit" : ""}">${habis ? "Penuh / habis" : pohon ? `Sisa ${p.stok} slot` : `Stok ${p.stok}`}</div>
        <div class="aksi">
          <button class="btn btn-abu" data-act="detail" data-id="${p.id}">Detail</button>
          <button class="btn btn-hijau" data-act="adopsi" data-id="${p.id}" ${habis ? "disabled" : ""}>${pohon ? "Adopsi" : "Beli"}</button>
        </div>
      </div>
    </article>`;
  }).join("") : `<div class="kosong">Produk tidak ditemukan 🌱</div>`;
}
$("tabs").addEventListener("click", e => {
  const b = e.target.closest("[data-tab]"); if (!b) return;
  kat.tab = b.dataset.tab;
  document.querySelectorAll("#tabs .tab").forEach(t => t.classList.toggle("aktif", t === b));
  renderKatalog();
});
$("kCari").addEventListener("input", e => { kat.q = e.target.value; renderKatalog(); });
$("kSort").onchange = e => { kat.sort = e.target.value; renderKatalog(); };

function showDetail(id){
  const p = produk.find(x => x.id === id); if (!p) return;
  const pohon = p.tipe === "pohon", habis = p.stok <= 0;
  const peta = pohon && p.lokasi ? `<p><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.lokasi)}" target="_blank" rel="noopener">🗺️ Lihat lokasi kebun di Google Maps</a></p>` : "";
  showModal(`<div class="besar">${esc(p.emoji)}</div>
    <h2>${esc(p.nama)}</h2>
    <div class="harga">${rupiah(p.harga)}${pohon ? " <small>/ musim</small>" : ""}</div>
    <p>${esc(p.desc || "-")}</p>
    ${pohon ? `<p>📍 ${esc(p.lokasi)} · 👨‍🌾 ${esc(p.petani)}<br>⏱️ Estimasi panen ±${p.bulan} bulan · 🧺 ±${p.kg} kg buah</p>${peta}
      <p>💚 Dari setiap adopsi: <b>${rupiah(p.harga * (1 - KOMISI))}</b> untuk petani (85%), <b>${rupiah(p.harga * KOMISI)}</b> komisi platform (15%).</p>`
      : `<p>📏 Tinggi ±${p.tinggi} cm · Stok ${p.stok}</p>`}
    <br><button class="btn btn-hijau" style="width:100%" data-act="adopsi" data-id="${p.id}" ${habis ? "disabled" : ""}>${pohon ? "Adopsi Sekarang" : "Beli Bibit"}</button>
    <br><br><button class="btn btn-abu" style="width:100%" data-act="tutup">Tutup</button>`);
}

/* ===== Adopsi ===== */
const tipeAktif = () => document.querySelector('input[name="tipe"]:checked').value;
function syncSeg(segId){ document.querySelectorAll("#" + segId + " label").forEach(l => l.classList.toggle("on", l.querySelector("input").checked)); }
const getP = id => produk.find(p => p.id === id);

function renderAdopsi(){
  if (pilihId && getP(pilihId)) document.querySelector(`input[name="tipe"][value="${getP(pilihId).tipe}"]`).checked = true;
  syncSeg("segTipe"); renderNote();
  if (user && !$("fNama").value) $("fNama").value = user.name || "";
  isiPilihan();
}
function isiPilihan(){
  const tipe = tipeAktif();
  const opsi = produk.filter(p => p.tipe === tipe);
  if (!opsi.some(p => p.id === pilihId && p.stok > 0)) pilihId = (opsi.find(p => p.stok > 0) || {}).id || null;
  $("fItem").innerHTML = opsi.map(p =>
    `<option value="${p.id}" ${p.id === pilihId ? "selected" : ""} ${p.stok <= 0 ? "disabled" : ""}>${esc(p.emoji)} ${esc(p.nama)} — ${rupiah(p.harga)}${p.stok <= 0 ? " (penuh)" : ""}</option>`).join("")
    || `<option value="">Belum ada produk</option>`;
  $("rowQty").hidden = tipe !== "bibit";
  $("rowNama").hidden = tipe !== "pohon";
  $("fQty").value = 1;
  hitung();
}
function hitung(){
  const p = getP(pilihId), tipe = tipeAktif();
  if (!p) { $("fRingkas").innerHTML = "<div class='r'>Pilih produk terlebih dahulu.</div>"; $("previu").innerHTML = ""; return; }
  const qty = tipe === "bibit" ? Math.max(1, Math.min(parseInt($("fQty").value) || 1, p.stok)) : 1;
  const sub = p.harga * qty, ongkir = tipe === "bibit" ? ONGKIR_BIBIT : 0;
  $("fRingkas").innerHTML = `
    <div class="r"><span>${esc(p.nama)} × ${qty}</span><span>${rupiah(sub)}</span></div>
    ${ongkir ? `<div class="r"><span>Ongkir bibit</span><span>${rupiah(ongkir)}</span></div>` : ""}
    <div class="r"><span>↳ Untuk petani mitra (85%)</span><span>${rupiah(sub * (1 - KOMISI))}</span></div>
    <div class="r"><span>↳ Komisi platform (15%)</span><span>${rupiah(sub * KOMISI)}</span></div>
    <div class="r t"><span>Total bayar</span><span>${rupiah(sub + ongkir)}</span></div>`;
  $("previu").innerHTML = `<div class="foto">${esc(p.emoji)}</div><div class="isi">
    <h3>${esc(p.nama)}</h3>
    <p>${esc(p.desc || "")}</p>
    ${p.tipe === "pohon" ? `<p>📍 ${esc(p.lokasi)} · 👨‍🌾 ${esc(p.petani)}<br>⏱️ Panen ±${p.bulan} bulan · 🧺 ±${p.kg} kg</p>` : `<p>📏 Tinggi ±${p.tinggi} cm</p>`}
    <p><b>${p.stok}</b> ${p.tipe === "pohon" ? "slot" : "bibit"} tersedia</p></div>`;
}
document.querySelectorAll('input[name="tipe"]').forEach(r => r.addEventListener("change", () => { syncSeg("segTipe"); pilihId = null; isiPilihan(); }));
$("fItem").onchange = e => { pilihId = Number(e.target.value); hitung(); };
$("fQty").addEventListener("input", hitung);

$("fAdopsi").addEventListener("submit", async e => {
  e.preventDefault();
  if (!user) return mintaLogin();
  const p = getP(pilihId), tipe = tipeAktif();
  if (!p) return toast("Pilih produk terlebih dahulu");
  const qty = tipe === "bibit" ? parseInt($("fQty").value) : 1;
  const nama = $("fNama").value.trim(), hp = $("fHp").value.trim(), alamat = $("fAlamat").value.trim();
  if (!qty || qty < 1) return toast("Jumlah tidak valid");
  if (qty > p.stok) return toast("Stok tidak mencukupi");
  if (nama.length < 3) return toast("Nama minimal 3 karakter");
  if (!/^(\+62|62|0)8\d{8,11}$/.test(hp)) return toast("Nomor HP tidak valid");
  if (alamat.length < 10) return toast("Alamat terlalu pendek");
  const tombol = e.submitter || $("fAdopsi").querySelector("[type=submit]");
  tombol.disabled = true; const label = tombol.textContent; tombol.textContent = "Menyimpan…";
  const o = await jalankan(() => api.buat({itemId:p.id, qty, pemilik:nama, hp, alamat, namaPohon:$("fNamaPohon").value.trim()}));
  tombol.disabled = false; tombol.textContent = label;
  if (!o) return;
  ganti(o);
  $("fAdopsi").reset(); syncSeg("segTipe");
  produk = await jalankan(() => api.produk()) || produk;
  showBayar(o.kode);
  isiPilihan();
});

/* ===== Pohon Saya ===== */
function updateBadge(){
  const n = pesanan.length; $("nSaya").textContent = n; $("nSaya").hidden = n === 0;
}
async function muatSaya(){
  if (!user) { pesanan = []; updateBadge(); return; }
  const r = await jalankan(() => api.saya());
  if (r) pesanan = r;
  updateBadge();
}
function renderSaya(){
  if (!user) {
    $("sayaIsi").innerHTML = `<div class="kosong" style="padding:60px 0;text-align:center;color:var(--abu)">🔒 Masuk dengan Google untuk melihat pohon dan pesanan Anda.<br><br><span id="gbtn3"></span></div>`;
    tombolMasuk($("gbtn3")); return;
  }
  if (!pesanan.length) {
    $("sayaIsi").innerHTML = `<div class="kosong" style="padding:60px 0;text-align:center;color:var(--abu)">Belum ada adopsi atau pesanan 🌱<br><br><a class="btn btn-hijau" href="#katalog">Lihat Katalog</a></div>`;
    return;
  }
  const pohon = pesanan.filter(x => x.tipe === "pohon"), bibit = pesanan.filter(x => x.tipe === "bibit");
  let html = "";
  if (pohon.length) {
    html += `<h2 class="sec">🌳 Pohon yang Saya Adopsi</h2><div class="pohonku">` + pohon.map(x => {
      const pct = Math.min(100, Math.round(x.bulan / x.totalBulan * 100)), siap = x.bulan >= x.totalBulan;
      return `<div class="kartu-saya">
        <div class="atas"><div class="em">${esc(x.emoji)}</div>
          <div><b>${esc(x.namaPohon || x.nama)}</b><br><span class="meta">${esc(x.nama)} · ${esc(x.lokasi)}</span><br>
          <span class="kode">${esc(x.kode)}</span> <span class="status ${x.statusBayar === "Lunas" && x.status === "Dikirim" ? "ok" : ""}">${esc(statusTampil(x))}</span></div></div>
        <div class="progres"><i style="width:${pct}%"></i></div>
        <div class="meta">Bulan ke-${x.bulan} dari ${x.totalBulan} (${pct}%)</div>
        <ul class="linimasa">${x.linimasa.slice().reverse().map(l => `<li>${esc(l.ikon)} <b>Bulan ${l.bulan}</b> — ${esc(l.teks)}</li>`).join("")}</ul>
        <div class="aksi">
          ${!bayarOk(x) ? `<button class="btn btn-utama btn-kecil" data-act="bayar" data-kode="${esc(x.kode)}">💳 Bayar Sekarang</button>`
            : x.status === "Dikirim" ? `<button class="btn btn-abu btn-kecil" disabled>Panen sudah dikirim</button>`
            : siap ? `<button class="btn btn-utama btn-kecil" data-act="panen" data-kode="${esc(x.kode)}">🧺 Panen &amp; Kirim</button>`
            : `<button class="btn btn-hijau btn-kecil" data-act="bulan" data-kode="${esc(x.kode)}">⏭ Simulasi bulan berikutnya</button>`}
          <button class="btn btn-abu btn-kecil" data-act="qr" data-kode="${esc(x.kode)}">QR Code</button>
          ${!bayarOk(x) ? "" : `<button class="btn btn-abu btn-kecil" data-act="kuesioner">📝 Kuesioner</button>`}
        </div></div>`;
    }).join("") + `</div>`;
  }
  if (bibit.length) {
    html += `<h2 class="sec">🌱 Pesanan Bibit</h2><div class="scroll-x"><table class="tabel"><thead><tr><th>Kode</th><th>Bibit</th><th>Jumlah</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead><tbody>` +
      bibit.map(x => `<tr><td>${esc(x.kode)}</td><td>${esc(x.emoji)} ${esc(x.nama)}</td><td>${x.qty}</td><td>${rupiah(x.total)}</td><td><span class="status">${esc(statusTampil(x))}</span></td>
        <td>${!bayarOk(x) ? `<button class="btn btn-utama btn-kecil" data-act="bayar" data-kode="${esc(x.kode)}">Bayar</button>` : `<button class="btn btn-abu btn-kecil" data-act="kuesioner">📝 Kuesioner</button>`}</td></tr>`).join("") + `</tbody></table></div>`;
  }
  $("sayaIsi").innerHTML = html;
}
async function majuBulan(kode){
  const o = await jalankan(() => api.maju(kode)); if (!o) return;
  ganti(o); renderSaya(); toast("Foto bulan ke-" + o.bulan + " diterima 📷");
}
async function panen(kode){
  const o = await jalankan(() => api.panen(kode)); if (!o) return;
  ganti(o); renderSaya(); toast("Panen dikirim ke rumah Anda 🚚");
}
function showQR(kode){
  const x = pesanan.find(o => o.kode === kode); if (!x) return;
  showModal(`<div class="tengah"><h2>QR Code Pohon</h2>
    <p>${esc(x.namaPohon || x.nama)} · ${esc(x.lokasi)}</p>
    <div class="qr" id="qrBox"></div>
    <p><b>${esc(x.kode)}</b><br>Petani: ${esc(x.petani)}</p>
    <p class="meta">Pindai untuk melihat asal-usul pohon ini.</p><br>
    <button class="btn btn-abu" style="width:100%" data-act="tutup">Tutup</button></div>`);
  const teks = `AdopsiPohon|${x.kode}|${x.nama}|${x.lokasi}|${x.petani}`;
  try {
    if (typeof QRCode === "undefined") throw 0;
    new QRCode($("qrBox"), {text:teks, width:180, height:180});
  } catch { $("qrBox").innerHTML = `<div class="kode" style="padding:16px;border:2px dashed #a5d6a7;border-radius:12px">${esc(teks)}</div>`; }
}

/* ===== Kelola produk (admin) ===== */
const tipeBaru = () => document.querySelector('input[name="btipe"]:checked').value;
function syncBaru(){
  syncSeg("segBaru");
  const pohon = tipeBaru() === "pohon";
  document.querySelectorAll(".kolPohon").forEach(e => e.hidden = !pohon);
  document.querySelectorAll(".kolBibit").forEach(e => e.hidden = pohon);
  $("lStok").textContent = pohon ? "Jumlah slot pohon" : "Stok bibit";
}
document.querySelectorAll('input[name="btipe"]').forEach(r => r.addEventListener("change", syncBaru));

$("fBaru").addEventListener("submit", async e => {
  e.preventDefault();
  const tipe = tipeBaru();
  const nama = $("bNama").value.trim(), jenis = $("bJenis").value.trim();
  const harga = parseInt($("bHarga").value), stok = parseInt($("bStok").value);
  if (nama.length < 3) return toast("Nama produk minimal 3 karakter");
  if (!jenis) return toast("Isi jenis buah");
  if (!(harga >= 1000)) return toast("Harga minimal Rp1.000");
  if (!(stok >= 1)) return toast("Stok minimal 1");
  const item = {tipe, nama, jenis, emoji:$("bEmoji").value, harga, stok, desc:$("bDesk").value.trim()};
  if (tipe === "pohon") {
    const lokasi = $("bLokasi").value.trim(), petani = $("bPetani").value.trim();
    const bulan = parseInt($("bBulan").value), kg = parseInt($("bKg").value);
    if (!lokasi || !petani) return toast("Isi lokasi dan petani mitra");
    if (!(bulan >= 1) || !(kg >= 1)) return toast("Estimasi panen dan hasil harus diisi");
    Object.assign(item, {lokasi, petani, bulan, kg});
  } else {
    const tinggi = parseInt($("bTinggi").value);
    if (!(tinggi >= 5)) return toast("Isi tinggi bibit");
    item.tinggi = tinggi;
  }
  const ok = await jalankan(async () => { await api.tambah(item); return true; });
  if (!ok) return;
  produk = await jalankan(() => api.produk()) || produk;
  $("fBaru").reset(); syncBaru(); renderKelola();
  toast(`${tipe === "pohon" ? "Pohon" : "Bibit"} ditambahkan ke katalog ✅`);
});
function renderKelola(){
  syncBaru();
  $("kTabel").innerHTML = produk.slice().reverse().map(p => `<tr>
    <td>${esc(p.emoji)} ${esc(p.nama)}</td><td>${p.tipe === "pohon" ? "Pohon" : "Bibit"}</td><td>${rupiah(p.harga)}</td>
    <td><span class="stok"><button data-act="stok" data-id="${p.id}" data-d="-1" aria-label="Kurangi">−</button>${p.stok}<button data-act="stok" data-id="${p.id}" data-d="1" aria-label="Tambah">+</button></span></td>
    <td><button class="btn btn-abu btn-kecil" data-act="hapus" data-id="${p.id}">Hapus</button></td></tr>`).join("");
}
function konfirmasi(teks, aksi, data){
  showModal(`<div class="tengah"><h2>Konfirmasi</h2><p>${esc(teks)}</p><br>
    <button class="btn btn-utama" data-act="${aksi}" ${data}>Ya, lanjutkan</button>
    <button class="btn btn-abu" data-act="tutup">Batal</button></div>`);
}
if (REMOTE) $("btnReset").hidden = true;
else $("btnReset").onclick = () => konfirmasi("Kembalikan semua data demo ke contoh awal? Produk baru dan semua adopsi akan terhapus.", "reset", "");

/* ===== Delegasi klik ===== */
document.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const id = Number(el.dataset.id), kode = el.dataset.kode;
  switch (el.dataset.act) {
    case "detail": showDetail(id); break;
    case "adopsi": pilihId = id; closeModal(); location.hash = "#adopsi"; if (location.hash === "#adopsi") route(); break;
    case "tutup": closeModal(); break;
    case "bulan": majuBulan(kode); break;
    case "panen": panen(kode); break;
    case "qr": showQR(kode); break;
    case "bayar": showBayar(kode); break;
    case "sudahbayar": sudahBayar(kode); break;
    case "kuesioner": showKuesioner(); break;
    case "masukdemo": masukDemo(); break;
    case "keluar": keluarAkun(); break;
    case "stok": { await jalankan(() => api.stok(id, Number(el.dataset.d))); produk = await jalankan(() => api.produk()) || produk; renderKelola(); break; }
    case "hapus": konfirmasi("Hapus produk ini dari katalog?", "hapusya", `data-id="${id}"`); break;
    case "hapusya": { await jalankan(() => api.hapus(id)); produk = await jalankan(() => api.produk()) || produk; closeModal(); renderKelola(); toast("Produk dihapus"); break; }
    case "reset": localStorage.removeItem("ap_produk"); localStorage.removeItem("ap_pesanan"); produk = await lokal.produk(); pesanan = []; updateBadge(); closeModal(); renderKelola(); toast("Data demo dikembalikan ke contoh"); break;
  }
});

/* ===== Animasi beranda ===== */
const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add("tampil"); io.unobserve(en.target); } }), {threshold:.15});
document.querySelectorAll(".muncul").forEach(el => io.observe(el));
const hit = new IntersectionObserver(es => es.forEach(en => {
  if (!en.isIntersecting) return;
  const el = en.target, akhir = parseFloat(el.dataset.hitung), des = +el.dataset.desimal, t0 = performance.now();
  (function tick(now){
    const p = Math.min((now - t0) / 1400, 1);
    el.textContent = (akhir * (1 - Math.pow(1 - p, 3))).toFixed(des).replace(".", ",");
    if (p < 1) requestAnimationFrame(tick);
  })(t0);
  hit.unobserve(el);
}), {threshold:.6});
document.querySelectorAll("[data-hitung]").forEach(el => hit.observe(el));

/* ===== Mulai ===== */
(async function mulai(){
  pulihUser(); renderAuth(); initGoogle();
  $("kGrid").innerHTML = `<div class="muat">Memuat katalog…</div>`;
  try { produk = await api.produk(); }
  catch (e) { produk = clone(SEED); toast("⚠️ Gagal terhubung ke Google Sheets, menampilkan data contoh"); }
  await muatSaya();
  route();
})();
