"""Run after the template-matrix bundle with Playwright and Chromium installed."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
css = "body{margin:0}" + Path("src/components/templates.css").read_text()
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
    browser.close()
