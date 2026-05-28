// Extract full-resolution image URLs from an Etsy listing page
// Uses three-tier fallback strategy

async function fetchListingHtml(url) {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching listing: ${url}`);
  }
  return response.text();
}

function extractFromJsonLd(html) {
  // Tier 1: Parse JSON-LD structured data (most reliable)
  const ldRegex = /<script\s+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = ldRegex.exec(html)) !== null) {
    try {
      const data = JSON.parse(match[1]);
      // Handle both single object and array
      const items = Array.isArray(data) ? data : [data];

      for (const item of items) {
        if (item['@type'] === 'Product' || (Array.isArray(item['@type']) && item['@type'].includes('Product'))) {
          const images = Array.isArray(item.image) ? item.image : (item.image ? [item.image] : []);
          const title = item.name || '';
          if (images.length > 0) {
            return {
              title,
              images: images.map(convertToFullResolution)
            };
          }
        }
      }
    } catch (_) {
      // JSON parse error, continue to next match
    }
  }
  return null;
}

function extractFromCarouselAttrs(html) {
  // Tier 2: Only product carousel data attributes (NOT review images)
  const images = [];

  // data-full-image-href - specific to product image carousel
  const fullImgRegex = /data-full-image-href="([^"]+)"/gi;
  let match;
  while ((match = fullImgRegex.exec(html)) !== null) {
    images.push(match[1]);
  }

  // data-src-zoom - specific to product image zoom
  const zoomRegex = /data-src-zoom="([^"]+)"/gi;
  while ((match = zoomRegex.exec(html)) !== null) {
    images.push(match[1]);
  }

  if (images.length > 0) {
    return {
      title: '',
      images: uniqueArray(images).map(convertToFullResolution)
    };
  }
  return null;
}

function extractFromRegex(html) {
  // Tier 3: Regex match all i.etsystatic.com image URLs
  const pattern = /https:\/\/i\.etsystatic\.com\/[^"'\s<>]+/gi;
  const rawUrls = html.match(pattern) || [];

  // Filter for actual image URLs (with size token)
  const imageUrls = rawUrls.filter(url =>
    /il_\d+x\w+\.\d+_\w+\.(jpg|png|webp)/.test(url) &&
    !url.includes('il_75x75')  // Exclude thumbnails even though we'll convert them
  );

  // Deduplicate by image hash
  const deduped = dedupeByKey(imageUrls, extractImageHash);

  return {
    title: '',
    images: deduped.map(convertToFullResolution)
  };
}

function extractTitleFromHtml(html) {
  // Extract product title from listing page
  const titleMatch = html.match(/<title>([^<]*)<\/title>/i);
  if (titleMatch) {
    // Etsy titles are typically: "ProductName - Etsy"
    // Remove " - Etsy Hong Kong", " | Etsy", " - Etsy UK" etc.
    return titleMatch[1].replace(/\s*[-|]\s*Etsy\b.*$/i, '').trim();
  }
  return '';
}

async function extractImagesFromListing(listingUrl) {
  const html = await fetchListingHtml(listingUrl);

  // Tier 1: JSON-LD (product images only, no review images)
  let result = extractFromJsonLd(html);
  let tier = 'jsonld';

  // Tier 2: Carousel data attributes (product images only)
  if (!result || result.images.length === 0) {
    result = extractFromCarouselAttrs(html);
    tier = 'carousel';
  }

  // Tier 3: Regex fallback — only match images BEFORE review section
  if (!result || result.images.length === 0) {
    // Cut off the review section to avoid picking up review images
    const reviewCutoff = html.search(/<[^>]*\bdata-section[^>]*review|<[^>]*\bclass="[^"]*review[^"]*section|<[^>]*\bid="[^"]*review/i);
    const searchArea = reviewCutoff > 0 ? html.substring(0, reviewCutoff) : html;

    const regexResult = extractFromRegex(searchArea);
    if (regexResult && regexResult.images.length > 0) {
      result = { title: regexResult.title, images: regexResult.images.slice(0, 20) };
      tier = 'regex';
    }
  }

  // Fill in title if not found
  if (result && (!result.title || result.title.trim() === '')) {
    result.title = extractTitleFromHtml(html);
  }
  if (result && (!result.title || result.title.trim() === '')) {
    result.title = `Product_${Date.now()}`;
  }

  // Log first URL for debugging
  if (result && result.images.length > 0) {
    console.log('[EtsyDL] Extracted via', tier, '- first URL:', result.images[0].substring(0, 100));
  } else {
    console.warn('[EtsyDL] No images found for:', listingUrl, 'via', tier);
  }

  return result || { title: extractTitleFromHtml(html) || 'Unknown', images: [] };
}
