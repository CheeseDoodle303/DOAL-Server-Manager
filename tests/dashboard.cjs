module.exports = async ({ js, until }) => {
  await until(
    "!!document.querySelector('.monitor-block .server-controls button:enabled')",
  );
  await js(
    "window.dispatchEvent(new CustomEvent('doal-notification',{detail:{category:'Test',message:'Monitor check',serverId:''}}));void 0",
  );
  await until(
    "document.querySelector('.activity-list')?.innerText.includes('Monitor check')",
  );
  await js(
    "document.querySelector('.activity-center button[aria-expanded]').click()",
  );
  await until("document.querySelector('.activity-pop .notice.unread')?.textContent.includes('Monitor check')");
  await js(
    'document.querySelector(\'.notice button[aria-label="Mark read"]\').click()',
  );
  await until("!document.querySelector('.notice.unread')");
  await js(
    'document.querySelector(\'.notice button[aria-label="Dismiss"]\').click()',
  );
  await until("!document.querySelector('.notice')");
  await js(
    "document.querySelector('.activity-center button[aria-expanded]').click()",
  );
  await js(
    'document.querySelector(\'[aria-label="Toggle server sidebar"]\').click()',
  );
  await until("document.documentElement.dataset.compact==='true'");
  await js(
    'document.querySelector(\'[aria-label="Toggle server sidebar"]\').click()',
  );
  await until("document.documentElement.dataset.compact==='false'");
  await js("document.querySelector('.remote-entry').click()");
  await until("document.querySelector('dialog.remote-overlay:modal .remote-top button') === document.activeElement");
  await js("document.querySelector('.remote-top button').click()");
  await until("!document.querySelector('dialog.remote-overlay')");
  await js("[...document.querySelectorAll('.top-tab')].find(b=>b.textContent==='Settings').click()");
  await until("document.body.textContent.includes('Close to system tray')");
  const prefs=await js("window.doal.desktop('get')");
  const saved=await js("window.doal.desktop('save',"+JSON.stringify({...prefs,native:!prefs.native})+")");
  if(saved.native===prefs.native)throw Error('Desktop preferences did not persist');
  await js("window.doal.desktop('save',"+JSON.stringify(prefs)+")");
  console.log('Dashboard status, notifications, sidebar, remote dialog focus and desktop settings passed');
};
