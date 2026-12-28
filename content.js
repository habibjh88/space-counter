(async () => {
  if (window.spaceCounterStop) return; // already running

  const SIZES = [50, 80, 120, 160]; // full box width and height, in px
  const DEFAULT_SIZE = 80;
  const SIZE_KEY = 'size';
  const COUNT_KEY = `count:${location.protocol}//${location.host}`; // one count per site

  let count = 0;
  let size = DEFAULT_SIZE;
  let stopped = false;

  // Left over from before the extension was reloaded or updated.
  document.getElementById('space-counter-host')?.remove();

  const host = document.createElement('div');
  host.id = 'space-counter-host';
  host.style.cssText =
    'all:initial;position:fixed;top:20px;right:20px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    .box { box-sizing:border-box; display:flex; align-items:center;
      justify-content:center; margin-left:auto; overflow:hidden;
      background:#111; color:#aaa; border:2px solid #555; border-radius:12px;
      font-family:system-ui,sans-serif; font-weight:700; line-height:1;
      font-variant-numeric:tabular-nums; box-shadow:0 4px 20px rgba(0,0,0,.35);
      cursor:pointer; user-select:none; outline:none; }
    .box:focus { color:#fff; border-color:#4ade80; }
    .panel { position:absolute; top:100%; right:0; padding-top:6px;
      opacity:0; pointer-events:none;
      /* Stay open briefly, so the mouse can cross the gap to the buttons. */
      transition:opacity .15s .5s, pointer-events 0s .5s allow-discrete; }
    .wrap:hover .panel, .panel:focus-within { opacity:1; pointer-events:auto;
      transition-delay:0s; }
    .actions { display:flex; gap:4px; padding:6px; background:#111;
      border-radius:8px; box-shadow:0 4px 20px rgba(0,0,0,.35); }
    button { background:#333; color:#fff; border:0; border-radius:6px;
      padding:5px 8px; font:12px system-ui,sans-serif; cursor:pointer; }
    button:hover { background:#555; }
    button[aria-pressed="true"] { background:#4ade80; color:#111; }
  `;

  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  const box = document.createElement('div');
  box.className = 'box';
  box.tabIndex = 0;
  box.title = 'Click to activate, then press Space to count';
  const panel = document.createElement('div');
  panel.className = 'panel';
  const actions = document.createElement('div');
  actions.className = 'actions';
  const sizeButtons = new Map();

  const render = () => {
    const text = String(count);
    box.textContent = text;
    box.style.width = `${size}px`;
    box.style.height = `${size}px`;
    // Shrink the number so that long counts still fit.
    box.style.fontSize = `${Math.min(size * 0.5, (size * 0.8) / (text.length * 0.65))}px`;
    for (const [value, button] of sizeButtons) {
      button.setAttribute('aria-pressed', String(value === size));
    }
  };

  const applySaved = (saved) => {
    const savedCount = saved[COUNT_KEY];
    count = Number.isSafeInteger(savedCount) && savedCount > 0 ? savedCount : 0;
    size = SIZES.includes(saved[SIZE_KEY]) ? saved[SIZE_KEY] : DEFAULT_SIZE;
  };

  const save = async (values) => {
    try {
      await chrome.storage.local.set(values);
    } catch (error) {
      // For example, the extension was reloaded while this page stayed open.
      console.warn('Space Counter could not save:', error);
    }
  };

  const reportRunning = async (running) => {
    try {
      await chrome.runtime.sendMessage({ running });
    } catch {
      // The background script sends no reply, or the extension was reloaded.
    }
  };

  const addButton = (label, title, onClick) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.title = title;
    button.addEventListener('click', onClick);
    actions.append(button);
    return button;
  };

  // The box is active while it has keyboard focus.
  const isActive = () => root.activeElement === box;

  const onMousedown = (e) => {
    if (!e.composedPath().includes(host)) {
      box.blur(); // some pages block the normal loss of focus
      return;
    }
    e.preventDefault(); // keep focus on the box, not on its buttons
    e.stopImmediatePropagation();
    box.focus({ preventScroll: true });
  };

  const onKeydown = (e) => {
    if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!isActive()) return; // the page handles Space as usual
    e.preventDefault(); // no page scroll
    e.stopImmediatePropagation();
    if (e.repeat) return; // holding the key counts once
    count += 1;
    render();
    save({ [COUNT_KEY]: count });
  };

  // Follow changes made in other tabs. The active box is the one that counts.
  const onStorageChanged = (changes, area) => {
    if (area !== 'local' || isActive()) return;
    if (!changes[COUNT_KEY] && !changes[SIZE_KEY]) return;
    applySaved({
      [COUNT_KEY]: changes[COUNT_KEY] ? changes[COUNT_KEY].newValue : count,
      [SIZE_KEY]: changes[SIZE_KEY] ? changes[SIZE_KEY].newValue : size,
    });
    render();
  };

  const stop = () => {
    stopped = true;
    window.removeEventListener('mousedown', onMousedown, true);
    window.removeEventListener('keydown', onKeydown, true);
    chrome.storage?.onChanged.removeListener(onStorageChanged);
    host.remove();
    delete window.spaceCounterStop;
    reportRunning(false);
  };
  window.spaceCounterStop = stop;

  for (const value of SIZES) {
    const button = addButton(String(value), `Box size ${value}px`, () => {
      size = value;
      render();
      save({ [SIZE_KEY]: size });
    });
    sizeButtons.set(value, button);
  }
  addButton('Reset', 'Set the count to 0', () => {
    count = 0;
    render();
    save({ [COUNT_KEY]: count });
  });
  addButton('Close', 'Close the counter (the count is kept)', stop);

  try {
    applySaved(await chrome.storage.local.get([COUNT_KEY, SIZE_KEY]));
  } catch (error) {
    console.warn('Space Counter could not load the saved count:', error);
  }
  if (stopped) return;

  render();
  panel.append(actions);
  wrap.append(box, panel);
  root.append(style, wrap);
  document.documentElement.append(host);
  window.addEventListener('mousedown', onMousedown, true);
  window.addEventListener('keydown', onKeydown, true);
  chrome.storage.onChanged.addListener(onStorageChanged);
  reportRunning(true);
})();
