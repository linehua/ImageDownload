// Service Worker - State manager for Etsy Image Downloader
// Downloads happen in the content script (needs Etsy page context for CDN)

try {
  importScripts(
    'lib/dom-utils.js',
    'lib/image-url.js',
    'lib/filename-sanitizer.js',
    'lib/state-manager.js'
  );
} catch (e) {
  console.error('[EtsyDL] Failed to load libraries:', e);
}

// ---- Keep-alive ----
chrome.alarms.create('keepAlive', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'keepAlive') {
    console.debug('[EtsyDL] Keep-alive pulse');
  }
});

// ---- Message Handler ----
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(result => {
    if (sendResponse) sendResponse(result);
  }).catch(err => {
    console.error('[EtsyDL] Error:', err);
    if (sendResponse) sendResponse({ error: err.message });
  });
  return true;
});

async function handleMessage(message, sender) {
  switch (message.action) {
    case 'crawlStarted':
      return setState({
        status: 'scanning',
        shopName: message.shopName,
        shopUrl: message.shopUrl,
        startedAt: Date.now(),
        productsProcessed: 0,
        totalProducts: 0,
        imagesDownloaded: 0,
        imagesFailed: 0,
        errors: [],
        failedProducts: []
      });

    case 'scanProgress':
      return setState({ totalProducts: message.productsFound });

    case 'extractionStarted':
      return setState({
        status: 'downloading',
        totalProducts: message.totalProducts,
        shopName: message.shopName,
        productsProcessed: 0,
        imagesDownloaded: 0,
        imagesFailed: 0
      });

    case 'extractionProgress':
      return setState({
        productsProcessed: message.productsProcessed,
        totalProducts: message.totalProducts,
        totalImages: message.totalProducts,  // 1 image per product
        imagesDownloaded: message.imagesDownloaded,
        imagesFailed: message.imagesFailed
      });

    case 'extractionComplete':
      console.log('[EtsyDL] Complete! Downloaded:', message.imagesDownloaded, 'Failed:', message.imagesFailed);
      return setState({
        status: 'complete',
        productsProcessed: message.productsProcessed,
        totalProducts: message.totalProducts,
        imagesDownloaded: message.imagesDownloaded,
        imagesFailed: message.imagesFailed
      });

    case 'singleProductComplete':
      console.log('[EtsyDL] Single product downloaded:', message.filename);
      return setState({ status: 'complete', imagesDownloaded: 1, totalProducts: 1, productsProcessed: 1 });

    case 'crawlCancelled':
      return setState({ status: 'idle' });

    case 'error':
      return setState({
        errors: [message.message]
      });

    case 'downloadDataUrl': {
      const { dataUrl, filename } = message;
      console.log('[EtsyDL] Background download:', filename);
      return new Promise((resolve) => {
        chrome.downloads.download({
          url: dataUrl,
          filename: filename,
          conflictAction: 'uniquify',
          saveAs: false
        }, (downloadId) => {
          if (chrome.runtime.lastError) {
            resolve({ error: chrome.runtime.lastError.message });
          } else {
            resolve({ downloadId });
          }
        });
      });
    }

    case 'getState':
      return getState();

    default:
      return { error: 'Unknown action' };
  }
}

// ---- Lifecycle ----
chrome.runtime.onInstalled.addListener(() => {
  console.log('[EtsyDL] Extension installed');
});
