import qrcode from 'qrcode-generator';

const SHOP_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidPublicShopId(shopId: unknown): shopId is string {
  return typeof shopId === 'string' && SHOP_ID_RE.test(shopId.trim());
}

export function normalizeOrigin(originInput: string): string {
  const raw = String(originInput || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-zA-Z0-9._:-]+$/i.test(raw)) {
    return raw;
  }
  return 'https://have2want.app';
}

export function buildPublicShopUrl(originInput: string, shopId: string): string {
  const origin = normalizeOrigin(originInput);
  return `${origin}/negozio/${encodeURIComponent(shopId.trim())}`;
}

export function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateShopQrSvg(targetUrl: string, shopName: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(targetUrl);
  qr.make();

  const moduleCount = qr.getModuleCount();
  const quietZone = 4;
  const totalModules = moduleCount + quietZone * 2;
  const rects: string[] = [];

  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (qr.isDark(row, col)) {
        rects.push(
          `<rect x="${col + quietZone}" y="${row + quietZone}" width="1" height="1" fill="#09090b"/>`
        );
      }
    }
  }

  const safeTitle = escapeXml(`Negozio ${shopName || 'HAVE2WANT'}`);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" role="img" aria-label="${safeTitle}" shape-rendering="crispEdges">`,
    `  <title>${safeTitle}</title>`,
    `  <rect width="${totalModules}" height="${totalModules}" fill="#ffffff"/>`,
    `  ${rects.join('')}`,
    `</svg>`,
  ].join('\n');
}
