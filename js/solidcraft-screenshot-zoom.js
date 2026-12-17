(() => {
  const screenshots = document.querySelectorAll(
    '.model-card:not(.real-example) figure img:is([data-full-src], [src$=".png"], [src$=".jpg"])'
  );
  if (!screenshots.length) return;

  const dialog = document.createElement('dialog');
  dialog.className = 'screenshot-viewer';
  dialog.setAttribute('aria-label', 'Увеличенный снимок');
  dialog.innerHTML = '<div class="screenshot-viewer-bar"><span>Колесо — масштаб, зажми левую кнопку и перетащи снимок</span><div><button type="button" data-action="out" aria-label="Уменьшить">−</button><button type="button" data-action="in" aria-label="Увеличить">+</button><button type="button" data-action="close">Закрыть ✕</button></div></div><div class="screenshot-viewer-scroll" tabindex="0" aria-label="Область изображения"><img alt="" draggable="false"></div>';
  document.body.append(dialog);
  const area = dialog.querySelector('.screenshot-viewer-scroll');
  const image = area.querySelector('img');
  let scale = 1;
  const render = () => { image.style.width = `${scale * 100}%`; };
  const zoom = (next, x = area.clientWidth / 2, y = area.clientHeight / 2) => {
    const previous = scale;
    scale = Math.max(1, Math.min(4, next));
    if (scale === previous) return;
    const left = area.scrollLeft, top = area.scrollTop;
    render();
    area.scrollLeft = (left + x) * scale / previous - x;
    area.scrollTop = (top + y) * scale / previous - y;
  };
  area.addEventListener('wheel', (event) => {
    event.preventDefault();
    const bounds = area.getBoundingClientRect();
    zoom(scale * Math.exp(-event.deltaY * 0.0015), event.clientX - bounds.left, event.clientY - bounds.top);
  }, { passive: false });
  let drag = null;
  area.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: area.scrollLeft, top: area.scrollTop };
    area.setPointerCapture(event.pointerId);
    area.classList.add('is-dragging');
    event.preventDefault();
  });
  area.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    area.scrollLeft = drag.left - (event.clientX - drag.x);
    area.scrollTop = drag.top - (event.clientY - drag.y);
  });
  const endDrag = (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    drag = null;
    area.classList.remove('is-dragging');
  };
  area.addEventListener('pointerup', endDrag);
  area.addEventListener('pointercancel', endDrag);
  area.addEventListener('lostpointercapture', endDrag);

  screenshots.forEach((screenshot) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'screenshot-trigger';
    button.setAttribute('aria-label', `Увеличить снимок: ${screenshot.alt}`);
    screenshot.before(button);
    button.append(screenshot);
    const hint = document.createElement('span');
    hint.className = 'screenshot-hint';
    hint.textContent = '🔍 Нажми на снимок, чтобы увеличить';
    button.after(hint);
    button.addEventListener('click', () => {
      image.src = screenshot.dataset.fullSrc || screenshot.currentSrc || screenshot.src;
      image.alt = screenshot.alt;
      scale = 1;
      render();
      dialog.showModal();
      area.scrollTop = 0;
      area.scrollLeft = 0;
    });
  });

  dialog.addEventListener('click', (event) => {
    const action = event.target.closest('button')?.dataset.action;
    if (action === 'close' || event.target === dialog) dialog.close();
    if (action === 'in') zoom(scale * 1.5);
    if (action === 'out') zoom(scale / 1.5);
  });
})();
