// 新增或移除 UID 後更新網站即可變更測試名單。此處為前端介面控制。
const TESTER_UIDS = new Set([
  '1pI1VKmggjObiF91VeWahkq4Mwn2', // 專案作者
  'zTj71r39hxTeb2Goq0KzUhbcDcC3',
]);
let testModeUser = null;
let testModeEnabled = false;
function isTestMode() {
  return testModeEnabled && !!testModeUser && TESTER_UIDS.has(testModeUser.uid);
}
function setTestModeUser(user) {
  testModeUser = user;
  testModeEnabled = false;
  refreshTestMode();
}
function refreshTestMode() {
  const button = document.getElementById('toggle-test-mode');
  if (button) {
    button.hidden = !testModeUser || !TESTER_UIDS.has(testModeUser.uid);
    button.textContent = isTestMode() ? '測試模式：開啟（切回一般）' : '一般模式（切換測試模式）';
    button.setAttribute('aria-pressed', String(isTestMode()));
  }
  if (typeof Chat !== 'undefined') Chat.refreshTestMode();
  if (typeof renderQuests === 'function') renderQuests();
  if (typeof currentModalSpot !== 'undefined' && currentModalSpot) { renderModalActions(currentModalSpot); renderModalStories(currentModalSpot); }
}
document.getElementById('toggle-test-mode')?.addEventListener('click', () => {
  if (!testModeUser || !TESTER_UIDS.has(testModeUser.uid)) return;
  testModeEnabled = !testModeEnabled;
  refreshTestMode();
});
