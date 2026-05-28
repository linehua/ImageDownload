// Content script - parallel download for speed

const CONCURRENCY = 3; // parallel downloads
const INTER_PRODUCT_DELAY = 200;
const SCROLL_DELAY = 600;

let isCrawling = false;
let messageListenerRegistered = false;

function isShopPage() {
  return /\/shop\//.test(window.location.pathname) && !/\/listing\//.test(window.location.pathname);
}

function isListingPage() {
  return /\/listing\//.test(window.location.pathname);
}

function safeSendMessage(msg, callback) {
  try {
    if (callback) {
      chrome.runtime.sendMessage(msg, callback);
    } else {
      // Return promise for await-style usage
      return new Promise((resolve) => {
        chrome.runtime.sendMessage(msg, (response) => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(response);
        });
      });
    }
  } catch (_) {
    console.warn('[EtsyDL] Extension context lost. Please refresh the page.');
    if (callback) callback(null);
    return Promise.resolve(null);
  }
}

function init() {
  const shopPage = isShopPage();
  const listingPage = isListingPage();
  if (shopPage || listingPage) {
    uiInjector.inject(shopPage);
    setupPage(shopPage);
  }
  if (!messageListenerRegistered) {
    chrome.runtime.onMessage.addListener(handleMessage);
    messageListenerRegistered = true;
  }
}

function setupPage(isShop) {
  uiInjector.onDownloadClick(async () => {
    if (isCrawling) return;
    if (isShop) await startShopCrawl();
    else await startListingDownload();
  });
  uiInjector.onCancelClick(() => {
    isCrawling = false;
    safeSendMessage({ action: 'crawlCancelled' });
  });
}

// ---- Pool-based parallel processor ----
class DownloadPool {
  constructor(shopName, onProgress) {
    this.shopName = shopName;
    this.onProgress = onProgress;
    this.downloaded = 0;
    this.failed = 0;
    this.active = 0;
    this.queue = [];
    this.running = false;
  }

  add(product) {
    this.queue.push(product);
    this._drain();
  }

  addAll(products) {
    for (const p of products) this.queue.push(p);
    this._drain();
  }

  _drain() {
    if (!this.running) return;
    while (this.active < CONCURRENCY && this.queue.length > 0 && isCrawling) {
      const product = this.queue.shift();
      this.active++;
      this._processOne(product);
    }
  }

  async _processOne(product) {
    try {
      const status = await extractAndDownload(product, this.shopName);
      if (status === 'downloaded') this.downloaded++;
      else if (status === 'failed') this.failed++;
    } catch (_) {
      this.failed++;
    }
    this.active--;
    this._report();
    this._drain();
  }

  _report() {
    if (this.onProgress) {
      this.onProgress(this.downloaded, this.failed);
    }
  }

  start() {
    this.running = true;
    this._drain();
  }

  async waitDone() {
    this.running = false;
    while (this.active > 0) await sleep(200);
    this.running = true;
    this._drain();
    while (this.queue.length > 0 || this.active > 0) {
      await sleep(200);
      this._drain();
    }
  }
}

// ---- Main crawl ----
async function startShopCrawl() {
  isCrawling = true;
  const shopName = extractShopName(window.location.href);
  const shopUrl = window.location.href.split('?')[0];

  console.log('[EtsyDL] Starting:', shopName);
  safeSendMessage({ action: 'crawlStarted', shopName, shopUrl });

  const seenIds = new Set();
  const pool = new DownloadPool(shopName, (downloaded, failed) => {
    safeSendMessage({
      action: 'extractionProgress',
      productsProcessed: downloaded + failed,
      totalProducts: seenIds.size,
      imagesDownloaded: downloaded,
      imagesFailed: failed,
      shopName
    });
  });
  pool.start();

  try {
    // Collect products from all pages via fetch (no scrolling, no DOM disturbance)
    let pageNum = 1;
    while (isCrawling && seenIds.size < 10000) {
      const pageUrl = buildPageUrl(pageNum);
      const html = pageNum === 1
        ? document.documentElement.outerHTML  // Use current DOM for page 1
        : await fetchPageHtml(pageUrl);

      if (!html) break;

      const products = pageNum === 1
        ? getProductUrlsFromPage()
        : extractProductsFromHtml(html, pageUrl);

      let newCount = 0;
      const batch = [];
      for (const p of products) {
        if (seenIds.has(p.listingId)) continue;
        seenIds.add(p.listingId);
        batch.push(p);
        newCount++;
      }

      if (newCount === 0 && pageNum > 1) break;

      pool.addAll(batch);
      safeSendMessage({ action: 'scanProgress', productsFound: seenIds.size });
      pageNum++;
      await sleep(300);
    }

    await pool.waitDone();

  } catch (err) {
    console.error('[EtsyDL] Error:', err);
  }

  const { downloaded, failed } = pool;
  console.log('[EtsyDL] Done! Downloaded:', downloaded, 'Failed:', failed);
  safeSendMessage({
    action: 'extractionComplete',
    totalProducts: seenIds.size,
    productsProcessed: downloaded + failed,
    imagesDownloaded: downloaded,
    imagesFailed: failed
  });

  isCrawling = false;
}

// ---- Helpers ----

function buildPageUrl(pageNum) {
  const url = new URL(window.location.href);
  url.searchParams.set('page', String(pageNum));
  return url.href;
}

async function fetchPageHtml(url) {
  try {
    const resp = await fetch(url, { credentials: 'include' });
    return resp.ok ? resp.text() : null;
  } catch (_) { return null; }
}

function extractProductsFromHtml(html, baseUrl) {
  const results = [];
  const seen = new Set();

  const doc = new DOMParser().parseFromString(html, 'text/html');

  // Find the product grid using known Etsy selectors
  let gridRoot = null;
  const knownSelectors = [
    '[data-listings-container]',
    '.responsive-listing-grid',
    '[data-listings-container-wrapper]'
  ];
  for (const sel of knownSelectors) {
    gridRoot = doc.querySelector(sel);
    if (gridRoot && gridRoot.querySelectorAll('[data-listing-id]').length > 0) break;
    gridRoot = null;
  }

  // Fallback: search entire doc for [data-listing-id] cards
  const cards = gridRoot
    ? gridRoot.querySelectorAll('[data-listing-id]')
    : doc.querySelectorAll('[data-listing-id]');

  for (const card of cards) {
    const listingId = card.getAttribute('data-listing-id');
    if (!listingId || seen.has(listingId)) continue;

    const link = card.querySelector('a[href*="/listing/"]');
    if (!link) continue;
    const href = link.getAttribute('href');
    if (!href || /\/review\/|\/feedback\//i.test(href)) continue;

    seen.add(listingId);
    const fullUrl = href.startsWith('http')
      ? href.split('?')[0]
      : `${new URL(baseUrl).origin}${href.split('?')[0]}`;

    results.push({ url: fullUrl, listingId, title: '' });
  }
  return results;
}

function tryClickLoadMore() {
  const elements = document.querySelectorAll('button, [role="button"]');
  for (const el of elements) {
    const text = (el.textContent || '').toLowerCase().trim();
    if (text.includes('load more') || text.includes('show more')) {
      try { el.click(); return; } catch (_) {}
    }
  }
}

// ---- Extract + Download (single product) ----

async function extractAndDownload(product, shopName) {
  const result = await extractImagesFromListing(product.url);
  if (result.images.length > 0) {
    const title = result.title || product.title || `Product_${product.listingId}`;
    const filename = buildFirstImageFilename(shopName, title);
    await downloadImage(result.images[0], filename);
    return 'downloaded';
  }
  return 'no-images';
}

async function downloadImage(imageUrl, filename) {
  const resp = await fetch(imageUrl);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const blob = await resp.blob();
  if (blob.size === 0) throw new Error('Empty');
  const dataUrl = await blobToDataUrl(blob);

  return new Promise((resolve, reject) => {
    safeSendMessage({
      action: 'downloadDataUrl', dataUrl, filename
    }, (response) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else if (response?.error) reject(new Error(response.error));
      else resolve();
    });
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('blob read failed'));
    reader.readAsDataURL(blob);
  });
}

// ---- Single listing ----

async function startListingDownload() {
  isCrawling = true;
  const listingUrl = window.location.href.split('?')[0];
  try {
    const result = await extractImagesFromListing(listingUrl);
    if (result.images.length > 0) {
      const shopName = extractShopName(window.location.href) || 'Etsy';
      const filename = buildFirstImageFilename(shopName, result.title || 'Untitled');
      await downloadImage(result.images[0], filename);
      safeSendMessage({ action: 'singleProductComplete', title: result.title, filename });
    }
  } catch (err) {
    console.error('[EtsyDL] Error:', err);
  } finally {
    isCrawling = false;
  }
}

async function handleMessage(message, sender, sendResponse) {
  sendResponse({ success: true });
  return true;
}

// SPA navigation
let lastUrl = window.location.href;
const checkNavigation = debounce(() => {
  if (isCrawling) return;
  const currentUrl = window.location.href;
  if (currentUrl !== lastUrl) {
    lastUrl = currentUrl;
    uiInjector.remove();
    init();
  }
}, 500);

new MutationObserver(checkNavigation).observe(document, { subtree: true, childList: true });
init();
