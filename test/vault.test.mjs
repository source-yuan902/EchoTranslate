import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadProfiles, saveProfiles, migrate } from '../vault.mjs';
import { makeProfile } from '../profiles.mjs';

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'echo-vault-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return { env: join(dir, '.env'), vault: join(dir, 'profiles.dpapi') };
}
const windows = { skip: process.platform !== 'win32' };

test('Windows 加密往返、篡改检测和清空配置', windows, async (t) => {
  const { vault } = await setup(t);
  const profiles = [makeProfile(2, '', 'demo/model', 'dummy-only-test')];
  await saveProfiles(profiles, vault);
  const bytes = await readFile(vault);
  assert.ok(!bytes.includes(profiles[0].key));
  assert.deepEqual(await loadProfiles(vault), profiles);
  bytes[bytes.length - 1] ^= 1;
  await writeFile(vault, bytes);
  await assert.rejects(loadProfiles(vault));
  await saveProfiles([], vault);
  assert.deepEqual(await loadProfiles(vault), []);
});

test('迁移时核对两项密钥，保留其他配置，重复执行不会覆盖', windows, async (t) => {
  const { env, vault } = await setup(t);
  const old =
    '\uFEFF# 注释\r\nDEEPSEEK_API_KEY=dummy-one\r\nOPENAI_API_KEY="dummy-two"\r\nOTHER=ok\r\n';
  await writeFile(env, old);
  assert.equal(await migrate(env, vault), 2);
  assert.deepEqual(
    (await loadProfiles(vault)).map((p) => p.key),
    ['dummy-one', 'dummy-two']
  );
  assert.equal(await readFile(env, 'utf8'), old.replace('dummy-one', '').replace('"dummy-two"', ''));
  assert.equal(await migrate(env, vault), 0);
  await writeFile(env, 'DEEPSEEK_API_KEY=dummy-conflict');
  await assert.rejects(migrate(env, vault));
  assert.equal(await readFile(env, 'utf8'), 'DEEPSEEK_API_KEY=dummy-conflict');
  assert.equal((await loadProfiles(vault))[0].key, 'dummy-one');
});

test('旧配置异常时不会清空明文', windows, async (t) => {
  const { env, vault } = await setup(t);
  const old = 'DEEPSEEK_API_KEY=one\nDEEPSEEK_API_KEY=another';
  await writeFile(env, old);
  await assert.rejects(migrate(env, vault));
  assert.equal(await readFile(env, 'utf8'), old);
});
