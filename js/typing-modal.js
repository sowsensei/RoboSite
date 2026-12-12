(function () {
  var link = document.getElementById('open-typing');
  var dialog = document.getElementById('typing-dialog');
  if (!link || !dialog || typeof dialog.showModal !== 'function') return;
  var frame = dialog.querySelector('iframe');
  var closeButton = dialog.querySelector('.typing-dialog-close');

  link.addEventListener('click', function (event) {
    event.preventDefault();
    frame.src = link.href + '?embed=1';
    dialog.showModal();
    closeButton.focus();
  });
  closeButton.addEventListener('click', function () { dialog.close(); });
  dialog.addEventListener('click', function (event) {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', function () {
    frame.removeAttribute('src');
    link.focus();
  });
  window.addEventListener('message', function (event) {
    if (event.origin === location.origin && event.source === frame.contentWindow && event.data && event.data.type === 'robosite-close-typing' && dialog.open) dialog.close();
  });
})();
