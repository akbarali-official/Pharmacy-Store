(function () {
  var API = 'https://pharmacy-store-nine-wheat.vercel.app/api/v1';
  var note = document.getElementById('note');
  window.addEventListener('error', function (e) { if (note) note.textContent = 'Page error: ' + e.message; });
  var f = document.getElementById('f'), msg = document.getElementById('msg'), go = document.getElementById('go');
  function say(t, err) { msg.textContent = t; msg.className = err ? 'err' : ''; }
  note.textContent = 'Checking...';
  var ctl = typeof AbortController === 'function' ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 12000);
  fetch(API + '/signup/config', ctl ? { signal: ctl.signal } : undefined).then(function (r) { return r.json(); }).then(function (c) {
    clearTimeout(timer);
    if (c.mode === 'open' || c.mode === 'approval') { f.hidden = false; note.textContent = c.mode === 'approval' ? 'New accounts are reviewed before they are activated.' : 'Set up your own pharmacy system in a minute.'; }
    else { note.textContent = 'Sign-up is not open yet. Please check back soon.'; }
  }).catch(function () { clearTimeout(timer); note.textContent = 'Cannot reach the server right now. Please try again later.'; });
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = function (id) { return document.getElementById(id).value.trim(); };
    if (document.getElementById('password').value !== document.getElementById('password2').value) { say('The two passwords do not match.', true); return; }
    go.disabled = true; say('Creating your account...');
    fetch(API + '/signup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeName: v('storeName'), ownerName: v('ownerName'), email: v('email'), phone: v('phone') || undefined, password: document.getElementById('password').value })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
      if (!x.ok) { say(x.j.error || 'Something went wrong.', true); go.disabled = false; return; }
      f.hidden = true;
      say(x.j.status === 'ACTIVE' ? 'Your account is ready. Sign in at /staff with your email and password.' : 'Thank you! Your account was received and will be activated after review.');
    }).catch(function () { say('Cannot reach the server. Please try again.', true); go.disabled = false; });
  });
})();
