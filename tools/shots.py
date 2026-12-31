"""見本を撮る。使い方: python3 tools/shots.py [名前の一部]  → shots/*.png"""
import sys, asyncio, os
from playwright.async_api import async_playwright
V = {}
for s, c, at in (('tsurugamine', '139.548,35.4745', .47), ('shutoko', '139.7760,35.6830', .45), ('utsunomiya', '139.8830,36.5560', .42)):
    for n in (0, 1):
        d = 'yoru' if n else 'hiru'
        V[f'{s}-keikaku-{d}'] = f'spot={s}&mode=plan&night={n}&c={c}&z=14.3'
        V[f'{s}-unten-{d}'] = f'spot={s}&mode=drive&night={n}&at={at}&z=15.8&p=50'
        V[f'{s}-hiroiki-{d}'] = f'spot={s}&mode=plan&night={n}&c={c}&z=12'
        V[f'{s}-kakudai-{d}'] = f'spot={s}&mode=plan&night={n}&c={c}&z=16.4'
        V[f'{s}-magaru-{d}'] = f'spot={s}&mode=drive&night={n}&at={at}&z=16.8&p=0'
        V[f'{s}-unten-hiroiki-{d}'] = f'spot={s}&mode=drive&night={n}&c={c}&z=13'
# 立体交差（要件 B5）: 上下を目で確かめる 10 か所
#   高速の階層の種類が多い所を、データから選んだ（首都高の JCT など）
for k, c in (('01', '139.5928,35.5174'), ('02', '139.6856,35.6498'), ('03', '139.6823,35.4633'), ('04', '139.7884,35.6823'), ('05', '139.6028,35.5444'), ('06', '139.7884,35.5201'), ('07', '139.6425,35.4389'), ('08', '139.4801,35.5065'), ('09', '139.2547,35.6417'), ('10', '139.858,35.8364'), ('11', '139.3773,35.4227'), ('12', '139.5398,35.5444')):
    z = 16.4
    V[f'ueshita-{k}'] = f'spot=shutoko&mode=plan&night=0&route=0&c={c}&z={z}'
async def main():
    os.makedirs('shots', exist_ok=True); pat = sys.argv[1] if len(sys.argv) > 1 else ''
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        sem = asyncio.Semaphore(4)
        async def one(k, q):
            async with sem:
                g = await b.new_page(viewport=dict(width=640, height=480), device_scale_factor=1.5); errs = set()
                g.on('console', lambda m: errs.add(m.text[:200]) if m.type == 'error' else None); g.on('pageerror', lambda e: errs.add(str(e)[:200]))
                await g.goto(f'http://localhost:8770/web/shot.html?{q}')
                try: await g.wait_for_function("document.title==='done'", timeout=45000)
                except Exception: errs.add('時間切れ')
                await g.wait_for_timeout(400); await g.screenshot(path=f'shots/{k}.png'); await g.close()
                if errs: print(k, *list(errs)[:4], sep='\n  ')
        await asyncio.gather(*[one(k, q) for k, q in V.items() if pat in k])
        await b.close()
asyncio.run(main())
