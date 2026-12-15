import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { windows, loadProfiles, saveProfiles, migrate } from './vault.mjs';
import { ConfigError, presets, providerInfo, makeProfile, upsert } from './profiles.mjs';

async function configure() {
  const migrated = await migrate(fileURLToPath(new URL('./.env', import.meta.url)));
  if (migrated) console.log('已加密保存旧配置，并清空 .env 中对应的密钥。');
  if (process.argv.includes('--migrate')) return;
  const profiles = await loadProfiles();
  const script = await readFile(new URL('./settings.ps1', import.meta.url), 'utf8');
  const options = { presets, saved: providerInfo(profiles).filter((p) => p.configured), migrated };
  const bytes = await windows(script, Buffer.from(JSON.stringify(options)), { showDialog: true });
  if (!bytes.length) return;
  const result = JSON.parse(bytes.toString());
  if (JSON.stringify(await loadProfiles()) !== JSON.stringify(profiles))
    throw new ConfigError('配置刚刚被其他窗口修改，请重新打开。');
  if (result.remove) {
    await saveProfiles(profiles.filter((p) => p.id !== result.remove));
    console.log('已删除该配置。');
  } else {
    const profile = makeProfile(result.index, result.base, result.model, result.key);
    await saveProfiles(upsert(profiles, profile));
    console.log('已加密保存。请在翻译页面点击「重新检测」。');
  }
}

configure().catch((error) => {
  console.error(
    error instanceof ConfigError ? error.message : '无法更新本机配置，请检查用户目录和文件权限。'
  );
  process.exitCode = 1;
});
