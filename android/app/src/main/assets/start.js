'use strict';

(function () {
  var clock = document.getElementById('clock');
  var boot = document.getElementById('boot');
  var ticker = document.getElementById('ticker');
  var form = document.querySelector('.search');
  var input = document.getElementById('q');

  var lines = [
    ['initialisiere nexora-kern', 'ok'],
    ['lade favoriten, tabs, filter', 'ok'],
    ['verbinde schutzschild', 'ok'],
    ['bereit. viel spaß im web.', '']
  ];

  boot.innerHTML = lines.map(function (line) {
    return '<div class="line"><span class="p">&gt;</span> ' + line[0] +
      (line[1] ? ' <span class="ok">' + line[1] + '</span>' : '') + '</div>';
  }).join('');

  ticker.textContent = ('NEXORA BROWSER // EIN TERMINAL FÜR DAS WEB // NEUER TAB OBEN // ' +
    'BRAVE FILTERLISTEN // WERBEBLOCKER AN // ').repeat(3);

  function tick() {
    var now = new Date();
    clock.textContent = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }

  tick();
  setInterval(tick, 15000);

  function normalize(value) {
    var text = value.trim();
    if (!text) {
      return null;
    }
    if (/^https?:\/\//i.test(text)) {
      return text;
    }
    if (/^localhost(:\d+)?([/?#].*)?$/i.test(text)) {
      return 'http://' + text;
    }
    if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?([/?#].*)?$/.test(text)) {
      return 'http://' + text;
    }
    if (/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(text) && !/\s/.test(text)) {
      return 'https://' + text;
    }
    return null;
  }

  form.addEventListener('submit', function (event) {
    var url = normalize(input.value);
    if (url) {
      event.preventDefault();
      window.location.href = url;
    }
  });
})();
