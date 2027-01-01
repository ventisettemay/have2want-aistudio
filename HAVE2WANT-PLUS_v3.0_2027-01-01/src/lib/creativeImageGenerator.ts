// HAVE2WANT PLUS — Creative Free Multi-Channel Image Generator
// Fornisce sfondi e immagini royalty-free 100% gratuite senza consumare quote pesanti.
// Supporta: Stock liberi curati per categoria, pattern vettoriali istantanei e Cloudflare AI.

export interface CreativeImagePreset {
  id: string;
  title: string;
  category: 'cibo' | 'tecnologia' | 'commercio' | 'artigianato' | 'natura' | 'minimal';
  url: string;
  fullUrl?: string;
  thumbnail?: string;
  source: string;
  isGeneratedPattern?: boolean;
}

export const FREE_STOCK_PRESETS: readonly CreativeImagePreset[] = [
  // Cibo & Km0
  {
    id: 'food_fresh_1',
    title: 'Frutta & Verdura Fresca Km0',
    category: 'cibo',
    url: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
  {
    id: 'food_bakery_2',
    title: 'Pane Artigianale e Farine',
    category: 'cibo',
    url: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
  // Commercio & Negozi Locali
  {
    id: 'shop_market_1',
    title: 'Negozio e Mercatino di Prossimità',
    category: 'commercio',
    url: 'https://images.unsplash.com/photo-1513151233558-d860c5398176?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1513151233558-d860c5398176?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1513151233558-d860c5398176?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
  {
    id: 'shop_coffee_2',
    title: 'Bottega e Caffè Locale',
    category: 'commercio',
    url: 'https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
  // Tecnologia & Servizi Digitali
  {
    id: 'tech_minimal_1',
    title: 'Tech Moderno e Display',
    category: 'tecnologia',
    url: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
  {
    id: 'tech_network_2',
    title: 'Rete e Connessioni Pi Network',
    category: 'tecnologia',
    url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
  // Artigianato & Manifattura
  {
    id: 'craft_wood_1',
    title: 'Bottega Artigiana e Strumenti',
    category: 'artigianato',
    url: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
  // Natura & Sostenibilità
  {
    id: 'nature_green_1',
    title: 'Campagna e Agricoltura Sostenibile',
    category: 'natura',
    url: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
  // Minimal / Sfondi Puliti per Banner
  {
    id: 'minimal_dark_1',
    title: 'Dark Mesh Emerald',
    category: 'minimal',
    url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
  {
    id: 'minimal_gold_2',
    title: 'Golden Glow Abstract',
    category: 'minimal',
    url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
    fullUrl: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=300&q=80',
    source: 'Unsplash Royalty-Free',
  },
];

/**
 * Genera un pattern vettoriale su misura in DataURL (100% eseguito nel browser, 0 rete).
 */
export function generateClientSidePattern(
  style: 'emerald_mesh' | 'gold_cyber' | 'dark_radial' | 'purple_stream' | 'grid' | 'dots' | 'waves' | 'mesh' | 'stripes',
  width = 1200,
  height = 628
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  if (style === 'emerald_mesh' || style === 'mesh' || style === 'waves') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#052e16');
    grad.addColorStop(0.5, '#021f0e');
    grad.addColorStop(1, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(0, 255, 102, 0.15)';
    ctx.lineWidth = 2;
    for (let x = 0; x < width; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 120, height);
      ctx.stroke();
    }
  } else if (style === 'gold_cyber' || style === 'stripes') {
    const grad = ctx.createRadialGradient(width / 2, height / 2, 50, width / 2, height / 2, width / 1.5);
    grad.addColorStop(0, '#451a03');
    grad.addColorStop(0.7, '#180d02');
    grad.addColorStop(1, '#050200');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(251, 191, 36, 0.2)';
    ctx.lineWidth = 1.5;
    for (let r = 40; r < width; r += 70) {
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (style === 'purple_stream' || style === 'dots') {
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, '#2e1065');
    grad.addColorStop(0.6, '#0f051d');
    grad.addColorStop(1, '#030108');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(168, 85, 247, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.7);
    ctx.bezierCurveTo(width * 0.3, height * 0.2, width * 0.7, height * 0.9, width, height * 0.4);
    ctx.stroke();
  } else {
    // dark_radial / grid
    const grad = ctx.createRadialGradient(width / 2, height / 2, 10, width / 2, height / 2, width);
    grad.addColorStop(0, '#18181b');
    grad.addColorStop(1, '#09090b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
  }

  return canvas.toDataURL('image/jpeg', 0.88);
}
