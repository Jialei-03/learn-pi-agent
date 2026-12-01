// 桌面记住两栏的单独选择，手机只记当前打开的抽屉。
const root = document.documentElement;
const mobile = matchMedia('(max-width: 960px)');
const roomy = matchMedia('(min-width: 1241px)');
const scrim = document.querySelector('.scrim');
const panels = [
  { key: 'coursePanel', label: '课程目录', button: document.querySelector('.nav-toggle'), panel: document.querySelector('.sidebar') },
  { key: 'pagePanel', label: '本页目录', button: document.querySelector('.toc-toggle'), panel: document.querySelector('.toc') },
].filter(item => item.button && item.panel);
let drawer = null;

function desktopOpen(key) {
  const saved = root.dataset[key];
  if (saved) return saved === 'open';
  return key === 'coursePanel' ? !document.body.classList.contains('wide') : roomy.matches;
}

function render() {
  for (const { key, label, button, panel } of panels) {
    const open = mobile.matches ? drawer === key : desktopOpen(key);
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', (open ? '收起' : '打开') + label);
    button.title = button.getAttribute('aria-label');
  }
  scrim.hidden = !mobile.matches || !drawer;
  document.body.classList.toggle('drawer-open', !scrim.hidden);
}

function closeDrawer(restoreFocus) {
  const active = panels.find(item => item.key === drawer);
  drawer = null;
  render();
  if (restoreFocus) active?.button.focus({ preventScroll: true });
}

for (const { key, button, panel } of panels) {
  button.addEventListener('click', () => {
    if (mobile.matches) {
      drawer = drawer === key ? null : key;
    } else {
      root.dataset[key] = desktopOpen(key) ? 'closed' : 'open';
      try { localStorage.setItem('learn-pi:' + key, root.dataset[key]); } catch {}
    }
    render();
  });
  panel.addEventListener('click', event => {
    if (drawer && event.target.closest('a[href]')) closeDrawer(false);
  });
}
scrim.addEventListener('click', () => closeDrawer(true));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && drawer && document.querySelector('.search-dialog').hidden) closeDrawer(true);
});
mobile.addEventListener('change', () => closeDrawer(false));
roomy.addEventListener('change', render);
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  for (const { key } of panels) {
    try {
      const saved = localStorage.getItem('learn-pi:' + key);
      if (saved === 'open' || saved === 'closed') root.dataset[key] = saved;
      else delete root.dataset[key];
    } catch {}
  }
  closeDrawer(false);
});
render();

const sidebar = document.querySelector('.sidebar');
const current = sidebar?.querySelector('.nav-ch.current');
if (sidebar && current) sidebar.scrollTop = current.offsetTop - sidebar.clientHeight / 2;
