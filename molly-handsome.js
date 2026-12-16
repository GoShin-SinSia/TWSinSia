/* Molly 拍馬屁小遊戲：只回報 completed/cancelled，不處理神社進度或獎勵。 */
window.MollyHandsome = (() => {
  let active = null;
  function close() { active?.finish('cancelled'); }
  function open() {
    if (active) return active.promise;
    const dialog = document.createElement('dialog');
    dialog.className = 'molly-handsome';
    dialog.dataset.input = 'pointer';
    dialog.setAttribute('aria-label', 'Molly好帥');
    dialog.innerHTML = '<div class="molly-handsome-arena"><button type="button" class="molly-handsome-target" tabindex="-1">Molly 好帥</button></div><footer class="molly-handsome-footer"><div class="molly-handsome-progress" role="progressbar" aria-label="拍馬屁進度" aria-valuemin="0" aria-valuemax="20" aria-valuenow="0"><div></div></div><button type="button" data-close>返回</button></footer>';
    const arena = dialog.querySelector('.molly-handsome-arena');
    const target = dialog.querySelector('.molly-handsome-target');
    const progress = dialog.querySelector('[role=progressbar]');
    let count = 0, x = 0, y = 0, dx = 1, dy = 0, frame = 0, previous = null, done = false;
    let resolve;
    const promise = new Promise(r => { resolve = r; });
    const session = { promise, finish };
    active = session;
    function bounds() {
      return { w: Math.max(0, arena.clientWidth - target.offsetWidth), h: Math.max(0, arena.clientHeight - target.offsetHeight) };
    }
    function draw() { target.style.transform = `translate(${x}px, ${y}px)`; }
    function place() {
      const b = bounds();
      x = Math.random() * b.w; y = Math.random() * b.h;
      // Avoid almost horizontal/vertical paths while keeping random directions.
      const angle = Math.PI / 6 + Math.random() * Math.PI / 6;
      dx = Math.cos(angle) * (Math.random() < .5 ? -1 : 1);
      dy = Math.sin(angle) * (Math.random() < .5 ? -1 : 1);
      previous = null;
      draw();
    }
    function tick(time) {
      if (done) return;
      const dt = previous === null || document.hidden ? 0 : Math.min((time - previous) / 1000, .04);
      previous = time;
      // count is successful hits; the next target is number count + 1.
      const speed = count < 7 ? 0 : count < 12 ? .18 : count < 16 ? .42 : .82;
      const b = bounds(), distance = Math.min(arena.clientWidth, arena.clientHeight) * speed * dt;
      x += dx * distance; y += dy * distance;
      if (x < 0 || x > b.w) { dx *= -1; x = Math.max(0, Math.min(b.w, x)); }
      if (y < 0 || y > b.h) { dy *= -1; y = Math.max(0, Math.min(b.h, y)); }
      draw();
      frame = requestAnimationFrame(tick);
    }
    function hit() {
      if (done) return;
      count++;
      progress.setAttribute('aria-valuenow', String(count));
      progress.firstElementChild.style.width = `${count * 5}%`;
      if (count === 20) {
        target.disabled = true;
        // Let the full bar paint once before returning completion.
        frame = requestAnimationFrame(() => finish('completed'));
      } else place();
    }
    function finish(status) {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      if (dialog.open) dialog.close();
      dialog.remove();
      if (active === session) active = null;
      resolve({ status });
    }
    dialog.addEventListener('pointerdown', () => { dialog.dataset.input = 'pointer'; }, true);
    dialog.addEventListener('keydown', () => { dialog.dataset.input = 'keyboard'; }, true);
    target.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      hit();
    });
    // Only pointerdown counts: Enter/Space and synthetic click activation do not score.
    target.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') event.preventDefault();
    });
    dialog.querySelector('[data-close]').addEventListener('click', close);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('close', () => finish('cancelled'));
    const observer = new ResizeObserver(() => {
      const b = bounds(); x = Math.max(0, Math.min(b.w, x)); y = Math.max(0, Math.min(b.h, y)); draw();
    });
    document.body.appendChild(dialog);
    dialog.showModal();
    place(); observer.observe(arena);
    frame = requestAnimationFrame(tick);
    return promise;
  }
  return { open, close };
})();
