# Sebutir Jadi Seratus

Video bisu 84 s (2520 frame, 30 fps, 1080x1920; ekspor 2K 1440x2560): kartu 2D bean-head di dunia 3D Arab klasik,
Remotion + three.js. Rancangan: `docs/SCRIPT.md`. Aturan gaya: `docs/SKILL.md`.

## Peta file (`src/videos/telur/`)
| File | Isi |
|---|---|
| `story.ts` | 19 adegan: kamera, posisi aktor, crossfade, DOF, langit adegan 8. Murni angka. |
| `layout.ts` | Koordinat tiga lokasi, tinggi lantai/kursi/meja/panggung. |
| `build.ts` | Rumah (dinding depan terbuka), jalan kampung, istana, singgasana, kurma, penyingkir penghalang. |
| `cast.ts` | Kartu karakter, koreografi, kerumunan, telur 3D, bayangan kontak. |
| `world.ts` | Langit, matahari/bulan, awan, perakitan panggung, crossfade. |
| `lights.ts` `shade.ts` `cardshade.ts` | Cahaya siang/emas, toon dua tingkat, pencahayaan kartu. |
| `ink.ts` `lensblur.ts` `grade.ts` | Tinta, DOF terkunci pada karakter, bloom hangat, tone map, grade. |
| `Telur.tsx` | Komposisi Remotion. |

## Perintah
```
npm install
npm run check:story   # uji aturan kamera SCRIPT.md (jarak >= 6 m, push <= 8%, lebar aman, dst)
npm run typecheck
npm start             # Remotion Studio
npm run still         # satu still pratinjau
```
GitHub Actions -> **Render Telur Short** -> Run workflow:
1. Centang `stills_only` dulu untuk cek tampilan (20 still).
2. Lalu jalankan penuh: 12 potongan x 210 frame paralel, digabung `ffmpeg -c copy`, diverifikasi 2520 frame tanpa audio.

Catatan: runner tanpa GPU memakai WebGL perangkat lunak (`--gl=swangle`), jadi lambat; timeout tiap potongan 350 menit.
