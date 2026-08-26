/**
 * Kategori videolarını "bumerang" (ileri → geri → ileri …) hâline getirir.
 *
 * NEDEN DOSYAYA PİŞİRİYORUZ: tarayıcılar videoyu geri oynatamaz. currentTime'ı
 * geriye sarmak tek seçenek gibi görünse de her adımda en yakın keyframe'den
 * çözüm gerektirdiği için görüntü pratikte donuk kalır. İleri+ters birleştirilmiş
 * tek dosyayı normal `loop` ile oynatmak hem kusursuz akıcı hem bedava.
 *
 * Kaynak videolar Crystal projesinden okunur, çıktı Supabase 'media' kovasına
 * yüklenir ve ilgili kategorinin cover_video alanı güncellenir.
 *
 * Kullanım:  node scripts/make-boomerang-videos.mjs [slug]     (varsayılan: crystal-restaurant)
 * Gereksinim: ffmpeg PATH'te olmalı.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { adminClient } from './supabase-admin.mjs'

const SLUG = process.argv[2] ?? 'crystal-restaurant'
const SRC_DIR = 'C:/Users/PC/Desktop/Crystal/public/video'
const OUT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'boomerang-'))

/** Kategori adı → kaynak video dosyası (uzantısız). */
const SOURCE_BY_CATEGORY = {
  'Türkische Küche': 'cuisine-turk',
  'Iranische Küche': 'cuisine-iran',
  'Afghanische Küche': 'cuisine-afgan',
  Pizza: 'cuisine-pizza',
}

function frameCount(file) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-count_frames',
     '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', file],
    { encoding: 'utf8' },
  )
  return parseInt(out.trim(), 10)
}

/**
 * İleri + ters birleşimi; dönüş noktalarındaki yinelenen kareler atılır:
 *   ileri = kare 0..n-1
 *   geri  = kare n-2..1   (son kare ileriyle, ilk kare bir sonraki turla çakışmasın)
 * Böylece hem ortadaki dönüşte hem loop başında takılma olmaz.
 */
function buildBoomerang(src, out) {
  const n = frameCount(src)
  // reverse çıktısı: index 0 = son kare (ileri ile aynı), index n-1 = ilk kare.
  // 1..n-2 aralığını alırsak her iki dönüşte de yineleme olmaz.
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel', 'error',
      '-i', src,
      '-filter_complex',
      `[0:v]split[fwd][tmp];` +
        `[tmp]reverse,trim=start_frame=1:end_frame=${n - 1},setpts=PTS-STARTPTS[rev];` +
        `[fwd][rev]concat=n=2:v=1:a=0[v]`,
      '-map', '[v]',
      '-an',
      '-c:v', 'libx264',
      '-preset', 'slow',
      '-crf', '24',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      out,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  return n
}

const admin = adminClient()

const { data: business, error: bErr } = await admin
  .from('businesses')
  .select('id,name,owner_id,slug')
  .eq('slug', SLUG)
  .single()
if (bErr || !business) throw new Error(`İşletme bulunamadı: ${SLUG}`)

const { data: cats, error: cErr } = await admin
  .from('categories')
  .select('id,name,cover_video')
  .eq('business_id', business.id)
  .order('sort_order')
if (cErr) throw new Error(cErr.message)

console.log(`▸ ${business.name} (${SLUG}) — ${cats.length} kategori\n`)

for (const cat of cats) {
  const base = SOURCE_BY_CATEGORY[cat.name]
  if (!base) {
    console.log(`  – ${cat.name}: kaynak eşleşmesi yok, atlandı`)
    continue
  }
  const src = path.join(SRC_DIR, `${base}.mp4`)
  if (!fs.existsSync(src)) {
    console.log(`  ! ${cat.name}: ${src} yok, atlandı`)
    continue
  }

  const out = path.join(OUT_DIR, `${base}-boomerang.mp4`)
  const n = buildBoomerang(src, out)

  const buf = fs.readFileSync(out)
  const storagePath = `${business.owner_id}/covers/${base}-boomerang.mp4`
  const { error: upErr } = await admin.storage.from('media').upload(storagePath, buf, {
    cacheControl: '3600',
    upsert: true,
    contentType: 'video/mp4',
  })
  if (upErr) throw new Error(`upload ${storagePath}: ${upErr.message}`)

  const { data: pub } = admin.storage.from('media').getPublicUrl(storagePath)
  const { error: updErr } = await admin
    .from('categories')
    .update({ cover_video: pub.publicUrl })
    .eq('id', cat.id)
  if (updErr) throw new Error(`update ${cat.name}: ${updErr.message}`)

  const mb = (b) => (b / 1024 / 1024).toFixed(2) + ' MB'
  console.log(
    `  ✓ ${cat.name}: ${n} kare → ${n * 2 - 2} kare | ${mb(fs.statSync(src).size)} → ${mb(buf.length)}`,
  )
}

fs.rmSync(OUT_DIR, { recursive: true, force: true })
console.log('\n✓ Bitti.')
