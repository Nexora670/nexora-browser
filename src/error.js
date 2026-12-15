'use strict';

// Nexora Browser – error page logic.
// Reads the failed URL, error code and description from the query string
// (set by the main process) and fills the page. Retry is only allowed for
// http(s) URLs.
(() => {
  const params = new URLSearchParams(window.location.search);
  const target = params.get('url') || '';
  const code = params.get('code') || '';
  const description = params.get('desc') || 'Fehler';

  const urlEl = document.getElementById('err-url');
  const detailEl = document.getElementById('err-detail');
  const retry = document.getElementById('retry');

  if (urlEl) urlEl.textContent = target || 'unbekannte Adresse';
  if (detailEl) detailEl.textContent = `${description}${code ? ` (${code})` : ''}`;

  if (retry) {
    if (/^https?:\/\//i.test(target)) {
      retry.href = target;
    } else {
      retry.removeAttribute('href');
      retry.setAttribute('aria-disabled', 'true');
    }
  }
})();
