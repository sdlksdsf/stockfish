document.getElementById('open').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.id) return;
  try {
    const result = await chrome.tabs.sendMessage(tab.id,{type:'clearboard-open'});
    if (result?.ready) window.close();
    else document.getElementById('message').textContent='The panel is loading. If it does not appear, refresh this page and try again.';
  }
  catch { document.getElementById('message').textContent='Open or reload a Chess.com or Lichess board first.'; }
});
