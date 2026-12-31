"""崩れを自動で見つける（要件 D3）: 20 地点 × 3 縮尺 × 昼夜 ＝ 120 枚を撮り、公開中の版と比べる。
使い方: python3 tools/regress.py <新しい版の URL> [公開中の版の URL] → shots/regress/*.png と result.json
  止める条件: 何も描かれていない画面がある、読み込みの誤りがある。前の版との違いは数字で知らせるだけ（更新すれば必ず少し変わるため）"""
import asyncio, io, json, os, sys
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright
P = {'鶴ヶ峰': (139.548, 35.4745), '横浜': (139.622, 35.466), '川崎': (139.70, 35.53), '小田原': (139.155, 35.256), '日本橋': (139.776, 35.683), '新宿': (139.70, 35.69), '大橋JCT': (139.6885, 35.6516), '八王子': (139.339, 35.656), '奥多摩': (139.10, 35.81),
     '大宮': (139.624, 35.906), '三郷JCT': (139.858, 35.8364), '秩父': (139.085, 35.992), '千葉': (140.113, 35.613), '木更津': (139.926, 35.381), '銚子': (140.827, 35.73), '水戸': (140.471, 36.37), 'つくば': (140.111, 36.083), '宇都宮': (139.883, 36.556), '日光': (139.61, 36.75), '高崎': (139.013, 36.322)}
NEW, OLD = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None
CH = os.environ.get('CHROME', '/usr/bin/google-chrome')


async def main():
    os.makedirs('shots/regress', exist_ok=True)
    res, bad = {}, []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CH, args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        sem = asyncio.Semaphore(3)

        async def shot(base, c, z, n, errs):
            g = await b.new_page(viewport=dict(width=480, height=360))
            g.on('console', lambda m: errs.append(m.text[:160]) if m.type == 'error' else None); g.on('pageerror', lambda e: errs.append(str(e)[:160]))
            try:
                await g.goto(f'{base}/web/shot.html?spot=shutoko&mode=plan&night={n}&route=0&c={c[0]},{c[1]}&z={z}')
                await g.wait_for_function("document.title==='done'", timeout=60000)
            except Exception:
                errs.append('時間切れ')
            await g.wait_for_timeout(250); im = Image.open(io.BytesIO(await g.screenshot())).convert('RGB'); await g.close()
            return im

        async def one(k, c, z, n):
            async with sem:
                key, errs = f'{k}-{z}-{"yoru" if n else "hiru"}', []
                a = await shot(NEW, c, z, n, errs); a.save(f'shots/regress/{key}.png')
                v = np.asarray(a.crop((0, 0, 480, 330)), int)
                r = {'色の数': int(len(np.unique(v.reshape(-1, 3) // 8, axis=0)))}
                if r['色の数'] < 6 or errs:
                    bad.append((key, r, errs[:3]))
                if OLD:
                    w = np.asarray((await shot(OLD, c, z, n, [])).crop((0, 0, 480, 330)), int); r['変わった割合'] = round(float((np.abs(v - w).max(2) > 24).mean()), 4)
                res[key] = r
        await asyncio.gather(*[one(k, c, z, n) for k, c in P.items() for z in (12, 14, 16) for n in (0, 1)])
        await b.close()
    json.dump(res, open('shots/regress/result.json', 'w'), ensure_ascii=False, indent=1)
    print(len(res), '枚、おかしい画面', len(bad)); [print(' ', *x) for x in bad[:20]]
    if OLD:
        d = sorted(((v['変わった割合'], k) for k, v in res.items()), reverse=True); print('前の版との違いが大きい順', d[:10])
    sys.exit(1 if bad else 0)
asyncio.run(main())
