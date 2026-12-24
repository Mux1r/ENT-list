/** 換主題時整頁一次換色，不跑變色動畫；不然幾百個元素同時動，連按會卡 */
export default function switchTheme(apply: () => void) {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  apply();
  void root.offsetHeight; // 先算完新顏色再恢復動畫
  root.classList.remove('theme-switching');
  // 手機網址列和狀態列跟著換成頁面上緣的顏色
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--edge').trim());
}
