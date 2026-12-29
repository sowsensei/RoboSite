(function () {
  var language = document.getElementById('leaders-language');
  var difficulty = document.getElementById('leaders-difficulty');
  var tokens = document.getElementById('leaders-tokens');
  var typing = document.getElementById('leaders-typing');
  var teacher = document.getElementById('leaders-teacher');
  var teacherScore = document.getElementById('leaders-teacher-score');
  if (!language || !difficulty || !tokens || !typing || !teacher || !teacherScore) return;
  var sequence = 0;
  function render(target, items, key, suffix) {
    target.replaceChildren();
    if (!items.length) { var empty = document.createElement('li'); empty.textContent = 'Пока нет результатов.'; target.append(empty); return; }
    items.forEach(function (item) {
      var li = document.createElement('li'), row = document.createElement('div'), identity = document.createElement('span'), avatar = document.createElement('span'), name = document.createElement('span'), score = document.createElement('strong');
      row.className = 'leaderboard-row'; name.textContent = item.first + ' ' + item.last; score.textContent = item[key] + suffix;
      avatar.className = 'avatar-sprite leaderboard-avatar avatar-' + (/^[a-z0-9-]+$/.test(item.avatar) ? item.avatar : 'robot');
      window.RoboPortal.decorateAvatar(avatar, item.effect);
      avatar.setAttribute('aria-hidden', 'true'); identity.className = 'leaderboard-identity'; identity.append(avatar, name);
      row.append(identity, score); li.append(row); target.append(li);
    });
  }
  async function load() {
    var request = ++sequence;
    teacher.hidden = true;
    try {
      var response = await fetch('/api/leaderboard?language=' + encodeURIComponent(language.value) + '&difficulty=' + encodeURIComponent(difficulty.value), {cache:'no-store'});
      if (!response.ok) throw new Error('недоступно');
      var data = await response.json(); if (request !== sequence) return;
      render(tokens, data.tokens, 'earned', ' 🪙'); render(typing, data.typing, 'cpm', ' зн/мин');
      typing.scrollTop = 0;
      if (Number.isInteger(data.teacher_cpm)) {
        teacherScore.textContent = data.teacher_cpm + ' зн/мин';
        teacher.hidden = false;
      }
    } catch (_) { if (request === sequence) { tokens.textContent = 'Результаты временно недоступны.'; typing.textContent = 'Результаты временно недоступны.'; } }
  }
  language.addEventListener('change', load); difficulty.addEventListener('change', load);
  window.addEventListener('message', function (event) {
    var frame = document.querySelector('.typing-frame');
    if (frame && event.origin === location.origin && event.source === frame.contentWindow && event.data && event.data.type === 'robosite-typing-result') load();
  });
  load();
})();
