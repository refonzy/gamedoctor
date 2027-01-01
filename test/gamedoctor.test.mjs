import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {scanProject,gltfTriangles,readModel,references,textureSize} from '../src/scan.mjs';
import {renderReport} from '../src/report.mjs';
import {summarizeFrames,measureGame} from '../src/probe.mjs';
async function temp(t){const p=await fs.mkdtemp(path.join(os.tmpdir(),'gd-test-'));t.after(()=>fs.rm(p,{recursive:true,force:true}));return p}
function glb(doc){
  let json=Buffer.from(JSON.stringify(doc));const padded=Buffer.alloc(Math.ceil(json.length/4)*4,32);json.copy(padded);
  const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(20+padded.length,8);header.writeUInt32LE(padded.length,12);header.writeUInt32LE(0x4e4f534a,16);return Buffer.concat([header,padded]);
}
const model={asset:{version:'2.0'},accessors:[{count:600000}],meshes:[{primitives:[{attributes:{POSITION:0}}]}]};
test('triangle counts support indexed, unindexed, strips and fans',()=>{const d={accessors:[{count:12},{count:5}],meshes:[{primitives:[{indices:0},{mode:5,attributes:{POSITION:1}},{mode:6,indices:1},{mode:1,indices:0},{indices:42}]}]};assert.deepEqual(gltfTriangles(d),{triangles:10,primitives:5,unknown:1,meshCount:1,materialCount:0,embeddedImageCount:0})});
test('GLB header parser rejects truncated content',async t=>{const d=await temp(t);const p=path.join(d,'valid.glb');await fs.writeFile(p,glb(model));assert.deepEqual(await readModel(p),model);await fs.writeFile(p,Buffer.from('glTF'));await assert.rejects(readModel(p),/Invalid GLB/)});
test('PNG headers and dimensions',async t=>{const d=await temp(t),p=path.join(d,'atlas.png'),b=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);b.write('IHDR',12);b.writeUInt32BE(8192,16);b.writeUInt32BE(4096,20);await fs.writeFile(p,b);assert.deepEqual(await textureSize(p),{width:8192,height:4096})});
test('literal references',()=>{assert.deepEqual(new Set(references('<img src="assets/a.png"><script>loader.load("./b.glb"); import x from "./c.js"; fetch("https://example.com/x.json")</script>')),new Set(['assets/a.png','./b.glb','./c.js','https://example.com/x.json']))});
test('unquoted css url() references, ignoring variables and data URIs',()=>{assert.deepEqual(new Set(references('a{background:url(./assets/ground.png)}b{background:url( sky.png?v=1#x )}c{background:url(var(--img))}d{background:url(data:image/png;base64,AAAA)}')),new Set(['./assets/ground.png','sky.png?v=1#x']))});
test('project scan detects missing and case mismatch, ignores dependencies and symlinks',async t=>{
  const d=await temp(t);await fs.mkdir(path.join(d,'assets'));await fs.mkdir(path.join(d,'node_modules'));await fs.writeFile(path.join(d,'index.html'),'<img src="assets/Tree.png"><script>loader.load("./assets/absent.glb"); fetch("https://example.com/data.json")</script>');await fs.writeFile(path.join(d,'assets','tree.png'),'x');await fs.writeFile(path.join(d,'assets','mesh.glb'),glb(model));await fs.writeFile(path.join(d,'assets','invalid.glb'),'bad');await fs.writeFile(path.join(d,'node_modules','ignore.js'),'fetch("./lost.png")');await fs.symlink('/tmp',path.join(d,'outside'));const r=await scanProject(d);
  assert.equal(r.summary.files,4);assert.equal(r.summary.errors,1);assert(r.findings.some(x=>x.code==='CASE_MISMATCH'));assert(r.findings.some(x=>x.code==='MISSING_REFERENCE'&&x.message.includes('absent.glb')));assert(r.findings.some(x=>x.code==='HIGH_POLYGONS'));assert(!r.findings.some(x=>x.message.includes('example.com')));assert(!r.findings.some(x=>x.file.includes('node_modules')));
});
test('glTF external resource absence is an error',async t=>{const d=await temp(t);await fs.writeFile(path.join(d,'scene.gltf'),JSON.stringify({asset:{version:'2.0'},buffers:[{uri:'mesh.bin',byteLength:30}],images:[{uri:'data:image/png;base64,xxx'}]}));const r=await scanProject(d);assert.equal(r.summary.errors,1);assert(r.findings[0].message.includes('mesh.bin'))});
test('HTML report escapes malicious filenames and messages',()=>{const r={project:'<img src=x onerror=alert(1)>',createdAt:'now',summary:{files:1,bytes:1,assetCount:0,errors:0,warnings:1,sizeByType:{code:1}},findings:[{file:'<script>',message:'<script>alert(1)</script>',recommendation:'test',severity:'warning',code:'x'}],largest:[],models:[],textures:[]};const h=renderReport(r);assert(!h.includes('<script>alert(1)'));assert(h.includes('&lt;script&gt;alert(1)'));assert(h.includes('No runtime measurement imported'))});
test('frame summary uses elapsed time and percentiles',()=>{let r=summarizeFrames([10,10,20,60,0,NaN]);assert.equal(r.averageFPS,40);assert.equal(r.p95FrameMs,60);assert.equal(r.slowFramesOver50ms,1);assert.equal(summarizeFrames([]),null)});
test('browser probe runs with deterministic simulated rAF and optional heap',async t=>{
  const originals={};for(const k of ['window','document','requestAnimationFrame','cancelAnimationFrame','navigator','innerWidth','innerHeight'])originals[k]=Object.getOwnPropertyDescriptor(globalThis,k);
  t.after(()=>{for(const [k,v] of Object.entries(originals)){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]}});
  let ms=0;const eventTarget=new EventTarget();eventTarget.visibilityState='visible';
  for(const [k,v] of Object.entries({window:{devicePixelRatio:1},document:eventTarget,requestAnimationFrame:cb=>setImmediate(()=>{ms+=20;cb(ms)}),cancelAnimationFrame:clearImmediate,navigator:{userAgent:'test'},innerWidth:800,innerHeight:600}))Object.defineProperty(globalThis,k,{value:v,configurable:true});
  const r=await measureGame({seconds:1,renderer:{info:{render:{calls:3,triangles:42},memory:{geometries:2,textures:1}}}});
  assert.equal(r.timing.averageFPS,50);assert.equal(r.renderer.triangles,42);assert.equal(r.heap.startBytes,null);
});
test('CLI produces HTML and JSON and returns CI code 2 for findings',async t=>{
  const d=await temp(t);const source=path.join(d,'project'),out=path.join(d,'reports');await fs.mkdir(source);await fs.writeFile(path.join(source,'index.html'),'<img src="missing.png">');
  const cli=path.resolve('src/cli.mjs');const p=spawnSync(process.execPath,[cli,source,'--out',out,'--fail-on','warning'],{encoding:'utf8'});assert.equal(p.status,2,p.stderr);const report=JSON.parse(await fs.readFile(path.join(out,'report.json'),'utf8'));assert.equal(report.summary.warnings,1);assert((await fs.readFile(path.join(out,'report.html'),'utf8')).includes('missing.png'));assert.equal(await fs.readFile(path.join(source,'index.html'),'utf8'),'<img src="missing.png">');
});
test('CLI refuses overwriting unrelated report file',async t=>{
  const d=await temp(t),source=path.join(d,'project'),out=path.join(d,'reports');await fs.mkdir(source);await fs.mkdir(out);await fs.writeFile(path.join(out,'report.html'),'private data');
  const p=spawnSync(process.execPath,[path.resolve('src/cli.mjs'),source,'--out',out],{encoding:'utf8'});assert.equal(p.status,1);assert.equal(await fs.readFile(path.join(out,'report.html'),'utf8'),'private data');
});
