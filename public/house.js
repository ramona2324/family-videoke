// Front page of the online version. Older JavaScript, because smart TV browsers open it too.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var steps = ['start', 'join', 'new', 'device'], chosen = null;
  $('lantern').innerHTML = window.lanternSvg();

  function call(method, url, body, done) {
    var x = new XMLHttpRequest();
    x.open(method, url);
    if (body) x.setRequestHeader('Content-Type', 'application/json');
    x.onload = function () { var r = {}; try { r = JSON.parse(x.responseText); } catch (e) {} done(x.status, r); };
    x.onerror = function () { done(0, { error: 'Can’t reach the videoke. Check the internet and try again.' }); };
    x.send(body ? JSON.stringify(body) : null);
  }
  function title(h) { return h.name || 'House ' + h.code; }

  // ---------- steps, so the Back button on phones and TV remotes works ----------
  function show() {
    var step = location.hash.slice(1);
    if (steps.indexOf(step) < 1 || (step === 'device' && !chosen)) step = 'start';
    for (var i = 0; i < steps.length; i++) $(steps[i]).hidden = steps[i] !== step;
    if (step === 'start') drawMine();
    var first = { start: '#start .choice', join: '#code', 'new': '#name', device: chosen && chosen.screenOn ? '#asPhone' : '#asScreen' }[step];
    var el = document.querySelector(first);
    if (el && (step !== 'start' || moved)) el.focus();
    moved = true;
    window.scrollTo(0, 0);
  }
  var moved = false;
  window.onhashchange = show;

  // ---------- houses this device already knows ----------
  function drawMine() {
    var list = window.myHouses(), ul = $('houses');
    $('mine').hidden = !list.length;
    $('startTitle').textContent = list.length ? 'Singing somewhere else?' : 'Which house are you singing in?';
    ul.innerHTML = '';
    list.forEach(function (h) {
      var li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), t = document.createElement('span'), x = document.createElement('button'), timer;
      a.className = 'choice'; a.href = '#device';
      b.textContent = title(h); t.textContent = h.name ? 'House code ' + h.code : 'Open this house';
      a.appendChild(b); a.appendChild(t);
      a.onclick = function (e) { e.preventDefault(); find(h.code, 'missing'); };
      x.type = 'button'; x.textContent = 'Remove'; x.setAttribute('aria-label', 'Remove ' + title(h) + ' from this device');
      x.onclick = function () { // only forgets it here; the house itself stays
        if (x.className === 'sure') { clearTimeout(timer); window.forgetHouse(h.code); drawMine(); return; }
        x.className = 'sure'; x.textContent = 'Sure?';
        timer = setTimeout(function () { x.className = ''; x.textContent = 'Remove'; }, 2500);
      };
      li.appendChild(a); li.appendChild(x); ul.appendChild(li);
    });
  }

  // ---------- choosing a house, then what this device is for ----------
  function choose(h) {
    chosen = h;
    $('deviceTitle').textContent = h.isNew ? title(h) + ' is ready!' : title(h);
    document.querySelector('#deviceCode b').textContent = h.code;
    $('deviceHelp').textContent = h.isNew ? 'Start with the big screen. It will show a QR code for everyone’s phones.'
      : h.screenOn ? 'A big screen is already on in this house. A second one would play the song twice.' : 'No big screen is on yet.';
    $('asScreen').href = '/r/' + h.code + '/tv'; $('asPhone').href = '/r/' + h.code;
    $('asScreen').className = 'choice' + (h.screenOn ? '' : ' pick');
    $('asPhone').className = 'choice' + (h.screenOn ? ' pick' : '');
    window.rememberHouse(h.code, h.name);
    $('missing').textContent = '';
    if (location.hash === '#device') show(); else location.hash = 'device';
  }
  function find(code, errorId, done) {
    $(errorId).textContent = '';
    call('GET', '/r/' + code + '/api/house', null, function (status, r) {
      if (done) done();
      if (status === 200) choose({ code: code, name: r.name, screenOn: r.bigScreens > 0 });
      else $(errorId).textContent = status === 404 ? 'No house has the code ' + code + '. Check it on the big screen.' : r.error || 'That didn’t work. Try again.';
    });
  }
  $('joinForm').onsubmit = function (e) {
    e.preventDefault();
    var code = $('code').value.replace(/[^a-z0-9]/gi, '').toUpperCase(), b = $('joinForm').getElementsByTagName('button')[0];
    if (code.length !== 6) { $('joinError').textContent = 'A house code has 6 letters and numbers.'; $('code').focus(); return; }
    b.disabled = true;
    find(code, 'joinError', function () { b.disabled = false; });
  };
  $('newForm').onsubmit = function (e) {
    e.preventDefault();
    var b = $('newForm').getElementsByTagName('button')[0], name = $('name').value.replace(/\s+/g, ' ').trim();
    if (!name) { $('newError').textContent = 'Give the house a name, so your family knows it’s theirs.'; $('name').focus(); return; }
    b.disabled = true; $('newError').textContent = '';
    call('POST', '/api/house', { name: name, familyCode: $('familyCode').value }, function (status, r) {
      b.disabled = false;
      if (r.code) { $('newForm').reset(); choose({ code: r.code, name: name, isNew: true }); }
      else $('newError').textContent = r.error || 'That didn’t work. Try again.';
    });
  };

  call('GET', '/api/online', null, function (status, r) { $('family').hidden = !r.needsFamilyCode; });
  var tried = /^\/r\/([^\/]+)/.exec(location.pathname);
  if (tried) {
    $('missing').textContent = 'No house has the code ' + tried[1].replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase() + '. Check it on the big screen.';
  }
  show();
})();
