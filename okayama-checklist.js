window.GoShinChecklist = (() => {
  const name = '遺構清點清單';
  let dialog;
  function open() {
    if (!window.items?.has(name)) return;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'okayama-checklist';
      dialog.setAttribute('aria-labelledby', 'okayama-checklist-title');
      dialog.innerHTML = `
        <header class="checklist-header"><h2 id="okayama-checklist-title">${name}</h2><button type="button" aria-label="關閉清單">關閉</button></header>
        <div class="checklist-body">
          <table><thead><tr><th scope="col">遺構</th><th scope="col">數量</th></tr></thead><tbody></tbody></table>
          <button type="button" class="checklist-submit">送出</button>
        </div>`;
      for (const [index, relic] of ['狛犬', '鳥居', '石燈籠', '神轎'].entries()) {
        const row = document.createElement('tr');
        row.innerHTML = `<th scope="row"><label for="relic-count-${index}">${relic}</label></th><td><div class="checklist-stepper"><button type="button" class="count-minus" aria-label="減少${relic}數量">−</button><input id="relic-count-${index}" type="number" min="0" max="9" step="1" inputmode="numeric" aria-label="${relic}數量"><button type="button" class="count-plus" aria-label="增加${relic}數量">＋</button></div></td>`;
        const input = row.querySelector('input');
        const minus = row.querySelector('.count-minus');
        const plus = row.querySelector('.count-plus');
        function updateCount() {
          if (input.value !== '') {
            const value = input.valueAsNumber;
            input.value = Number.isFinite(value) ? String(Math.max(0, Math.min(9, Math.trunc(value)))) : '';
          }
          minus.disabled = input.value === '' || Number(input.value) === 0;
          plus.disabled = Number(input.value) === 9;
        }
        minus.addEventListener('click', () => {
          input.value = String(Number(input.value) - 1);
          updateCount();
        });
        plus.addEventListener('click', () => {
          input.value = String(Number(input.value) + 1);
          updateCount();
        });
        input.addEventListener('input', updateCount);
        input.addEventListener('change', updateCount);
        updateCount();
        dialog.querySelector('tbody').appendChild(row);
      }
      dialog.querySelector('.checklist-header button').addEventListener('click', () => dialog.close());
      document.body.appendChild(dialog);
    }
    if (!dialog.open) dialog.showModal();
  }
  return {
    open,
    close() {
      dialog?.close();
      dialog?.remove();
      dialog = null;
    },
  };
})();
