// Emir-Et kategori KAPAK görsellerini YEREL bir klasörden alır, kaliteyi koruyarak
// WebP'e çevirir, 'media' kovasında MEVCUT kapak yoluna yazar ve cover_src'i
// ?v=<damga> ile tazeler (CDN önbelleği eski görseli servis etmesin diye).
//
// Yeniden boyutlandırma YOK: kaynak çözünürlük aynen korunur.
// Üzerine yazmadan önce mevcut kapakların yedeğini alır.
//
// Çalıştırma:
//   node scripts/upload-emir-et-covers-local.mjs --dry   (eşleşme + boyut raporu, yazma yok)
//   node scripts/upload-emir-et-covers-local.mjs         (yedekle + yükle + DB güncelle)

import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const SLUG = "emir-et-restaurant-jrl3";
const DRY = process.argv.includes("--dry");

const SRC_DIR = "C:/Users/PC/Desktop/emir et sol görsel";
const BACKUP_DIR = join(SRC_DIR, "_eski-kapaklar-yedek");
const WEBP_QUALITY = 92;

// Dosya adı -> kategori adı (categories.name ile birebir)
const MAP = {
  "corba.png": "SUPPEN",
  "doner.png": "DÖNER KEBAP",
  "dürüm.png": "DÜRÜM",
  "kahvali.png": "FRÜHSTÜCK",
  "kofte.png": "KÖFTE",
  "pfannengerichte.png": "PFANNENGERICHTE",
  "pide.png": "PIDE",
  "tatli.png": "NACHSPEISEN",
  "türkish pizza.png": "TÜRKISCHE PIZZA",
  "vom grill.png": "VOM GRILL",
};

function loadEnv(p) {
  const env = {};
  let txt;
  try {
    txt = readFileSync(p, "utf8");
  } catch {
    return env;
  }
  for (const line of txt.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith("#")) continue;
    const i = s.indexOf("=");
    if (i === -1) continue;
    const k = s.slice(0, i).trim();
    let v = s.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
      v = v.slice(1, -1);
    env[k] = v;
  }
  return env;
}
const env = { ...loadEnv(join(ROOT, ".env.local")), ...process.env };
const SUPA_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPA_URL || !SERVICE_KEY) {
  console.error("HATA: SUPABASE URL / SERVICE_ROLE_KEY yok.");
  process.exit(1);
}

const supabase = createClient(SUPA_URL, SERVICE_KEY, {
  db: { schema: "menupanels" },
  auth: { autoRefreshToken: false, persistSession: false },
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withRetry(fn, label, tries = 5) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const { error } = await fn();
      if (!error) return;
      last = error;
    } catch (e) {
      last = e;
    }
    await sleep(600 * (i + 1));
  }
  throw new Error(`${label}: ${last?.message || last}`);
}

// cover_src public URL'inden kova içi nesne yolunu çıkarır.
function storagePathFromUrl(url) {
  const marker = "/storage/v1/object/public/media/";
  const i = url.indexOf(marker);
  if (i === -1) return null;
  return url.slice(i + marker.length).split("?")[0];
}

const kb = (n) => (n / 1024).toFixed(0) + " KB";

async function main() {
  const { data: business, error: bErr } = await supabase
    .from("businesses")
    .select("id, owner_id, name, slug")
    .eq("slug", SLUG)
    .single();
  if (bErr || !business) throw new Error("İşletme yok: " + (bErr?.message || SLUG));

  const { data: cats, error: cErr } = await supabase
    .from("categories")
    .select("id, name, sort_order, cover_src")
    .eq("business_id", business.id)
    .order("sort_order");
  if (cErr) throw new Error("Kategoriler okunamadı: " + cErr.message);

  const byName = new Map(cats.map((c) => [c.name, c]));

  // Önce eşleşmeyi doğrula, tek bir hata varsa hiçbir şey yazma.
  const jobs = [];
  for (const [file, catName] of Object.entries(MAP)) {
    const cat = byName.get(catName);
    if (!cat) throw new Error(`Kategori bulunamadı: "${catName}" (dosya: ${file})`);
    const path = storagePathFromUrl(cat.cover_src || "");
    if (!path) throw new Error(`cover_src yolu çözülemedi: ${catName} -> ${cat.cover_src}`);
    jobs.push({ file, cat, path });
  }

  console.log(`→ İşletme : ${business.name} (${business.slug})`);
  console.log(`→ Kaynak  : ${SRC_DIR}`);
  console.log(`→ Kalite  : WebP q${WEBP_QUALITY}, yeniden boyutlandırma yok`);
  console.log(`→ Mod     : ${DRY ? "DRY (yazma yok)" : "CANLI (yedekle + yükle + DB)"}\n`);

  if (!DRY && !existsSync(BACKUP_DIR)) mkdirSync(BACKUP_DIR, { recursive: true });

  const stamp = Date.now();
  let done = 0;

  for (const { file, cat, path } of jobs) {
    const srcBuf = readFileSync(join(SRC_DIR, file));
    const meta = await sharp(srcBuf).metadata();

    const webp = await sharp(srcBuf)
      .webp({ quality: WEBP_QUALITY, effort: 6 })
      .toBuffer();

    const line =
      `[${String(cat.sort_order).padStart(2)}] ${cat.name.padEnd(22)} ` +
      `${file.padEnd(22)} ${meta.width}x${meta.height}  ` +
      `png ${kb(srcBuf.length).padStart(8)} -> webp ${kb(webp.length).padStart(8)}  media/${path}`;

    if (DRY) {
      console.log("   • " + line);
      continue;
    }

    // 1) Mevcut kapağı yedekle
    const { data: old } = await supabase.storage.from("media").download(path);
    if (old) {
      const ab = Buffer.from(await old.arrayBuffer());
      writeFileSync(join(BACKUP_DIR, path.split("/").pop()), ab);
    }

    // 2) Aynı yola üzerine yaz
    await withRetry(
      () =>
        supabase.storage
          .from("media")
          .upload(path, webp, { contentType: "image/webp", upsert: true }),
      `upload ${cat.name}`
    );

    // 3) cover_src'i ?v= ile tazele (CDN eski görseli servis etmesin)
    const publicUrl = `${SUPA_URL}/storage/v1/object/public/media/${path}?v=${stamp}`;
    await withRetry(
      () =>
        supabase
          .from("categories")
          .update({ cover_src: publicUrl })
          .eq("id", cat.id)
          .eq("business_id", business.id),
      `update ${cat.name}`
    );

    done++;
    console.log("   + " + line);
    await sleep(150);
  }

  console.log(
    DRY
      ? "\n(DRY) Hiçbir şey yazılmadı."
      : `\n✅ Bitti. ${done}/${jobs.length} kapak güncellendi.\n   Yedekler: ${BACKUP_DIR}`
  );
}

main().catch((e) => {
  console.error("\n❌ HATA:", e.message);
  process.exit(1);
});
