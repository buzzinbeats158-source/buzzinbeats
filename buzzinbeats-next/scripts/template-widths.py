"""Run after the template-matrix bundle with Playwright and Chromium installed."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
css = "body{margin:0}" + Path("src/components/templates.css").read_text() + Path("src/components/landing-footer.css").read_text()
matrix = json.loads(Path("/tmp/matrix.json").read_text())
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page()
    for width in [320, 390, 768, 1440]:
        page.set_viewport_size({"width": width, "height": 800})
        page.set_content("<style>"+css+"</style>"+"".join(matrix))
        errors = page.locator(".pt-root").evaluate_all("""nodes=>nodes.flatMap((root,i)=>
          root.scrollWidth>root.clientWidth ? [[i,root.dataset.template,root.scrollWidth]]:[])""")
        print(width,len(matrix),errors)
        assert not errors
    page.set_viewport_size({"width": 1080,"height": 455})
    page.set_content("<style>"+css+"body{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}</style>"+Path("/tmp/thumbs.html").read_text())
    page.screenshot(path="/tmp/templates.png")
    for width in [320,390,768,1440]:
        page.set_viewport_size({"width":width,"height":800})
        page.set_content("<style>"+css+"</style>"+Path("/tmp/comparisons.html").read_text())
        for color in ["white","black"]:
            errors=page.locator(".pt-root").evaluate_all("""(roots,color)=>roots.flatMap(root=>{
                const cover=root.querySelector('.pt-cover')
                let img=cover.querySelector('img')
                if(!img){img=document.createElement('img');cover.prepend(img)}
                img.style.backgroundColor=color
                const nav=root.querySelector('.pt-social'),contact=root.querySelector('.pt-contact')
                const social=nav.getBoundingClientRect(),actions=contact.getBoundingClientRect()
                const links=[...root.querySelectorAll('nav a, .lp-share')]
                const ctx=document.createElement("canvas").getContext("2d")
                const luminance=color=>{
                    ctx.fillStyle=color
                    ctx.fillRect(0,0,1,1)
                    const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data).map(c=>{
                        const v=c/255
                        return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
                    })
                    return .2126*r+.7152*g+.0722*b
                }
                const unsafe=links.some(a=>{
                    const r=a.getBoundingClientRect(), style=getComputedStyle(a)
                    const bg=style.backgroundColor==='rgba(0, 0, 0, 0)'?getComputedStyle(a.closest('.pt-social')||root).backgroundColor:style.backgroundColor
                    const f=luminance(style.color),b=luminance(bg)
                    return r.width<44||r.height<44||(Math.max(f,b)+.05)/(Math.min(f,b)+.05)<4.5
                })
                return unsafe||social.bottom>actions.top||root.scrollWidth>root.clientWidth||
                    getComputedStyle(nav).backgroundColor==='rgba(0, 0, 0, 0)' ? [root.dataset.template]:[]
            })""",color)
            assert not errors,(color,width,errors)
    browser.close()
