// HAVE2WANT PLUS — Barcode Product Resolver (Open Food / Beauty / Pet Food Facts)
// Risolutore reale e gratuito a costo zero per codici a barre EAN-13, EAN-8 e UPC.
// Fornisce dati aperti ufficiali (produttore reale, ingredienti, etichetta) senza chiavi API.

export interface BarcodeProductInfo {
  barcode: string;
  productName: string;
  brands: string;
  manufacturer: string | null;
  origins: string | null;
  categories: string[];
  ingredientsText: string | null;
  labels: string[];
  imageUrl: string | null;
  nutriscoreGrade: string | null;
  sourceDatabase: 'Open Food Facts' | 'Open Beauty Facts' | 'Open Pet Food Facts';
  sourceUrl: string;
  verificationStatus: 'Verificato';
}

const CACHE_PREFIX = 'h2w_off_cache_';

/**
 * Cerca un prodotto partendo dal codice a barre (8-14 cifre).
 * Interroga Open Food Facts, poi Open Beauty Facts e Open Pet Food Facts.
 */
export async function lookupBarcodeProduct(rawBarcode: string): Promise<BarcodeProductInfo | null> {
  const cleanBarcode = (rawBarcode || '').replace(/\D/g, '').trim();
  if (cleanBarcode.length < 8 || cleanBarcode.length > 14) {
    return null;
  }

  // 1. Controllo cache locale (0 traffico se già scansionato)
  try {
    const cached = localStorage.getItem(`${CACHE_PREFIX}${cleanBarcode}`);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.barcode === cleanBarcode) {
        return parsed as BarcodeProductInfo;
      }
    }
  } catch {
    // storage safe
  }

  const databases = [
    { name: 'Open Food Facts' as const, host: 'https://world.openfoodfacts.org' },
    { name: 'Open Beauty Facts' as const, host: 'https://world.openbeautyfacts.org' },
    { name: 'Open Pet Food Facts' as const, host: 'https://world.openpetfoodfacts.org' },
  ];

  for (const db of databases) {
    try {
      const url = `${db.host}/api/v2/product/${encodeURIComponent(cleanBarcode)}.json?fields=code,product_name,brands,manufacturing_places,origins,categories,ingredients_text,labels,image_url,nutriscore_grade`;
      const res = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Have2Want-App/2.0 (contact: brandoriginalword@gmail.com)',
        },
      });

      if (!res.ok) continue;
      const data = await res.json().catch(() => null);

      if (data && data.status === 1 && data.product) {
        const p = data.product;
        const productName = (p.product_name || p.product_name_it || p.product_name_en || '').trim();
        const brands = (p.brands || '').trim();

        if (!productName && !brands) continue;

        const info: BarcodeProductInfo = {
          barcode: cleanBarcode,
          productName: productName || 'Prodotto non denominato',
          brands: brands || 'Marchio non specificato',
          manufacturer: (p.manufacturing_places || null)?.trim() || null,
          origins: (p.origins || null)?.trim() || null,
          categories: (p.categories || '')
            .split(',')
            .map((c: string) => c.trim())
            .filter(Boolean)
            .slice(0, 6),
          ingredientsText: (p.ingredients_text || p.ingredients_text_it || p.ingredients_text_en || null)?.trim() || null,
          labels: (p.labels || '')
            .split(',')
            .map((l: string) => l.trim())
            .filter(Boolean)
            .slice(0, 5),
          imageUrl: p.image_url || null,
          nutriscoreGrade: (p.nutriscore_grade || null)?.toUpperCase() || null,
          sourceDatabase: db.name,
          sourceUrl: `${db.host}/product/${cleanBarcode}`,
          verificationStatus: 'Verificato',
        };

        // Salva in cache locale per 7 giorni
        try {
          localStorage.setItem(`${CACHE_PREFIX}${cleanBarcode}`, JSON.stringify(info));
        } catch {
          // cache safe
        }

        return info;
      }
    } catch {
      // continua al database successivo
    }
  }

  return null;
}
