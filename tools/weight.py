"""1 画面の重さ（要件 C4: 縮尺 14 で 500 KB 以下）を測る。スマホ（390×640）で、混んだ所と空いた所"""
import asyncio, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8770'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for name, c in (('新宿', '139.70,35.69'), ('足立', '139.80,35.77'), ('鶴ヶ峰', '139.548,35.4745'), ('宇都宮', '139.883,36.556'), ('山あい（奥多摩）', '139.10,35.81')):
            for mode, z in (('plan', 14), ('plan', 12), ('drive', 17)):
                g = await b.new_page(viewport=dict(width=390, height=640), device_scale_factor=2); n = {}
                async def on(r):
                    if '/data/parts/' in r.url: k = r.url.split('/')[-2].split('-')[0]; n[k] = n.get(k, 0) + int(r.headers.get('content-length', 0)); n['回'] = n.get('回', 0) + 1
                g.on('response', lambda r: asyncio.ensure_future(on(r)))
                await g.goto(f'{URL}/web/shot.html?spot=shutoko&mode={mode}&night=0&route=0&c={c}&z={z}')
                await g.wait_for_function("document.title==='done'", timeout=60000); await g.wait_for_timeout(200)
                q = n.pop('回', 0); print(name, mode, z, f'{sum(n.values()) / 1000:.0f} KB', {k: round(v / 1000) for k, v in n.items()}, f'{q} 回'); await g.close()
        await b.close()
asyncio.run(main())
