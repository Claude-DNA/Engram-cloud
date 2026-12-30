"""Actual single-file Chromium UI end-to-end tests, with independent offline browser contexts."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import hashlib, json, os, tempfile, base64, sqlite3, secrets
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives import hashes
file=Path('Engram-Cloud-Test-Sandbox.html').resolve()
pword='Fictional vault test only, winter lighthouse.'
pword2='Different fictional vault test passphrase.'
synthetic=b'FICTIONAL-ORIGINAL-SYNTHETIC-CHECK-18231\n'
unique='Fictional private memory, test-only brass compass 18403'
network=[];errors=[]
# Independent Python implementation, used only to validate interoperability and
# construct intentionally authenticated malformed archives for fail-closed tests.
def b64(b):return base64.b64encode(b).decode('ascii')
def un64(s):return base64.b64decode(s,validate=True)
def compact(value):return json.dumps(value,separators=(',',':'),ensure_ascii=False).encode()
def auth_header(e):
 k=e['kdf']
 return [e['format'],e['kind'],e['id'],k['name'],k['iterations'],k['salt']]
def payload_ad(e):
 return compact(auth_header(e)+[e['passphrase']['iv'],e['passphrase']['wrapped'],e['recovery']['iv'],e['recovery']['wrapped'],e['payload']['iv']])
def independent_read(e,passphrase):
 k=e['kdf']
 kek=PBKDF2HMAC(algorithm=hashes.SHA256(),length=32,salt=un64(k['salt']),iterations=k['iterations']).derive(passphrase.encode())
 dek=AESGCM(kek).decrypt(un64(e['passphrase']['iv']),un64(e['passphrase']['wrapped']),compact(auth_header(e)+['passphrase']))
 clear=AESGCM(dek).decrypt(un64(e['payload']['iv']),un64(e['payload']['ciphertext']),payload_ad(e))
 return dek,json.loads(clear)
def mutated_archive(e,dek,clear,sql,path):
 # Change only the decrypted SQLite contents, then use a fresh nonce; this can
 # authenticate successfully but must fail schema or application integrity checks.
 c=sqlite3.connect(':memory:')
 c.deserialize(un64(clear['sqlite']))
 c.executescript(sql)
 updated=dict(clear);updated['sqlite']=b64(c.serialize());c.close()
 doc=json.loads(json.dumps(e));doc['payload']['iv']=b64(secrets.token_bytes(12))
 doc['payload']['ciphertext']=b64(AESGCM(dek).encrypt(un64(doc['payload']['iv']),compact(updated),payload_ad(doc)))
 path.write_text(json.dumps(doc));return path
def run():
 with sync_playwright() as pw, tempfile.TemporaryDirectory() as td:
  td=Path(td)
  b=pw.chromium.launch(executable_path=os.environ.get('BROWSER_EXECUTABLE','/tmp/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
  def fresh():
   c=b.new_context(offline=True,accept_downloads=True,viewport={'width':1440,'height':1000})
   page=c.new_page()
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('request',lambda r:network.append(r.url) if r.url.startswith(('http:','https:')) else None)
   page.goto(file.as_uri())
   expect(page.get_by_role('heading',name='A life in context')).to_be_visible(timeout=15000)
   return c,page
  def vault(page):
   page.get_by_role('link',name='Vault',exact=True).click()
   expect(page.get_by_role('heading',name='Your archive, under your key')).to_be_visible()
  def create(page,passphrase,path):
   page.get_by_label('Backup passphrase',exact=True).fill(passphrase)
   page.get_by_label('Confirm backup passphrase').fill(passphrase)
   page.get_by_role('button',name='Prepare encrypted backup').click()
   expect(page.get_by_label('Recovery key',exact=True)).to_be_visible(timeout=30000)
   key=page.get_by_label('Recovery key',exact=True).inner_text()
   expect(page.get_by_role('button',name='Download encrypted backup')).to_be_disabled()
   page.get_by_label('I have saved this recovery key separately').check()
   with page.expect_download() as dl:page.get_by_role('button',name='Download encrypted backup').click()
   dl.value.save_as(str(path))
   page.get_by_role('button',name='Hide recovery key / finish').click()
   expect(page.get_by_label('Recovery key',exact=True)).not_to_be_visible()
   return key
  def inspect(page,path,secret,method='passphrase'):
   page.get_by_label('Encrypted backup file').set_input_files(str(path))
   page.get_by_label('Unlock method').select_option(method)
   page.get_by_label('Backup unlock passphrase' if method=='passphrase' else 'Backup recovery key',exact=True).fill(secret)
   page.get_by_role('button',name='Authenticate and inspect backup').click()
  def commit(page):
   expect(page.get_by_role('heading',name='Verified backup contents')).to_be_visible(timeout=30000)
   expect(page.get_by_role('button',name='Restore verified archive')).to_be_disabled()
   page.get_by_label('Replace the current in-memory session').check()
   page.get_by_role('button',name='Restore verified archive').click()
   expect(page.get_by_role('heading',name='Verified backup contents')).not_to_be_visible(timeout=30000)
  def home(page):page.get_by_role('link',name='Home',exact=True).first.click()
  def profile(page,name):page.locator('#person-select').select_option(label=name)
  c,source=fresh()
  # Preserve real original bytes and a private searchable entry in human profile.
  source.get_by_role('link',name='Import',exact=False).click()
  source.locator('input[type=file]').set_input_files({'name':'private-fictional.txt','mimeType':'text/plain','buffer':synthetic})
  source.get_by_text('Also create a searchable private text entry',exact=False).click()
  source.get_by_role('button',name='Preserve original locally').click()
  expect(source.get_by_text('Original preserved locally and verified:',exact=False)).to_be_visible()
  # Conversation evidence is selected and archived.
  source.get_by_role('link',name='Talk to Engram').click()
  source.get_by_label('Capture suggestions',exact=False).check()
  source.get_by_role('textbox',name='Your story').fill('At sixteen I discovered a fictional brass compass near a lighthouse.')
  source.get_by_role('button',name='Send',exact=True).click()
  source.get_by_role('button',name='Review suggested experiences').click()
  source.get_by_role('textbox',name='Title 1').fill(unique)
  source.get_by_role('checkbox',name='memory',exact=True).check()
  source.get_by_role('button',name='Save selected (1)').click()
  expect(source.get_by_text('1 selected experience(s) saved',exact=False)).to_be_visible(timeout=10000)
  profile(source,'Aster Lineage (fictional AI) · AI')
  source.get_by_role('link',name='Import',exact=False).click()
  source.locator('input[type=file]').set_input_files({'name':'aster-fictional.txt','mimeType':'text/plain','buffer':b'fictional Aster evidence 872321'})
  source.get_by_role('button',name='Preserve original locally').click()
  expect(source.get_by_text('Original preserved locally and verified:',exact=False)).to_be_visible()
  vault(source)
  print('PASS source session has synthetic human and AI originals plus selected conversation evidence')
  source.get_by_label('Backup passphrase',exact=True).fill(pword)
  source.get_by_label('Confirm backup passphrase').fill('incorrect repeat')
  expect(source.get_by_role('button',name='Prepare encrypted backup')).to_be_disabled()
  print('PASS passphrase confirmation gate')
  backup=td/'one.engram-vault'
  recovery=create(source,pword,backup)
  raw=backup.read_text(); envelope=json.loads(raw)
  assert envelope['format']=='engram-portable-vault/1'
  assert envelope['kind']=='full-private-preview' and envelope['kdf']['iterations']==600000
  assert all(x not in raw for x in (synthetic.decode().strip(),unique,'Elias Reed','Aster Lineage','private-fictional.txt','aster-fictional.txt','brass compass',pword,recovery))
  assert hashlib.sha256(synthetic).hexdigest() not in raw
  origHash=hashlib.sha256(backup.read_bytes()).hexdigest()
  source.screenshot(path='Engram-Vault-Backup.png')
  print('PASS encrypted file and independently generated recovery key; plaintext/sensitive metadata absent from envelope')
  dek,clear=independent_read(envelope,pword)
  conn=sqlite3.connect(':memory:');conn.deserialize(un64(clear['sqlite']))
  assert conn.execute('select count(*) from persons').fetchone()[0]==2
  assert conn.execute('select count(*) from engram_items').fetchone()[0]==35
  assert conn.execute('select count(*) from transformations').fetchone()[0]==15
  records=conn.execute('select file_name,bytes_b64,sha256 from archive_sources').fetchall()
  assert len(records)==3
  assert all(hashlib.sha256(un64(row[1])).hexdigest()==row[2] for row in records)
  assert next(un64(row[1]) for row in records if row[0]=='private-fictional.txt')==synthetic
  conn.close()
  print('PASS independent Python AES-GCM/PBKDF2 decryption and SQLite evidence validation (interoperability)')
  invalid_schema=mutated_archive(envelope,dek,clear,'CREATE TABLE unexpected (data TEXT);',td/'schema.engram-vault')
  invalid_original=mutated_archive(envelope,dek,clear,"UPDATE archive_sources SET sha256='invalid' WHERE file_name='private-fictional.txt';",td/'source.engram-vault')
  cross_profile=mutated_archive(envelope,dek,clear,'UPDATE transformations SET person_id=2 WHERE person_id=1;',td/'scope.engram-vault')
  assert source.evaluate('localStorage.length + sessionStorage.length')==0
  c.close()
  # Independently initialized context, no shared browser state, only downloaded file.
  c2,recipient=fresh()
  expect(recipient.get_by_role('heading',name=unique)).not_to_be_visible()
  vault(recipient)
  inspect(recipient,backup,'incorrect passphrase')
  expect(recipient.get_by_role('alert')).to_contain_text('Could not authenticate',timeout=30000)
  expect(recipient.get_by_role('button',name='Restore verified archive')).not_to_be_visible()
  print('PASS wrong passphrase fails closed')
  tampered=td/'tampered.engram-vault'
  bad=json.loads(raw); s=bad['payload']['ciphertext'];bad['payload']['ciphertext']=('A' if s[0]!='A' else 'B')+s[1:]
  tampered.write_text(json.dumps(bad))
  inspect(recipient,tampered,pword)
  expect(recipient.get_by_role('alert')).to_contain_text('Could not authenticate',timeout=30000)
  expect(recipient.get_by_role('button',name='Restore verified archive')).not_to_be_visible()
  print('PASS modified ciphertext fails authentication without restore')
  inspect(recipient,backup,'EGV1-'+('-'.join(['00000000']*8)),'recovery')
  expect(recipient.get_by_role('alert')).to_contain_text('Could not authenticate',timeout=30000)
  print('PASS incorrect recovery key fails closed')
  for name,path,expected in [('schema',invalid_schema,'schema is incompatible'),('checksum',invalid_original,'Original evidence checksum failed'),('profile scope',cross_profile,'Cross-profile archive relationship is invalid')]:
   inspect(recipient,path,pword)
   expect(recipient.get_by_role('alert')).to_contain_text(expected,timeout=30000)
   expect(recipient.get_by_role('button',name='Restore verified archive')).not_to_be_visible()
   print('PASS authenticated malformed archive rejected by '+name+' validation')
  inspect(recipient,backup,pword)
  expect(recipient.get_by_role('heading',name='Verified backup contents')).to_be_visible(timeout=30000)
  expect(recipient.get_by_role('button',name='Restore verified archive')).to_be_disabled()
  summary=recipient.locator('dl').inner_text()
  assert '2' in summary and '35' in summary and '15' in summary and '3' in summary,summary
  recipient.get_by_role('heading',name='Verified backup contents').scroll_into_view_if_needed()
  recipient.screenshot(path='Engram-Vault-Restore.png')
  recipient.get_by_role('button',name='Cancel restore').click()
  home(recipient);expect(recipient.get_by_text('30 experiences',exact=True)).to_be_visible()
  print('PASS staged candidate/cancel does not replace existing database')
  vault(recipient);inspect(recipient,backup,pword);commit(recipient)
  expect(recipient.get_by_role('status')).to_contain_text('Archive restored in memory')
  home(recipient);expect(recipient.get_by_text('32 experiences',exact=True)).to_be_visible()
  expect(recipient.get_by_role('heading',name=unique)).to_be_visible()
  recipient.get_by_role('button',name='Photos',exact=True).click()
  expect(recipient.get_by_text('8 experiences',exact=True)).to_be_visible()
  recipient.get_by_role('button',name='All',exact=True).click()
  recipient.get_by_role('button',name=unique,exact=True).click()
  recipient.get_by_role('button',name='Verify and view original conversation').click()
  expect(recipient.locator('pre')).to_contain_text('fictional brass compass')
  print('PASS independent context restores records, eight photo bindings and conversation provenance')
  home(recipient)
  recipient.get_by_role('textbox',name='Search the life feed').fill('The bread survived')
  recipient.get_by_role('button',name='Open experience').click()
  expect(recipient.get_by_role('button',name='is supported by',exact=False).filter(has_text='Bread without a recipe')).to_be_visible()
  print('PASS restored structured relationships visible')
  recipient.get_by_role('link',name='Import',exact=False).click()
  # Retrieve the specific original, byte-for-byte.
  card=recipient.get_by_text('private-fictional.txt',exact=True).locator('../..')
  card.get_by_role('button',name='Retrieve').click()
  with recipient.expect_download() as dl:card.get_by_role('button',name='Download original').click()
  assert Path(dl.value.path()).read_bytes()==synthetic
  expect(recipient.get_by_text('aster-fictional.txt',exact=True)).not_to_be_visible()
  profile(recipient,'Aster Lineage (fictional AI) · AI')
  expect(recipient.get_by_text('aster-fictional.txt',exact=True)).to_be_visible()
  expect(recipient.get_by_text('private-fictional.txt',exact=True)).not_to_be_visible()
  print('PASS byte-for-byte original and per-profile isolation after restoration')
  recipient.get_by_role('link',name='Share experiences',exact=False).click()
  recipient.get_by_placeholder('Name you want recipients to see').fill('Aster')
  recipient.get_by_label('Intended audience').select_option('ai-partner')
  recipient.get_by_text('The missing citation',exact=True).click()
  recipient.get_by_role('button',name='Review exact package').click()
  expect(recipient.get_by_role('button',name='Download selected experiences')).to_be_disabled()
  recipient.get_by_text('I reviewed this exact selection',exact=False).check()
  with recipient.expect_download() as dl:recipient.get_by_role('button',name='Download selected experiences').click()
  shared=json.loads(Path(dl.value.path()).read_text())
  assert len(shared['experiences'])==1 and shared['experiences'][0]['title']=='The missing citation'
  assert shared['intendedAudience']=='ai-partner' and 'unencrypted' in shared['notice']
  assert not shared['connections'] and all(s not in str(shared) for s in (unique,'private-fictional.txt','aster-fictional.txt','source_uuid','bytes_b64','Elias Reed','fictional Aster evidence'))
  print('PASS AI-partner disclosure is exact selection only, not full vault or originals')
  assert recipient.evaluate('localStorage.length + sessionStorage.length')==0
  c2.close()
  c3,recovered=fresh()
  vault(recovered);inspect(recovered,backup,recovery,'recovery');commit(recovered)
  expect(recovered.get_by_role('status')).to_contain_text('Recovered successfully using the recovery key')
  home(recovered);expect(recovered.get_by_role('heading',name=unique)).to_be_visible()
  vault(recovered); second=td/'two.engram-vault'; newkey=create(recovered,pword2,second)
  assert recovery!=newkey and hashlib.sha256(backup.read_bytes()).hexdigest()==origHash
  print('PASS recovery in fresh context, create newly keyed backup; old backup unchanged')
  c3.close()
  c4,reread=fresh()
  vault(reread);inspect(reread,second,pword)
  expect(reread.get_by_role('alert')).to_contain_text('Could not authenticate',timeout=30000)
  inspect(reread,second,recovery,'recovery')
  expect(reread.get_by_role('alert')).to_contain_text('Could not authenticate',timeout=30000)
  inspect(reread,second,pword2);commit(reread)
  home(reread);expect(reread.get_by_role('heading',name=unique)).to_be_visible()
  print('PASS re-encrypted recovery backup restores with new passphrase, old credentials rejected')
  reread.get_by_role('button',name='Reset demo').click()
  expect(reread.get_by_text('30 experiences',exact=True)).to_be_visible(timeout=15000)
  expect(reread.get_by_role('heading',name=unique)).not_to_be_visible()
  assert reread.evaluate('localStorage.length + sessionStorage.length')==0
  print('PASS reload discards decrypted session, no browser-storage persistence')
  c4.close()
  c5,older=fresh()
  vault(older);inspect(older,Path('src/demo/fixtures/v1-schema-007.engram-vault'),'fictional golden backup passphrase');commit(older)
  older.get_by_role('link',name='Import',exact=False).click()
  expect(older.get_by_text('fictional-note.txt',exact=True)).to_be_visible()
  print('PASS backup file from the first vault build restores')
  c5.close()
  m=b.new_context(offline=True,viewport={'width':390,'height':844},is_mobile=True,device_scale_factor=1,has_touch=True)
  mobile=m.new_page();mobile.on('pageerror',lambda e:errors.append(str(e)));mobile.on('request',lambda r:network.append(r.url) if r.url.startswith(('http:','https:')) else None)
  mobile.goto(file.as_uri());expect(mobile.get_by_role('heading',name='A life in context')).to_be_visible(timeout=15000)
  vault(mobile);assert mobile.evaluate('document.documentElement.scrollWidth<=innerWidth')
  mobile.screenshot(path='Engram-Vault-Mobile.png')
  m.close()
  print('PASS mobile vault navigation/layout in offline browser')
  assert not network,network
  assert not errors,errors
  print('PASS zero outbound HTTP and uncaught JS errors')
  b.close()
if __name__=='__main__':run()
