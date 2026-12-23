// npx tsx src/homeIcon.check.ts
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import { homeIconLink, installPlatform } from './homeIcon';

// 直接執行 index.html 裡那段 script，確認網址參數、已存設定、已安裝 app 三者的優先順序
const script = fs.readFileSync('index.html', 'utf-8').match(/<script id="icon-style">([\s\S]*?)<\/script>/)![1];
function boot(search: string, saved: string | null, standalone: boolean) {
  const store = new Map<string, string>(saved ? [['ent_list_icon_style', saved]] : []);
  const links: Record<string, { href: string }> = { manifest: { href: 'default' }, 'apple-touch-icon': { href: 'default' } };
  vm.runInNewContext(script, {
    URLSearchParams,
    location: { search },
    navigator: { standalone },
    matchMedia: () => ({ matches: standalone }),
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    document: { querySelector: (s: string) => links[s.match(/rel="([^"]+)"/)![1]] },
  });
  const mascot = links.manifest.href.includes('manifest-mascot') && links['apple-touch-icon'].href.includes('mascot-192x192');
  return `${store.get('ent_list_icon_style') ?? '-'} ${mascot ? 'mascot' : links.manifest.href}`;
}
assert.equal(boot('?icon=mascot', 'pro', false), 'mascot mascot');   // Safari 開專用連結：網址優先
assert.equal(boot('?icon=pro', 'mascot', false), 'pro default');
assert.equal(boot('?icon=mascot', null, true), 'mascot mascot');     // 新裝好第一次開：採用啟動網址
assert.equal(boot('?icon=mascot', 'pro', true), 'pro default');      // 之後在 app 內切換過：不被蓋掉
assert.equal(boot('', 'mascot', false), 'mascot mascot');
assert.equal(boot('?icon=evil', null, false), '- default');

// 兩份 manifest 必須是同一個 app（沒寫 id 時預設是 start_url），圖檔都要存在
const read = (f: string) => JSON.parse(fs.readFileSync(`public/${f}`, 'utf-8'));
const base = read('manifest.webmanifest'), mascot = read('manifest-mascot.webmanifest');
assert.equal(mascot.id, base.id ?? base.start_url);
assert.equal(mascot.name, base.name);
for (const icon of [...base.icons, ...mascot.icons]) assert.ok(fs.existsSync(icon.src.replace('/vitas/', 'public/').split('?')[0]), icon.src);

assert.equal(homeIconLink('https://mux1r.github.io/vitas/?demo=1#x', 'mascot'), 'https://mux1r.github.io/vitas/?icon=mascot');
assert.equal(installPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'ios');   // iPad 會自稱 Mac
assert.equal(installPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), null);
assert.equal(installPlatform('Mozilla/5.0 (Linux; Android 16; Pixel 9)', 5), 'android');
assert.equal(installPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10), 'windows');

console.log('homeIcon ok');
