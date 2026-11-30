import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCategorySave,
  createEditCategoryDraft,
  createNewCategoryDraft,
  deriveCategorySlugFromName,
  resolveCategoryIconName,
} from './categoryManagement';
import { PRODUCT_CATEGORIES } from '../constants/categories';
import { DEFAULT_SITE_CONFIG, MAX_CATEGORIES, validateSiteConfigInput } from './siteConfig';

test('resolveCategoryIconName resolves explicit icons and legacy category IDs', () => {
  assert.equal(resolveCategoryIconName({ id: 'cctv' }), 'Camera');
  assert.equal(resolveCategoryIconName({ id: 'satellite' }), 'Tv');
  assert.equal(resolveCategoryIconName({ id: 'cctv', icon: 'Star' }), 'Star');
  assert.equal(resolveCategoryIconName({ id: 'custom-cat-123' }), 'FolderTree');
});

test('deriveCategorySlugFromName creates safe ASCII slugs and ignores non-ASCII only names', () => {
  assert.equal(deriveCategorySlugFromName('  Laptop Accessories!! '), 'laptop-accessories');
  assert.equal(deriveCategorySlugFromName('قسم كاميرات حديثة'), '');
});

test('applyCategorySave creates a new active or hidden category and integrates with validateSiteConfigInput', () => {
  const baseCategories = PRODUCT_CATEGORIES.map((c) => ({ ...c }));
  const draft = createNewCategoryDraft(baseCategories, 'cat-test-01');
  draft.name = 'قسم الشواحن الذكية';
  draft.icon = 'Zap';
  draft.isHidden = false;
  draft.imageUrl = 'https://res.cloudinary.com/obvb7rtp/image/upload/v1/sample.jpg';

  const result = applyCategorySave(baseCategories, draft, true);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.categories.length, baseCategories.length + 1);
  assert.equal(result.savedCategory.id, 'cat-test-01');
  assert.equal(result.savedCategory.name, 'قسم الشواحن الذكية');
  assert.equal(result.savedCategory.icon, 'Zap');
  assert.equal(result.savedCategory.isHidden, false);
  assert.equal(result.savedCategory.order, baseCategories.length + 1);

  const siteConfigValidation = validateSiteConfigInput({
    ...DEFAULT_SITE_CONFIG,
    categories: result.categories,
  });
  assert.equal(siteConfigValidation.valid, true);
});

test('applyCategorySave edits an existing category without changing its order or duplicating it', () => {
  const baseCategories = PRODUCT_CATEGORIES.map((c) => ({ ...c }));
  const draft = createEditCategoryDraft(baseCategories[1]);
  assert.equal(draft.icon, 'Tv');

  draft.name = 'قسم الستلايت والريسيفرات المحدث';
  draft.isHidden = true;
  draft.icon = 'Star';

  const result = applyCategorySave(baseCategories, draft, false);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.categories.length, baseCategories.length);
  assert.equal(result.categories[1].id, baseCategories[1].id);
  assert.equal(result.categories[1].name, 'قسم الستلايت والريسيفرات المحدث');
  assert.equal(result.categories[1].isHidden, true);
  assert.equal(result.categories[1].icon, 'Star');
  assert.equal(result.categories[1].order, baseCategories[1].order);
});

test('applyCategorySave rejects invalid names, invalid IDs, duplicate IDs, invalid URLs, and over-limit creates', () => {
  const baseCategories = PRODUCT_CATEGORIES.map((c) => ({ ...c }));

  const emptyName = applyCategorySave(
    baseCategories,
    { id: 'valid-id', name: '   ', order: 1 },
    true
  );
  assert.equal(emptyName.ok, false);

  const badId = applyCategorySave(
    baseCategories,
    { id: 'bad id spaces!', name: 'قسم جديد', order: 1 },
    true
  );
  assert.equal(badId.ok, false);

  const dupId = applyCategorySave(
    baseCategories,
    { id: 'cctv', name: 'مكرر', order: 1 },
    true
  );
  assert.equal(dupId.ok, false);

  const badImageUrl = applyCategorySave(
    baseCategories,
    { id: 'valid-new-id', name: 'قسم جديد', order: 1, imageUrl: 'data:image/png;base64,AAA' },
    true
  );
  assert.equal(badImageUrl.ok, false);

  const maxedCategories = Array.from({ length: MAX_CATEGORIES }, (_, idx) => ({
    id: `cat-${idx}`,
    name: `قسم ${idx}`,
    order: idx + 1,
  }));
  const overLimit = applyCategorySave(
    maxedCategories,
    { id: 'one-too-many', name: 'قسم إضافي', order: MAX_CATEGORIES + 1 },
    true
  );
  assert.equal(overLimit.ok, false);
});
