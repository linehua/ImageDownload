// Convert Etsy image URLs to full resolution
// il_75x75.xxx.jpg / il_1588xN.xxx.jpg -> il_fullxfull.xxx.jpg

function convertToFullResolution(url) {
  if (!url) return url;
  // Already full resolution
  if (url.includes('il_fullxfull')) return url;
  // Replace size token: il_<number>x<alphanumeric> with il_fullxfull
  return url.replace(/il_\d+x[a-zA-Z]+(?=\.\d+_)/, 'il_fullxfull');
}

function isEtsyImageUrl(url) {
  return /i\.etsystatic\.com/.test(url);
}

function extractImageHash(url) {
  // Extract the unique image hash from URL for deduplication
  // URL pattern: .../il_<size>.<id>_<hash>.jpg
  const m = url.match(/il_\w+\.\d+_(\w+)\.(?:jpg|png|webp)/);
  return m ? m[1] : null;
}
