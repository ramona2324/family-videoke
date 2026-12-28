// Front page of the online version. Older JavaScript, because smart TV browsers open it too.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  function call(method, url, body, done) {
    var x = new XMLHttpRequest();
    x.open(method, url);
    if (body) x.setRequestHeader('Content-Type', 'application/json');
    x.onload = function () { var r = {}; try { r = JSON.parse(x.responseText); } catch (e) {} done(x.status, r); };
    x.onerror = function () { done(0, { error: 'Can’t reach the videoke. Check the internet and try again.' }); };
    x.send(body ? JSON.stringify(body) : null);
  }

  var tried = /^\/r\/([^\/]+)/.exec(location.pathname);
  if (tried) $('missing').textContent = 'No house has the code ' + decodeURIComponent(tried[1]).slice(0, 8).toUpperCase() + '. Check it on the big screen.';
  try { $('code').value = localStorage.getItem('house') || ''; } catch (e) {}
  if (tried) $('code').value = '';

  call('GET', '/api/online', null, function (status, r) { $('family').hidden = !r.needsFamilyCode; });

  var view = '', buttons = $('join').getElementsByTagName('button');
  for (var i = 0; i < buttons.length; i++) buttons[i].onclick = function () { view = this.value; };
  $('join').onsubmit = function (e) {
    e.preventDefault();
    var code = $('code').value.replace(/[^a-z0-9]/gi, '').toUpperCase();
    if (code.length !== 6) { $('joinError').textContent = 'A house code has 6 letters and numbers. It’s shown on the big screen.'; return; }
    call('GET', '/r/' + code + '/api/library', null, function (status, r) {
      if (status === 200) location.href = '/r/' + code + view;
      else $('joinError').textContent = r.error || 'That didn’t work. Try again.';
    });
  };
  $('create').onsubmit = function (e) {
    e.preventDefault();
    var b = $('create').getElementsByTagName('button')[0];
    b.disabled = true; $('createError').textContent = '';
    call('POST', '/api/house', { name: $('name').value, familyCode: $('familyCode').value }, function (status, r) {
      b.disabled = false;
      if (r.code) location.href = '/r/' + r.code + '/tv';
      else $('createError').textContent = r.error || 'That didn’t work. Try again.';
    });
  };
})();
