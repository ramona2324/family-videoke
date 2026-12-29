// Used by the big screen, the phone remote and the front page.
(function () {
  var COLORS = ['#e8443a', '#ffc233', '#35ad6b', '#3a8fd9', '#fff3d6'];
  window.lanternSvg = function () {
    var out = '', facets = '', dots = '', pt = function (r, deg) {
      var a = (deg - 90) * Math.PI / 180; return (r * Math.cos(a)).toFixed(1) + ',' + (r * Math.sin(a)).toFixed(1);
    };
    for (var i = 0; i < 5; i++) {
      var d = i * 72, c = COLORS[i % 4];
      if (i === 4) c = '#f07f2e';
      facets += '<path fill="' + c + '" d="M0,0L' + pt(74, d - 36) + 'L' + pt(180, d) + 'Z"/>' +
        '<path fill="' + c + '" opacity=".68" d="M0,0L' + pt(180, d) + 'L' + pt(74, d + 36) + 'Z"/>' +
        '<path fill="none" stroke="#fff3d6" stroke-width="3" stroke-linejoin="round" d="M' + pt(74, d - 36) + 'L' + pt(180, d) + 'L' + pt(74, d + 36) + 'M0,0L' + pt(180, d) + 'M0,0L' + pt(74, d + 36) + '"/>';
    }
    for (var k = 0; k < 30; k++) {
      var p = pt(200, k * 12).split(',');
      dots += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="6" fill="' + COLORS[k % 5] + '"/>';
    }
    var tail = function (x, turn, a, b) {
      var t = '<g transform="translate(' + x + ',150) rotate(' + turn + ')">';
      for (var j = -3; j <= 3; j++) t += '<path stroke="' + (j % 2 ? a : b) + '" stroke-width="5" stroke-linecap="round" d="M0,0L' + j * 9 + ',' + (96 - Math.abs(j) * 6) + '"/>';
      return t + '<circle r="11" fill="#fff3d6"/></g>';
    };
    out = '<svg viewBox="-230 -230 460 500" aria-hidden="true"><g class="star">' + tail(-106, 14, '#e8443a', '#ffc233') + tail(106, -14, '#35ad6b', '#ffc233') +
      '<circle r="200" fill="none" stroke="#fff3d6" stroke-width="3"/><g class="lit">' + facets + '</g>' + dots + '<circle r="20" fill="#fff3d6"/></g></svg>';
    return out;
  };

  // Goes to the page they came from, or up one level if this page was opened directly (a QR code, a bookmark).
  window.backTo = function (link, up) {
    link.href = up;
    link.onclick = function (e) {
      if (document.referrer.indexOf(location.origin + '/') !== 0 || history.length < 2) return;
      e.preventDefault(); history.back();
    };
  };
  // Installing as an app. Only the online version can be installed, because phones require https.
  var ask = null, box = null, wanted = false;
  var isApp = window.matchMedia && matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  function drawInstall() {
    if (!box) return;
    var apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    box.hidden = !wanted || isApp || !(ask || apple);
    box.innerHTML = '';
    if (box.hidden) return;
    if (!ask) { box.textContent = 'To put the videoke on your home screen, tap Share, then Add to Home Screen.'; return; }
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Install the videoke app';
    b.onclick = function () { var a = ask; ask = null; a.prompt(); drawInstall(); };
    box.appendChild(b);
  }
  window.offerInstall = function (el, on) { box = el; wanted = on; drawInstall(); };
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); ask = e; drawInstall(); });
  window.addEventListener('appinstalled', function () { ask = null; isApp = true; drawInstall(); });
  if (navigator.serviceWorker && (location.pathname.indexOf('/r/') === 0 || document.getElementById('toCreate'))) {
    navigator.serviceWorker.register('/sw.js').catch(function () {}); // singing works without it
  }

  window.agreed = function (yes) { // terms and privacy, asked once on each device
    try { if (yes) localStorage.setItem('agreed', '1'); return localStorage.getItem('agreed') === '1'; } catch (e) { return !!yes; }
  };

  // Houses opened on this device, newest first. Kept in this browser only.
  window.myHouses = function () {
    try {
      var list = JSON.parse(localStorage.getItem('houses') || '[]'), old = localStorage.getItem('house');
      if (!list.length && old) list = [{ code: old, name: '' }]; // saved by the first online version
      return list.filter(function (h) { return h && /^[A-Z0-9]{6}$/.test(h.code); });
    } catch (e) { return []; }
  };
  function store(list) {
    try { localStorage.setItem('houses', JSON.stringify(list.slice(0, 6))); localStorage.removeItem('house'); } catch (e) {}
  }
  var last = '';
  window.rememberHouse = function (code, name) {
    if (!code || last === code + name) return;
    last = code + name;
    store([{ code: code, name: name || '' }].concat(window.myHouses().filter(function (h) { return h.code !== code; })));
  };
  window.forgetHouse = function (code) { last = ''; store(window.myHouses().filter(function (h) { return h.code !== code; })); };
})();
