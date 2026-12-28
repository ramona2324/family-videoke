// Big-screen page. Written in plain older JavaScript so smart TV browsers can run it.
(function () {
  var COLORS = ['#e8443a', '#ffc233', '#35ad6b', '#3a8fd9', '#fff3d6'];
  // Online, each house lives under /r/CODE. At home this is empty.
  var BASE = (/^\/r\/[^\/]+/.exec(location.pathname) || [''])[0];
  var $ = function (id) { return document.getElementById(id); };
  var s = null, clockGap = 0, started = false, audio = null;
  var loadedQid = null, loadedAt = 0, sawPlaying = false, seenRestarts = null, shownScore = null;
  var yt = null, ytReady = false, ytLoading = false, video = $('file');
  var party = false; // true while the New Year countdown owns the screen

  function send(action, done) {
    var x = new XMLHttpRequest();
    x.open('POST', BASE + '/api/action');
    x.setRequestHeader('Content-Type', 'application/json');
    x.onload = function () {
      var r = {}; try { r = JSON.parse(x.responseText); } catch (e) {}
      if (done) done(r);
    };
    x.send(JSON.stringify(action));
  }
  function show(id, on) { $(id).className = $(id).className.replace(/\s*\bshow\b/g, '') + (on ? ' show' : ''); }
  function put(sel, t) { var n = document.querySelectorAll(sel); for (var i = 0; i < n.length; i++) n[i].textContent = t; }
  function message(t) { $('message').textContent = t || ''; show('message', !!t); }

  // ---------- drawing ----------
  (function lantern() {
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
    $('lantern').innerHTML = out;

    var b = '', n = 0, bulb = function (x, y) {
      b += '<i style="left:' + x + '%;top:' + y + '%;background:' + COLORS[n % 5] + ';animation-delay:' + (n % 2 ? '-.5s' : '0s') + '"></i>'; n++;
    };
    for (var q = 0; q <= 20; q++) bulb(3 + q * 4.7, 5);
    for (q = 1; q < 9; q++) bulb(97, 5 + q * 10);
    for (q = 20; q >= 0; q--) bulb(3 + q * 4.7, 95);
    for (q = 8; q > 0; q--) bulb(3, 5 + q * 10);
    $('bulbs').innerHTML = b;
  })();

  // ---------- sound effects ----------
  function tone(freq, at, len, type, vol) {
    if (!audio) return;
    var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + len + 0.05);
  }
  function drumroll() { for (var i = 0; i < 44; i++) tone(95 + (i % 2) * 12, i * 0.055, 0.07, 'triangle', 0.12 + i * 0.004); }
  function fanfare(big) {
    var tune = [[523, 0, .16], [523, .17, .16], [523, .34, .16], [698, .51, .5], [523, 1.02, .2], [698, 1.23, 1.3]];
    tune.forEach(function (n) { tone(n[0], n[1], n[2], 'sawtooth', .1); tone(n[0] * 1.26, n[1], n[2], 'sawtooth', .07); tone(n[0] / 2, n[1], n[2], 'square', .06); });
    if (big) [1047, 1319, 1568, 2093].forEach(function (f, i) { tone(f, 1.3 + i * .12, .8, 'triangle', .12); });
  }

  // ---------- players ----------
  function loadYouTube() {
    if (yt || ytLoading) return;
    ytLoading = true;
    var tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onerror = function () { ytLoading = false; tag.parentNode.removeChild(tag); setTimeout(render, 5000); render(); };
    document.head.appendChild(tag);
  }
  window.onYouTubeIframeAPIReady = function () {
    yt = new YT.Player('yt', {
      width: '100%', height: '100%',
      playerVars: { autoplay: 1, rel: 0, playsinline: 1, origin: location.origin },
      events: {
        onReady: function () { ytReady = true; render(); },
        onStateChange: function (e) {
          if (!isCurrent('yt')) return;
          if (e.data === 1) { sawPlaying = true; if (halted()) yt.pauseVideo(); }
          if (e.data === 0 && sawPlaying) finish();
        },
        onError: function () { if (isCurrent('yt')) send({ type: 'error', qid: loadedQid }); }
      }
    });
  };
  function isCurrent(type) { return s && s.phase === 'playing' && s.current.type === type && s.current.qid === loadedQid; }
  function halted() { return s.paused || party; }
  function finish() { sawPlaying = false; send({ type: 'ended', qid: loadedQid }); }
  video.onended = function () { if (isCurrent('file')) finish(); };
  video.onerror = function () { if (isCurrent('file')) send({ type: 'error', qid: loadedQid }); };
  function playFile() {
    var p = video.play();
    if (p && p.catch) p.catch(function (e) { if (e.name === 'NotAllowedError') { started = false; $('gate').className = ''; } });
  }
  function stopAll() {
    if (video.getAttribute('src')) { video.removeAttribute('src'); video.load(); }
    if (ytReady) yt.stopVideo();
    loadedQid = null; sawPlaying = false;
  }

  function runPlayer() {
    if (!started) return;
    if (s.phase !== 'playing') { if (loadedQid !== null) stopAll(); return; }
    var c = s.current;
    if (loadedQid !== c.qid) {
      if (loadedQid !== null) stopAll();
      if (c.type === 'yt') {
        if (!ytReady) { loadYouTube(); return; }
        if (halted()) yt.cueVideoById(c.id); else yt.loadVideoById(c.id);
      } else { video.src = BASE + '/media/' + c.code; if (!halted()) playFile(); }
      loadedQid = c.qid; loadedAt = Date.now(); sawPlaying = false; seenRestarts = s.restarts;
      return;
    }
    if (seenRestarts !== s.restarts) {
      seenRestarts = s.restarts;
      if (c.type === 'yt') yt.seekTo(0, true); else video.currentTime = 0;
    }
    if (c.type === 'yt') {
      var st = yt.getPlayerState();
      if (halted() && (st === 1 || st === 3)) yt.pauseVideo();
      else if (!halted() && (st === 2 || st === 5 || st === -1)) yt.playVideo();
    } else if (halted()) video.pause(); else if (video.paused && !video.ended) playFile();
  }

  // ---------- score ----------
  function praise(n) {
    if (n === 100) return 'Perfect! Take a bow!';
    if (n >= 95) return 'Superstar! Encore, encore!';
    if (n >= 90) return 'Fantastic! The neighbors are impressed.';
    if (n >= 85) return 'Great singing!';
    if (n >= 80) return 'Nice one! Sing another.';
    return 'Good effort! Drink some water and try again.';
  }
  function runScore() {
    if (s.phase !== 'score') { shownScore = null; return; }
    if (shownScore === s.current.qid) return;
    shownScore = s.current.qid;
    var mine = shownScore, final = s.score, t0 = Date.now();
    $('scoreWho').textContent = (s.current.singer ? s.current.singer + ' sang ' : 'You sang ') + s.current.title;
    $('scoreText').textContent = '';
    drumroll();
    var roll = setInterval(function () {
      if (shownScore !== mine) return clearInterval(roll);
      if (Date.now() - t0 < 2500) { $('points').textContent = 10 + Math.floor(Math.random() * 90); return; }
      clearInterval(roll);
      $('points').textContent = final;
      $('scoreText').textContent = praise(final);
      fanfare(final >= 95);
    }, 70);
  }

  // ---------- screen ----------
  // Some phones and tablets only start a YouTube video when it is tapped.
  function needsTap() { return isCurrent('yt') && !sawPlaying && !halted() && Date.now() - loadedAt > 6000 && !s.notice; }
  var tapShown = false;
  setInterval(function () { if (s && needsTap() !== tapShown) { tapShown = !tapShown; render(); } }, 500);
  function render() {
    if (!s) return;
    var c = s.current, playing = s.phase === 'playing';
    document.body.className = s.phase;
    show('idle', s.phase === 'idle');
    show('score', s.phase === 'score');
    show('ytbox', playing && c.type === 'yt');
    show('file', playing && c.type === 'file');
    put('#now .label', needsTap() ? 'Tap the video to start' : s.phase === 'score' ? 'Just finished' : s.paused ? 'Paused' : c && c.singer ? 'Now singing: ' + c.singer : 'Now singing');
    put('#now b', c ? c.title : 'Nobody yet');
    var n = s.queue[0];
    put('#next .label', s.queue.length > 1 ? 'Up next, then ' + (s.queue.length - 1) + ' more' : 'Up next');
    put('#next b', n ? (n.singer ? n.singer + ': ' : '') + n.title : 'Your turn? Add a song');
    var url = s.url || location.origin + BASE;
    put('.url', url.replace(/^https?:\/\//, ''));
    if (s.code) put('#scan .url', 'House code ' + s.code);
    put('#house', s.house || '');
    put('.hint', s.code ? 'Works on any internet connection' : 'Use the same Wi-Fi as this screen');
    if ($('bigqr').getAttribute('data-url') !== url) {
      $('bigqr').setAttribute('data-url', url);
      $('scan').href = BASE || '/';
      $('bigqr').src = $('smallqr').src = BASE + '/qr.svg?' + encodeURIComponent(url);
    }
    runPlayer(); runScore();
    var offline = started && playing && c.type === 'yt' && !ytReady && !ytLoading;
    message(s.notice || (offline ? 'Can’t reach YouTube. Check the internet, or skip to a song from your own files.' : ''));
  }

  // ---------- New Year ----------
  var sparks = [], ctx = $('sky').getContext('2d'), lastBeep = null, lastBurst = 0;
  function burst(w, h) {
    var x = w * (.12 + Math.random() * .76), y = h * (.1 + Math.random() * .45), col = COLORS[Math.floor(Math.random() * 5)], power = h * (.004 + Math.random() * .005);
    for (var i = 0; i < 70; i++) {
      var a = Math.random() * 6.283, v = power * (.3 + Math.random() * .7);
      sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c: col });
    }
    tone(60 + Math.random() * 30, 0, .5, 'triangle', .25);
  }
  function sky(fire) {
    var cv = $('sky'), w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    ctx.fillStyle = 'rgba(7,21,15,.22)'; ctx.fillRect(0, 0, w, h);
    if (fire && Date.now() - lastBurst > 380) { lastBurst = Date.now(); burst(w, h); }
    sparks = sparks.filter(function (p) { return p.life > 0; });
    sparks.forEach(function (p) {
      p.x += p.vx; p.y += p.vy; p.vy += h * .00006; p.vx *= .985; p.vy *= .985; p.life -= .012;
      ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 4, 4);
    });
    ctx.globalAlpha = 1;
  }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function tick() {
    if (!s) return;
    var now = Date.now() + clockGap, left = (s.preview || s.newYear) - now, real = s.newYear - now;
    var secs = Math.ceil(left / 1000), on = started && left < 60000 && left > (s.preview ? -20000 : -60000);
    $('clock').style.display = real > 0 && real < 86400000 ? 'block' : 'none';
    var r = Math.max(0, Math.ceil(real / 1000));
    put('#clock b', Math.floor(r / 3600) + ':' + two(Math.floor(r / 60) % 60) + ':' + two(r % 60));
    if (on !== party) { party = on; show('newyear', on); sparks = []; render(); }
    if (!on) return;
    if (secs > 0) {
      put('#nyText p', 'Get ready for ' + s.year);
      $('nyBig').style.fontSize = ''; $('nyBig').textContent = secs;
      if (secs !== lastBeep) { lastBeep = secs; if (secs <= 10) tone(880, 0, .15, 'square', .12); }
    } else {
      if (lastBeep !== 0) { lastBeep = 0; fanfare(true); }
      put('#nyText p', 'Happy New Year!');
      $('nyBig').textContent = s.year;
    }
  }
  setInterval(tick, 100);
  (function frame() { if (party) sky(lastBeep === 0); requestAnimationFrame(frame); })();

  // ---------- keyboard: punch in a song number like a real videoke ----------
  var digits = '', punchTimer;
  function punch(label, big, small, ms) {
    put('#punch span', label); put('#punch b', big); put('#punch small', small);
    show('punch', true); clearTimeout(punchTimer);
    punchTimer = setTimeout(function () { digits = ''; show('punch', false); }, ms);
  }
  document.addEventListener('keydown', function (e) {
    if (!started || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^[0-9]$/.test(e.key)) { digits = (digits + e.key).slice(-6); punch('Song number', digits, 'Press Enter to add', 6000); }
    else if (e.key === 'Backspace' && digits) { digits = digits.slice(0, -1); punch('Song number', digits || '–', 'Press Enter to add', 6000); }
    else if (e.key === 'Enter' && digits) {
      var code = digits; digits = '';
      send({ type: 'add', code: code }, function (r) { punch(r.error ? 'Not found' : 'Added', code, r.error || r.title, 3500); });
    }
    else if (e.key === ' ') { e.preventDefault(); send({ type: 'pause' }); }
    else if (e.key === 'n' || e.key === 'N') { if (s.current) send({ type: 'skip', qid: s.current.qid }); }
    else if (e.key === 'f' || e.key === 'F') fullscreen(true);
  });
  // Clicking the YouTube player takes the keyboard with it, so take it back afterwards.
  window.addEventListener('blur', function () {
    setTimeout(function () { if (document.activeElement && document.activeElement.tagName === 'IFRAME') { document.activeElement.blur(); window.focus(); } }, 400);
  });

  function fullscreen(toggle) {
    var d = document, el = d.documentElement, p;
    if (d.fullscreenElement) { if (toggle) d.exitFullscreen(); return; }
    var go = el.requestFullscreen || el.webkitRequestFullscreen;
    if (go) { p = go.call(el); if (p && p.catch) p.catch(function () {}); }
  }
  function stayAwake() {
    if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(function () {});
  }
  document.addEventListener('visibilitychange', function () { if (started) stayAwake(); });
  $('start').onclick = function () {
    started = true; $('gate').className = 'off';
    var A = window.AudioContext || window.webkitAudioContext;
    if (A && !audio) audio = new A();
    if (audio && audio.resume) audio.resume();
    fullscreen(); stayAwake(); loadYouTube(); render(); $('start').blur();
  };
  $('start').focus();

  var es = new EventSource(BASE + '/api/events');
  es.onmessage = function (e) {
    s = JSON.parse(e.data); clockGap = s.now - Date.now();
    if (!s.newYear) { // online, midnight follows this screen's own time zone
      var d = new Date(s.now);
      s.year = d.getFullYear() + (d.getMonth() === 0 ? 0 : 1);
      s.newYear = new Date(s.year, 0, 1).getTime();
    }
    render();
  };
  es.onerror = function () { if (es.readyState === 2) message('This screen lost its connection. Reload the page to continue.'); };
  if (BASE) try { localStorage.setItem('house', BASE.slice(3).toUpperCase()); } catch (e) {}
})();
