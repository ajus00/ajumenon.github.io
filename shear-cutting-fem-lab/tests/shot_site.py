# screenshots of the landing page: desktop, phone, dark
import asyncio, sys
from playwright.async_api import async_playwright
url, out = sys.argv[1], sys.argv[2]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        for name, w, h, scheme in [('desk', 1440, 900, 'light'), ('phone', 400, 860, 'light'), ('dark', 1440, 900, 'dark')]:
            ctx = await b.new_context(viewport={'width': w, 'height': h}, color_scheme=scheme, device_scale_factor=1)
            pg = await ctx.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'fonts.g' not in m.text else None)
            await pg.goto(url, wait_until='networkidle')
            await pg.evaluate("document.querySelectorAll('img[loading=lazy]').forEach(i=>i.loading='eager')")
            await pg.wait_for_timeout(1200)
            await pg.screenshot(path=f'{out}_{name}_1.png')
            if name != 'dark':
                await pg.screenshot(path=f'{out}_{name}_full.png', full_page=True)
            else:
                await pg.evaluate("document.getElementById('method').scrollIntoView()")
                await pg.wait_for_timeout(300)
                await pg.screenshot(path=f'{out}_{name}_method.png')
            sw = await pg.evaluate('document.documentElement.scrollWidth')
            print(name, 'scrollWidth', sw, 'errors', errs[:3])
            await ctx.close()
        await b.close()
asyncio.run(main())
