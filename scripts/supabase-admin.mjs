/**
 * Service-role Supabase istemcisi + hesap/işletme dökümü.
 *
 * Diğer script'ler `import { adminClient } from './supabase-admin.mjs'` ile kullanır.
 * Doğrudan çalıştırıldığında (`node scripts/supabase-admin.mjs`) tüm auth
 * kullanıcılarını, işletmeleri ve her kategorinin kapak/video URL'sini listeler.
 */
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

export function env() {
  const out = {}
  for (const f of ['.env', '.env.local']) {
    if (!fs.existsSync(f)) continue
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      if (!line.includes('=') || line.trim().startsWith('#')) continue
      const i = line.indexOf('=')
      out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    }
  }
  return out
}

export function adminClient() {
  const e = env()
  return createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
    db: { schema: 'menupanels' },
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())
if (isMain) {
  const admin = adminClient()
  const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 })
  const { data: biz } = await admin.from('businesses').select('*').order('created_at')

  console.log('=== auth users ===')
  for (const u of users.users) console.log(' ', u.email, '|', u.id)

  console.log('\n=== businesses ===')
  for (const b of biz ?? []) {
    const owner = users.users.find((u) => u.id === b.owner_id)
    const { data: cats } = await admin
      .from('categories')
      .select('id,name,cover_src,cover_video,sort_order')
      .eq('business_id', b.id)
      .order('sort_order')
    const { count: prods } = await admin
      .from('products')
      .select('*', { count: 'exact', head: true })
      .eq('business_id', b.id)
    console.log(
      `\n ${b.name} | slug=${b.slug} | owner=${owner?.email ?? '?'} | lang=${b.default_lang} | cur=${b.currency} | orders=${b.orders_enabled} | ${cats?.length ?? 0} kategori / ${prods} ürün`,
    )
    for (const c of cats ?? [])
      console.log(`    - ${c.name}  img="${c.cover_src}"  video="${c.cover_video}"`)
  }
}
