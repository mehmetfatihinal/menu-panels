/**
 * Bir işletmenin kategori kapak medyasını (sol sayfadaki büyük görsel/video)
 * yerel bir klasöre indirir.
 *
 * Kullanım:
 *   node scripts/download-covers.mjs <slug> <hedef-klasör>
 * Örnek:
 *   node scripts/download-covers.mjs crystal-eis "C:/Users/PC/Desktop/crystal-eis-kapaklar"
 *
 * Dosyalar menüdeki sırayla "01-eis.webp" gibi okunaklı adlarla kaydedilir.
 */
import fs from 'node:fs'
import path from 'node:path'
import { adminClient } from './supabase-admin.mjs'

const SLUG = process.argv[2]
const DEST = process.argv[3]
if (!SLUG || !DEST) {
  console.error('Kullanım: node scripts/download-covers.mjs <slug> <hedef-klasör>')
  process.exit(1)
}

/** Kategori adını dosya adına uygun hâle getirir. */
function safeName(s) {
  const map = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', ı: 'i', ş: 's', ğ: 'g', ç: 'c' }
  return s
    .toLowerCase()
    .replace(/[äöüßışğç]/g, (c) => map[c] ?? c)
    .replace(/&/g, 'und')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const admin = adminClient()

const { data: business, error: bErr } = await admin
  .from('businesses')
  .select('id,name,slug')
  .eq('slug', SLUG)
  .single()
if (bErr || !business) throw new Error(`İşletme bulunamadı: ${SLUG}`)

const { data: cats, error: cErr } = await admin
  .from('categories')
  .select('name,cover_src,cover_video,sort_order')
  .eq('business_id', business.id)
  .order('sort_order')
  .order('created_at')
if (cErr) throw new Error(cErr.message)

fs.mkdirSync(DEST, { recursive: true })
console.log(`▸ ${business.name} (${SLUG}) — ${cats.length} kategori\n▸ Hedef: ${DEST}\n`)

let i = 0
let saved = 0
for (const cat of cats) {
  i++
  // Sol sayfada video varsa o gösteriliyor, yoksa görsel. İkisi de varsa ikisini de al.
  const targets = [
    ['görsel', cat.cover_src],
    ['video', cat.cover_video],
  ].filter(([, url]) => url)

  if (!targets.length) {
    console.log(`  – ${cat.name}: medya yok`)
    continue
  }

  for (const [kind, url] of targets) {
    const res = await fetch(url)
    if (!res.ok) {
      console.log(`  ! ${cat.name} (${kind}): HTTP ${res.status}`)
      continue
    }
    const buf = Buffer.from(await res.arrayBuffer())
    const ext = path.extname(new URL(url).pathname) || (kind === 'video' ? '.mp4' : '.webp')
    const file = path.join(DEST, `${String(i).padStart(2, '0')}-${safeName(cat.name)}${ext}`)
    fs.writeFileSync(file, buf)
    saved++
    console.log(`  ✓ ${path.basename(file)}  (${(buf.length / 1024).toFixed(0)} KB)  ← ${cat.name}`)
  }
}

console.log(`\n✓ ${saved} dosya indirildi → ${DEST}`)
