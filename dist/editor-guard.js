(() => {
  'use strict';
  function attach(dialog, hasChanges) {
    let confirmation;
    const requestClose = () => {
      if (!hasChanges()) { dialog.close(); return; }
      if (confirmation?.open) return;
      const opener = document.activeElement;
      confirmation = document.createElement('dialog');
      confirmation.className = 'discard-dialog';
      confirmation.setAttribute('aria-labelledby', 'discard-title');
      confirmation.setAttribute('aria-describedby', 'discard-description');
      confirmation.innerHTML = '<form method="dialog"><h2 id="discard-title">변경을 버리고 닫을까요?</h2>' +
        '<p id="discard-description">저장하지 않은 변경 사항이 있습니다. 계속 편집하면 입력한 내용이 유지됩니다.</p>' +
        '<div><button value="keep" autofocus>계속 편집</button><button value="discard" class="discard-action">변경 버리고 닫기</button></div></form>';
      const current = confirmation;
      current.addEventListener('close', () => {
        confirmation = null;
        current.remove();
        if (!dialog.open) return;
        if (current.returnValue === 'discard') dialog.close();
        else opener?.focus();
      }, {once:true});
      document.body.append(current);
      current.showModal();
    };
    const beforeUnload = event => {
      if (!dialog.open || !hasChanges()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    dialog.addEventListener('cancel', event => { event.preventDefault(); requestClose(); });
    window.addEventListener('beforeunload', beforeUnload);
    dialog.addEventListener('close', () => {
      window.removeEventListener('beforeunload', beforeUnload);
      confirmation?.close();
    }, {once:true});
    return requestClose;
  }
  globalThis.EditorGuard = {attach};
})();
