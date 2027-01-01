const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
(async()=>{
 const html=fs.readFileSync('docs/index.html','utf8'); const elements={}; for(const m of html.matchAll(/id="([^"]+)"/g)){elements[m[1]]={value:'',innerHTML:'',textContent:'',hidden:false,disabled:false,style:{},click(){this.onclick?.()}}}for(const [k,n] of Object.entries({modelMB:12,textureMB:4,textureSide:4096,triangles:150000,codeMB:3,severity:'all'}))elements[k].value=String(n);
 const context=vm.createContext({console,File:require('node:buffer').File,Blob,URL,TextDecoder,DataView,Uint8Array,setTimeout,document:{getElementById(id){assert(elements[id],'Missing element '+id);return elements[id]},createElement(){return {click(){}}}},window:{print(){}}});
 for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(m[1],context);
 await vm.runInContext('start(demoFiles())',context);assert.equal(elements.results.hidden,false);assert(elements.findings.innerHTML.includes('MISSING_REFERENCE'));assert(elements.findings.innerHTML.includes('HIGH_POLYGONS'));assert(elements.metrics.innerHTML.includes('Warnings'));
 const fixt='examples/audit-fixture';function all(p){return fs.readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?all(path.join(p,e.name)):[path.join(p,e.name)])}
 const files=all(fixt).map(p=>{const f=new (require('node:buffer').File)([fs.readFileSync(p)],path.basename(p));Object.defineProperty(f,'webkitRelativePath',{value:'audit-fixture/'+path.relative(fixt,p)});return f});
 context.fixture=files;
 const result=await vm.runInContext('start(fixture).then(()=>report)',context);
 assert.equal(result.files,5);assert.equal(result.findings.filter(f=>f.severity==='warning').length,2);assert.equal(result.models[0].triangles,1);assert.equal(result.textures[0].width,4097);
 elements.severity.value='error';vm.runInContext('renderIssues()',context);assert(elements.findings.innerHTML.includes('No matching findings'));
 const bad=new (require('node:buffer').File)(['glTF'],'bad.glb');Object.defineProperty(bad,'webkitRelativePath',{value:'bad/bad.glb'});context.bad=[bad];const b=await vm.runInContext('start(bad).then(()=>report)',context);assert(b.findings.some(x=>x.code==='MODEL_PARSE'&&x.severity==='error'));
 const malicious=new (require('node:buffer').File)(['<img src="./missing.png">'],'<img x>.html');Object.defineProperty(malicious,'webkitRelativePath',{value:'x/<img x>.html'});context.malicious=[malicious];elements.severity.value='all';await vm.runInContext('start(malicious)',context);assert(!elements.findings.innerHTML.includes('<img x>'));assert(elements.findings.innerHTML.includes('&lt;img x&gt;'));assert(!/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/.test(html.replace(/\/\*.*?\*\//gs,'')));
 console.log('PASS: demo scan, fixture 5 files / 2 warnings, GLB triangle, texture dimensions, filter, malformed GLB, HTML escaping, standalone no network calls.');
})().catch(e=>{console.error(e);process.exitCode=1});
