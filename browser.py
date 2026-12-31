"""Black box subpath tests. Use --live after deployment, with the same staged files."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import threading
from urllib.parse import urljoin
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from release import ROOT, WEB


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(path, live):
    if live:
        yield 'https://loaff123.github.io/posequeue/'
        return
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=path)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/posequeue/'
        finally:
            server.shutdown()


def run(browser, base, width, height, folder, axe):
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=width<=390)
    page.set_default_timeout(8000)
    errors, hits, scans = [], set(), []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('warning','error') else None)
    page.on('requestfailed', lambda r: errors.append((r.url,r.failure)))
    page.on('response',lambda r:hits.add(r.url) if r.ok or r.status==304 else errors.append(r.status))
    loc=page.locator

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.evaluate('!dialog.open || dialog.scrollWidth <= dialog.clientWidth')

    def audit(stage):
        if not axe:
            return
        if not page.evaluate("typeof axe === 'object'"):
            page.add_script_tag(path=axe)
        result=page.evaluate("""async () => {
          const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
          return {pass:a.passes.length, review:a.incomplete.map(v=>v.id),
            violations:a.violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])])}
        }""")
        scans.append([stage,result])
        assert not result['violations'],(width,stage,result)

    def save(sel):
        with page.expect_download() as info:
            loc(sel).click()
        return info.value.path().read_bytes()

    def load(data):
        loc('#file').set_input_files(dict(name='input.json',mimeType='application/json',buffer=data))

    page.goto(base,wait_until='networkidle')
    assert loc('html').get_attribute('lang')=='en'
    assert loc('.card').count()==9 and '2664' in loc('#note').inner_text()
    assert {base,*[base+f for f in WEB if f.endswith(('.mjs','.css'))]}<=hits,hits
    layout()
    page.screenshot(path=folder/f'{width}.png',full_page=True)
    audit('default')
    assert save('#csv')==subprocess.check_output(['node','cli.mjs','demo','--csv'],cwd=ROOT)
    loc('#choices button').first.press('Enter')
    assert '5356' in loc('#note').inner_text()
    loc('.strip button').nth(3).press('Space')
    assert '#4 ' in loc('#current').inner_text()
    assert loc('.expose.active').count()>0
    loc('#lang').click()
    assert loc('html').get_attribute('lang')=='zh-CN'
    layout()
    page.screenshot(path=folder/f'{width}-zh.png',full_page=True)
    audit('zh')
    loc('#edit').press('Enter')
    layout()
    audit('editor')
    raw=save('#save')
    x=json.loads(raw)
    assert x['limit']==820
    load(b'{')
    page.wait_for_function("invalid.textContent.includes('JSON')")
    page.keyboard.press('Escape')
    assert '5356' in loc('#note').inner_text()
    loc('#edit').click()
    loc('#numbers input').first.fill('759')
    loc('#apply').click()
    assert not loc('#run').is_visible() and '0:01' in loc('#note').inner_text()
    loc('#edit').click()
    x['parties'][1]['by']=10
    load(json.dumps(x).encode())
    page.wait_for_function("document.querySelectorAll('#people input')[5].value==='10'")
    loc('#apply').click()
    assert '离场限制' in loc('#note').inner_text()
    loc('#edit').click()
    loc('#reset').click()
    loc('#addPerson').click()
    loc('.person').last.locator('input').first.fill('R & D <b>')
    loc('#addShot').click()
    loc('.shot').last.locator('input').first.fill('Design')
    loc('.shot').last.locator('input').last.check()
    loc('#numbers input').first.fill('1000')
    loc('#apply').click()
    assert 'R & D <b>' in loc('#bars').inner_text()
    layout()
    loc('#edit').click()
    load(raw)
    page.wait_for_function("document.querySelectorAll('.shot').length===9")
    loc('#apply').click()
    assert '2664' in loc('#note').inner_text()
    page.emulate_media(media='print')
    assert loc('#list').is_visible() and not loc('#edit').is_visible()
    page.emulate_media(media='screen')
    loc('#edit').click()
    huge=dict(base=300,move=60,limit=86400,
              parties=[dict(name=f'P{i}',size=50,by=0) for i in range(30)],
              shots=[dict(title=str(k),seconds=1,who=list(range(k,k+15))) for k in [0,15]])
    load(json.dumps(huge).encode())
    page.wait_for_function("document.querySelectorAll('.person').length===30")
    loc('#apply').click()
    assert '24 小时' in loc('#note').inner_text()
    loc('#edit').click()
    huge['move']=1
    huge['shots'][1]['seconds']=1800
    load(json.dumps(huge).encode())
    page.wait_for_function("document.querySelectorAll('#numbers input')[2].value==='1'")
    loc('#apply').click()
    loc('.strip.compact').wait_for()
    assert loc('.strip button').first.bounding_box()['width']>=28
    loc('.card button').last.press('Enter')
    assert loc('#current').evaluate('e=>e===document.activeElement')
    layout()
    page.reload(wait_until='networkidle')
    assert '2664' in loc('#note').inner_text() and loc('html').get_attribute('lang')=='en'
    assert not errors and all(s.startswith(base) for s in hits),(errors,hits)
    print(json.dumps(dict(width=width, height=height, scans=scans, errors=errors,
                          resources=sorted(s[len(base):] for s in hits))),flush=True)
    page.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--axe',type=Path)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    target=args.output/'stage'/'posequeue'
    target.mkdir(exist_ok=True,parents=True)
    for f in WEB:
        shutil.copyfile(ROOT/f,target/f)
    assert sorted(p.name for p in target.iterdir())==sorted(WEB)
    with serve(target.parent,args.live) as base,sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which('chromium'))
        print('Chromium',b.version,'live' if args.live else 'staged')
        for f in WEB:
            if f=='.nojekyll':
                continue
            with urlopen(urljoin(base, '' if f=='index.html' else f),timeout=20) as r:
                assert r.status==200 and r.read()==(ROOT/f).read_bytes(),(f,r.status)
        for w,h in [(1366,900),(390,844),(320,740),(768,1024)]:
            run(b,base,w,h,args.output,args.axe)
        b.close()
