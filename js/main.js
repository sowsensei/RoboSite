// Подключаем общую шапку/подвал (partials/) и подсвечиваем активный пункт меню
(function () {
  var currentSession = { role: 'guest' };
  function getSession() {
    return fetch('/api/session', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('Сервер профилей недоступен.');
      return r.json();
    }).then(function (session) { currentSession = session; return session; });
  }
  function api(path, body, keepalive = false) {
    return fetch(path, { method: 'POST', keepalive, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': currentSession.csrf || '' }, body: JSON.stringify(body) }).then(function (r) {
      return r.json().then(function (data) { if (!r.ok) throw Object.assign(new Error(data.error || 'Ошибка запроса.'), {status:r.status}); return data; });
    });
  }
  function decorateAvatar(node, effect) {
    node.dataset.effect = effect || 'none';
    if (!effect || effect === 'none') return;
    import('./avatar-effects.js').then(({ decorate }) => {
      if (node.isConnected && node.dataset.effect === effect) decorate(node, effect);
    });
  }
  window.RoboPortal = { session: getSession, post: api, decorateAvatar };
  function include(placeholderId, url) {
    var el = document.getElementById(placeholderId);
    if (!el) return Promise.resolve();
    return fetch(url)
      .then(function (r) { return r.ok ? r.text() : Promise.reject(new Error(url + ' -> ' + r.status)); })
      .then(function (html) { el.outerHTML = html; })
      .catch(function (err) { console.error('[partial include]', err); });
  }

  function highlightActiveNav() {
    var path = window.location.pathname;
    document.querySelectorAll('.navbar-nav [data-section]').forEach(function (link) {
      var section = link.getAttribute('data-section');
      link.classList.toggle('active', path.indexOf(section) === 0);
    });
  }

  Promise.all([
    include('site-header', '/partials/header.html'),
    include('site-footer', '/partials/footer.html')
  ]).then(function () {
    highlightActiveNav();
    var account = document.getElementById('portal-account');
    getSession().then(function (session) {
      if (!account) return;
      if (session.role === 'student') {
        var avatarNames = Object.keys(session.avatars);
        function showAccountAvatar(avatar, effect) {
          account.textContent = session.user.first + ' ' + session.user.last;
          var icon = document.createElement('span');
          if (avatar === 'uploaded') {
            var photo = document.createElement('img');
            photo.src = '/api/avatar/' + encodeURIComponent(session.user.id);
            photo.alt = '';
            icon.append(photo);
          }
          else { icon.className = 'avatar-sprite avatar-' + (avatarNames.indexOf(avatar) >= 0 ? avatar : 'robot'); icon.setAttribute('aria-hidden', 'true'); }
          decorateAvatar(icon, effect);
          icon.classList.add('portal-nav-avatar'); account.prepend(icon);
        }
        showAccountAvatar(session.user.avatar, session.user.effect);
        window.addEventListener('robosite-avatar-updated', function (event) { showAccountAvatar(event.detail.avatar, event.detail.effect); });
        account.href = '/profile.html';
        var remaining = session.expires * 1000 - Date.now();
        if (remaining > 0) {
          setTimeout(function () {
            var notice = document.createElement('div'); notice.className = 'portal-expiry'; notice.textContent = 'Сессия скоро завершится. Убедитесь, что работа сохранена.'; document.body.prepend(notice);
          }, Math.max(0, remaining - 300000));
          setTimeout(function () {
            account.textContent = '👤 Войти'; account.href = '/login.html';
            var notice = document.createElement('div'); notice.className = 'portal-expiry'; notice.textContent = 'Сессия завершена. Войдите снова, чтобы сохранять результаты.'; document.body.prepend(notice);
          }, remaining);
        }
        var lesson = location.pathname.match(/^\/lessons\/(start|scratch|python|lego|solidcraft|photocraft|wordcraft|printing)\//);
        if (lesson) {
          var detail = lesson[1] === 'wordcraft' ? 'Открыт урок: ' + document.querySelector('#lesson h2').textContent : 'Открыт раздел: ' + document.title;
          api('/api/activity', {kind:'lesson', course:lesson[1], detail:detail}).catch(function () {});
        }
      } else if (session.role === 'admin') { account.textContent = '👤 Админка'; account.href = '/admin.html'; }
    }).catch(function () {});
  });
})();
