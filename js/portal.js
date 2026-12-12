(function () {
  'use strict';
  var portal = window.RoboPortal;
  var $ = function (id) { return document.getElementById(id); };
  var avatars = { robot: 'Робот', cat: 'Кот', fox: 'Лиса', panda: 'Панда', rocket: 'Пилот', star: 'Звёздный герой', dragon: 'Дракон', owl: 'Сова', alien: 'Инопланетянин', tiger: 'Тигр' };
  var users = [];
  var tokenUser = null;
  function tokenBadge(text) { var badge = document.createElement('span'); badge.className = 'achievement-token'; var image = document.createElement('img'); image.src = '/assets/img/token.png'; image.alt = ''; badge.append(image, document.createTextNode(text)); return badge; }
  function status(form, message) { form.querySelector('.portal-status').textContent = message; }
  function request(path) { return fetch(path, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('Не удалось загрузить данные.'); return r.json(); }); }
  function button(label, action) { var b = document.createElement('button'); b.type = 'button'; b.className = 'portal-secondary'; b.textContent = label; b.addEventListener('click', action); return b; }
  function login(form, admin) {
    form.addEventListener('submit', async function (event) {
      event.preventDefault(); status(form, '');
      try {
        await portal.session();
        await portal.post('/api/login', { code: $(admin ? 'admin-code' : 'code').value, admin: admin });
        location.href = admin ? '/admin.html' : '/profile.html';
      } catch (error) { status(form, error.message); }
    });
  }
  if ($('login-form')) login($('login-form'), false);
  if ($('admin-login-form')) login($('admin-login-form'), true);
  if ($('logout')) $('logout').addEventListener('click', async function () {
    try { await portal.post('/api/logout', {}); location.href = '/index.html'; } catch (error) { alert(error.message); }
  });
  async function showActivity(user) {
    var data = await request('/api/admin/activity/' + encodeURIComponent(user.id));
    $('activity-title').textContent = 'Прогресс: ' + user.first + ' ' + user.last;
    var list = $('activity-list'); list.replaceChildren();
    if (!$('activity-dialog').open) $('activity-dialog').showModal();
    var tokens = document.createElement('p'); tokens.textContent = 'Заработано токенов: ' + data.tokens.earned; list.append(tokens);
    var extra = button('Начислить за соревнование или другое достижение', function () { tokenUser = user; $('activity-dialog').close(); $('tokens-form').reset(); status($('tokens-form'), ''); $('tokens-title').textContent = 'Дополнительные токены: ' + user.first + ' ' + user.last; $('tokens-dialog').showModal(); }); list.append(extra);
    data.teacher_progress.sections.forEach(function (section) {
      var earned = 0, possible = 0;
      section.groups.forEach(function (group) {
        if (group.lessons) { possible += group.reward.tokens; if (group.checked) earned += group.reward.tokens; }
        else group.items.forEach(function (item) { possible += item.tokens || 0; if (item.checked) earned += item.tokens || 0; });
      });
      var heading = document.createElement('h3'); heading.className = 'achievement-heading' + (possible && earned === possible ? ' is-complete' : '');
      var headingText = document.createElement('span'); headingText.textContent = section.title + (possible && earned === possible ? ' · выполнено' : ''); heading.append(headingText, tokenBadge(earned + ' / ' + possible)); list.append(heading);
      var sectionGrid = document.createElement('div'); sectionGrid.className = 'portal-achievement-grid';
      if (section.id === 'python') list.append(sectionGrid);
      section.groups.forEach(function (group) {
        if (group.lessons) {
          var stage = document.createElement('div'); stage.className = 'portal-stage-card';
          var confirmLabel = document.createElement('label'); confirmLabel.className = 'stage-confirm portal-achievement' + (group.checked ? ' is-done' : '');
          var confirmInput = document.createElement('input'); confirmInput.type = 'checkbox'; confirmInput.checked = group.checked;
          var confirmText = document.createElement('span'); confirmText.textContent = group.title;
          confirmInput.addEventListener('change', async function () {
            confirmInput.disabled = true;
            try { await portal.post('/api/admin/progress-mark', {id:user.id, item:'stage:' + group.id, checked:confirmInput.checked}); await showActivity(user); await loadUsers(); }
            catch (error) { confirmInput.checked = !confirmInput.checked; confirmInput.disabled = false; alert(error.message); }
          }); var labelRow = document.createElement('span'); labelRow.className = 'achievement-label-row'; labelRow.append(confirmInput, confirmText); confirmLabel.append(labelRow, tokenBadge(group.checked ? '1 / 1' : '+1')); stage.append(confirmLabel); sectionGrid.append(stage); return;
        }
        var box = document.createElement('div'); box.className = 'portal-progress-group';
        var tiles = document.createElement('div'); tiles.className = 'portal-achievement-grid';
        group.items.forEach(function (item) {
          var label = document.createElement('label'); label.className = 'teacher-check';
          label.classList.add('portal-achievement'); if (item.checked) label.classList.add('is-done');
          var input = document.createElement('input'); input.type = 'checkbox'; input.checked = item.checked;
          var text = document.createElement('span'); text.textContent = item.title;
          input.addEventListener('change', async function () {
            input.disabled = true;
            try { await portal.post('/api/admin/progress-mark', {id:user.id, item:item.id, checked:input.checked}); await showActivity(user); await loadUsers(); }
            catch (error) { input.checked = !input.checked; input.disabled = false; alert(error.message); }
          }); var labelRow = document.createElement('span'); labelRow.className = 'achievement-label-row'; labelRow.append(input, text); label.append(labelRow); if (item.tokens) label.append(tokenBadge(item.checked ? item.tokens + ' / ' + item.tokens : '+' + item.tokens)); tiles.append(label);
        });
        box.append(tiles);
        list.append(box);
      });
    });
  }
  async function showEvents(user) {
    var data = await request('/api/admin/activity/' + encodeURIComponent(user.id));
    $('events-title').textContent = 'Действия: ' + user.first + ' ' + user.last;
    var list = $('events-list'); list.replaceChildren();
    if (!$('events-dialog').open) $('events-dialog').showModal();
    if (!data.events.length && !data.progress.length && !data.typing_results.length && !data.ledger.length) { var empty = document.createElement('p'); empty.textContent = 'Пока нет сохранённой активности.'; list.append(empty); return; }
    data.progress.forEach(function (item) {
      if (item.kind === 'python') return;
      var p = document.createElement('p');
      try {
        var value = JSON.parse(item.payload);
        p.textContent = item.kind === 'python' ? 'Python: выполнено заданий — ' + (Array.isArray(value.completed) ? value.completed.length : 0) : 'Тренажёр печати: завершено тренировок — ' + (Number(value.sessions) || 0) + ', лучший результат — ' + (Number(value.bestCpm) || 0) + ' знаков/мин.';
      } catch (_) { p.textContent = 'Прогресс сохранён.'; }
      list.append(p);
    });
    if (data.typing_results.length) { var heading = document.createElement('h3'); heading.textContent = 'Зачёты по печати'; list.append(heading); }
    data.typing_results.forEach(function (item) {
      var row = document.createElement('div'); row.className = 'portal-progress-row';
      var text = document.createElement('span'); text.textContent = new Date(item.created * 1000).toLocaleString('ru-RU') + ' — ' + item.cpm + ' зн/мин' + (item.accuracy == null ? '' : ' · точность ' + item.accuracy + '%') + ' · ' + item.chars + ' знаков за ' + Math.round(item.elapsed) + ' с · ' + (item.language === 'ru' ? 'русский' : 'английский') + ' · сложность ' + item.difficulty + (item.visible ? '' : ' · снят с рейтинга');
      row.append(text, button(item.visible ? 'Снять с рейтинга' : 'Вернуть в рейтинг', async function () {
        try { await portal.post('/api/admin/typing-status', {id:user.id, result_id:item.id, visible:!item.visible}); await showEvents(user); } catch (error) { alert(error.message); }
      })); list.append(row);
    });
    if (data.events.length) { var eventHeading = document.createElement('h3'); eventHeading.textContent = 'Действия'; list.append(eventHeading); }
    data.events.forEach(function (item) { var p = document.createElement('p'); p.textContent = new Date(item.created * 1000).toLocaleString('ru-RU') + ' — ' + item.detail; list.append(p); });
  }
  function hideCode() {
    if (!$('student-code')) return;
    $('student-code').type = 'password'; $('student-code').value = '••••-••••';
    $('show-code').setAttribute('aria-pressed', 'false'); $('show-code').setAttribute('aria-label', 'Показать код'); $('show-code').title = 'Показать код';
  }
  function openStudent(user) {
    var form = $('student-form'); form.reset(); status(form, ''); hideCode();
    $('student-id').value = user ? user.id : '';
    if (user) ['first', 'last', 'middle', 'birth'].forEach(function (key) { $(key).value = user[key]; });
    $('student-dialog-title').textContent = user ? 'Редактировать ученика' : 'Добавить ученика';
    $('student-code-area').hidden = !user;
    $('student-dialog').showModal(); $('first').focus();
  }
  async function loadUsers() {
    var data = await request('/api/admin/users'); users = data.users;
    var list = $('students'); list.replaceChildren();
    if (!users.length) { list.textContent = 'Пока нет учеников.'; return; }
    users.forEach(function (user) {
      var row = document.createElement('div'); row.className = 'portal-student';
      var info = document.createElement('div');
      var name = document.createElement('strong'); name.textContent = [user.last, user.first, user.middle].filter(Boolean).join(' ');
      var details = document.createElement('div'); details.textContent = 'Дата рождения: ' + user.birth + ' · Возраст: ' + user.age + (user.active ? '' : ' · доступ отключён');
      var summary = document.createElement('div'); summary.className = 'student-summary'; summary.textContent = 'Подтверждено заданий: ' + user.completed_count + ' из ' + user.total_count;
      var recent = document.createElement('div'); recent.className = 'student-last-activity'; recent.textContent = user.last_activity ? 'Последнее: ' + new Date(user.last_activity.created * 1000).toLocaleString('ru-RU') + ' — ' + user.last_activity.detail : 'Действий пока нет';
      info.append(name, details, summary, recent); var actions = document.createElement('div'); actions.className = 'portal-student-actions';
      actions.append(button('Изменить', function () { openStudent(user); }));
      actions.append(button('Прогресс', function () { showActivity(user).catch(function (e) { alert(e.message); }); }));
      actions.append(button('Действия', function () { showEvents(user).catch(function (e) { alert(e.message); }); }));
      actions.append(button(user.active ? 'Отключить' : 'Включить', async function () { try { await portal.post('/api/admin/status', { id: user.id, active: !user.active }); await loadUsers(); } catch (e) { alert(e.message); } }));
      row.append(info, actions); list.append(row);
    });
  }
  if ($('student-form')) {
    $('add-student').addEventListener('click', function () { openStudent(null); });
    document.querySelectorAll('[data-close]').forEach(function (close) { close.addEventListener('click', function () { $(close.dataset.close).close(); }); });
    $('student-dialog').addEventListener('close', hideCode);
    $('show-code').addEventListener('click', async function () {
      if ($('show-code').getAttribute('aria-pressed') === 'true') { hideCode(); return; }
      try {
        var result = await portal.post('/api/admin/reveal-code', { id: $('student-id').value });
        $('student-code').type = 'text'; $('student-code').value = result.code;
        $('show-code').setAttribute('aria-pressed', 'true'); $('show-code').setAttribute('aria-label', 'Скрыть код'); $('show-code').title = 'Скрыть код';
      } catch (error) { status($('student-form'), error.message); }
    });
    $('reset-code').addEventListener('click', async function () {
      if (!confirm('Выдать новый код? Старый код и активные сессии перестанут работать.')) return;
      try { await portal.post('/api/admin/reset-code', { id: $('student-id').value }); hideCode(); status($('student-form'), 'Новый код создан. Нажмите на глаз, чтобы показать его.'); } catch (error) { status($('student-form'), error.message); }
    });
    $('student-form').addEventListener('submit', async function (event) {
      event.preventDefault(); var form = event.currentTarget; status(form, '');
      var payload = { id: $('student-id').value, first: $('first').value, last: $('last').value, middle: $('middle').value, birth: $('birth').value };
      try { var result = await portal.post(payload.id ? '/api/admin/update' : '/api/admin/create', payload); if (result.id) { $('student-id').value = result.id; $('student-code-area').hidden = false; $('student-dialog-title').textContent = 'Редактировать ученика'; hideCode(); } status(form, result.id ? 'Ученик создан. Нажмите на глаз, чтобы показать код.' : 'Данные сохранены.'); await loadUsers(); } catch (error) { status(form, error.message); }
    });
    $('tokens-form').addEventListener('submit', async function (event) {
      event.preventDefault(); var form = event.target; status(form, '');
      var amount = Number($('tokens-amount').value);
      try { var result = await portal.post('/api/admin/tokens', {id:tokenUser.id, amount:amount, reason:$('tokens-reason').value}); status(form, 'Сохранено. Всего токенов: ' + result.balance + '.'); form.reset(); await loadUsers(); } catch (error) { status(form, error.message); }
    });
  }
  if ($('profile-form')) {
    let profileUser = null;
    function renderAvatar() {
      var target = $('current-avatar'); target.replaceChildren();
      if (profileUser.avatar === 'uploaded') { var image = document.createElement('img'); image.src = '/api/avatar/' + encodeURIComponent(profileUser.id); image.alt = ''; target.append(image); }
      else { var icon = document.createElement('span'); icon.className = 'avatar-sprite avatar-' + (avatars[profileUser.avatar] ? profileUser.avatar : 'robot'); target.append(icon); }
      document.querySelectorAll('.avatar-choice').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.avatar === profileUser.avatar)); });
    }
    Object.keys(avatars).forEach(function (key) {
      var b = document.createElement('button'), icon = document.createElement('span'), name = document.createElement('span');
      b.type = 'button'; b.className = 'avatar-choice'; b.dataset.avatar = key; b.setAttribute('aria-pressed','false');
      icon.className = 'avatar-sprite avatar-' + key; icon.setAttribute('aria-hidden','true'); name.textContent = avatars[key]; b.append(icon,name);
      b.addEventListener('click', async function () { b.disabled = true; $('avatar-status').textContent = ''; try { await portal.post('/api/profile', {avatar:key,about:profileUser.about}); profileUser.avatar = key; renderAvatar(); window.dispatchEvent(new CustomEvent('robosite-avatar-updated', {detail:key})); $('avatar-dialog').close(); } catch (error) { $('avatar-status').textContent = error.message; } finally { b.disabled = false; } });
      $('avatars').append(b);
    });
    $('avatar-open').addEventListener('click', function () { if (profileUser) $('avatar-dialog').showModal(); });
    $('avatar-close').addEventListener('click', function () { $('avatar-dialog').close(); });
    $('profile-form').addEventListener('submit', async function (event) { event.preventDefault(); try { await portal.post('/api/profile', { avatar: profileUser.avatar, about: $('about').value }); profileUser.about = $('about').value; status(event.target, 'Сохранено.'); } catch (error) { status(event.target, error.message); } });
    window.initialiseProfile = function (user) { profileUser = user; renderAvatar(); };
  }
  portal.session().then(function (session) {
    if ($('admin-area') && session.role === 'admin') { $('admin-login').hidden = true; $('admin-area').hidden = false; loadUsers().catch(function (e) { alert(e.message); }); }
    if ($('profile-form')) {
      if (session.role !== 'student') { location.href = '/login.html'; return; }
      $('profile-name').textContent = [session.user.first, session.user.last, session.user.middle].filter(Boolean).join(' ');
      $('profile-birth').textContent = 'Дата рождения: ' + session.user.birth;
      $('about').value = session.user.about;
      window.initialiseProfile(session.user);
      request('/api/my-results').then(function (data) {
        $('my-tokens').textContent = 'Заработано: ' + data.tokens.earned + ' токенов';
        var target = $('my-progress'); target.replaceChildren();
        var intro = document.createElement('article'); intro.className = 'profile-track'; intro.innerHTML = '<h3>Старт</h3><p>Клавиатура, координаты и логика</p><p class="profile-muted">Можно проходить в любом порядке. Прогресс пока не сохраняется.</p><a href="/lessons/start/">Открыть задания →</a>'; target.append(intro);
        data.teacher_progress.sections.forEach(function (section) {
          var card = document.createElement('article'); card.className = 'profile-track';
          var heading = document.createElement('h3'); heading.textContent = section.title; card.append(heading);
          section.groups.forEach(function (group) {
            if (group.lessons) { var row = document.createElement('details'); row.className = 'profile-progress-item'; var label = document.createElement('summary'); label.textContent = (group.checked ? '✓ ' : '○ ') + group.title + ' · ' + (group.checked ? 'токен получен' : '+1 токен'); row.append(label); group.lessons.forEach(function (lesson) { var sub = document.createElement('div'); sub.className = 'profile-lesson'; sub.textContent = (lesson.completed ? '✓ ' : '○ ') + lesson.title + ' · ' + lesson.done + ' / ' + lesson.total; row.append(sub); }); card.append(row); }
            else group.items.forEach(function (item) { var row = document.createElement('div'); row.className = 'profile-progress-item'; row.textContent = (item.checked ? '✓ ' : '○ ') + item.title + (item.tokens ? (item.checked ? ' · получен 1 токен' : ' · +1 токен') : ''); card.append(row); });
          }); target.append(card);
        });
        var printing = document.createElement('article'); printing.className = 'profile-track'; printing.innerHTML = '<h3>3D-печать</h3><p class="profile-muted">Раздел в разработке.</p><a href="/lessons/print3d/">Подробнее →</a>'; target.append(printing);
        if (!data.typing_results.length) { var typing = document.createElement('article'); typing.className = 'profile-track'; typing.innerHTML = '<h3>Зачёт по печати</h3><p class="profile-muted">Пока нет результатов. Пройди зачёт, чтобы попасть в рейтинг.</p><a href="/index.html">Открыть тренажёр →</a>'; target.append(typing); }
        if (data.typing_results.length) { var card = document.createElement('article'); card.className = 'profile-track'; var h = document.createElement('h3'); h.textContent = 'Зачёт по печати'; card.append(h); data.typing_results.slice(0, 3).forEach(function (item) { var row = document.createElement('div'); row.className = 'profile-progress-item'; row.textContent = item.cpm + ' зн/мин · ' + (item.language === 'ru' ? 'русский' : 'английский') + ' · сложность ' + item.difficulty + (item.visible ? '' : ' · снят с рейтинга'); card.append(row); }); target.append(card); }
        var extra = $('my-extra'); extra.replaceChildren();
        if (!data.extra_tokens.length) extra.textContent = 'Дополнительных токенов пока нет.';
        data.extra_tokens.forEach(function (item) { var row = document.createElement('div'); row.className = 'profile-extra-row'; var reason = document.createElement('span'); reason.textContent = item.reason; row.append(reason, tokenBadge('+' + item.amount)); extra.append(row); });
      }).catch(function () { $('my-tokens').textContent = 'Не удалось загрузить результаты.'; $('my-progress').textContent = 'Не удалось загрузить прогресс.'; $('my-extra').textContent = 'Не удалось загрузить дополнительные токены.'; });
    }
  }).catch(function () { var form = $('login-form') || $('admin-login-form'); if (form) status(form, 'Сервер профилей недоступен. Запустите сайт через сервер портала.'); });
})();

