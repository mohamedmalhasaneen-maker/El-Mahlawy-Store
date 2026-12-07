import { Check, Eye, MessageCircle, ShoppingCart } from 'lucide-react';
import { useSiteConfig } from '../contexts/SiteConfigContext';
import { useAddToCartButton } from '../contexts/CartContext';
import { Product } from '../types/store';
import {
  OUT_OF_STOCK_LABEL,
  buildWhatsAppOrderUrl,
  calculateDiscountPercent,
  calculateSavingsAmount,
  formatPriceEgp,
  getDiscountedProducts,
  getEffectiveProductPrice,
  isProductAvailable,
} from '../utils/catalogLogic';
import { buildProductImageAlt } from '../utils/seo';
import { ProductImage } from './ProductImage';
import { DiscountCountdownBadge } from './DiscountCountdownBadge';

function OfferAddToCartButton({ product }: { product: Product }) {
  const { justAdded, triggerAdd } = useAddToCartButton();
  return (
    <button
      type="button"
      disabled={justAdded}
      onClick={(e) => {
        e.stopPropagation();
        triggerAdd(product, {
          selectedOption: product.options?.[0] || '',
          quantity: 1,
        });
      }}
      aria-label={`أضف ${product.name} إلى السلة`}
      className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer ${
        justAdded
          ? 'bg-emerald-600 text-white border border-emerald-600'
          : 'bg-[#F2FAFF] dark:bg-[#081830] hover:bg-[#E2F3FE] dark:hover:bg-[#153460] border border-[#CBE7FA] dark:border-[#1E3F73] text-[#0F294A] dark:text-[#E0F2FE]'
      }`}
    >
      {justAdded ? (
        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <ShoppingCart className="h-4 w-4 shrink-0 text-[#0284C7] dark:text-[#38BDF8]" aria-hidden="true" />
      )}
      <span>{justAdded ? 'تمت الإضافة' : 'أضف إلى السلة'}</span>
    </button>
  );
}

interface OffersSectionProps {
  products: Product[];
  onViewDetails: (product: Product) => void;
  publicOrigin?: string;
}

export function OffersSection({ products, onViewDetails, publicOrigin }: OffersSectionProps) {
  const siteConfig = useSiteConfig();
  const discountedProducts = getDiscountedProducts(products);

  if (!siteConfig.showOffersSection || discountedProducts.length === 0) {
    return null;
  }

  return (
    <section
      id="offers-section"
      aria-labelledby="offers-heading"
      className="bg-[#F2FAFF] dark:bg-[#081830] border-b border-[#D8EEFB] dark:border-[#163663] py-12 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs sm:text-sm font-bold text-[#0284C7] dark:text-[#38BDF8] mb-1.5">
              تخفيضات حصرية ومحدثة تلقائيًا
            </p>
            <h2
              id="offers-heading"
              className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF]"
              style={{ textWrap: 'balance' }}
            >
              عروض وخصومات {siteConfig.storeName}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-md">
            جميع المنتجات المعروضة هنا مفعّل عليها خصم مباشر الآن — اطلب عبر واتساب بالسعر المخفّض
            فورًا.
          </p>
        </div>

        {/* Discounted Products Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
          {discountedProducts.map((product) => {
            const isAvailable = isProductAvailable(product);
            const effectivePrice = getEffectiveProductPrice(product);
            const discountPct = calculateDiscountPercent(product.originalPrice, effectivePrice);
            const savings = calculateSavingsAmount(product.originalPrice, effectivePrice);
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

            return (
              <article
                key={product.id}
                onClick={() => onViewDetails(product)}
                className="flex flex-col sm:flex-row items-stretch rounded-2xl bg-white dark:bg-[#0E264A] border border-[#CBE7FA] dark:border-[#1E3F73] overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#38BDF8] cursor-pointer"
              >
                {/* Offer Image */}
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    onViewDetails(product);
                  }}
                  role="presentation"
                  className="relative sm:w-52 shrink-0 cursor-pointer bg-[#F7FCFF] dark:bg-[#081830] border-b sm:border-b-0 sm:border-l border-[#E4F3FC] dark:border-[#1E3F73]"
                >
                  <DiscountCountdownBadge
                    product={product}
                    variant="card"
                    className="absolute top-3 right-3 z-20 max-w-[90%]"
                  />

                  <ProductImage
                    src={product.images?.[0]}
                    alt={buildProductImageAlt(product)}
                    showPedestalHalo={true}
                    containerClassName="h-56 sm:h-full w-full p-2.5 bg-[#F7FCFF] dark:bg-[#081830]"
                    className=""
                  />
                </div>

                {/* Offer Content */}
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <p className="text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8] mb-1">
                      {product.brand ? `${product.brand} · ` : ''}وفّر{' '}
                      <span className="font-num">{formatPriceEgp(savings)}</span> ج.م
                    </p>
                    <h3 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] leading-snug mb-2">
                      <a
                        href={`/product/${encodeURIComponent(product.id)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          onViewDetails(product);
                        }}
                        className="text-right hover:text-[#1D4ED8] dark:hover:text-[#38BDF8] transition-colors cursor-pointer"
                      >
                        {product.name}
                      </a>
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 mb-3">
                      {product.shortDescription || product.description}
                    </p>

                    <DiscountCountdownBadge product={product} variant="banner" className="mb-3" />
                  </div>

                  <div>
                    {/* Before & After Price Comparison */}
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-[#EBF6FE] dark:border-[#1E3F73] pt-3 mb-3.5">
                      <div>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                          السعر بعد الخصم
                        </span>
                        <span className="font-num text-xl sm:text-2xl font-extrabold text-[#1D4ED8] dark:text-[#38BDF8]">
                          {formatPriceEgp(effectivePrice)}{' '}
                          <span className="text-xs font-bold text-[#0F294A] dark:text-[#E0F2FE]">
                            ج.م
                          </span>
                        </span>
                      </div>

                      <div className="text-left">
                        <span className="block text-[11px] text-slate-400">السعر قبل الخصم</span>
                        <span className="font-num text-sm font-semibold text-slate-400 line-through">
                          {formatPriceEgp(product.originalPrice)} ج.م
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isAvailable ? (
                        <>
                          {whatsappUrl && (
                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`طلب العرض عبر واتساب: ${product.name}`}
                              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-4 py-2 text-xs sm:text-sm font-bold text-white transition-colors whitespace-nowrap shrink-0"
                            >
                              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>طلب العرض</span>
                            </a>
                          )}

                          <OfferAddToCartButton product={product} />
                        </>
                      ) : (
                        <div className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/35 px-3.5 py-2 text-center">
                          <span className="text-xs sm:text-sm font-extrabold text-red-600 dark:text-red-400">
                            {OUT_OF_STOCK_LABEL}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewDetails(product);
                        }}
                        aria-label={`تفاصيل العرض: ${product.name}`}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#F2FAFF] dark:bg-[#081830] hover:bg-[#E2F3FE] dark:hover:bg-[#153460] border border-[#CBE7FA] dark:border-[#1E3F73] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#0F294A] dark:text-[#E0F2FE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Eye
                          className="h-4 w-4 text-[#0284C7] dark:text-[#38BDF8]"
                          aria-hidden="true"
                        />
                        <span>التفاصيل</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

