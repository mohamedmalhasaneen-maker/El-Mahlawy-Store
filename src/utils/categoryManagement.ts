import { Category, NAMED_ICON_MAP } from '../constants/categories';
import { MAX_CATEGORIES, isValidOptionalHttpUrl } from './siteConfig';

export const SAFE_CATEGORY_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export const DEFAULT_CATEGORY_ICON_NAMES: Record<string, string> = {
  cctv: 'Camera',
  satellite: 'Tv',
  'mobile-accessories': 'Smartphone',
  'electrical-tools': 'Wrench',
  'early-warning': 'ShieldAlert',
  'smart-home': 'Home',
  'computer-accessories': 'Laptop',
  internet: 'Wifi',
  'memory-cards-flash': 'HardDrive',
};

export function generateSafeCategoryId(now = Date.now(), randomStr?: string): string {
  const suffix = (randomStr || Math.random().toString(36).substring(2, 6)).replace(/[^a-z0-9]/gi, 'x');
  return `cat-${now.toString(36)}-${suffix || 'item'}`;
}

export function deriveCategorySlugFromName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export function resolveCategoryIconName(cat: Pick<Category, 'id' | 'icon'>): string {
  const explicit = (cat.icon || '').trim();
  if (explicit && NAMED_ICON_MAP[explicit]) {
    return explicit;
  }
  return DEFAULT_CATEGORY_ICON_NAMES[cat.id] || 'FolderTree';
}

export function createNewCategoryDraft(
  existingCategories: ReadonlyArray<Category>,
  generatedId = generateSafeCategoryId()
): Category {
  return {
    id: generatedId,
    name: '',
    order: existingCategories.length + 1,
    icon: 'FolderTree',
    imageUrl: '',
    isHidden: false,
  };
}

export function createEditCategoryDraft(cat: Category): Category {
  return {
    ...cat,
    icon: resolveCategoryIconName(cat),
    imageUrl: cat.imageUrl || '',
    isHidden: Boolean(cat.isHidden),
  };
}

export interface SaveCategoryResult {
  ok: true;
  categories: Category[];
  savedCategory: Category;
}

export interface SaveCategoryError {
  ok: false;
  error: string;
}

export function applyCategorySave(
  existingCategories: ReadonlyArray<Category>,
  draft: Category,
  isCreatingNew: boolean
): SaveCategoryResult | SaveCategoryError {
  const trimmedName = (draft.name || '').trim();
  if (!trimmedName || trimmedName.length > 120) {
    return {
      ok: false,
      error: 'يرجى إدخال اسم القسم (من حرف إلى 120 حرفًا).',
    };
  }

  const trimmedId = (draft.id || '').trim();
  if (!trimmedId || trimmedId.length > 100 || !SAFE_CATEGORY_ID_REGEX.test(trimmedId)) {
    return {
      ok: false,
      error: 'معرّف القسم يجب أن يحتوي على أحرف إنجليزية أو أرقام أو (-) أو (_) فقط.',
    };
  }

  const trimmedImageUrl = (draft.imageUrl || '').trim();
  if (trimmedImageUrl && !isValidOptionalHttpUrl(trimmedImageUrl)) {
    return {
      ok: false,
      error: 'رابط صورة القسم غير صالح؛ يجب أن يبدأ بـ https:// أو http://.',
    };
  }

  const nextCategoryItem: Category = {
    id: trimmedId,
    name: trimmedName,
    order: draft.order || existingCategories.length + 1,
    ...(draft.icon?.trim() ? { icon: draft.icon.trim().slice(0, 60) } : {}),
    ...(trimmedImageUrl ? { imageUrl: trimmedImageUrl } : {}),
    ...(typeof draft.isHidden === 'boolean' ? { isHidden: draft.isHidden } : {}),
  };

  const nextList = [...existingCategories];
  if (isCreatingNew) {
    if (nextList.length >= MAX_CATEGORIES) {
      return {
        ok: false,
        error: `الحد الأقصى لعدد الأقسام المسموح به هو ${MAX_CATEGORIES} قسمًا.`,
      };
    }
    if (nextList.some((c) => c.id === trimmedId)) {
      return {
        ok: false,
        error: 'معرّف القسم موجود بالفعل. يرجى اختيار معرّف فريد.',
      };
    }
    const created: Category = {
      ...nextCategoryItem,
      order: nextList.length + 1,
    };
    nextList.push(created);
    return { ok: true, categories: nextList, savedCategory: created };
  }

  const idx = nextList.findIndex((c) => c.id === draft.id);
  if (idx === -1) {
    return {
      ok: false,
      error: 'تعذر العثور على القسم المطلوب تعديله.',
    };
  }

  const updated: Category = {
    ...nextCategoryItem,
    order: nextList[idx].order || idx + 1,
  };
  nextList[idx] = updated;
  return { ok: true, categories: nextList, savedCategory: updated };
}
