// Sanitize strings for safe use in filenames

function sanitizeFilename(name) {
  if (!name || typeof name !== 'string') return `Product_${Date.now()}`;

  // Reserved Windows filenames
  const reserved = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

  let cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')   // Remove illegal chars
    .replace(/\s+/g, ' ')                       // Collapse whitespace
    .replace(/\.{2,}/g, '.')                    // Collapse multiple dots
    .replace(/^\.+/, '')                        // Remove leading dots
    .replace(/\.$/, '')                         // Remove trailing dot (Windows issue)
    .trim()
    .substring(0, 200);

  if (!cleaned || reserved.test(cleaned)) {
    cleaned = `Product_${Date.now()}`;
  }

  return cleaned;
}

function buildDownloadFilename(shopName, productTitle, index, totalImages) {
  const safeShop = sanitizeFilename(shopName);
  const safeTitle = sanitizeFilename(productTitle) || `Product_${Date.now()}`;
  const padLen = String(totalImages).length;
  const idx = String(index + 1).padStart(padLen, '0');
  return `${safeShop}/${safeTitle}/image_${idx}.jpg`;
}

function buildFirstImageFilename(shopName, productTitle) {
  const safeShop = sanitizeFilename(shopName);
  const safeTitle = sanitizeFilename(productTitle) || `Product_${Date.now()}`;
  return `${safeShop}/${safeTitle}.jpg`;
}
