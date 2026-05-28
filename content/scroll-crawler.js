// Infinite scroll handler for Etsy shop pages
// Scrolls to load all lazy-loaded products, no page navigation needed

const SCROLL_DELAY_MS = 1500;
const MAX_NO_NEW_SCROLLS = 5;
const MAX_PRODUCTS = 10000;

class ShopCrawler {
  constructor(onProgress) {
    this.seenIds = new Set();
    this.onProgress = onProgress;
    this.aborted = false;
    this.noNewProducts = 0;
    this.totalScrolls = 0;
  }

  abort() {
    this.aborted = true;
  }

  async crawl() {
    const allProducts = [];
    this.noNewProducts = 0;
    this.totalScrolls = 0;

    while (!this.aborted
      && this.noNewProducts < MAX_NO_NEW_SCROLLS
      && allProducts.length < MAX_PRODUCTS
      && this.totalScrolls < 200) {

      this.totalScrolls++;

      // Collect currently visible products
      const beforeCount = allProducts.length;
      this._collectProducts(allProducts);
      const newFound = allProducts.length - beforeCount;

      if (newFound === 0) {
        this.noNewProducts++;
      } else {
        this.noNewProducts = 0;
      }

      // Scroll to bottom to trigger lazy loading
      window.scrollTo(0, document.body.scrollHeight);
      await sleep(SCROLL_DELAY_MS);

      // Try clicking "load more" buttons if stuck
      if (this.noNewProducts > 0) {
        this._tryClickLoadMore();
        await sleep(SCROLL_DELAY_MS);
        this._collectProducts(allProducts);
        if (allProducts.length > beforeCount) {
          this.noNewProducts = 0;
        }
      }
    }

    // Final collection pass
    this._collectProducts(allProducts);

    return allProducts;
  }

  _collectProducts(allProducts) {
    const products = getProductUrlsFromPage();
    for (const p of products) {
      if (!this.seenIds.has(p.listingId)) {
        this.seenIds.add(p.listingId);
        allProducts.push(p);
      }
    }
    if (this.onProgress) this.onProgress(allProducts.length);
  }

  _tryClickLoadMore() {
    const elements = document.querySelectorAll('button, [role="button"]');
    for (const el of elements) {
      const text = (el.textContent || '').toLowerCase().trim();
      if (text.includes('load more') || text.includes('show more')) {
        try { el.click(); return; } catch (_) {}
      }
    }
  }
}
