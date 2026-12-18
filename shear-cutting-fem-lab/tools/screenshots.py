#!/usr/bin/env python3
"""Capture the website pictures from the running app (dist/test.html via a local server).

usage: python3 tools/screenshots.py http://localhost:8766/test.html
Writes docs/assets/*.webp. Needs playwright + Chrome and Pillow.
"""
import asyncio, io, os, sys
from PIL import Image
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "assets")
URL = sys.argv[1]
WAIT = "document.querySelector('#busy') && !document.querySelector('#busy').classList.contains('on') && document.querySelector('#kForce .v').textContent !== '–'"


def save(png, name, width=None, q=84):
    im = Image.open(io.BytesIO(png)).convert("RGB")
    if width and im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(os.path.join(OUT, name), "WEBP", quality=q, method=6)
    print(name, im.size)


async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        ctx = await b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2, color_scheme="light")
        pg = await ctx.new_page()
        await pg.goto(URL)
        await pg.evaluate("localStorage.clear(); localStorage.setItem('scfem.v1', JSON.stringify({qual:'std', t:2.0, mat:'dp980'}))")
        await pg.goto(URL)
        await pg.wait_for_function(WAIT, timeout=300000)
        await pg.wait_for_timeout(500)

        async def frame_at(f):
            await pg.evaluate(f"(()=>{{const s=document.getElementById('frame');s.value=Math.round({f}*(+s.max));s.dispatchEvent(new Event('input',{{bubbles:true}}))}})()")
            await pg.wait_for_timeout(500)

        # hero: 3D cut-away, von Mises stress at peak force; close-up of the cut zone
        el = await pg.query_selector("#vfig")
        await pg.evaluate("[...document.querySelectorAll('#fields button')].find(b=>/von Mises/.test(b.textContent)).click()")
        await frame_at(0.55)
        save(await el.screenshot(), "hero-3d.webp", 2000)
        await pg.click('#vview button[data-v="zone"]')
        await pg.wait_for_timeout(500)
        save(await el.screenshot(), "zone-vm.webp", 1400)
        await pg.click('#vview button[data-v="overview"]')
        # damage in the section view with the mesh
        await pg.click('#vmode button[data-v="2d"]')
        await pg.click('#vview button[data-v="zone"]')
        await pg.check("#tLines")
        await pg.evaluate("[...document.querySelectorAll('#fields button')].find(b=>/Damage/.test(b.textContent)).click()")
        await frame_at(0.8)
        save(await el.screenshot(), "section-damage.webp", 1400)
        # tool wear map in 3D
        await pg.uncheck("#tLines")
        await pg.click('#vmode button[data-v="3d"]')
        await pg.click('#vview button[data-v="overview"]')
        await pg.evaluate("[...document.querySelectorAll('#fields button')].find(b=>/strain/i.test(b.textContent)).click()")
        await pg.check("#tWear")
        await pg.wait_for_timeout(700)
        save(await el.screenshot(), "wear-map.webp", 1400)
        await pg.uncheck("#tWear")
        # cut edge geometry card
        card = await pg.query_selector("#edgeDraw >> xpath=..")
        await card.scroll_into_view_if_needed()
        await pg.wait_for_timeout(300)
        save(await card.screenshot(), "cut-edge.webp", 1300)
        # designer: drawn punch edge
        await pg.evaluate("document.getElementById('designer').scrollIntoView()")
        await pg.click('#dTool button[data-v="punch"]')
        await pg.click('#dKind button[data-v="double"]')
        await pg.click('#dKind button[data-v="custom"]')
        await pg.wait_for_timeout(300)
        dz = await pg.query_selector(".dz")
        save(await dz.screenshot(), "designer.webp", 1800)
        # back to a radius edge, fast life study on 1.5 mm
        await pg.click('#dKind button[data-v="radius"]')
        await pg.evaluate("(()=>{const t=document.getElementById('thk');t.value=1.5;t.dispatchEvent(new Event('change',{bubbles:true}))})()")
        await pg.click('#qual button[data-v="fast"]')
        await pg.click("#run")
        await pg.wait_for_timeout(600)
        await pg.wait_for_function(WAIT, timeout=300000)
        await pg.click("#lifeRun")
        await pg.wait_for_function("document.querySelector('#lifeRun').textContent.startsWith('Run')", timeout=600000)
        await pg.evaluate("document.getElementById('lifeK').scrollIntoView()")
        await pg.wait_for_timeout(500)
        burr = await pg.query_selector("#fBurr >> xpath=..")
        save(await burr.screenshot(), "life-burr.webp", 1300)
        worn = await pg.query_selector("#cWorn >> xpath=../..")
        save(await worn.screenshot(), "life-worn.webp", 1300)
        saw = await pg.query_selector("#fSaw >> xpath=..")
        save(await saw.screenshot(), "life-regrind.webp", 1300)
        k = await pg.query_selector("#lifeK")
        save(await k.screenshot(), "life-kpis.webp", 2000)
        await b.close()

asyncio.run(main())
