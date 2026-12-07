import { Eye, MessageCircle, Share2, Check, ShoppingCart, Heart } from 'lucide-react';
import { useState } from 'react';
import { useSiteConfig } from '../contexts/SiteConfigContext';
import { useAddToCartButton, useCart } from '../contexts/CartContext';
import { Product } from '../types/store';
import {
  OUT_OF_STOCK_LABEL,
  buildProductShareUrl,
  buildWhatsAppOrderUrl,
  formatPriceEgp,
  getEffectiveProductPrice,
  isDiscountActive,
  isProductAvailable,
} from '../utils/catalogLogic';
import { buildProductImageAlt } from '../utils/seo';
import { ProductImage } from './ProductImage';
import { DiscountCountdownBadge } from './DiscountCountdownBadge';

interface ProductCardProps {
  product: Product;
  onViewDetails: (product: Product) => void;
  publicOrigin?: string;
}

export function ProductCard({ product, onViewDetails, publicOrigin }: ProductCardProps) {
  const siteConfig = useSiteConfig();
  const { isFavorite: checkIsFavorite, toggleFavorite } = useCart();
  const { justAdded, triggerAdd } = useAddToCartButton();
  const [copied, setCopied] = useState(false);

  const isFavorite = checkIsFavorite(product.id);
  const isAvailable = isProductAvailable(product);
  const hasDiscount = isDiscountActive(product);
  const effectivePrice = getEffectiveProductPrice(product);

  const whatsappUrl = isAvailable
    ? buildWhatsAppOrderUrl({
        product,
        selectedOption: product.options[0],
        quantity: 1,
        baseOrigin: publicOrigin,
        whatsappNumber: siteConfig.primaryWhatsApp,
        storeName: siteConfig.storeName,
        storeSubtitle: siteConfig.storeSubtitle,
      })
    : '';

  const shareUrl = buildProductShareUrl(product.id, publicOrigin);

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (navigator.share) {
        await navigator.share({
          title: product.name,
          text: product.shortDescription || product.description,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        try {
          await navigator.clipboard.writeText(shareUrl);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Ignore
        }
      }
    }
  };

  const handleAddToCart = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAvailable) return;
    triggerAdd(product, {
      selectedOption: product.options?.[0] || '',
      quantity: 1,
    });
  };

  const handleToggleFav = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleFavorite(product.id);
  };

  const handleOpenCardDetails = () => {
    onViewDetails(product);
  };

  return (
    <article
      onClick={handleOpenCardDetails}
      className="group flex flex-col justify-between rounded-2xl bg-white dark:bg-[#0E264A] border border-[#D8EEFB] dark:border-[#1E3F73] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-[#7DD3FC] dark:hover:border-[#38BDF8] cursor-pointer"
    >
      <div>
        {/* Dedicated Light/Dark Harmonious Product Image Area */}
        <div className="relative p-3 pb-0">
          <div
            onClick={(e) => {
              e.stopPropagation();
              handleOpenCardDetails();
            }}
            role="presentation"
            className="relative cursor-pointer overflow-hidden rounded-xl bg-[#F2FAFF] dark:bg-[#081830]"
          >
            {hasDiscount && (
              <DiscountCountdownBadge
                product={product}
                variant="card"
                className="absolute top-3 right-3 z-20 max-w-[90%]"
              />
            )}

            {!isAvailable && (
              <span className="absolute top-3 left-3 z-20 rounded-lg bg-red-600/95 px-2.5 py-1 text-xs font-extrabold text-white shadow-xs">
                {OUT_OF_STOCK_LABEL}
              </span>
            )}

            {/* Favorite Button */}
            <button
              type="button"
              onClick={handleToggleFav}
              title="إضافة للمفضلة"
              aria-label={isFavorite ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`}
              className={`absolute top-12 left-3 z-25 flex h-9 w-9 items-center justify-center rounded-xl border shadow-sm transition-all duration-200 active:scale-90 cursor-pointer ${
                isFavorite
                  ? 'bg-rose-500 border-rose-500 text-white'
                  : 'bg-white/90 dark:bg-[#0E264A]/90 border-white dark:border-[#1E3F73] text-rose-500 hover:bg-white dark:hover:bg-[#1E3F73]'
              }`}
            >
              <Heart className={`h-4 w-4 ${isFavorite ? 'fill-white' : ''}`} />
            </button>

            {/* Quick Share Button in Image Area */}
            <button
              type="button"
              onClick={handleShare}
              title="مشاركة الرابط"
              aria-label={`مشاركة رابط ${product.name}`}
              className={`absolute bottom-3 left-3 z-20 flex h-9 w-9 items-center justify-center rounded-xl border shadow-sm transition-all duration-200 active:scale-90 cursor-pointer ${
                copied
                  ? 'bg-emerald-500 border-emerald-500 text-white'
                  : 'bg-white/90 dark:bg-[#0E264A]/90 border-white dark:border-[#1E3F73] text-[#0284C7] dark:text-[#38BDF8] hover:bg-white dark:hover:bg-[#1E3F73]'
              }`}
            >
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Share2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <ProductImage
              src={product.images?.[0]}
              alt={buildProductImageAlt(product)}
              showPedestalHalo={true}
              containerClassName="aspect-square w-full p-2.5"
              className="group-hover:scale-[1.02]"
            />
          </div>
        </div>

        {/* Product Info */}
        <div className="px-5 pt-4 pb-3">
          {(product.brand || product.categoryId || product.category) && (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8] mb-1.5">
              {product.brand && <span>{product.brand}</span>}
              {product.brand && (product.categoryId || product.category) && (
                <span aria-hidden="true">·</span>
              )}
              {(product.categoryId || product.category) && (
                <span className="text-slate-500 dark:text-slate-400 font-normal">
                  {product.category || 'بدون قسم'}
                </span>
              )}
            </div>
          )}

          <h3 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] leading-snug mb-2">
            <a
              href={`/product/${encodeURIComponent(product.id)}`}
              onClick={(e) => {
                e.stopPropagation();
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                handleOpenCardDetails();
              }}
              className="text-right hover:text-[#1D4ED8] dark:hover:text-[#38BDF8] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1D4ED8] rounded"
            >
              {product.name}
            </a>
          </h3>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 min-h-[2.6rem]">
            {product.shortDescription || product.description}
          </p>
        </div>
      </div>

      {/* Pricing & Actions Footer */}
      <div className="px-5 pb-5 pt-2">
        <div className="flex items-baseline justify-between gap-2 border-t border-[#E8F4FD] dark:border-[#1E3F73] pt-3.5 mb-4">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="font-num text-xl sm:text-2xl font-extrabold text-[#1D4ED8] dark:text-[#38BDF8]">
              {formatPriceEgp(effectivePrice)}
            </span>
            <span className="text-xs font-bold text-[#0F294A] dark:text-[#E0F2FE]">ج.م</span>

            {hasDiscount && (
              <span className="font-num text-xs sm:text-sm text-slate-400 dark:text-slate-400 line-through mr-1">
                {formatPriceEgp(product.originalPrice)} ج.م
              </span>
            )}
          </div>

          <span
            className={`text-xs ${
              isAvailable
                ? 'font-semibold text-[#0284C7] dark:text-[#38BDF8]'
                : 'font-extrabold text-red-600 dark:text-red-400'
            }`}
          >
            {isAvailable ? 'متوفر' : OUT_OF_STOCK_LABEL}
          </span>
        </div>

        {isAvailable ? (
          <div className="grid grid-cols-1 gap-2.5">
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                aria-label={`طلب المنتج عبر واتساب: ${product.name}`}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-4 py-2.5 text-xs sm:text-sm font-bold text-white transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>طلب المنتج عبر واتساب</span>
              </a>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={justAdded}
                aria-label={`أضف ${product.name} إلى السلة`}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold transition-all duration-150 active:scale-[0.97] whitespace-nowrap cursor-pointer ${
                  justAdded
                    ? 'bg-emerald-600 text-white border border-emerald-600 shadow-xs'
                    : 'bg-[#F2FAFF] dark:bg-[#0B1F3A] hover:bg-[#E2F3FE] dark:hover:bg-[#153460] border border-[#CBE7FA] dark:border-[#1E3F73] text-[#0F294A] dark:text-[#E0F2FE]'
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
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenCardDetails();
                }}
                aria-label={`عرض التفاصيل: ${product.name}`}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#F2FAFF] dark:bg-[#0B1F3A] hover:bg-[#E2F3FE] dark:hover:bg-[#153460] border border-[#CBE7FA] dark:border-[#1E3F73] px-3 py-2 text-xs font-bold text-[#0F294A] dark:text-[#E0F2FE] transition-colors cursor-pointer"
              >
                <Eye className="h-4 w-4 text-[#0284C7] dark:text-[#38BDF8]" />
                <span>التفاصيل</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5">
            <div className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/35 px-4 py-2.5 text-center">
              <span className="text-sm font-extrabold text-red-600 dark:text-red-400">
                {OUT_OF_STOCK_LABEL}
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenCardDetails();
              }}
              aria-label={`عرض التفاصيل: ${product.name}`}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#F2FAFF] dark:bg-[#0B1F3A] hover:bg-[#E2F3FE] dark:hover:bg-[#153460] border border-[#CBE7FA] dark:border-[#1E3F73] px-3 py-2 text-xs font-bold text-[#0F294A] dark:text-[#E0F2FE] transition-colors cursor-pointer"
            >
              <Eye className="h-4 w-4 text-[#0284C7] dark:text-[#38BDF8]" />
              <span>التفاصيل</span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
