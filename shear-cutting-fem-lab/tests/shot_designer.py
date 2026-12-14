# new sections: designer, results edge, life study
import asyncio, sys, json
from playwright.async_api import async_playwright
url = sys.argv[1]; out = sys.argv[2]; w = int(sys.argv[3]); h = int(sys.argv[4]); scheme = sys.argv[5] if len(sys.argv) > 5 else 'light'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, color_scheme=scheme)
        pg = await ctx.new_page()
        logs = []
        pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
        await pg.goto(url)
        await pg.evaluate("localStorage.clear()")
        await pg.goto(url)
        try:
            await pg.wait_for_function("document.querySelector('#busy') && !document.querySelector('#busy').classList.contains('on') && document.querySelector('#kForce .v').textContent !== '–'", timeout=180000)
        except Exception as e:
            logs.append('TIMEOUT waiting for run: ' + str(e)[:100])
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=out + '_top.png')
        await pg.evaluate("document.getElementById('designer').scrollIntoView()")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=out + '_designer.png')
        # switch punch to Draw and drag a point
        await pg.click('#dKind button[data-v="chamfer"]')
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=out + '_designer_ch.png')
        await pg.click('#dKind button[data-v="custom"]')
        await pg.wait_for_timeout(200)
        box = await pg.evaluate("(()=>{const r=document.getElementById('dCan').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()")
        await pg.mouse.dblclick(box[0] + box[2]*0.45, box[1] + box[3]*0.40)
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=out + '_designer_draw.png')
        await pg.evaluate("document.getElementById('results').scrollIntoView()")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=out + '_results.png')
        info = await pg.evaluate("JSON.stringify({w: document.documentElement.scrollWidth, punch: SCFEM.S.punch})")
        print('INFO', info)
        print('\n'.join(logs[:40]))
        await b.close()
asyncio.run(main())
