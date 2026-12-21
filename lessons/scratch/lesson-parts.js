const players = document.querySelectorAll('.lesson-part video');
for (const player of players) {
  const chapters = [...player.closest('.lesson-part').querySelectorAll('button[data-time]')];
  let active;
  function markChapter() {
    const next = chapters.findLast(button => Number(button.dataset.time) <= player.currentTime);
    if (next === active) return;
    active?.removeAttribute('aria-current');
    next?.setAttribute('aria-current', 'step');
    active = next;
  }
  for (const button of chapters) {
    button.onclick = () => {
      player.currentTime = Number(button.dataset.time);
      player.play().catch(() => {});
      player.scrollIntoView({ block: 'center' });
    };
  }
  player.addEventListener('play', () => {
    for (const other of players) if (other !== player) other.pause();
  });
  player.addEventListener('timeupdate', markChapter);
  player.addEventListener('seeked', markChapter);
  markChapter();
}
