// Popup UI logic

const els = {
  statusIndicator: () => document.getElementById('statusIndicator'),
  statusText: () => document.getElementById('statusText'),
  progressBar: () => document.getElementById('progressBar'),
  progressText: () => document.getElementById('progressText'),
  shopName: () => document.getElementById('shopName'),
  productsStat: () => document.getElementById('productsStat'),
  imagesStat: () => document.getElementById('imagesStat'),
  failedStat: () => document.getElementById('failedStat'),
  stopBtn: () => document.getElementById('stopBtn'),
  errorsSection: () => document.getElementById('errorsSection'),
  errorsList: () => document.getElementById('errorsList')
};

function init() {
  // Load current state
  chrome.storage.local.get('etsyDownloader', (result) => {
    if (result.etsyDownloader) {
      updateUI(result.etsyDownloader);
    }
  });

  // Subscribe to state changes
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const change = changes['etsyDownloader'];
    if (!change || !change.newValue) return;
    updateUI(change.newValue);
  });

  // Stop button
  const stopBtn = els.stopBtn();
  if (stopBtn) {
    stopBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: 'crawlCancelled' });
    });
  }
}

function updateUI(state) {
  const status = state.status || 'idle';
  const isRunning = ['scanning', 'extracting', 'downloading'].includes(status);

  // Status
  const indicator = els.statusIndicator();
  if (indicator) {
    indicator.className = 'status-indicator';
    if (isRunning) indicator.classList.add('running');
    if (status === 'complete') indicator.classList.add('complete');
    if (status === 'error') indicator.classList.add('error');
  }

  const statusText = els.statusText();
  if (statusText) statusText.textContent = status;

  // Progress
  const totalImages = state.totalImages || 0;
  const imagesDownloaded = state.imagesDownloaded || 0;
  const pct = totalImages > 0 ? Math.round((imagesDownloaded / totalImages) * 100) : 0;

  const progressBar = els.progressBar();
  if (progressBar) progressBar.style.width = `${pct}%`;

  const progressText = els.progressText();
  if (progressText) progressText.textContent = `${pct}% (${imagesDownloaded}/${totalImages})`;

  // Stats
  const shopName = els.shopName();
  if (shopName) shopName.textContent = state.shopName || '-';

  const productsStat = els.productsStat();
  if (productsStat) productsStat.textContent = `${state.productsProcessed || 0} / ${state.totalProducts || 0}`;

  const imagesStat = els.imagesStat();
  if (imagesStat) imagesStat.textContent = `${imagesDownloaded} / ${totalImages}`;

  const failedStat = els.failedStat();
  if (failedStat) failedStat.textContent = String(state.imagesFailed || 0);

  // Stop button
  const stopBtn = els.stopBtn();
  if (stopBtn) stopBtn.disabled = !isRunning;

  // Errors
  const errorsSection = els.errorsSection();
  const errorsList = els.errorsList();
  if (errorsSection && errorsList && state.errors && state.errors.length > 0) {
    errorsSection.style.display = 'block';
    errorsList.innerHTML = state.errors.slice(-10).map(e => `<li>${escapeHtml(e)}</li>`).join('');
  } else if (errorsSection) {
    errorsSection.style.display = 'none';
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

document.addEventListener('DOMContentLoaded', init);
