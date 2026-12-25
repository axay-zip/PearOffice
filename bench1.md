# PearOffice v0.2.1 — Benchmark & Stress Test Report (`bench1.md`)

Date: 2026-12-25 · Runtime: Node.js `v26.15.1` · Platform: Windows x64 · Native Shell: Tauri v2 (`7.39 MB`) · Fonts indexed: `122`

---

## Summary

| Check | Result |
|---|---|
| Cold server startup (incl. 122 system fonts) | **126.0 ms** |
| Idle memory after startup | **62.2 MB RSS** (`11.6 MB` heap) |
| HTTP flood (200 reqs, 25 concurrent) | **1,560.8 req/s**, **0 errors**, p50 **14.9 ms**, p99 **35.1 ms** |
| All 44 templates generated (DOCX + PPTX + XLSX) | **48.1 ms** total (~1.09 ms / template) |
| 12 concurrent `x2t.exe` conversions (`MAX_CONCURRENT_CONVERTS = 2`) | **4.24 s** total, **0 errors**, `0` leaked docs after close |
| Large DOCX (1,500 paragraphs) | Open **594 ms**, Save **1,002 ms** (`201` / `200`) |
| Large PPTX (50 slides) | Open **709 ms**, Save **142 ms** (`201` / `200`) |
| Large XLSX (2,000 rows w/ formulas) | Open **633 ms**, Save **170 ms** (`201` / `200`) |
| PID-safe temp cleanup | `liveProtected: true`, `deadDetectable: true` |

---

## 1. Engine Asset Transfer (Raw vs Gzip vs ETag `304`)

Adding `gzip` compression (level 5) + `ETag` / `Cache-Control: private, max-age=86400` in `src/server/app.mjs` dramatically reduced engine bundle transfer size and load latency:

| Asset | Raw Size | Gzip Size | Savings | Raw Load | Gzip Load | `304` Revalidate |
|---|---:|---:|---:|---:|---:|---:|
| `word/sdk-all-min.js` | 3.52 MB | 0.65 MB | **81.4%** | 72.2 ms | **20.2 ms** | 1.57 ms |
| `word/sdk-all.js` | 29.41 MB | 4.92 MB | **83.3%** | 410.4 ms | **120.1 ms** | 5.70 ms |
| `slide/sdk-all-min.js` | 3.07 MB | 0.57 MB | **81.4%** | 49.7 ms | **16.1 ms** | 1.15 ms |
| `slide/sdk-all.js` | 29.37 MB | 4.90 MB | **83.3%** | 408.3 ms | **114.7 ms** | 1.72 ms |
| `cell/sdk-all-min.js` | 3.07 MB | 0.58 MB | **81.0%** | 48.9 ms | **15.2 ms** | 2.00 ms |
| `cell/sdk-all.js` | 33.41 MB | 5.60 MB | **83.2%** | 456.5 ms | **138.7 ms** | 1.45 ms |

- **Total cold engine payload per app:** cut from **~32–36 MB** down to **~5.5–6.2 MB** (**~83% reduction**).
- **Warm reload:** serves **`304 Not Modified`** in **1.2–5.7 ms**.

---

## 2. HTTP Concurrency Stress Test

Target routes: `/`, `/stage`, `/tables`, `/__health`, `/packages/ui-kit/shell.css` (`Accept-Encoding: gzip`).

| Metric | Value |
|---|---|
| Total requests | 200 |
| Concurrency | 25 simultaneous clients |
| Errors (`status != 200`) | **0** |
| Total wall time | **128.1 ms** |
| Throughput | **1,560.8 req/s** |
| Latency p50 | **14.86 ms** |
| Latency p95 | **33.92 ms** |
| Latency p99 | **35.09 ms** |

---

## 3. Template Generation & `x2t.exe` Conversion Stress Test

### All 44 Templates (In-Memory OOXML Generation)
- **18 Write** (`.docx`) + **14 Stage** (`.pptx`) + **12 Tables** (`.xlsx`) = **48.1 ms** total (**1.09 ms avg**).

### 12 Simultaneous Document Conversions (`MAX_CONCURRENT_CONVERTS = 2`)
Mixed burst of Write (`report`), Stage (theme 1), and Tables (template 1) fired simultaneously:

| Metric | Value |
|---|---|
| Total wall time (12 docs) | **4,243.5 ms** (~0.35 s effective throughput/doc) |
| Errors | **0** |
| Latency p50 | 2,851.9 ms (queued behind concurrency cap `2`) |
| Latency p95 / max | 4,242.6 ms |
| Open documents remaining after `DELETE` | **0** |

The queue cleanly prevents 12 parallel `x2t.exe` spawns from spiking CPU/RAM while completing every request without hangs or leaks.

---

## 4. Large Document Round-Trip Stress Test

| Workload | Input Size | Open (`x2t` → `Editor.bin`) | `Editor.bin` Size | Save (`Editor.bin` → OOXML) | Saved Size |
|---|---:|---:|---:|---:|---:|
| **DOCX — 1,500 paragraphs** | 5.3 KB | **593.9 ms** (`201`) | 0.33 MB | **1,002.1 ms** (`200`) | 0.01 MB |
| **PPTX — 50 slides** | 24.2 KB | **708.9 ms** (`201`) | 0.02 MB | **141.8 ms** (`200`) | ~4 KB |
| **XLSX — 2,000 rows + formulas** | 51.2 KB | **633.0 ms** (`201`) | 0.28 MB | **169.9 ms** (`200`) | 0.06 MB |

> **Note:** Synthetic large docs use clean minimal OOXML without embedded high-res media/fonts, so real-world decks with large images will take proportionally longer during `x2t.exe` unpacking/repacking.

---

## 5. Memory Footprint & Capacity Notes

| Phase | RSS | Heap Used |
|---|---:|---:|
| Process start | 53.2 MB | 9.6 MB |
| Server ready (122 fonts indexed) | 62.2 MB | 11.6 MB |
| Peak after serving all 6 raw+gzip engine bundles + 12 conversions | 269.3 MB | 12.5 MB |
| After closing all docs | 290.8 MB | 21.4 MB |

### Key Observation & Next Optimization Opportunities
1. **Static cache memory (~207 MB RSS delta):** Caching all **6** raw `sdk-all*.js` buffers (~102 MB) alongside their gzipped buffers in `staticCache` accounts for most of the off-heap RSS jump. **Quick win for v0.2.2:** only retain the **gzipped** buffer for compressed assets and re-read from OS page cache on the rare `identity` request — cutting server RSS back down toward **~85–95 MB** while keeping identical gzip & `304` speed.
2. **DOCX save time (1,002 ms for 1,500 paragraphs):** `x2t.exe` scans system fonts during Word conversion (faster on PPTX/XLSX at 142–170 ms). Pre-caching an `AllFonts.js` / font-cache index for `x2t.exe` is the best next lever for cutting Write save time below **400 ms**.
3. **Engine bundle size:** Even gzipped, `sdk-all.js` is ~4.9–5.6 MB per app because `sdk-all-min.js` dynamically fetches the unminified `sdk-all.js` copy. Stripping or minifying the loaded bundle (or serving only pre-compressed `.gz` assets from disk) would shrink both installer size and cold boot RAM.
4. **Concurrency headroom:** `MAX_CONCURRENT_CONVERTS = 2` is ideal for desktop laptops (prevents thrashing), with comfortable headroom up to `1,500+` static/API req/s.

---

## 6. Reliability & Security Verification Included in Run
- **PID-safe temp cleanup:** verified live-PID directory backdated 48 h is protected (`liveProtected: true`), while dead-PID directory (`999999`) is flagged for removal (`deadDetectable: true`).
- **Automated suite:** `40/40` tests passing (includes ETag, `304`, gzip, malformed URL `400`, `/__health` version, `/__shutdown` 403).
- **Orphaned `%TEMP%\pearoffice-*` cleanup:** reduced from **49 → 0** leftover folders.
- **Native executable size:** `pearoffice-tauri.exe` = **7.39 MB**.
