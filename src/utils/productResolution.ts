import { Product } from '../types/store';
import { CartItem } from './cartLogic';
import { isProductAvailable } from './catalogLogic';

export type ProductResolutionStatus = 'found' | 'not_found' | 'offline_unavailable';

export interface ProductResolutionResult {
  status: ProductResolutionStatus;
  product: Product | null;
  source?: 'live' | 'admin' | 'offline_db' | 'cart_cache' | 'cloud';
}

export function normalizeProductForDisplay(product: Product): Product {
  return {
    ...product,
    id: typeof product.id === 'string' ? product.id.trim() : String(product.id ?? ''),
    name: typeof product.name === 'string' ? product.name : '',
    brand: typeof product.brand === 'string' ? product.brand : '',
    category: typeof product.category === 'string' ? product.category : '',
    categoryId: typeof product.categoryId === 'string' ? product.categoryId : '',
    shortDescription:
      typeof product.shortDescription === 'string' ? product.shortDescription : '',
    description: typeof product.description === 'string' ? product.description : '',
    price: Number.isFinite(Number(product.price)) ? Number(product.price) : 0,
    originalPrice: Number.isFinite(Number(product.originalPrice))
      ? Number(product.originalPrice)
      : Number.isFinite(Number(product.price))
        ? Number(product.price)
        : 0,
    discountEnabled: Boolean(product.discountEnabled),
    discountType: product.discountType === 'fixed' ? 'fixed' : 'percentage',
    discountValue:
      typeof product.discountValue === 'number' && Number.isFinite(product.discountValue)
        ? product.discountValue
        : undefined,
    discountStartDate:
      typeof product.discountStartDate === 'string' ? product.discountStartDate : '',
    discountEndDate:
      typeof product.discountEndDate === 'string' ? product.discountEndDate : '',
    inStock: isProductAvailable(product),
    isFeatured: Boolean(product.isFeatured),
    featuredOrder:
      typeof product.featuredOrder === 'number' && Number.isFinite(product.featuredOrder)
        ? product.featuredOrder
        : 0,
    isPublished: product.isPublished !== false,
    images: Array.isArray(product.images)
      ? product.images.map(String).filter((s) => s.trim().length > 0)
      : [],
    specs: Array.isArray(product.specs)
      ? product.specs.map(String).filter((s) => s.trim().length > 0)
      : [],
    options: Array.isArray(product.options)
      ? product.options.map(String).filter((s) => s.trim().length > 0)
      : [],
    authorUid: typeof product.authorUid === 'string' ? product.authorUid : 'admin',
    createdAt: typeof product.createdAt === 'string' ? product.createdAt : '',
    updatedAt: typeof product.updatedAt === 'string' ? product.updatedAt : '',
  };
}

export function formatDiscountEndDateLabel(dateStr?: string): string {
  const trimmed = (dateStr || '').trim();
  if (!trimmed) return '';

  const isoDateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const [, y, m, d] = isoDateOnly;
    return `${y}/${m}/${d}`;
  }

  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}/${m}/${d}`;
  }

  return trimmed;
}

export function findExactProductInList(
  list: ReadonlyArray<Product> | null | undefined,
  productId: string,
  options?: { allowUnpublished?: boolean }
): Product | null {
  const cleanId = (productId || '').trim();
  if (!cleanId || !Array.isArray(list)) return null;
  const allowUnpublished = Boolean(options?.allowUnpublished);

  for (const item of list) {
    if (!item || item.id !== cleanId) continue;
    if (!allowUnpublished && item.isPublished === false) continue;
    return normalizeProductForDisplay(item);
  }
  return null;
}

export function findProductInCartItems(
  cartItems: ReadonlyArray<CartItem> | null | undefined,
  productId: string
): Product | null {
  const cleanId = (productId || '').trim();
  if (!cleanId || !Array.isArray(cartItems)) return null;

  for (const item of cartItems) {
    if (!item || item.productId !== cleanId) continue;
    if (item.productSnapshot && item.productSnapshot.id === cleanId) {
      return normalizeProductForDisplay(item.productSnapshot);
    }
  }
  return null;
}

export async function resolveProductById(params: {
  productId: string;
  liveProducts: ReadonlyArray<Product>;
  adminProducts?: ReadonlyArray<Product> | null;
  cartItems?: ReadonlyArray<CartItem>;
  isOnline: boolean;
  allowUnpublished?: boolean;
  fetchFromOfflineDb?: (id: string) => Promise<Product | null>;
  fetchFromCloud?: (id: string) => Promise<Product | null>;
}): Promise<ProductResolutionResult> {
  const cleanId = (params.productId || '').trim();
  if (!cleanId) {
    return { status: 'not_found', product: null };
  }

  // 1. Live in-memory catalog (exact ID match only)
  const fromLive = findExactProductInList(params.liveProducts, cleanId, {
    allowUnpublished: params.allowUnpublished,
  });
  if (fromLive) {
    return { status: 'found', product: fromLive, source: 'live' };
  }

  // 2. Authorized admin catalog (includes drafts when signed in as developer)
  if (params.adminProducts && params.adminProducts.length > 0) {
    const fromAdmin = findExactProductInList(params.adminProducts, cleanId, {
      allowUnpublished: true,
    });
    if (fromAdmin) {
      return { status: 'found', product: fromAdmin, source: 'admin' };
    }
  }

  // 3. Offline IndexedDB cache
  if (params.fetchFromOfflineDb) {
    try {
      const fromIdb = await params.fetchFromOfflineDb(cleanId);
      if (
        fromIdb &&
        fromIdb.id === cleanId &&
        (params.allowUnpublished || fromIdb.isPublished !== false)
      ) {
        return {
          status: 'found',
          product: normalizeProductForDisplay(fromIdb),
          source: 'offline_db',
        };
      }
    } catch {
      // Fall through cleanly to next source
    }
  }

  // 4. Local cart snapshots (useful if product was added to cart & stored offline)
  const fromCart = findProductInCartItems(params.cartItems, cleanId);
  if (fromCart) {
    return { status: 'found', product: fromCart, source: 'cart_cache' };
  }

  // 5. Online direct Firestore lookup (handles direct deep links before full subscription finishes)
  if (params.isOnline && params.fetchFromCloud) {
    try {
      const fromCloud = await params.fetchFromCloud(cleanId);
      if (
        fromCloud &&
        fromCloud.id === cleanId &&
        (params.allowUnpublished || fromCloud.isPublished !== false)
      ) {
        return {
          status: 'found',
          product: normalizeProductForDisplay(fromCloud),
          source: 'cloud',
        };
      }
    } catch {
      // Handled gracefully below
    }
  }

  return {
    status: params.isOnline ? 'not_found' : 'offline_unavailable',
    product: null,
  };
}
