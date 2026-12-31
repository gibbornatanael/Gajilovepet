/* =========================================================================
   performa.js — menu "Performa" (sisi pemilik, hanya membaca)
   Tabel per karyawan: baris = tanggal, kolom = jenis pekerjaan, isi = jam
   laporan masuk. Ketuk jamnya untuk melihat foto bukti & cabang.
   Sumber: koleksi klinik/{id}/laporan yang diisi lewat lapor.html.
   Bulan mengikuti pilihan bulan di kanan atas.
   ========================================================================= */

const KLINIK_ID = 'lovepet';
const ZONA = 'Asia/Makassar';
const JUDUL = { rawat: 'Inap', infeksius: 'Infeksius' };   // supaya muat di layar HP

let db = null, fsMod = null;
let empId = null;
let bulan = null;
let docs = [];                 // laporan aktif bulan terpilih, semua karyawan
let giliran = 0;               // anti tumpang-tindih pengambilan

const q = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kosong = (pesan) => `<div class="empty">${pesan}</div>`;

/* Waktu server didahulukan (jam HP karyawan bisa salah setel) */
const msLapor = (d) => (d.waktu && d.waktu.toMillis) ? d.waktu.toMillis() : (d.dibuatMs || 0);
const jam = (d) => msLapor(d)
  ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: ZONA }).format(msLapor(d))
  : '—';
const hariDari = (iso) => new Date(iso + 'T12:00:00');
const namaHari = (iso) => hariDari(iso).toLocaleDateString('id-ID', { weekday: 'short' });
const tglPanjang = (iso) => hariDari(iso).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function karyawanDaftar() {
  const semua = window.LovePet ? window.LovePet.daftarKaryawan() : [];
  const ada = new Set(docs.map((d) => d.empId));
  return semua.filter((e) => e.aktif !== false || ada.has(e.id));
}
function namaCabang(k) {
  const st = window.LovePet && window.LovePet.ambilState();
  return (st && st.cabang && st.cabang[k]) || k || '—';
}

async function segarkan(periode) {
  if (periode) bulan = periode;
  if (!q('#view-performa') || !bulan) return;
  q('#perfmBulan').textContent = labelPeriode(bulan);
  if (!db) {
    q('#perfmOrang').innerHTML = '';
    q('#perfmIsi').innerHTML = kosong('Menu ini butuh sinkronisasi cloud aktif. Masuk ke akun di Setting → Akun &amp; Sinkronisasi.');
    return;
  }
  const ini = ++giliran;
  q('#perfmIsi').innerHTML = kosong('Memuat laporan…');
  try {
    const snap = await fsMod.getDocs(fsMod.query(
      fsMod.collection(db, 'klinik', KLINIK_ID, 'laporan'),
      fsMod.where('tanggal', '>=', bulan + '-01'),
      fsMod.where('tanggal', '<=', bulan + '-31'),
    ));
    if (ini !== giliran) return;
    docs = snap.docs.map((d) => d.data()).filter((d) => d.status === 'aktif');
  } catch (e) {
    if (ini !== giliran) return;
    q('#perfmOrang').innerHTML = '';
    q('#perfmIsi').innerHTML = kosong('Gagal mengambil laporan: ' + esc(e.message));
    return;
  }
  gambar();
}

function gambar() {
  const daftar = karyawanDaftar();
  const jumlah = {};
  docs.forEach((d) => { jumlah[d.empId] = (jumlah[d.empId] || 0) + 1; });
  daftar.sort((a, b) => (jumlah[b.id] || 0) - (jumlah[a.id] || 0) || String(a.nama).localeCompare(String(b.nama)));
  if (!daftar.some((e) => e.id === empId)) empId = daftar.length ? daftar[0].id : null;

  q('#perfmOrang').innerHTML = daftar.map((e) =>
    `<button type="button" class="perfm-nama${e.id === empId ? ' is-active' : ''}" data-emp="${esc(e.id)}" aria-pressed="${e.id === empId}">
      <span>${esc(e.nama)}</span><b>${jumlah[e.id] || 0}</b></button>`).join('');

  const orang = daftar.find((e) => e.id === empId);
  if (!orang) { q('#perfmIsi').innerHTML = kosong('Belum ada karyawan.'); return; }

  const punya = docs.filter((d) => d.empId === empId).sort((a, b) => msLapor(a) - msLapor(b));
  if (!punya.length) {
    q('#perfmIsi').innerHTML = kosong(`${esc(orang.nama)} belum melapor di ${esc(labelPeriode(bulan))}.`);
    return;
  }

  const banyak = (id) => punya.filter((d) => d.kategori === id).length;
  const kolom = KOMPONEN.filter((k) => banyak(k.id)).sort((a, b) => banyak(b.id) - banyak(a.id));
  const tanggal = Array.from(new Set(punya.map((d) => d.tanggal))).sort();
  const sel = (tgl, kat) => punya.map((d) => (d.tanggal === tgl && d.kategori === kat)
    ? tombol(d) : '').join('')
    || '<span class="perfm-nihil">·</span>';

  q('#perfmIsi').innerHTML = `
    <div class="card">
      <div class="card-head">
        <h2>${esc(orang.nama)} <span class="chip">${esc(orang.role || '')}</span></h2>
        <p class="muted">${punya.length} laporan di ${tanggal.length} hari · jam = saat laporan masuk (WITA). Ketuk foto untuk memperbesar.</p>
      </div>
      <div class="table-scroll">
        <table class="tbl perfm-tbl">
          <thead><tr><th>Tanggal</th>${kolom.map((k) => `<th><i>${k.ikon || ''}</i>${esc(JUDUL[k.id] || k.label)}</th>`).join('')}</tr></thead>
          <tbody>${tanggal.map((t) => `<tr${hariDari(t).getDay() === 0 ? ' class="perfm-minggu"' : ''}>
            <td><b>${Number(t.slice(8))}</b><small>${namaHari(t)}</small></td>
            ${kolom.map((k) => `<td><div class="perfm-sel">${sel(t, k.id)}</div></td>`).join('')}
          </tr>`).join('')}</tbody>
          <tfoot><tr><td>Total</td>${kolom.map((k) => `<td class="num">${banyak(k.id)}×</td>`).join('')}</tr></tfoot>
        </table>
      </div>
    </div>`;
}

/* foto bukti kecil + jam; tanpa foto (sudah > 90 hari) tinggal jamnya */
function tombol(d) {
  const i = docs.indexOf(d);
  return d.foto
    ? `<button type="button" class="perfm-thumb" data-i="${i}"><img src="${esc(d.foto)}" alt="Foto bukti" loading="lazy" decoding="async"><span>${jam(d)}</span></button>`
    : `<button type="button" class="perfm-jam" data-i="${i}">${jam(d)}</button>`;
}

function bukaFoto(d) {
  if (!d) return;
  const k = KOMPONEN.find((x) => x.id === d.kategori);
  q('#perfmFotoJudul').textContent = `${k ? k.label : d.kategori} · ${jam(d)}`;
  q('#perfmFotoKet').textContent = `${tglPanjang(d.tanggal)} · ${namaCabang(d.cabang)}`;
  q('#perfmFotoIsi').innerHTML = d.foto
    ? `<img src="${esc(d.foto)}" alt="Foto bukti">`
    : kosong('Foto sudah dihapus otomatis (lebih dari 90 hari).');
  q('#perfmFoto').showModal();
}

function pasang() {
  if (!q('#view-performa')) return;
  q('#perfmOrang').addEventListener('click', (e) => {
    const b = e.target.closest('[data-emp]');
    if (b) { empId = b.dataset.emp; gambar(); }
  });
  q('#perfmIsi').addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (b) bukaFoto(docs[Number(b.dataset.i)]);
  });
  q('#perfmFoto').addEventListener('click', (e) => {
    if (e.target === e.currentTarget || e.target.closest('[data-tutup]')) e.currentTarget.close();
  });
}

function sambung() {
  const C = window.CLOUD;
  if (!C || !C.aktif || !C.db) return;
  db = C.db; fsMod = C.fsMod;
  if (q('#view-performa.is-active')) segarkan();
}

window.Performa = { segarkan };
pasang();
document.addEventListener('cloud-siap', sambung);
/* app.js bisa sudah membuka #performa sebelum modul ini dievaluasi */
bulan = q('#periodeSelect') && q('#periodeSelect').value;
sambung();
if (!db && q('#view-performa.is-active')) segarkan();
