// Shared DOM utilities and helper functions

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function debounce(fn, delay) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

function extractListingId(url) {
  const m = url.match(/\/listing\/(\d+)/);
  return m ? m[1] : null;
}

function extractShopName(url) {
  const m = url.match(/\/shop\/([^/?&#]+)/);
  return m ? m[1] : 'UnknownShop';
}

function dedupeByKey(arr, keyFn) {
  const seen = new Set();
  return arr.filter(item => {
    const key = keyFn(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function uniqueArray(arr) {
  return [...new Set(arr)];
}
