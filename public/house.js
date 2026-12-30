// Front page of the online version. Older JavaScript, because smart TV browsers open it too.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var UP = { join: '', signin: '', create: '', family: '', house: 'family', device: '' }; // where Back leads
  var chosen = null, family = load(), current = null, depth = 0;
  $('lantern').innerHTML = window.lanternSvg();

  function load() { try { return JSON.parse(localStorage.getItem('family')); } catch (e) { return null; } }
  function keep(f) { // the family code itself is never saved here, only this device's own pass
    family = f;
    try { if (f) localStorage.setItem('family', JSON.stringify(f)); else localStorage.removeItem('family'); } catch (e) {}
  }
  function call(method, url, body, done) {
    var x = new XMLHttpRequest();
    x.open(method, url);
    if (body) x.setRequestHeader('Content-Type', 'application/json');
    if (family) x.setRequestHeader('Authorization', 'Bearer ' + family.token);
    x.onload = function () { var r = {}; try { r = JSON.parse(x.responseText); } catch (e) {} done(x.status, r); };
    x.onerror = function () { done(0, { error: 'Can’t reach the videoke. Check the internet and try again.' }); };
    x.send(body ? JSON.stringify(body) : null);
  }
  function title(h) { return h.name || 'House ' + h.code; }
  function clean(v) { return v.replace(/[^a-z0-9]/gi, '').toUpperCase(); }

  // ---------- steps. Each is a page in the browser's history, so every kind of Back button works ----------
  function show() {
    var step = location.hash.slice(1), name;
    if (!(step in UP) || (step === 'device' && !chosen)) step = '';
    if ((step === 'family' || step === 'house') && !family) return swap('signin');
    if (history.state && history.state.depth != null) depth = history.state.depth;
    else { if (current !== null) depth++; history.replaceState({ depth: depth }, ''); }
    for (name in UP) $(name).hidden = name !== step;
    $('start').hidden = step !== '';
    if (step === '') { drawStart(); window.offerInstall($('install'), true); }
    if (step === 'family') drawFamily();
    if (current !== step || step) $('missing').textContent = '';
    current = step;
    var first = { join: '#code', signin: '#inName', create: '#newName', house: '#houseName', device: chosen && chosen.screenOn ? '#asPhone' : '#asScreen' }[step];
    if (first) document.querySelector(first).focus();
    window.scrollTo(0, 0);
  }
  function go(step) { if (location.hash === '#' + step) show(); else location.hash = step; }
  function swap(step) { // moves on without keeping a finished form in the Back history
    history.replaceState({ depth: depth }, '', location.pathname + '#' + step);
    show();
  }
  window.onhashchange = show;
  var backs = document.querySelectorAll('.back');
  for (var i = 0; i < backs.length; i++) backs[i].onclick = function (e) {
    e.preventDefault();
    if (depth > 0) history.back(); else swap(UP[current] || '');
  };

  // ---------- lists of houses ----------
  function row(h, note, button) {
    var li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), t = document.createElement('span');
    a.className = 'choice'; a.href = '#device';
    b.textContent = title(h); t.textContent = note;
    a.appendChild(b); a.appendChild(t);
    a.onclick = function (e) { e.preventDefault(); find(h.code, current === 'family' ? $('familyError') : $('missing')); };
    li.appendChild(a);
    if (button) li.appendChild(button);
    return li;
  }
  function twoTap(x, label, run) {
    var timer;
    x.className = ''; x.textContent = label;
    x.onclick = function () {
      if (x.className === 'sure') { clearTimeout(timer); x.className = ''; x.textContent = label; run(); return; }
      x.className = 'sure'; x.textContent = 'Sure?';
      timer = setTimeout(function () { x.className = ''; x.textContent = label; }, 2500);
    };
  }
  function drawStart() {
    var list = window.myHouses(), ul = $('houses');
    $('mine').hidden = !list.length;
    $('startTitle').textContent = list.length ? 'More' : 'Let’s sing!';
    ul.innerHTML = '';
    list.forEach(function (h) {
      var x = document.createElement('button');
      x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + title(h) + ' from this device');
      twoTap(x, 'Remove', function () { window.forgetHouse(h.code); drawStart(); }); // the house itself stays
      ul.appendChild(row(h, h.name ? 'House code ' + h.code : 'Open this house', x));
    });
    $('toFamily').hidden = !family; $('toSignin').hidden = $('toCreate').hidden = !!family;
    if (family) $('toFamily').getElementsByTagName('b')[0].textContent = family.name + ' family';
  }
  function drawFamily() {
    var title = $('familyTitle'), ul = $('familyHouses');
    title.textContent = family.name + ' family';
    $('familyHelp').textContent = 'Loading your houses…'; $('familyError').textContent = ''; ul.innerHTML = '';
    call('GET', '/api/family', null, function (status, r) {
      if (current !== 'family') return;
      if (status === 401) { keep(null); swap('signin'); say('signinForm', r.error); return; }
      $('familyHelp').textContent = '';
      if (status !== 200) { $('familyError').textContent = r.error || 'That didn’t work. Try again.'; return; }
      $('familyHelp').textContent = r.houses.length ? 'Choose the house you’re in.' : 'No houses yet. Add the one you’re in, then share your family name and code with relatives so they can add theirs.';
      $('toHouse').hidden = r.full;
      ul.innerHTML = '';
      r.houses.forEach(function (h) { ul.appendChild(row(h, (h.singing ? 'Singing now' : h.bigScreens ? 'Big screen is on' : 'Not singing right now') + '. House code ' + h.code, null)); });
    });
  }
  twoTap($('signout'), 'Sign out on this device', function () {
    call('POST', '/api/family/signout', {}, function () {});
    keep(null);
    if (depth > 0) history.back(); else swap('');
  });

  // ---------- choosing a house, then what this device is for ----------
  function choose(h, replace) {
    chosen = h;
    $('deviceTitle').textContent = h.isNew ? title(h) + ' is ready!' : title(h);
    document.querySelector('#deviceCode b').textContent = h.code;
    $('deviceHelp').textContent = h.isNew ? 'Start with the big screen. It will show a QR code for everyone’s phones.'
      : h.screenOn ? 'A big screen is already on in this house. A second one would play the song twice.' : 'No big screen is on yet.';
    $('asScreen').href = '/r/' + h.code + '/tv'; $('asPhone').href = '/r/' + h.code;
    $('asScreen').className = 'choice' + (h.screenOn ? '' : ' pick');
    $('asPhone').className = 'choice' + (h.screenOn ? ' pick' : '');
    window.rememberHouse(h.code, h.name);
    try { sessionStorage.setItem('chosen', JSON.stringify({ code: h.code, name: h.name, screenOn: h.screenOn })); } catch (e) {}
    if (replace) swap('device'); else go('device');
  }
  function dropHouse(code) { // a deleted house also leaves this device's list
    var known = window.myHouses().some(function (h) { return h.code === code; });
    window.forgetHouse(code);
    if (chosen && chosen.code === code) {
      chosen = null;
      try { sessionStorage.removeItem('chosen'); } catch (e) {}
      if (location.hash === '#device') swap('');
    }
    if (current === '') drawStart();
    return known;
  }
  function checkHouses() { // only the videoke itself says "gone", so a site that is down never empties the list
    window.myHouses().forEach(function (h) {
      call('GET', '/r/' + h.code + '/api/house', null, function (status, r) { if (r.gone) dropHouse(h.code); });
    });
  }
  function find(code, error, done) {
    error.textContent = '';
    call('GET', '/r/' + code + '/api/house', null, function (status, r) {
      if (done) done();
      if (status === 200) choose({ code: code, name: r.name, screenOn: r.bigScreens > 0 });
      else if (r.gone && dropHouse(code)) error.textContent = 'That house no longer exists, so it was removed from your list.';
      else error.textContent = r.gone ? 'No house has the code ' + code + '. Check it on the big screen.' : r.error || 'That didn’t work. Try again.';
    });
  }

  // ---------- forms ----------
  function say(form, t) { $(form).querySelector('.error').textContent = t || ''; }
  function onForm(form, run) {
    $(form).onsubmit = function (e) {
      e.preventDefault();
      var b = $(form).querySelector('.go');
      if (b.disabled) return;
      say(form, '');
      run(function wrong(t, field) { b.disabled = false; say(form, t || 'That didn’t work. Try again.'); if (field) $(field).focus(); },
        function busy() { b.disabled = true; }, function done() { b.disabled = false; $(form).reset(); });
    };
  }
  onForm('joinForm', function (wrong) {
    var code = clean($('code').value), b = $('joinForm').querySelector('.go');
    if (code.length !== 6) return wrong('A house code has 6 letters and numbers.', 'code');
    b.disabled = true;
    find(code, $('joinForm').querySelector('.error'), function () { b.disabled = false; });
  });
  onForm('signinForm', function (wrong, busy, done) {
    if (!$('inName').value.trim()) return wrong('Type your family name.', 'inName');
    if (!$('inCode').value.trim()) return wrong('Type your family code.', 'inCode');
    busy();
    call('POST', '/api/family/signin', { name: $('inName').value, code: $('inCode').value }, function (status, r) {
      if (!r.token) return wrong(r.error, 'inCode');
      done(); window.agreed(true); keep(r); swap('family');
    });
  });
  onForm('createForm', function (wrong, busy, done) {
    if (!$('newName').value.trim()) return wrong('Give your family a name.', 'newName');
    if ($('newCode').value.trim().length < 6) return wrong('Make the family code at least 6 characters long.', 'newCode');
    busy();
    call('POST', '/api/family', { name: $('newName').value, code: $('newCode').value }, function (status, r) {
      if (!r.token) return wrong(r.error, /family code/.test(r.error) ? 'newCode' : 'newName');
      done(); window.agreed(true); keep(r); swap('family');
    });
  });
  onForm('houseForm', function (wrong, busy, done) {
    var name = $('houseName').value.replace(/\s+/g, ' ').trim();
    if (!name) return wrong('Give the house a name, so your family knows which one it is.', 'houseName');
    busy();
    call('POST', '/api/family/house', { name: name }, function (status, r) {
      if (!r.code) return wrong(r.error, 'houseName');
      done(); choose({ code: r.code, name: name, isNew: true }, true);
    });
  });
  onForm('claimForm', function (wrong, busy, done) {
    var code = clean($('claimCode').value);
    if (code.length !== 6) return wrong('A house code has 6 letters and numbers.', 'claimCode');
    busy();
    call('POST', '/api/family/claim', { house: code }, function (status, r) {
      if (!r.code) return wrong(r.error, 'claimCode');
      done(); if (depth > 0) history.back(); else swap('family');
    });
  });

  var tried = /^\/r\/([^\/]+)/.exec(location.pathname), missing = '';
  if (tried) {
    missing = 'No house has the code ' + clean(tried[1]).slice(0, 8) + '. Check it on the big screen.';
    history.replaceState(null, '', '/');
  } else { // coming back from the big screen or song picker
    try { chosen = JSON.parse(sessionStorage.getItem('chosen')); } catch (e) {}
    if (chosen && location.hash === '#device') find(chosen.code, $('missing'));
  }
  show();
  $('missing').textContent = missing;
  checkHouses();
})();
