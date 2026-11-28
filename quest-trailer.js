/* 預告獨立於關卡開放狀態；只記錄曾開啟，不改動劇情進度。 */
window.seenTrailers = new Set();
function openQuestTrailer(entry) {
  const trailer = entry.trailer;
  if (!trailer || !/^[\w-]{11}$/.test(trailer.videoId)) return;
  document.getElementById('quest-trailer')?.close();
  const dialog = document.createElement('dialog'); dialog.id = 'quest-trailer'; dialog.className = 'quest-trailer-dialog';
  dialog.setAttribute('aria-label', `${entry.spot.name}預告`);
  const title = document.createElement('h2'); title.textContent = `${entry.spot.name}・預告`;
  const frame = document.createElement('iframe'); frame.title = `${entry.spot.name}預告影片`;
  frame.src = `https://www.youtube-nocookie.com/embed/${trailer.videoId}?rel=0`;
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'modal-close'; close.textContent = '關閉';
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { frame.src = 'about:blank'; dialog.remove(); }, { once: true });
  dialog.append(title, frame, close); document.body.appendChild(dialog); dialog.showModal();
  if (!window.seenTrailers.has(trailer.id)) {
    window.seenTrailers.add(trailer.id);
    renderQuests();
    const owner = window._firebaseUser;
    if (owner && window.saveProgress) window.saveProgress().catch(error => {
      if (window._firebaseUser !== owner) return;
      window.seenTrailers.delete(trailer.id); renderQuests();
      console.error('預告觀看紀錄未能儲存', error);
    });
  }
}
