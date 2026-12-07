import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  Send,
  Share2,
  ShoppingBag,
  ShoppingCart,
  X,
} from 'lucide-react';
import { useSiteConfig } from '../../contexts/SiteConfigContext';
import { useAddToCartButton, useCart } from '../../contexts/CartContext';
import { Product } from '../../types/store';
import {
  OUT_OF_STOCK_LABEL,
  buildProductShareLinks,
  calculateDiscountPercent,
  calculateSavingsAmount,
  formatPriceEgp,
  getEffectiveProductPrice,
  isDiscountActive,
  isProductAvailable,
} from '../../utils/catalogLogic';
import { getCategoryName } from '../../constants/categories';
import { buildProductImageAlt } from '../../utils/seo';
import {
  formatDiscountEndDateLabel,
  normalizeProductForDisplay,
} from '../../utils/productResolution';
import { ProductImage } from '../ProductImage';
import { DiscountCountdownBadge } from '../DiscountCountdownBadge';

interface MobileProductSheetProps {
  product: Product | null;
  onClose: () => void;
  onOrderProduct: (product: Product) => void;
  publicOrigin?: string;
}

export function MobileProductSheet({
  product,
  onClose,
  onOrderProduct,
  publicOrigin,
}: MobileProductSheetProps) {
  const siteConfig = useSiteConfig();
  const { isFavorite: checkIsFavorite, toggleFavorite } = useCart();
  const { justAdded, triggerAdd } = useAddToCartButton();
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const lastProductIdRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const safeProduct = product ? normalizeProductForDisplay(product) : null;
  const safeProductId = safeProduct?.id ?? null;
  const firstOption = safeProduct?.options[0] || '';
  const isFavorite = safeProductId ? checkIsFavorite(safeProductId) : false;

  useEffect(() => {
    if (!safeProductId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [safeProductId]);

  useEffect(() => {
    if (!safeProductId) {
      lastProductIdRef.current = null;
      return;
    }
    if (lastProductIdRef.current !== safeProductId) {
      lastProductIdRef.current = safeProductId;
      setActiveImageIdx(0);
      setSelectedOption(firstOption);
      setQuantity(1);
      setShareOpen(false);
      setCopiedLink(false);
    }
  }, [safeProductId, firstOption]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!safeProduct) return null;

  const isAvailable = isProductAvailable(safeProduct);
  const images = safeProduct.images.length > 0 ? safeProduct.images : [''];
  const safeImageIdx = activeImageIdx < images.length ? activeImageIdx : 0;
  const hasDiscount = isDiscountActive(safeProduct);
  const effectivePrice = getEffectiveProductPrice(safeProduct);
  const discountPct = hasDiscount
    ? calculateDiscountPercent(safeProduct.originalPrice, effectivePrice)
    : 0;
  const savings = hasDiscount
    ? calculateSavingsAmount(safeProduct.originalPrice, effectivePrice)
    : 0;
  const formattedDiscountEndDate = formatDiscountEndDateLabel(safeProduct.discountEndDate);
  const categoryLabel = getCategoryName(
    safeProduct.categoryId || safeProduct.category || '',
    siteConfig.categories
  );
  const showCategoryBadge = Boolean(
    (safeProduct.categoryId || safeProduct.category || '').trim() || categoryLabel
  );
  const showSeparateShortDesc =
    Boolean(safeProduct.shortDescription.trim()) &&
    Boolean(safeProduct.description.trim()) &&
    safeProduct.shortDescription.trim() !== safeProduct.description.trim();

  const shareLinks = buildProductShareLinks(
    safeProduct,
    publicOrigin,
    siteConfig.storeName,
    siteConfig.storeSubtitle
  );

  const goPrevImage = () => {
    setActiveImageIdx((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const goNextImage = () => {
    setActiveImageIdx((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  };

  const copyUsingFallbackTextarea = (text: string): boolean => {
    try {
      const tempInput = document.createElement('textarea');
      tempInput.value = text;
      tempInput.setAttribute('readonly', '');
      tempInput.style.position = 'fixed';
      tempInput.style.top = '0';
      tempInput.style.opacity = '0';
      document.body.appendChild(tempInput);
      tempInput.focus();
      tempInput.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(tempInput);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyProductLink = async () => {
    const linkToCopy = shareLinks.productUrl;
    let copied = false;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(linkToCopy);
        copied = true;
      } catch {
        copied = copyUsingFallbackTextarea(linkToCopy);
      }
    } else {
      copied = copyUsingFallbackTextarea(linkToCopy);
    }

    if (copied) {
      setCopiedLink(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedLink(false);
      }, 2500);
    }
  };

  const handleShareButtonClick = () => {
    const nextOpen = !shareOpen;
    setShareOpen(nextOpen);

    if (
      nextOpen &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      navigator
        .share({
          title: shareLinks.shareTitle,
          text: shareLinks.shareText,
          url: shareLinks.productUrl,
        })
        .catch(() => {
          // User cancelled native OS share or iframe blocked web-share;
          // the inline social media share links remain open for immediate 1-tap use.
        });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-sheet-product-title"
      className="fixed inset-0 z-50 md:hidden flex items-end justify-center bg-[#081A33]/65 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-sheet-up w-full max-h-[88dvh] rounded-t-3xl bg-white dark:bg-[#081A33] border-t border-[#CBE7FA] dark:border-[#1E3F73] flex flex-col overflow-hidden shadow-2xl">
        {/* Grab Handle & Top Header */}
        <div className="shrink-0 pt-2.5 pb-2 px-4 border-b border-[#E8F4FD] dark:border-[#1E3F73] bg-white dark:bg-[#0E264A]">
          <div
            aria-hidden="true"
            className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 mx-auto mb-2"
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#0284C7] dark:text-[#38BDF8] truncate">
              {safeProduct.brand || siteConfig.storeName}
              {showCategoryBadge ? ` · ${categoryLabel}` : ''}
              <span aria-hidden="true"> · </span>
              <span
                className={
                  isAvailable
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'font-extrabold text-red-600 dark:text-red-400'
                }
              >
                {isAvailable ? 'متوفر الآن للطلب' : OUT_OF_STOCK_LABEL}
              </span>
            </p>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => toggleFavorite(safeProduct.id)}
                aria-label={isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border active:scale-95 transition-all cursor-pointer ${
                  isFavorite
                    ? 'bg-rose-500 border-rose-500 text-white'
                    : 'bg-[#F2FAFF] dark:bg-[#081830] border-[#CBE7FA] dark:border-[#1E3F73] text-rose-500'
                }`}
              >
                <Heart className={`h-4.5 w-4.5 ${isFavorite ? 'fill-white' : ''}`} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق تفاصيل المنتج"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#F2FAFF] dark:bg-[#081830] border border-[#CBE7FA] dark:border-[#1E3F73] text-[#0B1F3A] dark:text-[#F0F9FF] active:scale-95 transition-transform cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Details Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4">
          {/* Swipeable & Navigable Image Gallery */}
          <div className="space-y-2.5">
            <div
              onTouchStart={(e) => {
                touchStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (images.length <= 1 || touchStartXRef.current === null) return;
                const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
                const delta = endX - touchStartXRef.current;
                touchStartXRef.current = null;
                if (Math.abs(delta) > 40) {
                  if (delta > 0) {
                    goNextImage();
                  } else {
                    goPrevImage();
                  }
                }
              }}
              className="relative aspect-square max-h-[250px] w-full mx-auto rounded-2xl bg-[#F2FAFF] dark:bg-[#081830] border border-[#D8EEFB] dark:border-[#1E3F73] p-3 flex items-center justify-center overflow-hidden"
            >
              {hasDiscount && (
                <DiscountCountdownBadge
                  product={safeProduct}
                  variant="compact"
                  className="absolute top-2.5 right-2.5 z-20 max-w-[85%]"
                />
              )}

              <ProductImage
                src={images[safeImageIdx]}
                alt={buildProductImageAlt(safeProduct, safeImageIdx + 1)}
                loading="eager"
                containerClassName="h-full w-full rounded-xl bg-[#F2FAFF] dark:bg-[#081830]"
                className="max-h-[220px]"
              />

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrevImage}
                    aria-label="الصورة السابقة"
                    className="absolute right-2 top-1/2 -translate-y-1/2 z-20 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/95 dark:bg-[#0E264A]/95 border border-[#CBE7FA] dark:border-[#1E3F73] text-[#0B1F3A] dark:text-[#F0F9FF] shadow-sm cursor-pointer"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goNextImage}
                    aria-label="الصورة التالية"
                    className="absolute left-2 top-1/2 -translate-y-1/2 z-20 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/95 dark:bg-[#0E264A]/95 border border-[#CBE7FA] dark:border-[#1E3F73] text-[#0B1F3A] dark:text-[#F0F9FF] shadow-sm cursor-pointer"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex items-center justify-center gap-2 overflow-x-auto py-1 no-scrollbar">
                {images.map((imgUrl, idx) => (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`عرض الصورة رقم ${idx + 1}`}
                    className={`h-14 w-14 shrink-0 rounded-xl border-2 p-1 transition-all cursor-pointer ${
                      idx === safeImageIdx
                        ? 'border-[#1D4ED8] bg-white dark:bg-[#0E264A]'
                        : 'border-[#D8EEFB] dark:border-[#1E3F73] bg-[#F2FAFF] dark:bg-[#081830] opacity-75'
                    }`}
                  >
                    <ProductImage
                      src={imgUrl}
                      alt=""
                      containerClassName="h-full w-full rounded-lg bg-[#F2FAFF] dark:bg-[#081830]"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Availability, Category & Brand Meta Pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span
              className={`inline-flex items-center rounded-lg px-2.5 py-1 border ${
                isAvailable
                  ? 'bg-[#F2FAFF] dark:bg-[#0E264A] border-[#CBE7FA] dark:border-[#1E3F73] text-[#0284C7] dark:text-[#38BDF8]'
                  : 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 font-extrabold'
              }`}
            >
              {isAvailable ? 'متوفر الآن للطلب' : OUT_OF_STOCK_LABEL}
            </span>

            {showCategoryBadge && (
              <span className="inline-flex items-center rounded-lg bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#D8EEFB] dark:border-[#1E3F73] px-2.5 py-1 text-[#0F294A] dark:text-[#E0F2FE]">
                القسم: {categoryLabel}
              </span>
            )}

            {safeProduct.brand && (
              <span className="inline-flex items-center rounded-lg bg-[#F8FCFF] dark:bg-[#081830] border border-[#D8EEFB] dark:border-[#1E3F73] px-2.5 py-1 text-slate-600 dark:text-slate-300">
                {safeProduct.brand}
              </span>
            )}
          </div>

          {/* Title & Pricing */}
          <div>
            <h2
              id="mobile-sheet-product-title"
              className="text-lg font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] leading-snug"
            >
              {safeProduct.name}
            </h2>

            <div className="mt-3 rounded-2xl bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#D8EEFB] dark:border-[#1E3F73] p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <span className="font-num text-2xl font-extrabold text-[#1D4ED8] dark:text-[#38BDF8]">
                    {formatPriceEgp(effectivePrice)}
                  </span>
                  <span className="text-xs font-bold text-[#0F294A] dark:text-[#E0F2FE]">ج.م</span>
                  {hasDiscount && (
                    <span className="font-num text-xs font-semibold text-slate-400 line-through mr-1">
                      {formatPriceEgp(safeProduct.originalPrice)} ج.م
                    </span>
                  )}
                </div>

                {hasDiscount && (
                  <div className="flex items-center gap-1.5">
                    {discountPct > 0 && (
                      <span className="rounded-md bg-[#1D4ED8] px-2 py-0.5 text-[11px] font-extrabold text-white">
                        خصم <bdi className="font-num">{discountPct}%</bdi>
                      </span>
                    )}
                    {savings > 0 && (
                      <span className="text-xs font-extrabold text-[#0284C7] dark:text-[#38BDF8]">
                        توفير <bdi className="font-num">{formatPriceEgp(savings)}</bdi> ج.م
                      </span>
                    )}
                  </div>
                )}
              </div>

              {hasDiscount && formattedDiscountEndDate && (
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  ينتهي الخصم في:{' '}
                  <bdi className="font-num font-bold text-[#0B1F3A] dark:text-[#F0F9FF]">
                    {formattedDiscountEndDate}
                  </bdi>
                </p>
              )}
            </div>

            {hasDiscount && (
              <DiscountCountdownBadge product={safeProduct} variant="detail" className="mt-3" />
            )}
          </div>

          {/* Full Description */}
          <div>
            <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] mb-1.5">
              تفاصيل ووصف المنتج
            </h3>
            {showSeparateShortDesc && (
              <p className="text-xs sm:text-sm font-semibold text-[#0F294A] dark:text-[#E0F2FE] leading-relaxed mb-1.5">
                {safeProduct.shortDescription}
              </p>
            )}
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {safeProduct.description ||
                safeProduct.shortDescription ||
                `منتج مختار بعناية من ${siteConfig.storeName}.`}
            </p>
          </div>

          {/* Selectable Options & Quantity */}
          {safeProduct.options.length > 0 && (
            <div>
              <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] mb-2">
                اختيار الموديل / الخيار:
              </h3>
              <div className="flex flex-wrap gap-2">
                {safeProduct.options.map((opt) => {
                  const active = selectedOption === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSelectedOption(opt)}
                      className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-[#F2FAFF] dark:bg-[#0E264A] text-[#0F294A] dark:text-[#E0F2FE] border-[#CBE7FA] dark:border-[#1E3F73]'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity Stepper (available products only) */}
          {isAvailable && (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F8FCFF] dark:bg-[#0E264A] border border-[#D8EEFB] dark:border-[#1E3F73] px-3.5 py-2.5">
              <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF]">
                الكمية المطلوبة:
              </span>
              <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#081830] border border-[#CBE7FA] dark:border-[#1E3F73] p-0.5">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="تقليل الكمية"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#0B1F3A] dark:text-[#F0F9FF] active:bg-[#F2FAFF] dark:active:bg-[#153460] cursor-pointer"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="font-num min-w-[30px] text-center text-sm font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF]">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                  aria-label="زيادة الكمية"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#0B1F3A] dark:text-[#F0F9FF] active:bg-[#F2FAFF] dark:active:bg-[#153460] cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Technical Specifications */}
          {safeProduct.specs.length > 0 && (
            <div>
              <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] mb-2">
                المواصفات والتفاصيل الفنية
              </h3>
              <ul className="space-y-1.5 rounded-2xl bg-[#F8FCFF] dark:bg-[#081830] border border-[#E4F2FC] dark:border-[#1E3F73] p-3">
                {safeProduct.specs.map((spec, idx) => (
                  <li
                    key={`${spec}-${idx}`}
                    className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed"
                  >
                    <Check
                      className="h-4 w-4 text-[#0284C7] dark:text-[#38BDF8] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{spec}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Sticky Safe-Area Action Bar + Expandable Social Share Tray */}
        <div className="shrink-0 border-t border-[#D8EEFB] dark:border-[#1E3F73] bg-white dark:bg-[#081A33] px-3.5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] space-y-2.5">
          {shareOpen && (
            <div
              role="region"
              aria-label="خيارات مشاركة المنتج عبر التواصل الاجتماعي"
              className="rounded-2xl bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#CBE7FA] dark:border-[#1E3F73] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] truncate">
                  إرسال رابط المنتج عبر تطبيقات التواصل
                </p>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  aria-label="إغلاق خيارات المشاركة"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-[#F0F9FF] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={shareLinks.whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#081830] border border-[#CBE7FA] dark:border-[#1E3F73] px-2.5 py-2 text-xs font-bold text-[#0F294A] dark:text-[#E0F2FE] active:scale-[0.98] transition-transform whitespace-nowrap"
                >
                  <MessageCircle className="h-4 w-4 text-[#1D4ED8] dark:text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span>مشاركة <bdi>WhatsApp</bdi></span>
                </a>

                <a
                  href={shareLinks.facebookShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#081830] border border-[#CBE7FA] dark:border-[#1E3F73] px-2.5 py-2 text-xs font-bold text-[#0F294A] dark:text-[#E0F2FE] active:scale-[0.98] transition-transform whitespace-nowrap"
                >
                  <ExternalLink className="h-4 w-4 text-[#0284C7] dark:text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span>مشاركة <bdi>Facebook</bdi></span>
                </a>

                <a
                  href={shareLinks.telegramShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#081830] border border-[#CBE7FA] dark:border-[#1E3F73] px-2.5 py-2 text-xs font-bold text-[#0F294A] dark:text-[#E0F2FE] active:scale-[0.98] transition-transform whitespace-nowrap"
                >
                  <Send className="h-4 w-4 text-[#0284C7] dark:text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span>مشاركة <bdi>Telegram</bdi></span>
                </a>

                <a
                  href={shareLinks.xShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#081830] border border-[#CBE7FA] dark:border-[#1E3F73] px-2.5 py-2 text-xs font-bold text-[#0F294A] dark:text-[#E0F2FE] active:scale-[0.98] transition-transform whitespace-nowrap"
                >
                  <ExternalLink className="h-4 w-4 text-[#1D4ED8] dark:text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span>منصة <bdi>X</bdi></span>
                </a>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyProductLink()}
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                  copiedLink
                    ? 'bg-[#0B2354] dark:bg-[#1D4ED8] text-white'
                    : 'bg-white dark:bg-[#081830] border border-[#CBE7FA] dark:border-[#1E3F73] text-[#1D4ED8] dark:text-[#38BDF8]'
                }`}
              >
                {copiedLink ? (
                  <>
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>تم نسخ رابط المنتج بنجاح</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>نسخ رابط المنتج المباشر</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            {isAvailable ? (
              <>
                <button
                  type="button"
                  disabled={justAdded}
                  onClick={() =>
                    triggerAdd(safeProduct, {
                      selectedOption,
                      quantity,
                    })
                  }
                  aria-label={`أضف ${safeProduct.name} إلى السلة`}
                  className={`inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-3 text-xs min-[380px]:text-sm font-extrabold transition-all duration-150 active:scale-[0.98] whitespace-nowrap cursor-pointer ${
                    justAdded
                      ? 'bg-emerald-600 text-white border border-emerald-600'
                      : 'bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#CBE7FA] dark:border-[#1E3F73] text-[#0F294A] dark:text-[#E0F2FE] hover:bg-[#E2F3FE] dark:hover:bg-[#153460]'
                  }`}
                >
                  {justAdded ? (
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShoppingCart className="h-4 w-4 shrink-0 text-[#0284C7] dark:text-[#38BDF8]" aria-hidden="true" />
                  )}
                  <span>{justAdded ? 'تمت الإضافة' : 'أضف إلى السلة'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const target = safeProduct;
                    onClose();
                    onOrderProduct(target);
                  }}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] active:scale-[0.98] px-2.5 py-3 text-xs min-[380px]:text-sm font-extrabold text-white transition-all whitespace-nowrap cursor-pointer"
                >
                  <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>طلب <bdi>WhatsApp</bdi></span>
                </button>
              </>
            ) : (
              <div className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/35 px-3 py-2.5 text-center">
                <span className="text-sm font-extrabold text-red-600 dark:text-red-400">
                  {OUT_OF_STOCK_LABEL}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleShareButtonClick}
              aria-expanded={shareOpen}
              aria-label="مشاركة المنتج"
              className={`inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl border px-3 py-3 text-xs font-extrabold transition-all whitespace-nowrap cursor-pointer active:scale-[0.98] ${
                shareOpen
                  ? 'bg-[#E0F2FE] dark:bg-[#163663] border-[#0284C7] text-[#0B2354] dark:text-[#F0F9FF]'
                  : 'bg-[#F2FAFF] dark:bg-[#0E264A] border-[#CBE7FA] dark:border-[#1E3F73] text-[#0F294A] dark:text-[#E0F2FE] hover:bg-[#E2F3FE] dark:hover:bg-[#153460]'
              }`}
            >
              <Share2 className="h-4 w-4 text-[#1D4ED8] dark:text-[#38BDF8] shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
