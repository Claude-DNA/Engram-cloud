from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import hashlib,json,os
page_path=Path('Engram-Cloud-Test-Sandbox.html').resolve()
network=[]; errors=[]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('BROWSER_EXECUTABLE'),headless=True,args=['--no-sandbox'])
 context=browser.new_context(offline=True,accept_downloads=True,viewport={'width':1280,'height':900})
 page=context.new_page()
 page.on('request',lambda r: network.append(r.url) if r.url.startswith(('http:','https:')) else None)
 page.on('pageerror',lambda e: errors.append(str(e)))
 page.on('console',lambda m: print('CONSOLE',m.type,m.text[:200]) if m.type=='error' else None)
 page.goto(page_path.as_uri())
 expect(page.get_by_role('heading',name='A life in context')).to_be_visible(timeout=15000)
 print('PASS boots offline with fictional human profile')
 page.get_by_role('button',name='Memories',exact=False).first.click()
 expect(page.get_by_text('The broken telescope',exact=True)).to_be_visible()
 print('PASS human cloud content')
 page.get_by_role('link',name='Share experiences',exact=False).click()
 expect(page.get_by_text('The broken telescope',exact=True)).to_be_visible()
 page.get_by_placeholder('Name you want recipients to see').fill('Grandad')
 page.get_by_text('The broken telescope',exact=True).click()
 page.get_by_role('button',name='Review exact package').click()
 expect(page.get_by_text('Exactly what will leave the archive')).to_be_visible()
 expect(page.locator('pre')).to_contain_text('The broken telescope')
 expect(page.locator('pre')).not_to_contain_text('What I wish I had told my children')
 expect(page.get_by_role('button',name='Download selected experiences')).to_be_disabled()
 print('PASS exact review gates sharing, excludes unselected content')
 page.get_by_text('I reviewed this exact selection',exact=False).click()
 with page.expect_download() as d:
  page.get_by_role('button',name='Download selected experiences').click()
 data=json.loads(Path(d.value.path()).read_text())
 assert len(data['experiences'])==1 and data['subject']['displayName']=='Grandad' and not data['connections']
 print('PASS parsed exported JSON contains one selected experience')
 page.locator('#person-select').select_option(label='Aster Lineage (fictional AI) · AI')
 expect(page.get_by_text('The missing citation',exact=True)).to_be_visible()
 expect(page.get_by_text('The broken telescope',exact=True)).not_to_be_visible()
 expect(page.get_by_text('0/100 selected')).to_be_visible()
 print('PASS switching profiles clears preview and selection')
 page.get_by_role('link',name='Import',exact=False).click()
 test_bytes=b'Fictional test note from Aster.\n'
 page.locator('input[type=file]').set_input_files({'name':'fictional.txt','mimeType':'text/plain','buffer':test_bytes})
 page.get_by_text('Also create a searchable private text entry',exact=False).click()
 page.get_by_role('button',name='Preserve original locally').click()
 expect(page.get_by_text('Original preserved locally and verified:',exact=False)).to_be_visible()
 expect(page.get_by_text(hashlib.sha256(test_bytes).hexdigest()[:12],exact=False)).to_be_visible()
 page.get_by_role('button',name='Retrieve').click()
 with page.expect_download() as d:
  page.get_by_role('button',name='Download original').click()
 assert Path(d.value.path()).read_bytes()==test_bytes
 print('PASS archive original verified and restored byte-for-byte')
 page.get_by_role('link',name='Share experiences',exact=False).click()
 expect(page.get_by_text('fictional.txt',exact=True)).to_be_visible()
 print('PASS optional text entry available in AI profile')
 page.get_by_role('button',name='Reset demo').click()
 expect(page.get_by_role('heading',name='A life in context')).to_be_visible(timeout=15000)
 print('PASS reload resets in-memory database')
 assert not network,network
 assert not errors,errors
 print('PASS no network requests or uncaught page errors')
 browser.close()
