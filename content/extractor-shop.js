// Extract product listing URLs from Etsy shop page
// Find the main product grid by locating the DOM area with the most listing cards

function findMainGridRoot() {
  // Known Etsy product grid selectors — these are the canonical containers
  const knownSelectors = [
    '[data-listings-container]',
    '.responsive-listing-grid',
    '[data-listings-container-wrapper]'
  ];
  for (const sel of knownSelectors) {
    const el = document.querySelector(sel);
    if (el && el.querySelectorAll('[data-listing-id]').length > 0) return el;
  }

  // Fallback heuristic: find ancestor with the most [data-listing-id] cards
  const allCards = document.querySelectorAll('[data-listing-id]');
  if (allCards.length === 0) return null;

  const ancestorCounts = new Map();
  for (const card of allCards) {
    let el = card.parentElement;
    while (el && el !== document.body && el !== document.documentElement) {
      ancestorCounts.set(el, (ancestorCounts.get(el) || 0) + 1);
      el = el.parentElement;
    }
  }

  let best = null;
  let bestScore = 0;
  let bestSize = Infinity;
  for (const [el, count] of ancestorCounts) {
    if (count > bestScore || (count === bestScore && el.querySelectorAll('[data-listing-id]').length < bestSize)) {
      bestScore = count;
      bestSize = el.querySelectorAll('[data-listing-id]').length;
      best = el;
    }
  }

  if (best && bestScore >= allCards.length * 0.7) return best;
  return null;
}

function extractProductCards() {
  const results = [];
  const seen = new Set();

  const gridRoot = findMainGridRoot();

  // Only get cards from the main grid
  const cards = gridRoot
    ? gridRoot.querySelectorAll('[data-listing-id]')
    : document.querySelectorAll('[data-listing-id]');

  for (const card of cards) {
    const listingId = card.getAttribute('data-listing-id');
    if (!listingId || seen.has(listingId)) continue;

    const link = card.querySelector('a[href*="/listing/"]');
    if (!link || !link.href) continue;
    if (/\/review\/|\/feedback\//i.test(link.href)) continue;

    seen.add(listingId);

    let title = '';
    const heading = card.querySelector('h2, h3, [class*="title"]');
    if (heading) title = heading.textContent.trim();
    if (!title) title = link.getAttribute('aria-label') || link.getAttribute('title') || '';

    results.push({ url: link.href.split('?')[0], listingId, title });
  }

  return results;
}

function getProductUrlsFromPage() {
  return extractProductCards();
}
