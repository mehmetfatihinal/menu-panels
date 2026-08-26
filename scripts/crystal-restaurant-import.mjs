/**
 * Crystal Restaurant menüsünü QR panele aktarır.
 *
 * Kaynak : C:/Users/PC/Desktop/Crystal — src/data/catalog-snapshot.json (brand="restaurant")
 *          + public/img/cuisine-*.webp (kategori kapağı) ve public/video/cuisine-*.mp4 (sol sayfa videosu)
 * Hedef  : menupanels şeması — businesses / categories / products + 'media' storage kovası
 *
 * Yaptıkları (hepsi idempotent — tekrar çalıştırmak güvenli):
 *   1. crystal1@gmail.com  →  crystaleis@gmail.com  (e-posta güncelleme)
 *   2. crystalrestaurant@gmail.com kullanıcısı + "Crystal Restaurant" işletmesi
 *   3. 4 kategori kapağı (webp) ve videosu (mp4) storage'a yüklenir
 *   4. Türk / İran / Afgan / Pizza kategorileri + 40 ürün yazılır
 *
 * Şifre repoda TUTULMAZ; çalıştırırken verilir:
 *   CRYSTAL_RESTAURANT_PASSWORD=... node scripts/crystal-restaurant-import.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { adminClient } from './supabase-admin.mjs'

const CRYSTAL_DIR = 'C:/Users/PC/Desktop/Crystal'
const SNAPSHOT = path.join(CRYSTAL_DIR, 'src/data/catalog-snapshot.json')

const OLD_EMAIL = 'crystal1@gmail.com'
const NEW_EIS_EMAIL = 'crystaleis@gmail.com'
const RESTAURANT_EMAIL = 'crystalrestaurant@gmail.com'
const RESTAURANT_PASSWORD = process.env.CRYSTAL_RESTAURANT_PASSWORD
const BUSINESS_NAME = 'Crystal Restaurant'
const BUSINESS_SLUG = 'crystal-restaurant'

/** Crystal kategori id'si → yerel medya dosya adı (kapak + video aynı kök). */
const MEDIA_BY_CATEGORY = {
  '92abc0fa-16a9-4f37-9bce-ca6c78897e97': 'cuisine-turk', // Türkische Küche
  '1fa873db-485d-414b-bca9-52a84ae024f4': 'cuisine-iran', // Iranische Küche
  '0b449087-9b10-4448-aa3c-1c542c9f78e3': 'cuisine-afgan', // Afghanische Küche
  '19e05383-cca8-438b-9586-9ca2c3dfe76d': 'cuisine-pizza', // Pizza
}

/** Crystal'ın diyet etiketleri → menüde rozet olarak görünen Almanca karşılıkları. */
const TAG_LABELS = {
  halal: 'Halal',
  spicy: 'Scharf',
  vegetarian: 'Vegetarisch',
  vegan: 'Vegan',
  gluten_free: 'Glutenfrei',
  lactose_free: 'Laktosefrei',
}

/** {de,en,tr} nesnesini sadece dolu alanlarla döndür (boşsa undefined). */
function i18n(o) {
  if (!o || typeof o !== 'object') return undefined
  const out = {}
  for (const k of ['tr', 'de', 'en']) if (typeof o[k] === 'string' && o[k].trim()) out[k] = o[k]
  return Object.keys(out).length ? out : undefined
}
const legacy = (o, fb = '') => (o ? o.de || o.tr || o.en || fb : fb)

const admin = adminClient()

async function findUser(email) {
  // listUsers sayfalı; bu projede kullanıcı sayısı düşük, tek sayfa yeterli.
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 })
  if (error) throw new Error('listUsers: ' + error.message)
  return data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null
}

/** Dosyayı 'media' kovasına yükler (varsa üzerine yazar) ve public URL döner. */
async function upload(localPath, storagePath, contentType) {
  const buf = fs.readFileSync(localPath)
  const { error } = await admin.storage.from('media').upload(storagePath, buf, {
    cacheControl: '3600',
    upsert: true,
    contentType,
  })
  if (error) throw new Error(`upload ${storagePath}: ${error.message}`)
  const { data } = admin.storage.from('media').getPublicUrl(storagePath)
  return data.publicUrl
}

// ── 1 ─ Eiscafé hesabının e-postasını güncelle ────────────────────────
console.log('▸ 1/4  Eiscafé hesabının e-postası')
{
  const existingNew = await findUser(NEW_EIS_EMAIL)
  if (existingNew) {
    console.log(`  ✓ ${NEW_EIS_EMAIL} zaten mevcut (id ${existingNew.id}) — atlandı`)
  } else {
    const old = await findUser(OLD_EMAIL)
    if (!old) throw new Error(`${OLD_EMAIL} bulunamadı`)
    const { error } = await admin.auth.admin.updateUserById(old.id, {
      email: NEW_EIS_EMAIL,
      email_confirm: true,
    })
    if (error) throw new Error('updateUser: ' + error.message)
    console.log(`  ✓ ${OLD_EMAIL} → ${NEW_EIS_EMAIL}`)
  }
}

// ── 2 ─ Restoran hesabı + işletmesi ───────────────────────────────────
console.log('▸ 2/4  Restoran hesabı ve işletmesi')
let ownerId
{
  const existing = await findUser(RESTAURANT_EMAIL)
  if (existing) {
    ownerId = existing.id
    console.log(`  ✓ ${RESTAURANT_EMAIL} zaten var (id ${ownerId})`)
  } else {
    if (!RESTAURANT_PASSWORD || RESTAURANT_PASSWORD.length < 6) {
      throw new Error('CRYSTAL_RESTAURANT_PASSWORD ortam değişkeni gerekli (en az 6 karakter).')
    }
    const { data, error } = await admin.auth.admin.createUser({
      email: RESTAURANT_EMAIL,
      password: RESTAURANT_PASSWORD,
      email_confirm: true,
    })
    if (error) throw new Error('createUser: ' + error.message)
    ownerId = data.user.id
    console.log(`  ✓ ${RESTAURANT_EMAIL} oluşturuldu (id ${ownerId})`)
  }
}

let businessId
{
  const { data: existing } = await admin
    .from('businesses')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle()

  if (existing) {
    businessId = existing.id
    console.log(`  ✓ İşletme zaten var: ${existing.name} (slug=${existing.slug})`)
  } else {
    const { data, error } = await admin
      .from('businesses')
      .insert({
        owner_id: ownerId,
        slug: BUSINESS_SLUG,
        name: BUSINESS_NAME,
        tagline: 'Türkische · Persische · Afghanische Küche',
        currency: '€',
        default_lang: 'de',
        orders_enabled: true,
      })
      .select()
      .single()
    if (error) throw new Error('insert business: ' + error.message)
    businessId = data.id
    console.log(`  ✓ İşletme oluşturuldu: ${BUSINESS_NAME} (slug=${BUSINESS_SLUG})`)
  }
}

// ── 3 ─ Kategori kapakları + videoları ────────────────────────────────
console.log('▸ 3/4  Kategori görselleri ve videoları')
const media = {}
for (const [catId, slug] of Object.entries(MEDIA_BY_CATEGORY)) {
  const img = path.join(CRYSTAL_DIR, 'public/img', `${slug}.webp`)
  const vid = path.join(CRYSTAL_DIR, 'public/video', `${slug}.mp4`)
  const entry = { cover_src: '', cover_video: '' }

  if (fs.existsSync(img)) {
    entry.cover_src = await upload(img, `${ownerId}/covers/${slug}.webp`, 'image/webp')
    console.log(`  ✓ ${slug}.webp`)
  } else console.warn(`  ! ${img} yok`)

  if (fs.existsSync(vid)) {
    entry.cover_video = await upload(vid, `${ownerId}/covers/${slug}.mp4`, 'video/mp4')
    console.log(`  ✓ ${slug}.mp4  (sol sayfa videosu)`)
  } else console.warn(`  ! ${vid} yok`)

  media[catId] = entry
}

// ── 4 ─ Kategoriler + ürünler ─────────────────────────────────────────
console.log('▸ 4/4  Kategoriler ve ürünler')
const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'))
const src = snapshot.brands.restaurant

// Bu işletmenin mevcut menüsünü temizle (ürünler kategoriye cascade bağlı).
await admin.from('products').delete().eq('business_id', businessId)
await admin.from('categories').delete().eq('business_id', businessId)

const cats = [...src.categories].sort((a, b) => a.sort_order - b.sort_order)
for (const c of cats) {
  const nameI18n = i18n(c.name)
  const { data: cat, error } = await admin
    .from('categories')
    .insert({
      business_id: businessId,
      name: legacy(nameI18n, 'Kategorie'),
      name_i18n: nameI18n ?? null,
      cover_src: media[c.id]?.cover_src ?? '',
      cover_video: media[c.id]?.cover_video ?? '',
      sort_order: c.sort_order,
    })
    .select()
    .single()
  if (error) throw new Error(`insert category ${c.id}: ${error.message}`)

  const items = src.products
    .filter((p) => p.category_id === c.id)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((p) => {
      const n = i18n(p.name)
      const d = i18n(p.description)
      return {
        business_id: businessId,
        category_id: cat.id,
        code: p.no != null ? String(p.no) : null,
        name: legacy(n, 'Produkt'),
        name_i18n: n ?? null,
        description: legacy(d, ''),
        description_i18n: d ?? null,
        price: p.base_price,
        image: p.image || '',
        available: p.is_active !== false,
        tags: (p.labels ?? []).map((l) => TAG_LABELS[l] ?? l),
        sort_order: p.sort_order,
      }
    })

  const { error: perr } = await admin.from('products').insert(items)
  if (perr) throw new Error(`insert products ${cat.name}: ${perr.message}`)
  console.log(`  ✓ ${cat.name} — ${items.length} ürün${media[c.id]?.cover_video ? ' (video ✓)' : ''}`)
}

console.log(`\n✓ Bitti.  Menü: /r/${BUSINESS_SLUG}`)
