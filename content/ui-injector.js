// Inject floating download button and progress panel into Etsy pages

const UI_PREFIX = 'etsy-dl-ext';

class UiInjector {
  constructor() {
    this.container = null;
    this.button = null;
    this.panel = null;
    this.isPanelOpen = false;
    this.isShopPage = false;
    this._onDownloadClick = null;
    this._onCancelClick = null;
    this._storageListener = null;
  }

  inject(isShopPage) {
    if (document.getElementById(`${UI_PREFIX}-container`)) return; // Already injected
    this.isShopPage = isShopPage;

    this.container = document.createElement('div');
    this.container.id = `${UI_PREFIX}-container`;
    this._createButton();
    if (isShopPage) {
      this._createPanel();
    }
    this.container.appendChild(this.button);
    document.body.appendChild(this.container);

    this._startStorageListener();
  }

  remove() {
    if (this._storageListener) {
      try { chrome.storage.onChanged.removeListener(this._storageListener); } catch (_) {}
    }
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }

  onDownloadClick(callback) { this._onDownloadClick = callback; }
  onCancelClick(callback) { this._onCancelClick = callback; }

  // --- Private ---

  _createButton() {
    this.button = document.createElement('button');
    this.button.id = `${UI_PREFIX}-btn`;
    this.button.title = this.isShopPage ? 'Download All Product Images' : 'Download Product Images';
    this.button.innerHTML = this.isShopPage
      ? `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2">
           <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
           <polyline points="7 10 12 15 17 10"/>
           <line x1="12" y1="15" x2="12" y2="3"/>
         </svg>`
      : `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2">
           <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
           <polyline points="7 10 12 15 17 10"/>
           <line x1="12" y1="15" x2="12" y2="3"/>
         </svg>`;

    this.button.addEventListener('click', () => {
      if (this.isShopPage) {
        this._togglePanel();
      }
      if (this._onDownloadClick) this._onDownloadClick();
    });
  }

  _createPanel() {
    this.panel = document.createElement('div');
    this.panel.id = `${UI_PREFIX}-panel`;
    this.panel.style.display = 'none';
    this.panel.innerHTML = `
      <div class="${UI_PREFIX}-header">
        <span>Etsy Image Downloader</span>
        <button class="${UI_PREFIX}-close" title="Close">&times;</button>
      </div>
      <div class="${UI_PREFIX}-body">
        <div class="${UI_PREFIX}-status">
          <span class="${UI_PREFIX}-status-label">Status:</span>
          <span class="${UI_PREFIX}-status-value" data-key="status">Idle</span>
        </div>
        <div class="${UI_PREFIX}-progress-bar-container">
          <div class="${UI_PREFIX}-progress-bar"></div>
          <span class="${UI_PREFIX}-progress-text">0%</span>
        </div>
        <div class="${UI_PREFIX}-stats">
          <div><span>Products:</span> <span data-key="productsProcessed">0</span> / <span data-key="totalProducts">0</span></div>
          <div><span>Images:</span> <span data-key="imagesDownloaded">0</span> / <span data-key="totalImages">0</span></div>
          <div><span>Failed:</span> <span data-key="imagesFailed">0</span></div>
          <div><span>Shop:</span> <span data-key="shopName">-</span></div>
        </div>
        <div class="${UI_PREFIX}-error-list" style="display:none"></div>
        <button class="${UI_PREFIX}-download-btn">Download All Images</button>
        <button class="${UI_PREFIX}-cancel-btn" style="display:none">Cancel</button>
      </div>
    `;

    // Wire up buttons
    const downloadBtn = this.panel.querySelector(`.${UI_PREFIX}-download-btn`);
    const cancelBtn = this.panel.querySelector(`.${UI_PREFIX}-cancel-btn`);
    const closeBtn = this.panel.querySelector(`.${UI_PREFIX}-close`);

    downloadBtn.addEventListener('click', () => {
      if (this._onDownloadClick) this._onDownloadClick();
    });
    cancelBtn.addEventListener('click', () => {
      if (this._onCancelClick) this._onCancelClick();
    });
    closeBtn.addEventListener('click', () => this._togglePanel());

    this.container.appendChild(this.panel);
  }

  _togglePanel() {
    if (!this.panel) return;
    this.isPanelOpen = !this.isPanelOpen;
    this.panel.style.display = this.isPanelOpen ? 'block' : 'none';
  }

  _startStorageListener() {
    this._storageListener = (changes, area) => {
      if (area !== 'local') return;
      const change = changes['etsyDownloader'];
      if (!change) return;
      const state = change.newValue;
      if (!state) return;
      this._updateUI(state);
    };
    chrome.storage.onChanged.addListener(this._storageListener);

    // Initial load
    chrome.storage.local.get('etsyDownloader', (result) => {
      if (result.etsyDownloader) this._updateUI(result.etsyDownloader);
    });
  }

  _updateUI(state) {
    if (!this.panel) return;

    const statusEl = this.panel.querySelector('[data-key="status"]');
    if (statusEl) statusEl.textContent = state.status || 'Idle';

    const progressBar = this.panel.querySelector(`.${UI_PREFIX}-progress-bar`);
    const progressText = this.panel.querySelector(`.${UI_PREFIX}-progress-text`);
    const totalImages = state.totalImages || 0;
    const imagesDownloaded = state.imagesDownloaded || 0;
    const pct = totalImages > 0 ? Math.round((imagesDownloaded / totalImages) * 100) : 0;
    if (progressBar) progressBar.style.width = `${pct}%`;
    if (progressText) progressText.textContent = `${pct}%`;

    const setVal = (key, val) => {
      const el = this.panel.querySelector(`[data-key="${key}"]`);
      if (el) el.textContent = String(val);
    };
    setVal('productsProcessed', state.productsProcessed || 0);
    setVal('totalProducts', state.totalProducts || 0);
    setVal('imagesDownloaded', imagesDownloaded);
    setVal('totalImages', totalImages);
    setVal('imagesFailed', state.imagesFailed || 0);
    setVal('shopName', state.shopName || '-');

    // Toggle buttons based on status
    const downloadBtn = this.panel.querySelector(`.${UI_PREFIX}-download-btn`);
    const cancelBtn = this.panel.querySelector(`.${UI_PREFIX}-cancel-btn`);
    const isRunning = ['scanning', 'extracting', 'downloading'].includes(state.status);

    if (downloadBtn) downloadBtn.style.display = isRunning ? 'none' : 'block';
    if (cancelBtn) cancelBtn.style.display = isRunning ? 'block' : 'none';

    // Show errors if any
    const errorList = this.panel.querySelector(`.${UI_PREFIX}-error-list`);
    if (errorList && state.errors && state.errors.length > 0) {
      errorList.style.display = 'block';
      errorList.innerHTML = state.errors.slice(-5).map(e => `<div class="${UI_PREFIX}-error-item">${e}</div>`).join('');
    }
  }

  showPanel() {
    if (this.panel) {
      this.panel.style.display = 'block';
      this.isPanelOpen = true;
    }
  }
}

// Singleton
const uiInjector = new UiInjector();
