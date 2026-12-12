(function () {
  'use strict';
  document.querySelectorAll('form[data-answer], form[data-text-answer]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var input = form.querySelector('input:checked') || form.querySelector('input[type="text"]');
      var expected = form.dataset.answer || form.dataset.textAnswer;
      var correct = input && input.value === expected;
      var feedback = form.querySelector('.start-feedback');
      feedback.textContent = correct ? (form.dataset.correct || 'Отлично, всё совпало!') : (form.dataset.hint || 'Пока не совпадает. Сравни с образцом и попробуй ещё раз.');
      feedback.className = 'start-feedback ' + (correct ? 'is-correct' : 'is-hint');
    });
  });

  var keyboard = document.querySelector('.keyboard-guide');
  var keys = Array.from(keyboard.querySelectorAll('.key'));
  var english = keys.map(function (key) { return key.innerHTML; });
  var russianRows = [
    ['Ё','!', '"', '№', ';', '%', ':', '?', '*', '(', ')', '_', '+'],
    ['Й','Ц','У','К','Е','Н','Г','Ш','Щ','З','Х','Ъ'],
    ['Ф','Ы','В','А','П','Р','О','Л','Д','Ж','Э'],
    ['Я','Ч','С','М','И','Т','Ь','Б','Ю',',']
  ];
  function setKeyboardLayout(layout) {
    keys.forEach(function (key, index) { key.innerHTML = english[index]; });
    if (layout === 'ru') {
      var rows = keyboard.querySelectorAll('.key-row');
      var top = rows[0].querySelectorAll('.key');
      russianRows[0].forEach(function (symbol, index) {
        var lower = index === 0 ? 'ё' : (index <= 10 ? String(index % 10) : (index === 11 ? '-' : '='));
        top[index].textContent = symbol;
        var small = document.createElement('small'); small.textContent = lower; top[index].appendChild(small);
      });
      [1, 2, 3].forEach(function (rowIndex) {
        var rowKeys = rows[rowIndex].querySelectorAll('.key');
        russianRows[rowIndex].forEach(function (symbol, index) { rowKeys[index + 1].textContent = symbol; });
        if (rowIndex === 3) { rowKeys[10].textContent = ','; var small = document.createElement('small'); small.textContent = '.'; rowKeys[10].appendChild(small); }
      });
    }
    keyboard.querySelectorAll('[data-layout]').forEach(function (button) {
      var active = button.dataset.layout === layout;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }
  keyboard.querySelectorAll('[data-layout]').forEach(function (button) {
    button.addEventListener('click', function () { setKeyboardLayout(button.dataset.layout); });
  });

  var grid = document.getElementById('grid');
  var position = document.getElementById('position');
  var feedback = document.getElementById('grid-feedback');
  var x = 0, y = 0;
  function render() {
    grid.replaceChildren();
    for (var row = 2; row >= -2; row--) {
      for (var col = -2; col <= 2; col++) {
        var cell = document.createElement('span');
        cell.className = 'grid-cell' + (col === 0 ? ' grid-y' : '') + (row === 0 ? ' grid-x' : '');
        if (col === -2 && row === 1) cell.textContent = '⭐';
        if (col === x && row === y) cell.textContent = '🤖';
        grid.appendChild(cell);
      }
    }
    position.textContent = '(' + x + ', ' + y + ')';
    document.getElementById('coordinate-x').textContent = x;
    document.getElementById('coordinate-y').textContent = y;
    grid.setAttribute('aria-label', 'Робот в точке (' + x + ', ' + y + '), цель (−2, 1).');
    feedback.textContent = x === -2 && y === 1 ? 'Отлично! Робот добрался до звезды.' : '';
    feedback.className = 'start-feedback is-correct';
  }
  document.querySelectorAll('[data-move]').forEach(function (button) {
    button.addEventListener('click', function () {
      var move = button.dataset.move;
      if (move === 'up') y = Math.min(2, y + 1);
      if (move === 'down') y = Math.max(-2, y - 1);
      if (move === 'left') x = Math.max(-2, x - 1);
      if (move === 'right') x = Math.min(2, x + 1);
      render();
    });
  });
  document.getElementById('reset-grid').addEventListener('click', function () { x = 0; y = 0; render(); });
  render();
  function openTopic(hash) {
    if (!hash || hash.charAt(0) !== '#') return;
    var section = document.getElementById(hash.slice(1));
    var details = section && section.querySelector('.topic-details');
    if (details) details.open = true;
  }
  document.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener('click', function () { openTopic(link.getAttribute('href')); });
  });
  window.addEventListener('hashchange', function () { openTopic(window.location.hash); });
  openTopic(window.location.hash);
})();
