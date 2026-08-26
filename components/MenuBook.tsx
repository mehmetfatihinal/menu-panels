"use client";

import HTMLFlipBook from "react-pageflip";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import type { Category, Menu, MenuItem } from "@/lib/types";
import { useCart } from "@/lib/cart";
import { useLang, pickLang } from "@/lib/i18n";
import { playPageFlip } from "@/lib/sounds";
import { formatMoney } from "@/lib/options";

export type MenuBookHandle = {
  flipToCategory: (i: number) => void;
  next: () => void;
  prev: () => void;
};

type Props = {
  menu: Menu;
  onOpen: (item: MenuItem) => void;
  onCategoryChange: (i: number) => void;
  ordersEnabled?: boolean;
};

// Tek bir kitap yaprağı (react-pageflip her sayfayı forwardRef ister)
const Page = forwardRef<
  HTMLDivElement,
  { children: React.ReactNode; className?: string; hard?: boolean }
>(({ children, className = "", hard }, ref) => (
  <div
    ref={ref}
    className={className}
    data-density={hard ? "hard" : "soft"}
  >
    {children}
  </div>
));
Page.displayName = "Page";

const MenuBook = forwardRef<MenuBookHandle, Props>(function MenuBook(
  { menu, onOpen, onCategoryChange, ordersEnabled = true },
  ref
) {
  const bookRef = useRef<any>(null);
  const flipping = useRef(false);
  const categories = menu.categories;
  const currency = menu.restaurant.currency;
  const logoUrl = menu.restaurant.logoUrl;
  const { t } = useLang();

  const pf = () => bookRef.current?.pageFlip?.();

  useImperativeHandle(ref, () => ({
    flipToCategory: (i: number) => {
      // kapak(0) + her kategori 2 sayfa -> sol (görsel) sayfa indeksi
      pf()?.flip(1 + i * 2);
    },
    next: () => pf()?.flipNext(),
    prev: () => pf()?.flipPrev(),
  }));

  const handleFlip = (e: any) => {
    const p: number = e.data;
    if (p <= 0) return onCategoryChange(0);
    const total = categories.length;
    const i = Math.max(0, Math.min(total - 1, Math.floor((p - 1) / 2)));
    onCategoryChange(i);
  };

  // Sürükleyerek veya butonla çevirme başladığında kağıt sesi (tek kez)
  const handleState = (e: any) => {
    if (e.data === "flipping" && !flipping.current) {
      flipping.current = true;
      playPageFlip();
    }
    if (e.data === "read") flipping.current = false;
  };

  return (
    // @ts-expect-error react-pageflip prop tipleri eksik
    <HTMLFlipBook
      ref={bookRef}
      width={460}
      height={620}
      size="stretch"
      minWidth={280}
      maxWidth={620}
      minHeight={400}
      maxHeight={780}
      showCover={true}
      drawShadow={true}
      maxShadowOpacity={0.5}
      flippingTime={850}
      usePortrait={true}
      mobileScrollSupport={true}
      clickEventForward={true}
      useMouseEvents={true}
      swipeDistance={30}
      startPage={0}
      autoSize={true}
      className="mx-auto"
      style={{}}
      onFlip={handleFlip}
      onChangeState={handleState}
    >
      {/* ÖN KAPAK — kapak görseli/logo mermer üzerinde */}
      <Page hard className="mp-cover">
        <div
          className="relative h-full w-full bg-cover bg-center"
          style={{ backgroundImage: "url('/marble-bg.jpg')" }}
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={menu.restaurant.name}
              className="absolute inset-0 h-full w-full object-contain"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/45 px-6 text-center">
              <div className="mb-4 text-3xl text-[#c8a34c]">◆</div>
              <h1 className="serif text-4xl font-bold leading-tight text-[#e7cd8b]">
                {menu.restaurant.name}
              </h1>
              {menu.restaurant.tagline && (
                <p className="sans mt-4 text-[11px] uppercase tracking-[0.35em] text-[#c8a34c]">
                  {menu.restaurant.tagline}
                </p>
              )}
              <div className="mx-auto mt-4 h-px w-16 bg-[#c8a34c]/60" />
            </div>
          )}
          <div className="pointer-events-none absolute inset-3 border border-[#c8a34c]/40" />
          <p className="sans absolute inset-x-0 bottom-7 text-center text-[11px] tracking-[0.3em] text-[#e7cd8b]/70 drop-shadow">
            {t("tapToOpen")}
          </p>
        </div>
      </Page>

      {/* HER KATEGORİ: SOL görsel/video sayfası + SAĞ menü sayfası */}
      {categories.flatMap((cat) => [
        <Page key={`${cat.id}-v`} className="mp-page">
          <VisualPage cat={cat} tagline={menu.restaurant.tagline} />
        </Page>,
        <Page key={`${cat.id}-m`} className="mp-page">
          <MenuPage
            cat={cat}
            currency={currency}
            onOpen={onOpen}
            ordersEnabled={ordersEnabled}
          />
        </Page>,
      ])}

      {/* ARKA KAPAK — mermer */}
      <Page hard className="mp-cover">
        <div
          className="relative flex h-full flex-col items-center justify-center bg-cover bg-center p-8 text-center"
          style={{ backgroundImage: "url('/marble-bg.jpg')" }}
        >
          <div className="absolute inset-0 bg-black/45" />
          <div className="pointer-events-none absolute inset-3 border border-[#c8a34c]/30" />
          <div className="relative z-10 text-2xl text-[#c8a34c]">◆</div>
          <p className="serif relative z-10 mt-5 text-2xl italic text-[#e7cd8b]">
            {t("bonAppetit")}
          </p>
          <p className="sans relative z-10 mt-3 text-[11px] uppercase tracking-[0.3em] text-[#c8a34c]/80">
            {menu.restaurant.name}
          </p>
        </div>
      </Page>
    </HTMLFlipBook>
  );
});

export default MenuBook;

const VIDEO_RATE = 0.85; // 1.0'a göre %15 daha yavaş

/**
 * Kategori kapak videosu.
 *
 * Bumerang efekti dosyanın KENDİSİNE pişirilmiştir (ileri + ters birleşik —
 * bkz. scripts/make-boomerang-videos.mjs), burada düz `loop` yeterli.
 * Tarayıcılar videoyu geri oynatamaz; currentTime'ı geriye sarma denemesi her
 * adımda keyframe'den çözüm gerektirdiği için ekranda donuk görünür.
 */
function CoverVideo({
  src,
  poster,
  className,
}: {
  src: string;
  poster?: string;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    // Bazı tarayıcılar kaynak yüklenince playbackRate'i 1.0'a döndürür.
    const applyRate = () => {
      v.playbackRate = VIDEO_RATE;
    };
    v.addEventListener("loadedmetadata", applyRate);
    v.addEventListener("play", applyRate);
    applyRate();
    return () => {
      v.removeEventListener("loadedmetadata", applyRate);
      v.removeEventListener("play", applyRate);
    };
  }, [src]);

  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      className={className}
    />
  );
}

function VisualPage({ cat, tagline }: { cat: Category; tagline: string }) {
  const { lang } = useLang();
  const catName = pickLang(cat.nameI18n, cat.name, lang);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      {cat.cover.video ? (
        <CoverVideo
          src={cat.cover.video}
          poster={cat.cover.src}
          className="h-full w-full object-cover"
        />
      ) : cat.cover.src ? (
        <img
          src={cat.cover.src}
          alt={catName}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className="h-full w-full bg-cover bg-center"
          style={{ backgroundImage: "url('/marble-bg.jpg')" }}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/20" />
      <div className="absolute bottom-0 left-0 p-6">
        <p className="sans text-[11px] uppercase tracking-[0.3em] text-white/70">
          {tagline}
        </p>
        <h2 className="serif text-3xl font-bold text-white drop-shadow-lg">
          {catName}
        </h2>
      </div>
    </div>
  );
}

function MenuPage({
  cat,
  currency,
  onOpen,
  ordersEnabled,
}: {
  cat: Category;
  currency: string;
  onOpen: (item: MenuItem) => void;
  ordersEnabled: boolean;
}) {
  const { lang } = useLang();
  return (
    <div className="paper flex h-full flex-col p-5 md:p-6">
      <h2 className="serif mb-1 text-2xl font-bold text-[#e7cd8b]">
        {pickLang(cat.nameI18n, cat.name, lang)}
      </h2>
      <div className="mb-3 h-px w-full bg-gradient-to-r from-[#c8a34c]/70 via-[#c8a34c]/25 to-transparent" />
      <ul className="thin-scroll flex-1 space-y-1 overflow-y-auto">
        {cat.items.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            currency={currency}
            onOpen={onOpen}
            ordersEnabled={ordersEnabled}
          />
        ))}
      </ul>
    </div>
  );
}

function ItemRow({
  item,
  currency,
  onOpen,
  ordersEnabled,
}: {
  item: MenuItem;
  currency: string;
  onOpen: (item: MenuItem) => void;
  ordersEnabled: boolean;
}) {
  const { add } = useCart();
  const { t, lang } = useLang();
  const ref = useRef<HTMLLIElement>(null);
  const itemName = pickLang(item.nameI18n, item.name, lang);

  // StPageFlip olay dinleyicisini native olarak DOM'a ekliyor; React'in
  // stopPropagation'ı geç kalıyor. O yüzden native mousedown/touch/pointer
  // olaylarını burada durdurup sayfanın çevrilmesini engelliyoruz.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    el.addEventListener("mousedown", stop);
    el.addEventListener("touchstart", stop, { passive: true });
    el.addEventListener("pointerdown", stop);
    return () => {
      el.removeEventListener("mousedown", stop);
      el.removeEventListener("touchstart", stop);
      el.removeEventListener("pointerdown", stop);
    };
  }, []);

  return (
    <li
      ref={ref}
      onClick={() => onOpen(item)}
      className={`group flex cursor-pointer items-center gap-3 rounded-lg p-2 transition hover:bg-white/5 ${
        !item.available ? "opacity-55" : ""
      }`}
    >
      <div className="relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-md">
        {item.image ? (
          <img src={item.image} alt={itemName} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#2a2118]">
            <span className="serif text-lg text-[#c8a34c]/50">
              {itemName.charAt(0)}
            </span>
          </div>
        )}
        {!item.available && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55">
            <span className="sans text-[8px] font-bold leading-tight text-white">
              {t("na")}
            </span>
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="serif truncate text-base font-semibold text-[#E6D2B9]">
            {item.code && (
              <span className="mr-1.5 font-normal text-[#c8a34c]/80">
                {item.code}
              </span>
            )}
            {itemName}
          </h3>
          <span className="serif whitespace-nowrap text-sm font-bold text-[#c8a34c]">
            {formatMoney(item.price)} {currency}
          </span>
        </div>
        <p className="sans line-clamp-1 text-xs text-[#c8a34c]/75">
          {pickLang(item.descriptionI18n, item.description, lang)}
        </p>
      </div>
      {ordersEnabled && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            // Seçenekli ürünlerde doğrudan ekleme yerine modalı aç (zorunlu seçim gerekebilir)
            if (item.options && item.options.length) {
              onOpen(item);
              return;
            }
            add(item);
          }}
          disabled={!item.available}
          className="sans flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-accent text-lg font-bold text-[#17130d] transition enabled:hover:brightness-110 disabled:bg-white/10 disabled:text-white/30"
          aria-label="Sepete ekle"
        >
          +
        </button>
      )}
    </li>
  );
}
