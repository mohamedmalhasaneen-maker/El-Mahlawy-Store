import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Layers,
  Loader2,
  MessageCircle,
  RotateCcw,
  Search,
  Star,
  WifiOff,
  X,
} from 'lucide-react';
import './lib/firebase';
import { SiteConfigContext } from './contexts/SiteConfigContext';
import { CartProvider } from './contexts/CartContext';
import { Product, ProductFormInput, SortOption } from './types/store';
import {
  filterAndSortProducts,
  getDiscountedProducts,
  getFeaturedProducts,
  isProductAvailable,
  isStorefrontShowingFeatured,
} from './utils/catalogLogic';
import { DEFAULT_SITE_CONFIG, SiteConfig, sanitizeSiteConfig } from './utils/siteConfig';
import {
  DiscountQuickUpdatePayload,
  User,
  auth,
  db,
  doc,
  runTransaction,
  checkUserIsCloudAdmin,
  createCloudProduct,
  deleteCloudProduct,
  fetchCloudProductById,
  isAuthorizedDeveloperUser,
  migrateLegacySiteConfigMapsInCloud,
  onAuthStateChanged,
  reassignCloudProductsCategory,
  reorderCloudFeaturedProducts,
  saveCloudSiteConfig,
  signOutAdmin,
  subscribeToAllProductsForAdmin,
  subscribeToPublishedProducts,
  subscribeToSiteConfig,
  updateCloudProduct,
  updateCloudProductDiscount,
  updateCloudProductFlags,
} from './lib/firebase';
import { isPermanentAuthSessionInvalidError } from './utils/developerAuth';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { OffersSection } from './components/OffersSection';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { AboutUsPage } from './components/AboutUsPage';
import { DeveloperSettingsPage } from './components/DeveloperSettingsPage';
import { Footer } from './components/Footer';
import { MobileStorefront } from './components/mobile/MobileStorefront';
import { MobileProductSheet } from './components/mobile/MobileProductSheet';
import { MobileOrderSheet } from './components/mobile/MobileOrderSheet';
import { TechBackground } from './components/TechBackground';
import { ValuesAndPrinciplesSection } from './components/ValuesAndPrinciplesSection';
import { RatingInvitationPrompt } from './components/RatingInvitationPrompt';
import { RatingFormModal } from './components/RatingFormModal';
import { CartAndFavoritesDrawer } from './components/CartAndFavoritesDrawer';
import {
  idbGetCartItems,
  idbGetProductById,
  idbGetProducts,
  idbGetSiteConfig,
  idbSaveProduct,
  idbSaveProducts,
  idbSaveSiteConfig,
  lsGetCartItems,
} from './utils/offlineDb';
import { listenForRatingPromptTrigger, recordUsefulActivity } from './utils/activityTracker';
import { useTheme } from './utils/useTheme';
import { useIsMobile } from './hooks/useIsMobile';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import {
  findExactProductInList,
  normalizeProductForDisplay,
  resolveProductById,
} from './utils/productResolution';
import { smoothScrollToTop } from './utils/smoothScroll';
import { getCategoryIcon, getCategoryIdByName, getCategoryName, getOrderedCategories } from './constants/categories';
import {
  SeoRouteInfo,
  buildPageSeoMetadata,
  buildStructuredDataGraph,
  parseStoreSeoRoute,
  syncDocumentSeoHead,
} from './utils/seo';

const SITE_CONFIG_CACHE_KEY = 'mahallawy_site_config_v1';

function loadCachedSiteConfig(): SiteConfig {
  try {
    const raw = localStorage.getItem(SITE_CONFIG_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SiteConfig>;
      if (parsed && typeof parsed === 'object' && typeof parsed.storeName === 'string') {
        return sanitizeSiteConfig(
          parsed,
          typeof parsed.updatedBy === 'string' ? parsed.updatedBy : 'system'
        );
      }
    }
  } catch {
    // Ignore malformed cache
  }
  return DEFAULT_SITE_CONFIG;
}

function readWindowLocationSnapshot(): { pathname: string; search: string; hash: string } {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '', hash: '' };
  }
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
    hash: window.location.hash || '',
  };
}

function resolveViewFromRoute(
  route: SeoRouteInfo,
  pathname: string,
  hash: string
): 'store' | 'about' | 'developer' {
  if (route.kind === 'developer') return 'developer';
  if (route.kind === 'about') {
    if ((pathname === '/' || pathname === '') && hash.toLowerCase() === '#about') {
      return 'store';
    }
    return 'about';
  }
  return 'store';
}

export default function App() {
  const { isDark, toggleTheme } = useTheme();
  const isMobile = useIsMobile();
  const { isOnline } = useNetworkStatus();
  const [locationSnapshot, setLocationSnapshot] = useState(readWindowLocationSnapshot);

  const initialRoute = useMemo(() => {
    const snap = readWindowLocationSnapshot();
    return parseStoreSeoRoute(snap.pathname, snap.search, snap.hash);
  }, []);

  const [activeView, setActiveView] = useState<'store' | 'about' | 'developer'>(() => {
    const snap = readWindowLocationSnapshot();
    return resolveViewFromRoute(initialRoute, snap.pathname, snap.hash);
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [adminProducts, setAdminProducts] = useState<Product[] | null>(null);
  const [isLoadingProducts, setIsLoadingProducts] = useState<boolean>(true);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(loadCachedSiteConfig);
  const [isSiteConfigLoaded, setIsSiteConfigLoaded] = useState<boolean>(false);

  // Firebase Auth state for Developer Settings
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isCloudAdmin, setIsCloudAdmin] = useState(false);

  // Storefront search, sort & unified product detail/order modal state
  const [searchQuery, setSearchQuery] = useState<string>(() =>
    initialRoute.kind === 'search' ? initialRoute.query : ''
  );
  const [sortBy, setSortBy] = useState<SortOption>(SortOption.NEWEST);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [mobileOrderProduct, setMobileOrderProduct] = useState<Product | null>(null);
  const [sharedProductId, setSharedProductId] = useState<string | null>(() =>
    initialRoute.kind === 'product' ? initialRoute.productId : null
  );
  const [productRouteStatus, setProductRouteStatus] = useState<
    'idle' | 'loading' | 'not_found' | 'offline_unavailable'
  >(() => (initialRoute.kind === 'product' ? 'loading' : 'idle'));
  const [productResolveRetryNonce, setProductResolveRetryNonce] = useState<number>(0);
  const returnUrlRef = useRef<string>('/');

  const [publicOrigin, setPublicOrigin] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(() =>
    initialRoute.kind === 'category' ? initialRoute.categoryId : 'all'
  );

  // Cart & Favorites Drawer State
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [cartTab, setCartTab] = useState<'cart' | 'favorites'>('cart');

  // Visitor Rating invitation prompt & modal state
  const [isRatingPromptOpen, setIsRatingPromptOpen] = useState(false);
  const [isRatingModalOpen, setIsRatingModalOpen] = useState(false);

  const updateBrowserUrl = useCallback((nextUrl: string, mode: 'push' | 'replace' = 'push') => {
    if (typeof window === 'undefined') return;
    try {
      const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (currentFull !== nextUrl) {
        if (mode === 'replace') {
          window.history.replaceState(window.history.state, '', nextUrl);
        } else {
          window.history.pushState(null, '', nextUrl);
        }
      }
      setLocationSnapshot(readWindowLocationSnapshot());
    } catch {}
  }, []);

  useEffect(() => {
    return listenForRatingPromptTrigger(() => {
      setIsRatingPromptOpen(true);
    });
  }, []);

  const getStoreFallbackPath = useCallback((catId: string): string => {
    if (catId && catId !== 'all' && catId !== 'featured') {
      return `/category/${encodeURIComponent(catId)}`;
    }
    return '/';
  }, []);

  const handleSelectProduct = useCallback(
    (product: Product | null) => {
      if (product) {
        const allowAdminDrafts = isAuthorizedDeveloperUser(currentUser) && isCloudAdmin;
        const resolved =
          findExactProductInList(products, product.id) ||
          (adminProducts && allowAdminDrafts
            ? findExactProductInList(adminProducts, product.id, { allowUnpublished: true })
            : null) ||
          normalizeProductForDisplay(product);

        let alreadyOnProductRoute = false;
        if (typeof window !== 'undefined') {
          const snap = readWindowLocationSnapshot();
          const curRoute = parseStoreSeoRoute(snap.pathname, snap.search, snap.hash);
          if (curRoute.kind === 'product') {
            alreadyOnProductRoute = true;
          } else {
            returnUrlRef.current = `${snap.pathname}${snap.search}${snap.hash}` || '/';
          }
        }

        setSelectedProduct(resolved);
        setSharedProductId(null);
        setProductRouteStatus('idle');
        recordUsefulActivity('view_product_details', resolved.name);
        void idbSaveProduct(resolved).catch(() => {});
        updateBrowserUrl(
          `/product/${encodeURIComponent(resolved.id)}`,
          alreadyOnProductRoute ? 'replace' : 'push'
        );
        return;
      }

      setSelectedProduct(null);
      setSharedProductId(null);
      setProductRouteStatus('idle');

      if (typeof window !== 'undefined') {
        const snap = readWindowLocationSnapshot();
        const currentRoute = parseStoreSeoRoute(snap.pathname, snap.search, snap.hash);
        if (currentRoute.kind === 'product') {
          const candidateReturn = returnUrlRef.current;
          const fallback =
            candidateReturn &&
            parseStoreSeoRoute(candidateReturn.split('?')[0] || '/').kind !== 'product'
              ? candidateReturn
              : getStoreFallbackPath(selectedCategoryId);
          updateBrowserUrl(fallback, 'replace');
        }
      }
    },
    [
      adminProducts,
      currentUser,
      getStoreFallbackPath,
      isCloudAdmin,
      products,
      selectedCategoryId,
      updateBrowserUrl,
    ]
  );

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    if (query.trim().length > 1) {
      recordUsefulActivity('search', query.trim());
    }
  };

  const handleCategoryChange = (categoryId: string) => {
    setSelectedCategoryId(categoryId);
    if (categoryId === 'featured') {
      setSortBy(SortOption.FEATURED);
    } else if (sortBy === SortOption.FEATURED) {
      setSortBy(SortOption.NEWEST);
    }
    if (categoryId !== 'all' && categoryId !== 'featured') {
      recordUsefulActivity('category_switch', categoryId);
    }
    updateBrowserUrl(getStoreFallbackPath(categoryId), 'push');
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (
      (window.location.pathname === '/' || window.location.pathname === '') &&
      window.location.hash.toLowerCase() === '#about'
    ) {
      updateBrowserUrl(window.location.pathname + window.location.search || '/', 'replace');
      setActiveView('store');
    }

    const syncFromWindowLocation = () => {
      const snap = readWindowLocationSnapshot();
      setLocationSnapshot(snap);
      const route = parseStoreSeoRoute(snap.pathname, snap.search, snap.hash);

      if (route.kind === 'developer') {
        setActiveView('developer');
        setSelectedProduct(null);
        setSharedProductId(null);
        setProductRouteStatus('idle');
        setMobileOrderProduct(null);
        return;
      }

      if (route.kind === 'about') {
        setActiveView('about');
        setSelectedProduct(null);
        setSharedProductId(null);
        setProductRouteStatus('idle');
        setMobileOrderProduct(null);
        return;
      }

      setActiveView('store');
      if (route.kind === 'product') {
        setSharedProductId(route.productId);
      } else {
        setSelectedProduct(null);
        setSharedProductId(null);
        setProductRouteStatus('idle');
      }

      if (route.kind === 'category') {
        setSelectedCategoryId(route.categoryId);
      } else if (route.kind === 'home') {
        setSelectedCategoryId('all');
      }

      if (route.kind === 'search') {
        setSearchQuery(route.query);
      }
    };

    window.addEventListener('hashchange', syncFromWindowLocation);
    window.addEventListener('popstate', syncFromWindowLocation);
    return () => {
      window.removeEventListener('hashchange', syncFromWindowLocation);
      window.removeEventListener('popstate', syncFromWindowLocation);
    };
  }, [updateBrowserUrl]);

  const activeDisplayProduct = useMemo(() => {
    if (!selectedProduct) return null;
    const allowAdminDrafts = isAuthorizedDeveloperUser(currentUser) && isCloudAdmin;
    return (
      findExactProductInList(products, selectedProduct.id) ||
      (adminProducts && allowAdminDrafts
        ? findExactProductInList(adminProducts, selectedProduct.id, { allowUnpublished: true })
        : null) ||
      normalizeProductForDisplay(selectedProduct)
    );
  }, [selectedProduct, products, adminProducts, currentUser, isCloudAdmin]);

  const activeMobileOrderProduct = useMemo(() => {
    if (!mobileOrderProduct) return null;
    return (
      findExactProductInList(products, mobileOrderProduct.id) ||
      normalizeProductForDisplay(mobileOrderProduct)
    );
  }, [mobileOrderProduct, products]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const baseRoute = parseStoreSeoRoute(
      locationSnapshot.pathname,
      locationSnapshot.search,
      locationSnapshot.hash
    );

    let effectiveRoute: SeoRouteInfo = baseRoute;
    if (activeView === 'developer') {
      effectiveRoute = { kind: 'developer', canonicalPath: '/developer' };
    } else if (activeView === 'about') {
      effectiveRoute = { kind: 'about', canonicalPath: '/about' };
    } else if (activeDisplayProduct) {
      effectiveRoute = {
        kind: 'product',
        productId: activeDisplayProduct.id,
        canonicalPath: `/product/${encodeURIComponent(activeDisplayProduct.id)}`,
      };
    } else if (baseRoute.kind === 'home' && searchQuery.trim().length > 0) {
      effectiveRoute = {
        kind: 'search',
        query: searchQuery.trim(),
        canonicalPath: '/',
      };
    }

    const origin =
      publicOrigin || (typeof window !== 'undefined' ? window.location.origin : '');
    const seoInput = {
      origin,
      route: effectiveRoute,
      siteConfig,
      products,
      activeProductOverride: activeDisplayProduct,
      catalogLoaded: !isLoadingProducts && isSiteConfigLoaded,
    };

    const meta = buildPageSeoMetadata(seoInput);
    const jsonLdGraph = buildStructuredDataGraph(seoInput);
    syncDocumentSeoHead(meta, jsonLdGraph);
  }, [
    activeDisplayProduct,
    activeView,
    isLoadingProducts,
    isSiteConfigLoaded,
    locationSnapshot.hash,
    locationSnapshot.pathname,
    locationSnapshot.search,
    products,
    publicOrigin,
    searchQuery,
    siteConfig,
  ]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        try {
          const allowed = await checkUserIsCloudAdmin(user);
          setIsCloudAdmin(allowed);
        } catch {
          setIsCloudAdmin(false);
        }
      } else {
        setIsCloudAdmin(false);
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const handleRefreshAuth = useCallback(async (options?: { reloadFromServer?: boolean }) => {
    if (!auth.currentUser) return;
    const shouldReloadFromServer = options?.reloadFromServer !== false;
    if (shouldReloadFromServer) {
      await auth.currentUser.reload();
      if (isAuthorizedDeveloperUser(auth.currentUser)) {
        await auth.currentUser.getIdToken(true);
      }
    } else if (isAuthorizedDeveloperUser(auth.currentUser)) {
      await auth.currentUser.getIdToken(false);
    }
    const refreshed = auth.currentUser;
    if (!refreshed) return;
    setCurrentUser({ ...refreshed } as User);
    const allowed = await checkUserIsCloudAdmin(refreshed);
    setIsCloudAdmin(allowed);
  }, []);

  const navigateToView = (view: 'store' | 'about' | 'developer') => {
    if (view === 'about') {
      recordUsefulActivity('view_about_page');
    }
    setSelectedProduct(null);
    setMobileOrderProduct(null);
    setSharedProductId(null);
    setProductRouteStatus('idle');
    setActiveView(view);
    if (typeof window !== 'undefined') {
      if (view === 'about') {
        updateBrowserUrl('/about', 'push');
      } else if (view === 'developer') {
        updateBrowserUrl('/developer', 'push');
      } else {
        setSelectedCategoryId('all');
        updateBrowserUrl('/', 'push');
      }
      smoothScrollToTop();
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const targets = Array.from(
      document.querySelectorAll<HTMLElement>(
        'main > section, footer > div#footer-contact, footer > div#footer-about, footer > div#footer-ratings'
      )
    );
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target as HTMLElement;
            el.classList.add('animate-section-glide');
            observer.unobserve(el);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );

    for (const target of targets) {
      observer.observe(target);
    }
    return () => observer.disconnect();
  }, [activeView]);

  const handleOpenDeveloperSettings = () => {
    navigateToView('developer');
  };

  useEffect(() => {
    if (!sharedProductId) return;
    let cancelled = false;
    const targetId = sharedProductId;
    const allowAdminDrafts = isAuthorizedDeveloperUser(currentUser) && isCloudAdmin;

    const runResolution = async () => {
      const immediate =
        findExactProductInList(products, targetId) ||
        (adminProducts && allowAdminDrafts
          ? findExactProductInList(adminProducts, targetId, { allowUnpublished: true })
          : null);

      if (immediate) {
        if (cancelled) return;
        setSelectedProduct(immediate);
        setProductRouteStatus('idle');
        setSharedProductId(null);
        recordUsefulActivity('view_product_details', immediate.name);
        void idbSaveProduct(immediate).catch(() => {});
        updateBrowserUrl(`/product/${encodeURIComponent(immediate.id)}`, 'replace');
        return;
      }

      if (!cancelled) {
        setProductRouteStatus('loading');
      }

      let cartItems = lsGetCartItems();
      if (cartItems.length === 0) {
        try {
          cartItems = await idbGetCartItems();
        } catch {
          cartItems = [];
        }
      }

      const result = await resolveProductById({
        productId: targetId,
        liveProducts: products,
        adminProducts,
        cartItems,
        isOnline,
        allowUnpublished: allowAdminDrafts,
        fetchFromOfflineDb: idbGetProductById,
        fetchFromCloud: fetchCloudProductById,
      });

      if (cancelled) return;

      if (result.status === 'found' && result.product) {
        setSelectedProduct(result.product);
        setProductRouteStatus('idle');
        setSharedProductId(null);
        recordUsefulActivity('view_product_details', result.product.name);
        void idbSaveProduct(result.product).catch(() => {});
        updateBrowserUrl(`/product/${encodeURIComponent(result.product.id)}`, 'replace');
        return;
      }

      if (isLoadingProducts && isOnline) {
        return;
      }

      setProductRouteStatus(
        result.status === 'offline_unavailable' ? 'offline_unavailable' : 'not_found'
      );
    };

    void runResolution();
    return () => {
      cancelled = true;
    };
  }, [
    sharedProductId,
    products,
    adminProducts,
    currentUser,
    isCloudAdmin,
    isOnline,
    isLoadingProducts,
    productResolveRetryNonce,
    updateBrowserUrl,
  ]);

  // Increment visitor count
  useEffect(() => {
    const incrementVisitorCount = async () => {
      const statsRef = doc(db, 'meta', 'visitors');
      try {
        await runTransaction(db, async (transaction) => {
          const sfDoc = await transaction.get(statsRef);
          if (!sfDoc.exists()) {
            transaction.set(statsRef, { id: 'visitors', count: 1 });
          } else {
            const newCount = (sfDoc.data().count || 0) + 1;
            transaction.update(statsRef, { count: newCount });
          }
        });
      } catch (e) {}
    };
    incrementVisitorCount();
  }, []);

  // Offline-first hydration from IndexedDB on startup
  useEffect(() => {
    idbGetProducts()
      .then((cachedProducts) => {
        if (cachedProducts && cachedProducts.length > 0 && products.length === 0) {
          setProducts(cachedProducts);
          setIsLoadingProducts(false);
        } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setIsLoadingProducts(false);
        }
      })
      .catch(() => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setIsLoadingProducts(false);
        }
      });

    idbGetSiteConfig()
      .then((cachedCfg) => {
        if (cachedCfg && !isSiteConfigLoaded) {
          setSiteConfig(cachedCfg);
          setIsSiteConfigLoaded(true);
        }
      })
      .catch(() => {});
  }, [isSiteConfigLoaded, products.length]);

  // Subscribe to live Firebase published products & SiteConfig, persisting snapshots to IndexedDB
  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data: { publicOrigin?: string }) => {
        if (data.publicOrigin) {
          setPublicOrigin(data.publicOrigin);
        }
      })
      .catch(() => {});

    const unsubProducts = subscribeToPublishedProducts(
      (items) => {
        const isDeviceOffline =
          typeof navigator !== 'undefined' && navigator.onLine === false;
        if (items.length === 0 && isDeviceOffline) {
          setIsLoadingProducts(false);
          return;
        }
        setProducts(items);
        setIsLoadingProducts(false);
        if (items.length > 0) {
          void idbSaveProducts(items);
        }
      },
      (err) => {
        console.error('Error fetching published products:', err);
        setIsLoadingProducts(false);
      }
    );

    const unsubSiteConfig = subscribeToSiteConfig(
      (cfg) => {
        setSiteConfig(cfg);
        setIsSiteConfigLoaded(true);
        void idbSaveSiteConfig(cfg);
        try {
          localStorage.setItem(SITE_CONFIG_CACHE_KEY, JSON.stringify(cfg));
        } catch {}
      },
      (err) => {
        console.error('Error fetching site config:', err);
        setIsSiteConfigLoaded(true);
      }
    );

    return () => {
      unsubProducts();
      unsubSiteConfig();
    };
  }, []);

  useEffect(() => {
    const isAuthorized = isAuthorizedDeveloperUser(currentUser);

    if (!isCloudAdmin || !isAuthorized) {
      setAdminProducts(null);
      return;
    }

    const unsubAll = subscribeToAllProductsForAdmin(
      (items) => {
        setAdminProducts(items);
      },
      (err) => {
        setAdminProducts(null);
      }
    );

    void migrateLegacySiteConfigMapsInCloud().then((migrated) => {
      if (migrated) {
        setSiteConfig(migrated);
        void idbSaveSiteConfig(migrated);
        try {
          localStorage.setItem(SITE_CONFIG_CACHE_KEY, JSON.stringify(migrated));
        } catch {}
      }
    });

    return () => unsubAll();
  }, [currentUser, isCloudAdmin]);

  const handleDeveloperLogout = useCallback(async () => {
    try {
      await signOutAdmin();
    } catch {}
    finally {
      setIsCloudAdmin(false);
      setCurrentUser(null);
      setAdminProducts(null);
    }
  }, []);

  useEffect(() => {
    if (!isCloudAdmin) return;
    const IDLE_TIMEOUT_MS = 45 * 60 * 1000;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        void handleDeveloperLogout();
      }, IDLE_TIMEOUT_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && auth.currentUser) {
        auth.currentUser
          .reload()
          .then(async () => {
            const allowed = await checkUserIsCloudAdmin(auth.currentUser);
            if (!allowed) {
              await handleDeveloperLogout();
            }
          })
          .catch((err) => {
            if (isPermanentAuthSessionInvalidError(err)) {
              void handleDeveloperLogout();
            }
          });
      }
    };

    resetIdleTimer();
    const activityEvents: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    for (const ev of activityEvents) {
      window.addEventListener(ev, resetIdleTimer, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (idleTimer) clearTimeout(idleTimer);
      for (const ev of activityEvents) {
        window.removeEventListener(ev, resetIdleTimer);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isCloudAdmin, handleDeveloperLogout]);

  const syncAuthoritativeProductIntoState = useCallback((saved: Product) => {
    setProducts((prev) => {
      const withoutTarget = prev.filter((item) => item.id !== saved.id);
      const nextList = saved.isPublished ? [saved, ...withoutTarget] : withoutTarget;
      void idbSaveProducts(nextList);
      return nextList;
    });
    setAdminProducts((prev) => {
      if (!prev) return prev;
      const withoutTarget = prev.filter((item) => item.id !== saved.id);
      return [saved, ...withoutTarget];
    });
  }, []);

  const handleSaveProduct = async (input: ProductFormInput, editingId?: string) => {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) {
      throw new Error('يرجى تسجيل الدخول بحساب المطور أولًا.');
    }
    const saved = editingId
      ? await updateCloudProduct(
          editingId,
          input,
          (adminProducts ?? products).find((p) => p.id === editingId)?.authorUid || currentUid
        )
      : await createCloudProduct(input, currentUid);
    syncAuthoritativeProductIntoState(saved);
  };

  const handleDeleteProduct = async (productId: string) => {
    await deleteCloudProduct(productId);
    setProducts((prev) => {
      const nextList = prev.filter((item) => item.id !== productId);
      void idbSaveProducts(nextList);
      return nextList;
    });
    setAdminProducts((prev) => (prev ? prev.filter((item) => item.id !== productId) : prev));
  };

  const handleSaveProductDiscount = async (
    productId: string,
    payload: DiscountQuickUpdatePayload
  ) => {
    const saved = await updateCloudProductDiscount(productId, payload);
    syncAuthoritativeProductIntoState(saved);
  };

  const handleQuickUpdateProductFlags = async (
    product: Product,
    updates: Partial<Pick<Product, 'isPublished' | 'inStock' | 'isFeatured' | 'featuredOrder'>>
  ) => {
    const saved = await updateCloudProductFlags(product.id, updates);
    syncAuthoritativeProductIntoState(saved);
  };

  const handleReorderFeaturedProducts = async (orderedIds: string[]) => {
    const updatedItems = await reorderCloudFeaturedProducts(orderedIds);
    for (const saved of updatedItems) {
      syncAuthoritativeProductIntoState(saved);
    }
  };

  const handleSaveSiteConfig = async (nextConfig: SiteConfig) => {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) {
      throw new Error('يرجى تسجيل الدخول بحساب المطور أولًا.');
    }
    const saved = await saveCloudSiteConfig(nextConfig, currentUid);
    setSiteConfig(saved);
    void idbSaveSiteConfig(saved);
    try {
      localStorage.setItem(SITE_CONFIG_CACHE_KEY, JSON.stringify(saved));
    } catch {}
  };

  const handleReassignProductsCategory = async (
    productsToMove: Product[],
    newCategoryId: string,
    newCategoryName: string
  ) => {
    const updatedItems = await reassignCloudProductsCategory(
      productsToMove,
      newCategoryId,
      newCategoryName
    );
    for (const saved of updatedItems) {
      syncAuthoritativeProductIntoState(saved);
    }
  };

  const orderedStoreCategories = useMemo(
    () => getOrderedCategories(siteConfig.categories),
    [siteConfig.categories]
  );

  useEffect(() => {
    if (isLoadingProducts) return;
    if (selectedCategoryId !== 'all' && selectedCategoryId !== 'featured') {
      const resolvedId = getCategoryIdByName(selectedCategoryId, orderedStoreCategories);
      if (!resolvedId) {
        setSelectedCategoryId('all');
      } else if (resolvedId !== selectedCategoryId) {
        setSelectedCategoryId(resolvedId);
      }
    }
    if (selectedCategoryId === 'featured' && !products.some((p) => p.isPublished && p.isFeatured)) {
      setSelectedCategoryId('all');
    }
  }, [isLoadingProducts, selectedCategoryId, orderedStoreCategories, products]);

  const discountedProducts = useMemo(() => getDiscountedProducts(products), [products]);
  const featuredProducts = useMemo(() => getFeaturedProducts(products), [products]);
  const hasFeaturedProducts = featuredProducts.length > 0;
  const isShowingFeatured = useMemo(
    () => isStorefrontShowingFeatured(products, searchQuery, selectedCategoryId),
    [products, searchQuery, selectedCategoryId]
  );
  const effectiveSortValue =
    !isShowingFeatured && sortBy === SortOption.FEATURED ? SortOption.NEWEST : sortBy;

  const filteredProducts = useMemo(() => {
    return filterAndSortProducts(products, searchQuery, selectedCategoryId, sortBy);
  }, [products, searchQuery, sortBy, selectedCategoryId]);

  const heroSpotlightProduct = useMemo(() => {
    if (!siteConfig.showHeroSpotlight) return undefined;
    if (featuredProducts.length > 0) {
      return featuredProducts[0];
    }
    const published = products.filter((p) => p.isPublished);
    if (published.length === 0) return undefined;
    const sortedByNewest = [...published].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    return sortedByNewest[0];
  }, [products, featuredProducts, siteConfig.showHeroSpotlight]);

  const developerCatalogProducts = useMemo(() => {
    const source = adminProducts ?? products;
    return [...source].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [adminProducts, products]);

  return (
    <SiteConfigContext.Provider value={siteConfig}>
      <CartProvider products={products}>
        <div className="relative min-h-screen flex flex-col bg-white dark:bg-[#071326] text-[#0B1F3A] dark:text-[#F0F9FF] transition-colors">
          <TechBackground isDark={isDark} />

        {activeView === 'developer' ? (
          <div key="developer" className="relative z-10 animate-view-enter">
            <DeveloperSettingsPage
              products={developerCatalogProducts}
              siteConfig={siteConfig}
              currentUser={currentUser}
              isAuthReady={isAuthReady}
              isCloudAdmin={isCloudAdmin}
              onRefreshAuth={handleRefreshAuth}
              onLogout={handleDeveloperLogout}
              onBackToStore={async () => {
                await handleDeveloperLogout();
                navigateToView('store');
              }}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
              onSaveProductDiscount={handleSaveProductDiscount}
              onQuickUpdateProductFlags={handleQuickUpdateProductFlags}
              onReorderFeaturedProducts={handleReorderFeaturedProducts}
              onSaveSiteConfig={handleSaveSiteConfig}
              onReassignProductsCategory={handleReassignProductsCategory}
            />
          </div>
        ) : activeView === 'about' ? (
          <div key="about" className="relative z-10 animate-view-enter">
            <AboutUsPage
              onBackToStore={() => navigateToView('store')}
              onAdminButtonClick={handleOpenDeveloperSettings}
              isDark={isDark}
              onToggleTheme={toggleTheme}
              onOpenCart={() => {
                setCartTab('cart');
                setIsCartOpen(true);
              }}
            />
          </div>
        ) : (
          <div key="store" className="relative z-10 animate-view-enter">
            <MobileStorefront
              products={products}
              filteredProducts={filteredProducts}
              discountedProducts={discountedProducts}
              isLoadingProducts={isLoadingProducts}
              searchQuery={searchQuery}
              onSearchChange={handleSearchChange}
              sortBy={sortBy}
              onSortChange={setSortBy}
              onAdminButtonClick={handleOpenDeveloperSettings}
              onNavigateAbout={() => navigateToView('about')}
              isDark={isDark}
              onToggleTheme={toggleTheme}
              publicOrigin={publicOrigin}
              selectedCategoryId={selectedCategoryId}
              onCategoryChange={handleCategoryChange}
              hasFeaturedProducts={hasFeaturedProducts}
              isShowingFeatured={isShowingFeatured}
              featuredProducts={siteConfig.showHeroSpotlight ? featuredProducts : []}
              heroSpotlightProduct={heroSpotlightProduct}
              onOpenRatingModal={() => setIsRatingModalOpen(true)}
              onSelectProduct={(p) => handleSelectProduct(p)}
              onOrderProduct={(p) => {
                const resolved =
                  findExactProductInList(products, p.id) || normalizeProductForDisplay(p);
                if (!isProductAvailable(resolved)) return;
                setMobileOrderProduct(resolved);
              }}
              onOpenCart={() => {
                setCartTab('cart');
                setIsCartOpen(true);
              }}
            />

            <div className="hidden md:flex md:flex-col min-h-screen">
              <Navbar
                activeView={activeView}
                onSwitchView={(view) => {
                  if (view === 'developer') {
                    handleOpenDeveloperSettings();
                  } else {
                    navigateToView(view);
                  }
                }}
                onAdminButtonClick={handleOpenDeveloperSettings}
                hasDiscountOffers={discountedProducts.length > 0 && siteConfig.showOffersSection}
                isDark={isDark}
                onToggleTheme={toggleTheme}
                onOpenRatingModal={() => setIsRatingModalOpen(true)}
                onOpenCart={() => {
                  setCartTab('cart');
                  setIsCartOpen(true);
                }}
              />

              <main className="flex-1">
                <HeroSection
                  searchQuery={searchQuery}
                  onSearchChange={handleSearchChange}
                  featuredProduct={heroSpotlightProduct}
                  featuredProducts={siteConfig.showHeroSpotlight ? featuredProducts : []}
                  onSelectProduct={(product) => handleSelectProduct(product)}
                  hasDiscountOffers={discountedProducts.length > 0 && siteConfig.showOffersSection}
                  publicOrigin={publicOrigin}
                />

                {siteConfig.showOffersSection && (
                  <OffersSection
                    products={products}
                    onViewDetails={(product) => handleSelectProduct(product)}
                    publicOrigin={publicOrigin}
                  />
                )}

                <section
                  id="products-section"
                  aria-labelledby="catalog-heading"
                  className="py-12 sm:py-16 bg-white dark:bg-[#071326]"
                >
                  <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-8">
                      <div>
                        <p className="text-xs sm:text-sm font-bold text-[#0284C7] dark:text-[#38BDF8] mb-1">
                          {searchQuery.trim()
                            ? 'نتائج البحث في الكتالوج'
                            : isShowingFeatured
                              ? `اختياراتنا المميزة في ${siteConfig.storeName}`
                              : selectedCategoryId !== 'all' && selectedCategoryId !== 'featured'
                                ? `تصفح منتجات القسم في ${siteConfig.storeName}`
                                : 'أحدث المنتجات والأجهزة المتاحة'}
                        </p>
                        <h2
                          id="catalog-heading"
                          className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] flex items-center gap-2.5"
                        >
                          {isShowingFeatured && (
                            <Star
                              className="h-6 w-6 sm:h-7 sm:w-7 text-[#F59E0B] fill-[#F59E0B] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {searchQuery.trim()
                              ? `نتائج البحث في ${siteConfig.storeName}`
                              : isShowingFeatured
                                ? 'منتجاتنا المفضّلة'
                                : selectedCategoryId !== 'all' && selectedCategoryId !== 'featured'
                                  ? getCategoryName(selectedCategoryId, orderedStoreCategories)
                                  : 'أحدث منتجاتنا'}
                          </span>
                        </h2>
                      </div>

                      {products.length > 0 && (
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                          <div className="relative min-w-[240px] sm:w-72">
                            <label htmlFor="catalog-search-input" className="sr-only">
                              البحث داخل قسم المنتجات
                            </label>
                            <Search
                              className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#0284C7] dark:text-[#38BDF8]"
                              aria-hidden="true"
                            />
                            <input
                              id="catalog-search-input"
                              type="search"
                              value={searchQuery}
                              onChange={(e) => handleSearchChange(e.target.value)}
                              placeholder="ابحث باسم المنتج أو المواصفات..."
                              className="w-full min-h-[44px] rounded-xl bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#CBE7FA] dark:border-[#1E3F73] pr-10 pl-3 py-2 text-xs sm:text-sm text-[#0B1F3A] dark:text-[#F0F9FF] placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#081830] focus:outline-2 focus:outline-[#1D4ED8]"
                            />
                          </div>

                          <div className="relative flex items-center">
                            <label htmlFor="catalog-sort-select" className="sr-only">
                              ترتيب المنتجات
                            </label>
                            <ArrowUpDown
                              className="pointer-events-none absolute right-3.5 h-4 w-4 text-[#1D4ED8] dark:text-[#38BDF8]"
                              aria-hidden="true"
                            />
                            <select
                              id="catalog-sort-select"
                              value={effectiveSortValue}
                              onChange={(e) => setSortBy(e.target.value as SortOption)}
                              className="min-h-[44px] w-full sm:w-auto rounded-xl bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#CBE7FA] dark:border-[#1E3F73] pr-9 pl-4 py-2 text-xs sm:text-sm font-bold text-[#0F294A] dark:text-[#E0F2FE] focus:bg-white dark:focus:bg-[#081830] focus:outline-2 focus:outline-[#1D4ED8] cursor-pointer"
                            >
                              {isShowingFeatured && (
                                <option value={SortOption.FEATURED}>الترتيب المميز</option>
                              )}
                              <option value={SortOption.NEWEST}>الأحدث إضافة</option>
                              <option value={SortOption.PRICE_ASC}>السعر: من الأقل للأعلى</option>
                              <option value={SortOption.PRICE_DESC}>السعر: من الأعلى للأقل</option>
                              <option value={SortOption.DISCOUNT_DESC}>الأعلى نسبة خصم</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mb-10 overflow-x-auto pb-2 scrollbar-hide">
                      <div className="flex items-center gap-3 min-w-max">
                        <button
                          type="button"
                          onClick={() => handleCategoryChange('all')}
                          className={`min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-extrabold transition-all border inline-flex items-center gap-2 ${
                            selectedCategoryId === 'all' || selectedCategoryId === 'featured'
                              ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-lg scale-105'
                              : 'bg-[#F2FAFF] dark:bg-[#0E264A] text-[#0F294A] dark:text-[#E0F2FE] border-[#CBE7FA] dark:border-[#1E3F73] hover:bg-[#E0F2FE] dark:hover:bg-[#163663]'
                          } cursor-pointer`}
                        >
                          <Layers className="h-4 w-4 shrink-0 text-current" aria-hidden="true" />
                          <span>الكل</span>
                        </button>
                        {orderedStoreCategories
                          .filter((cat) => !cat.isHidden)
                          .map((cat) => {
                            const CatIcon = getCategoryIcon(cat.icon || cat.id);
                            return (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => handleCategoryChange(cat.id)}
                                className={`min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-extrabold transition-all border inline-flex items-center gap-2 ${
                                  selectedCategoryId === cat.id
                                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-lg scale-105'
                                    : 'bg-[#F2FAFF] dark:bg-[#0E264A] text-[#0F294A] dark:text-[#E0F2FE] border-[#CBE7FA] dark:border-[#1E3F73] hover:bg-[#E0F2FE] dark:hover:bg-[#163663]'
                                } cursor-pointer`}
                              >
                                <CatIcon className="h-4 w-4 shrink-0 text-current" aria-hidden="true" />
                                <span>{cat.name}</span>
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    {isLoadingProducts && products.length === 0 ? (
                      <div
                        aria-label="جاري تحميل المنتجات"
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8"
                      >
                        {[0, 1, 2].map((idx) => (
                          <div
                            key={idx}
                            className="rounded-2xl bg-white dark:bg-[#0E264A] border border-[#D8EEFB] dark:border-[#1E3F73] p-5 space-y-4"
                          >
                            <div className="aspect-[4/3] w-full rounded-xl bg-[#F2FAFF] dark:bg-[#081830] animate-pulse" />
                            <div className="h-3.5 w-1/3 rounded bg-[#E8F4FD] dark:bg-[#1E3F73] animate-pulse" />
                            <div className="h-5 w-4/5 rounded bg-[#E8F4FD] dark:bg-[#1E3F73] animate-pulse" />
                            <div className="h-11 w-full rounded-xl bg-[#E8F4FD] dark:bg-[#1E3F73] animate-pulse mt-3" />
                          </div>
                        ))}
                      </div>
                    ) : filteredProducts.length === 0 ? (
                      <div
                        key={`desktop-empty-${selectedCategoryId}`}
                        className="animate-catalog-switch rounded-3xl bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#D8EEFB] dark:border-[#1E3F73] p-10 sm:p-14 text-center"
                      >
                        {searchQuery.trim() ? (
                          <>
                            <p className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] mb-2">
                              لم نجد منتجات تطابق بحثك الحالي
                            </p>
                            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-5">
                              جرّب البحث بكلمة أخرى أو استعرض كافة منتجات {siteConfig.storeName}.
                            </p>
                            <button
                              type="button"
                              onClick={() => handleSearchChange('')}
                              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-5 py-2.5 text-xs sm:text-sm font-bold text-white cursor-pointer"
                            >
                              <RotateCcw className="h-4 w-4" aria-hidden="true" />
                              <span>عرض جميع المنتجات</span>
                            </button>
                          </>
                        ) : selectedCategoryId !== 'all' && selectedCategoryId !== 'featured' ? (
                          <>
                            <p className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] mb-2">
                              لا توجد منتجات في «
                              {getCategoryName(selectedCategoryId, orderedStoreCategories)}» حاليًا
                            </p>
                            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-5 max-w-lg mx-auto">
                              يتم تحديث قائمة المنتجات باستمرار. يمكنك استعراض كافة الأقسام أو التواصل معنا للاستفسار.
                            </p>
                            <button
                              type="button"
                              onClick={() => handleCategoryChange('all')}
                              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-5 py-2.5 text-xs sm:text-sm font-bold text-white cursor-pointer"
                            >
                              عرض جميع الأقسام
                            </button>
                          </>
                        ) : (
                          <>
                            <p className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF] mb-2">
                              يتم تحديث قائمة المنتجات والأجهزة الحديثة باستمرار
                            </p>
                            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-5 max-w-lg mx-auto">
                              تواصل معنا مباشرة عبر واتساب الأعمال للاستفسار عن أحدث الموديلات
                              والأسعار والتوافر في {siteConfig.storeName}.
                            </p>
                            <a
                              href={siteConfig.whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-5 py-2.5 text-xs sm:text-sm font-bold text-white"
                            >
                              <MessageCircle className="h-4 w-4" aria-hidden="true" />
                              <span>تواصل عبر واتساب الأعمال</span>
                            </a>
                          </>
                        )}
                      </div>
                    ) : (
                      <div
                        key={`desktop-grid-${selectedCategoryId}`}
                        className="animate-catalog-switch grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8"
                      >
                        {filteredProducts.map((product) => (
                          <ProductCard
                            key={product.id}
                            product={product}
                            onViewDetails={(p) => handleSelectProduct(p)}
                            publicOrigin={publicOrigin}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                <ValuesAndPrinciplesSection id="values-section" variant="storefront" />
              </main>

              <Footer
                onAdminButtonClick={handleOpenDeveloperSettings}
                onNavigateAbout={() => navigateToView('about')}
                onOpenRatingModal={() => setIsRatingModalOpen(true)}
              />
            </div>
          </div>
        )}

        {isMobile ? (
          <>
            <MobileProductSheet
              product={activeDisplayProduct}
              onClose={() => handleSelectProduct(null)}
              onOrderProduct={(p) => {
                const resolved =
                  findExactProductInList(products, p.id) || normalizeProductForDisplay(p);
                if (!isProductAvailable(resolved)) return;
                setMobileOrderProduct(resolved);
                recordUsefulActivity('start_order', resolved.name);
              }}
              publicOrigin={publicOrigin}
            />
            <MobileOrderSheet
              product={activeMobileOrderProduct}
              onClose={() => setMobileOrderProduct(null)}
              publicOrigin={publicOrigin}
            />
          </>
        ) : (
          <ProductDetailModal
            product={activeDisplayProduct}
            onClose={() => handleSelectProduct(null)}
            publicOrigin={publicOrigin}
          />
        )}

        {!activeDisplayProduct && productRouteStatus !== 'idle' && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-route-status-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#081A33]/65 backdrop-blur-xs p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && productRouteStatus !== 'loading') {
                handleSelectProduct(null);
              }
            }}
          >
            <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#081A33] border border-[#CBE7FA] dark:border-[#1E3F73] p-6 text-center shadow-2xl">
              <div className="flex justify-end mb-2">
                <button
                  type="button"
                  onClick={() => handleSelectProduct(null)}
                  aria-label="إغلاق النافذة والعودة للمتجر"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#CBE7FA] dark:border-[#1E3F73] text-[#0B1F3A] dark:text-[#F0F9FF] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {productRouteStatus === 'loading' ? (
                <div className="py-4 space-y-3">
                  <Loader2
                    className="h-10 w-10 mx-auto text-[#1D4ED8] dark:text-[#38BDF8] animate-spin"
                    aria-hidden="true"
                  />
                  <h2
                    id="product-route-status-title"
                    className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF]"
                  >
                    جاري تحميل تفاصيل المنتج...
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                    نستعد لعرض المواصفات والصور والأسعار المحدّثة.
                  </p>
                </div>
              ) : productRouteStatus === 'offline_unavailable' ? (
                <div className="py-2 space-y-4">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-600 dark:text-amber-400">
                    <WifiOff className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h2
                      id="product-route-status-title"
                      className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF]"
                    >
                      تفاصيل المنتج غير متوفرة بدون إنترنت
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      لم يتم حفظ بيانات هذا المنتج محليًا على جهازك بعد. يرجى الاتصال بالإنترنت ثم إعادة المحاولة.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setProductResolveRetryNonce((n) => n + 1)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-4 py-2 text-xs sm:text-sm font-extrabold text-white cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      <span>إعادة المحاولة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectProduct(null)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#CBE7FA] dark:border-[#1E3F73] px-4 py-2 text-xs sm:text-sm font-extrabold text-[#0F294A] dark:text-[#E0F2FE] cursor-pointer"
                    >
                      العودة للمتجر
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-2 space-y-4">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F2FAFF] dark:bg-[#0E264A] border border-[#CBE7FA] dark:border-[#1E3F73] text-[#0284C7] dark:text-[#38BDF8]">
                    <AlertCircle className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h2
                      id="product-route-status-title"
                      className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-[#F0F9FF]"
                    >
                      المنتج غير متوفر حاليًا
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      تعذّر العثور على تفاصيل هذا المنتج؛ قد يكون تم حذفه أو إيقاف نشره أو أن الرابط غير مكتمل.
                    </p>
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => handleSelectProduct(null)}
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-6 py-2.5 text-xs sm:text-sm font-extrabold text-white cursor-pointer"
                    >
                      العودة لتصفح المنتجات
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <RatingInvitationPrompt
          isOpen={isRatingPromptOpen}
          onOpenRatingModal={() => {
            setIsRatingPromptOpen(false);
            setIsRatingModalOpen(true);
          }}
          onClose={() => setIsRatingPromptOpen(false)}
        />

        <RatingFormModal
          isOpen={isRatingModalOpen}
          onClose={() => setIsRatingModalOpen(false)}
        />

        <CartAndFavoritesDrawer
          isOpen={isCartOpen}
          onClose={() => setIsCartOpen(false)}
          initialTab={cartTab}
          products={products}
          onViewDetails={(p) => handleSelectProduct(p)}
          publicOrigin={publicOrigin}
        />
        </div>
      </CartProvider>
    </SiteConfigContext.Provider>
  );
}
