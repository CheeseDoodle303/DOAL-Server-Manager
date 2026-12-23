const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');

module.exports = async function testPlayers({
  js,
  until,
  server,
  profile,
  replay,
}) {
  const dir = path.join(profile, 'player-history');
  const history = path.join(dir, server.id + '.json');
  const id = JSON.stringify(server.id);
  const banned = path.join(server.path, 'banned-players.json');
  if (!replay) {
    const uuid = randomUUID();
    const now = Date.now();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      history,
      JSON.stringify({
        players: {
          [uuid]: {
            name: 'Alex',
            uuid,
            firstSeen: now - 3600000,
            lastSeen: now,
            totalPlaytimeMs: 3600000,
            notes: '',
            sessions: [
              { joinedAt: now - 3600000, leftAt: now, durationMs: 3600000 },
            ],
          },
        },
      }),
    );
    fs.writeFileSync(
      path.join(server.path, 'usercache.json'),
      JSON.stringify([{ uuid, name: 'Alex' }]),
    );
    const folder = path.join(server.path, 'world', 'stats');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(
      path.join(folder, uuid + '.json'),
      JSON.stringify({ stats: { custom: { jump: 4 } } }),
    );
    fs.writeFileSync(banned, '[]');
  }
  await js(
    "[...document.querySelectorAll('.server-management-tab')].find(b=>b.textContent.trim()==='Players').click()",
  );
  await until(
    "document.querySelector('.player-insights')?.textContent.includes('1h 0m')",
  );
  await js("document.querySelector('.player-directory-item').click()");
  await until(
    "document.querySelector('.player-record')?.textContent.includes('jump')",
  );
  if (replay) {
    assert.equal(
      await js("document.querySelector('.player-record textarea').value"),
      'My note',
    );
    await until(
      "document.querySelector('.player-record')?.textContent.includes('Moderation and action history (1)')",
    );
    return;
  }
  await js(
    "(()=>{const e=document.querySelector('.player-record textarea');e.closest('details').open=true;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'My note');e.dispatchEvent(new Event('input',{bubbles:true}))})()",
  );
  await until("!!document.querySelector('.player-record button:enabled')");
  await js("document.querySelector('.player-record button').click()");
  await until("document.body.innerText.includes('Notes saved.')");
  assert.equal(
    Object.values(JSON.parse(fs.readFileSync(history)).players)[0].notes,
    'My note',
  );
  const result = await js(
    'window.doal.temporarilyBanPlayer(' + id + ',"Alex",60,"fixture")',
  );
  assert.equal(result.ok, true);
  assert.match(JSON.parse(fs.readFileSync(banned))[0].expires, /\+0000$/);
  assert(
    fs
      .readdirSync(server.path)
      .some((name) => name.startsWith('banned-players.json.backup-')),
  );
  fs.writeFileSync(banned, '{');
  assert.equal(
    (
      await js(
        'window.doal.temporarilyBanPlayer(' + id + ',"Alex",60,"fixture")',
      )
    ).ok,
    false,
  );
  assert.equal(fs.readFileSync(banned, 'utf8'), '{');
  fs.writeFileSync(banned, '[]');
  console.log(
    'Player activity, statistics, notes, temporary ban and corruption checks passed',
  );
};
