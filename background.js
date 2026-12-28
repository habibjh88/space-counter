// Tabs with an open counter are remembered (until the browser closes), so the
// box can come back after a page refresh.
const tabKey = (tabId) => `tab-${tabId}`;

const inject = (tabId) =>
  chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });

// Clicking the toolbar icon starts the counter on the current tab, or stops it.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    const [{ result: stopped }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        if (!window.spaceCounterStop) return false;
        window.spaceCounterStop();
        return true;
      },
    });
    if (!stopped) await inject(tab.id);
  } catch {
    // Chrome does not allow extensions on some pages (chrome://, Web Store).
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({
      tabId: tab.id,
      title: 'Space Counter cannot run on this page',
    });
  }
});

// The content script reports when its box opens or closes.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab || typeof message?.running !== 'boolean') return;
  const key = tabKey(sender.tab.id);
  if (message.running) chrome.storage.session.set({ [key]: true });
  else chrome.storage.session.remove(key);
});

// activeTab access survives a refresh, but ends when the tab moves to another site.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status !== 'complete') return;
  const key = tabKey(tabId);
  const saved = await chrome.storage.session.get(key);
  if (!saved[key]) return;
  try {
    await inject(tabId); // does nothing if the box is already there
  } catch {
    await chrome.storage.session.remove(key);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(tabKey(tabId));
});
