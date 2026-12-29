import fs from 'node:fs';
import path from 'node:path';
const dir=path.resolve('dist-demo');
let html=fs.readFileSync(path.join(dir,'demo.html'),'utf8');
html=html.replace('<meta charset="UTF-8">','<meta charset="UTF-8">\n<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'wasm-unsafe-eval\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\';">');
let scriptCount=0, styleCount=0;
html=html.replace(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g,(_,src)=>{
  scriptCount++;
  const js=fs.readFileSync(path.join(dir,src.replace(/^\//,'')),'utf8').replace(/<\/script/ig,'<\\/script');
  return '<script type="module">'+js+'</script>';
});
html=html.replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,(_,src)=>{
  styleCount++;
  return '<style>'+fs.readFileSync(path.join(dir,src.replace(/^\//,'')),'utf8')+'</style>';
});
if(scriptCount!==1||styleCount!==1)throw new Error('Expected one inline script and stylesheet');
if(/<script[^>]*\bsrc=/.test(html)||/<link[^>]*rel="stylesheet"/.test(html))throw new Error('Unexpected external scripts/styles');
fs.writeFileSync(path.resolve('Engram-Cloud-Test-Sandbox.html'),html);
console.log('Engram-Cloud-Test-Sandbox.html:',Buffer.byteLength(html),'bytes');
