const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createAccount } = require('./accounts.cjs');
const { AccountStore } = require('./sessions.cjs');

test('legacy sessions migrate and disabling a user revokes their sessions permanently', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'doal-account-test-'));
  try {
    const file = path.join(dir, 'accounts.json');
    const owner = createAccount('Owner', 'password-long-123', 'owner');
    const viewer = createAccount('Viewer', 'password-long-456', 'viewer', ['one']);
    const digest = value => createHash('sha256').update(value).digest('hex');
    const ownerToken = 'a'.repeat(64);
    const memberToken = 'b'.repeat(64);
    await fs.writeFile(file, JSON.stringify([owner, viewer]));
    await fs.writeFile(file + '.sessions', JSON.stringify({
      [digest(ownerToken)]: { id: owner.id, credential: digest(owner.passwordHash) },
      [digest(memberToken)]: { id: viewer.id, credential: digest(viewer.passwordHash) },
    }));
    const store = new AccountStore(file);
    assert.equal((await store.authenticate(ownerToken)).id, owner.id);
    assert.equal(await store.authorize(memberToken, 'view', 'one'), true);
    const settings = { name: viewer.name, role: 'custom', serverIds: ['one'], permissions: { one: ['view', 'inventory-write'] } };
    await store.edit(ownerToken, viewer.id, { ...settings, disabled: true });
    await store.edit(ownerToken, viewer.id, { ...settings, disabled: false });
    await assert.rejects(new AccountStore(file).authenticate(memberToken), /Sign in/);
    const member = await store.login(viewer.name, 'password-long-456');
    assert(await store.authorize(member.token, 'inventory-write', 'one'));
    assert.equal(await store.authorize(member.token, 'inventory-write', 'two'), false);
    await store.password(member.token, 'password-long-456', 'longer-new-password');
    await assert.rejects(store.authenticate(member.token), /Sign in/);
    await assert.rejects(store.remove(ownerToken, owner.id, 'password-long-123'), /cannot be deleted/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
