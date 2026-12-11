// Craft Simülatörü (craftsim/) ve Regex Oluşturucu (regex/) sayfaları ilk açılışta yüklenir.
for (const [page, id] of [['craft', 'craftsim-frame'], ['regex', 'regex-frame']]) {
  document.querySelector(`[data-page="${page}"]`)?.addEventListener('click', () => {
    const frame = document.getElementById(id);
    if (frame && !frame.src) frame.src = frame.dataset.src;
  });
}
