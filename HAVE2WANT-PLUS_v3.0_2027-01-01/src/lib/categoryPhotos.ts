// Foto dal web: una foto diversa per categoria e sotto-categoria.
// Le immagini delle categorie vivono in categories.ts (unica fonte); qui si
// aggiungono solo gli alias usati dalle produzioni Km 0 e i pool esterni.

import { REAL_CATEGORIES_MATRIX } from '@/categories';

const FALLBACK_PHOTO =
  'https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=600&auto=format&fit=crop&q=80';

const photos: Record<string, string> = {};
for (const category of REAL_CATEGORIES_MATRIX) {
  photos[category.key] = category.realImage;
  for (const sub of category.subcategories) {
    photos[sub.key] = sub.realImage;
  }
}

Object.assign(photos, {
  ORTOFRUTTA: photos.ortofrutta_fresca_stagione,
  PESCHERIA: photos.pesce_ittico_locale,
  CASEIFICIO: photos.formaggi_latticini_artigianali,
  MACELLERIA: photos.carne_salumi_filiera,
  MIELE_OLIO: photos.olio_vino_conserve,
});

export const CATEGORY_PHOTOS = photos;

export function getCategoryPhoto(key?: string | null): string {
  if (!key) return FALLBACK_PHOTO;
  const direct = CATEGORY_PHOTOS[key];
  if (direct) return direct;
  const normalized = key.trim().toUpperCase().replace(/[\s-]+/g, '_');
  return CATEGORY_PHOTOS[normalized] || FALLBACK_PHOTO;
}

const u = (id: string, w = 600) =>
  `https://images.unsplash.com/${id}?w=${w}&auto=format&fit=crop&q=80`;

export const EXTERNAL_MARKET_PHOTOS: string[] = [
  u('photo-1542838132-92c53300491e'),
  u('photo-1441986300917-64674bd600d8'),
  u('photo-1483985988355-763728e1935b'),
  u('photo-1567401893414-76b7b1e5a7a5'),
  u('photo-1519567241046-7f570eee3ce6'),
  u('photo-1556742049-0cfed4f6a45d'),
  u('photo-1472851294608-062f824d29cc'),
  u('photo-1607082348824-0a96f2a4b9da'),
  u('photo-1563013544-824ae1b704d3'),
  u('photo-1523275335684-37898b6baf30'),
  u('photo-1586880244406-556ebe35f282'),
  u('photo-1498049794561-7780e7231661'),
];

export function pickPhoto(seed: string, pool: string[] = EXTERNAL_MARKET_PHOTOS): string {
  if (pool.length === 0) return FALLBACK_PHOTO;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 1000003;
  }
  return pool[hash % pool.length];
}
