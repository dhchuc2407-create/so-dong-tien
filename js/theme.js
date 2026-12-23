// Chạy trước khi vẽ trang để không bị nháy màu. Lựa chọn sáng/tối không phải dữ liệu riêng nên lưu ngoài két.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)'), KEY = 'so-dong-tien:theme';
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const apply = () => {
    const on = read() ? read() === 'dark' : dark.matches;
    document.documentElement.dataset.theme = on ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]').content = on ? '#070b16' : '#e6ecf7';
    window.AndroidBridge?.setDark?.(on);
  };
  window.appTheme = { get: () => read() || 'auto', set: v => { try { v === 'auto' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, v); } catch { /* bộ nhớ bị chặn: giữ theo máy */ } apply(); } };
  dark.addEventListener('change', apply);
  apply();
})();
