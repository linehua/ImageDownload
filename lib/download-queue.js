// Sequential download queue with retry logic
// Runs in the service worker context

class DownloadQueue {
  constructor() {
    this.queue = [];
    this.currentDownloadId = null;
    this.currentItem = null;
    this.retries = new Map();
    this.maxRetries = 3;
    this.paused = false;
    this.delay = 800;
    this.onProgress = null;
    this.onComplete = null;
    this.onError = null;
  }

  enqueue(items) {
    // items: [{ imageUrl, productTitle, shopName, filename }]
    this.queue.push(...items);
  }

  async start() {
    this.paused = false;
    await this._processNext();
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
    this._processNext();
  }

  clear() {
    this.queue = [];
    this.currentDownloadId = null;
    this.currentItem = null;
    this.retries.clear();
  }

  async _processNext() {
    if (this.paused) return;
    if (this.currentDownloadId !== null) return; // Currently downloading

    if (this.queue.length === 0) {
      if (this.onComplete) this.onComplete();
      return;
    }

    this.currentItem = this.queue.shift();
    const { imageUrl, productTitle, shopName, filename: customFilename, index, totalImages } = this.currentItem;

    const filename = customFilename || buildDownloadFilename(shopName, productTitle, index || 0, totalImages || 1);

    try {
      const downloadId = await chrome.downloads.download({
        url: imageUrl,
        filename: filename,
        conflictAction: 'uniquify',
        saveAs: false
      });

      if (chrome.runtime.lastError) {
        throw new Error(chrome.runtime.lastError.message);
      }

      this.currentDownloadId = downloadId;
    } catch (err) {
      this._handleError(err.message);
    }
  }

  onDownloadChanged(delta) {
    if (delta.id !== this.currentDownloadId) return;

    if (delta.state?.current === 'complete') {
      this._markComplete();
    } else if (delta.state?.current === 'interrupted') {
      this._handleError(delta.error?.current || 'Download interrupted');
    }
  }

  _markComplete() {
    this.currentDownloadId = null;
    this.currentItem = null;
    if (this.onProgress) this.onProgress({ downloaded: true });

    if (!this.paused) {
      setTimeout(() => this._processNext(), this.delay);
    }
  }

  _handleError(errorMsg) {
    const item = this.currentItem;
    if (!item) return;

    const key = item.filename || `${item.productTitle}_${item.index || 0}`;
    const count = (this.retries.get(key) || 0) + 1;

    if (count <= this.maxRetries) {
      this.retries.set(key, count);
      // Put back at front of queue with backoff delay
      this.queue.unshift(item);
      this.currentDownloadId = null;
      const backoff = Math.pow(2, count) * 1000;
      setTimeout(() => this._processNext(), backoff);
    } else {
      // Max retries exceeded, skip
      this.retries.delete(key);
      if (this.onError) this.onError({ item, error: errorMsg, retries: count });
      if (this.onProgress) this.onProgress({ failed: true, error: errorMsg });
      this.currentDownloadId = null;
      this.currentItem = null;
      setTimeout(() => this._processNext(), this.delay);
    }
  }
}
