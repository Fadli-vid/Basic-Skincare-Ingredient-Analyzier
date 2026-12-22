# Basic Skincare Ingredient Analyzer — Advance Analysis (v6.0 Evidence-Based)

Aplikasi web analisis komposisi skincare (*Facewash*, *Moisturizer*, dan *Sunscreen*) berbasis **Next.js 16 (App Router + Turbopack)**, **Prisma + PostgreSQL**, **Mesin Skor Deterministik V6**, dan **AI Hybrid Analyzer** yang kini terintegrasi penuh dengan **30 sumber jurnal/regulasi resmi** serta **61 aturan klinis ter-resolusi**.

---

## Pembaruan Utama pada Branch `Advance-Analysis` (v6.0)

Pembaruan ini mengubah sistem analisis dari aturan generik menjadi **Sistem Analisis Berbasis Bukti (*Evidence-Based*)** lintas 5 fase implementasi:

### 1. Basis Bukti Klinis & Regulasi di PostgreSQL
- **Arsip 2-Lapis Tervalidasi (`prisma/data/clinical-evidence/`):**
  - **12 file Lapisan 1 (*Micro-Evidence Cards*):** 30 sumber primer/pendukung (*PerBPOM RI 25/2025*, *EU 2023/1545*, *EU 1223/2009*, *SCCS NoG 12th Rev*, *AAD 2024*, *ESSCA 2026*, *Matta JAMA 2020*, *Refsum 2026*, *Bozzo 2011*, *Batubara 2026*, *Pediatrics 2025*, *CIR*, *IFSI 2017*, dll.).
  - **1 file Lapisan 2 (`master_resolved_rules.json`):** 61 aturan final siap-eksekusi (`32 HARD_GATE`, `17 SAFETY_WARNING`, `12 CLINICAL_GUIDANCE`) dan 15 log resolusi konflik (`CR-01`–`CR-15`).
- **Model Database Baru (`prisma/schema.prisma`):** `ClinicalReference`, `ClinicalRuleRecord`, dan `ClinicalConflictLog` yang diisi melalui skrip idempoten `prisma/seed-clinical-evidence.ts` dan di-cache di memori server (TTL 5 menit + *auto-invalidate* saat diubah Admin).

### 2. Upgrade Profil Kulit 10 Parameter (*Backward-Compatible*)
- **Pemisahan Status Kehamilan vs Menyusui:** 4 pilihan eksplisit (`NONE`, `PREGNANT`, `NURSING`, `BOTH`) yang tetap sinkron dengan `isPregnantOrNursing`.
- **Kondisi Klinis Tambahan:** checkbox opsional untuk **Riwayat Eksim / Dermatitis Atopik / Rosacea** (`hasBarrierCondition`) dan **Penggunaan Obat Jerawat Resep Dokter** (`usingPrescriptionAcneMed`).
- **Quick Allergy Chips (EU 2023/1545 & ESSCA 2026):** 8 chip alergen umum (*Fragrance/Parfum*, *Essential Oils*, *MCI/MI*, *Formaldehyde Releasers*, *Propolis*, *Lanolin*, *Chemical UV Filter*, *Alcohol Denat*) yang otomatis mengekspansi pemindaian ke 80+ turunan INCI terkait.
- **Stratifikasi 4 Zona Usia Otomatis:** `<3`, `<6`, `<12`, `12–17`, dan `≥18` tahun.

### 3. Sistem Cepat V6 (0 Token AI) & Perbaikan 8 Bug Audit
- **Evaluator 61 Aturan Deterministik (`src/lib/clinicalEvidence/`):**
  - **Pemisahan Yurisdiksi BPOM RI:** bahan terlarang mutlak Lampiran V (*Hydroquinone*, *Mercury*, *Tretinoin*, *Lilial*, *2-Chloroacetamide*, dll.) mengunci `safetyScore = 0`, sedangkan **Status Obat / Non-Kosmetik BPOM** (*Azelaic Acid*, *Benzoyl Peroxide*, *Adapalene*) ditampilkan sebagai peringatan tegas terpisah tanpa disamakan dengan racun.
  - **Khusus Sediaan Bilas (*Rinse-Off Only*):** memblokir `MCI/MI`, *Zinc Pyrithione*, *Phenoxyisopropanol*, dll. pada *Moisturizer/Sunscreen* (`HARD_GATE`), sambil mengizinkan bersyarat di *Facewash*.
  - **Katalog 35 UV Filter Resmi Lampiran IV BPOM (`uvFilterCatalog.ts`):** membedakan *Mineral*, *Kimia Modern*, dan *Kimia Lama* (+ cek *Broad-Spectrum*, *Oxybenzone*, List A EAS, dan risiko inhalasi *spray/powder*).
  - **Klarifikasi Alergen & Anti *Fear-Mongering* (`allergenGroups.ts`):** menandai sensitiser tinggi (*Fragrance* 13,8%, *MCI/MI* 5,52%, *Propolis* 5,47%) dan menyertakan fakta ilmiah bahwa **Paraben** resmi BPOM memiliki alergi sangat rendah (`0,81%`, ESSCA 2026).
  - **Red-Flag Rujukan Medis SpKK (`AAD 2024` / `SCCS NoG`):** eskalasi non-penalti untuk jerawat parah/nodulokistik, kehamilan dengan jerawat aktif, paparan hidrokuinon, atau eksim/rosacea flare akut.
- **Perbaikan 8 Bug Audit di `scoringEngine.ts` & Rekomendasi:**
  - Menyimpan `canonicalName` & `positionIndex` (`#1..#N`).
  - Normalisasi string `primaryFocus` lama pada profil pengguna.
  - Perbaikan bug `allergies` (koma kosong, *case-insensitive*, pengecekan pada `unknownIngredients`, dan ekspansi grup EU).
  - Aktivasi penalti terkalibrasi untuk `safeForSensitive === false`.
  - Kalibrasi `comedogenicRating === 2` sesuai `CR-12` (*dose-response*).
  - Eksekusi aturan `MasterRuleset` yang sebelumnya pasif (`uvFilter: DILARANG` di *Facewash*, `moistMedium: DILARANG`, `moistHeavy: WAJIB`) dan pembatasan bonus pelembap khusus *leave-on*.
  - Pengambilan `userProfile` langsung dari sesi server di `/api/analyze/recommendations` dan pengecualian produk `safetyScore <= 0` di tab *Sesuai Tipe Kulitmu*.

### 4. AI Hybrid V6 (*Selective Evidence Injection*, Hemat Token 90%, Anti-Bypass)
- **3-Tier Ingredient Context (`aiHybridHelpers.ts`):** bahan `BASIC` inert diringkas 1 baris, bahan Tier 2 dibatasi 60 kata, dan bahan pemicu/Tier 1 dibatasi 150 kata — memangkas ukuran konteks 22 bahan nyata dari **~48.272 token** menjadi **~4.971 token** (**hemat 90%**).
- **Selective Evidence Injection:** hanya menyuntikkan direktif aturan yang benar-benar terpicu + maks 4 snippet sumber terverifikasi + aturan anti-halusinasi sitasi.
- **Penutupan Celah Keamanan:** `validateAdjustments()` kini memblokir 100% upaya pemulihan poin terhadap flag `HARD_GATE` / *immutable* (termasuk perbaikan bug `"toksik"` vs `"toxic"` dan kunci `hasImmutableZeroLock`).
- **Sinkronisasi `formulationFocus`:** override fokus oleh AI otomatis menghitung ulang `matchFlags` dan `matchScore`.

### 5. Penyelarasan Deep Research
- Guardrail regulasi RI & konsensus 30 jurnal disuntikkan ke `/api/admin/deep-research` tanpa mematikan sumber luar (*CIR*, *CosIng*, *INCIDecoder*, *PubMed*, dll.).
- Pembersihan typo default sumber di `/admin/pusat-ai/deepresearch` & database `AIPromptConfig` serta tombol reset 1-klik ke standar 30 jurnal & BPOM.

### 6. UI Transparansi Ilmiah & Panel Admin Referensi Klinis
- **UI Hasil Analisis (`ClinicalEvidencePanels.tsx`, `SingleAnalyzerHasil.tsx`, `SingleAnalyzerHasil2.tsx`):**
  - Badge sitasi klikable di setiap flag & ringkasan AI → membuka modal detail sumber (penulis, tahun, tier bukti, ringkasan klinis, keterbatasan, tautan DOI).
  - Panel **🇮🇩 Status Regulasi BPOM RI**, Kartu **☀️ Profil Filter UV**, Kartu **🧪 Alergen Kontak & Fakta Paraben**, Kotak **🩺 Rujukan Medis SpKK**, footer profil 10 parameter, catatan transparansi label INCI, serta penguncian status rekomendasi maksimal `BOLEH_DICOBA` untuk kulit sensitif/eksim/rosacea.
- **Panel Admin Baru (`/admin/pusat-ai/referensi` & `/api/admin/clinical-references`):**
  - 3 tab (**30 Sumber Jurnal**, **61 Aturan Klinis**, **15 Log Konflik**), paginasi maks 10/halaman, pencarian *debounce* 0,5 detik, filter pilar/tier, toggle aktif/nonaktif, dan tambah/edit referensi dengan *auto-reset cache* server.

---

## Menjalankan Proyek & Verifikasi

```bash
# 1. Sinkronisasi skema & generate Prisma Client
npx prisma db push
npx prisma generate

# 2. Seed 30 referensi, 61 aturan klinis, & 15 log konflik ke PostgreSQL
npx tsx prisma/seed-clinical-evidence.ts

# 3. Jalankan pengujian otomatis (Sistem Cepat V6 & AI Hybrid V6)
npx tsx scripts/test-scoring-v6.ts
npx tsx scripts/test-ai-hybrid-v6.ts

# 4. Jalankan server development
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) di browser.

---

## Repositori GitHub

```bash
git clone https://github.com/alfarezaung762-bot/Basic-Skincare-Ingredient-Analyzier.git
git checkout Advance-Analysis
```
