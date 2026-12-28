// The photo of the room is for the panel. The script that is inside of the page of the call has no use for it.
// Before Chrome 140 this cannot be asked, and that is why the manifest does not let an older one in.
void chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

// The button of the extension shows the panel, or hides it.
async function press(tab: number): Promise<void> {
  // The call can be in a page inside another one, and only where it is there is a panel.
  const isThere = await chrome.tabs.sendMessage(tab, 'toggle');
  if (!isThere) await chrome.tabs.sendMessage(tab, 'open', { frameId: 0 });
}

chrome.action.onClicked.addListener(({ id }) => {
  // Where there is no call nobody listens, and it is not a failure.
  if (id !== undefined) press(id).catch(() => undefined);
});
