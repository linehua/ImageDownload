// Wrappers for chrome.storage.local

const STORAGE_KEY = 'etsyDownloader';

const DEFAULT_STATE = {
  status: 'idle',           // idle | scanning | extracting | downloading | complete | paused | error
  shopName: '',
  shopUrl: '',
  productUrls: [],          // collected product listing URLs
  totalProducts: 0,
  productsProcessed: 0,
  failedProducts: [],       // { url, title, reason }
  noImagesProducts: [],     // products with no images found
  downloadQueue: [],        // { imageUrl, productTitle, shopName, index }
  totalImages: 0,
  imagesDownloaded: 0,
  imagesFailed: 0,
  errors: [],               // recent error messages
  startedAt: null,
  updatedAt: null
};

async function getState() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  if (result[STORAGE_KEY]) {
    return { ...DEFAULT_STATE, ...result[STORAGE_KEY] };
  }
  return { ...DEFAULT_STATE };
}

async function setState(partial) {
  const current = await getState();
  const updated = { ...current, ...partial, updatedAt: Date.now() };
  await chrome.storage.local.set({ [STORAGE_KEY]: updated });
  return updated;
}

async function resetState() {
  await chrome.storage.local.set({ [STORAGE_KEY]: { ...DEFAULT_STATE } });
}
