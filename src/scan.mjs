import fs from 'node:fs/promises';
import path from 'node:path';

const MB = 1024 * 1024;
const modelExt = new Set(['.glb','.gltf','.obj','.fbx','.dae','.stl']);
const imageExt = new Set(['.png','.jpg','.jpeg','.webp','.avif','.ktx2','.dds','.hdr','.tga','.gif','.svg']);
const audioExt = new Set(['.mp3','.wav','.ogg','.m4a','.flac']);
const codeExt = new Set(['.html','.htm','.js','.mjs','.cjs','.ts','.tsx','.jsx','.css']);
const checkExt = new Set([...modelExt,...imageExt,...audioExt,...codeExt,'.json','.bin','.wasm','.woff','.woff2','.mp4']);
const excludes = new Set(['node_modules','.git','.next','.cache','coverage','gamedoctor-report','.venv']);
const rel = (root, file) => path.relative(root,file).split(path.sep).join('/');
function inRoot(root, file) {const r=path.relative(root,file);return r!== '..' && !r.startsWith('..'+path.sep) && !path.isAbsolute(r)}
function typeOf(file) {
  const e=path.extname(file).toLowerCase();
  return modelExt.has(e)?'model':imageExt.has(e)?'texture':audioExt.has(e)?'audio':codeExt.has(e)?'code':'other';
}
export function gltfTriangles(doc) {
  let triangles=0, primitives=0, unknown=0;
  for (const mesh of Array.isArray(doc.meshes)?doc.meshes:[]) {
    for (const p of Array.isArray(mesh.primitives)?mesh.primitives:[]) {
      primitives++;
      const mode=p.mode ?? 4;
      const idx=p.indices ?? p.attributes?.POSITION;
      const n=doc.accessors?.[idx]?.count;
      if (!Number.isSafeInteger(n)||n<0){unknown++;continue}
      if(mode===4)triangles+=Math.floor(n/3);
      else if(mode===5||mode===6)triangles+=Math.max(0,n-2);
    }
  }
  return {triangles,primitives,unknown,meshCount:Array.isArray(doc.meshes)?doc.meshes.length:0,materialCount:Array.isArray(doc.materials)?doc.materials.length:0,embeddedImageCount:Array.isArray(doc.images)?doc.images.filter(x=>x.bufferView!==undefined||String(x.uri||'').startsWith('data:')).length:0};
}
export async function readModel(file,limit=16*MB) {
  const st=await fs.stat(file);
  if (path.extname(file).toLowerCase()==='.gltf') {
    if(st.size>limit)throw new Error('glTF JSON exceeds inspection limit');
    const doc=JSON.parse(await fs.readFile(file,'utf8'));
    if(!doc.asset?.version?.startsWith('2'))throw new Error('Expected glTF 2.x');
    return doc;
  }
  const h=await fs.open(file,'r');
  try {
    const head=Buffer.alloc(20);
    const {bytesRead}=await h.read(head,0,20,0);
    if(bytesRead!==20||head.toString('ascii',0,4)!=='glTF'||head.readUInt32LE(4)!==2||head.readUInt32LE(8)!==st.size||head.readUInt32LE(16)!==0x4E4F534A)throw new Error('Invalid GLB 2.0 header');
    const length=head.readUInt32LE(12);
    if(length>limit||length>st.size-20)throw new Error('Invalid or oversized GLB JSON chunk');
    const bytes=Buffer.alloc(length);const result=await h.read(bytes,0,length,20);
    if(result.bytesRead!==length)throw new Error('Truncated GLB JSON');
    const doc=JSON.parse(bytes.toString('utf8').trim());
    if(!doc.asset?.version?.startsWith('2'))throw new Error('Expected glTF 2.x JSON');
    return doc;
  } finally {await h.close()}
}
export async function textureSize(file) {
  const h=await fs.open(file,'r');
  try{
    const b=Buffer.alloc(128*1024);const {bytesRead:n}=await h.read(b,0,b.length,0);
    if(n>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.toString('ascii',12,16)==='IHDR')return {width:b.readUInt32BE(16),height:b.readUInt32BE(20)};
    if(n>=28&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
      const kind=b.toString('ascii',12,16);
      if(kind==='VP8X'&&n>=30)return {width:b.readUIntLE(24,3)+1,height:b.readUIntLE(27,3)+1};
      if(kind==='VP8L'&&b[20]===0x2f){const bits=b.readUInt32LE(21);return {width:(bits&0x3fff)+1,height:((bits>>>14)&0x3fff)+1}}
      if(kind==='VP8 '&&n>=30&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a)return {width:b.readUInt16LE(26)&0x3fff,height:b.readUInt16LE(28)&0x3fff};
    }
    if(n>=4&&b[0]===255&&b[1]===216){
      let i=2;
      while(i+4<n&&b[i]===255){
        while(i<n&&b[i]===255)i++;
        const marker=b[i++];
        if(marker===0xda||marker===0xd9)break;
        if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
        if(i+2>n)break;const size=b.readUInt16BE(i);
        if(size<2||i+size>n)break;
        if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&size>=7)return {width:b.readUInt16BE(i+5),height:b.readUInt16BE(i+3)};
        i+=size;
      }
    }
    return null;
  }finally{await h.close()}
}
// Static reference heuristics, not a full JavaScript parser or bundler resolver.
export function references(source) {
  const found=new Set();
  const attrs=/(?:src|href|poster)\s*=\s*["']([^"'<>\n]+)["']/gi;
  const calls=/(?:\b(?:load|loadAsync|fetch|importScripts|import|new\s+Audio)\s*\(\s*|\bfrom\s*|\bimport\s+|\burl\(\s*)["']([^"'\n]+)["']/g;
  const cssUrls=/\burl\(\s*(?!var\(|data:)([^"'\s)]+)\s*\)/gi;
  const assets=/["']((?:\.{1,2}\/|\/|assets\/|models\/|textures\/|audio\/)[^"'\n<>]+)["']/g;
  for(const re of [attrs,calls,cssUrls,assets])for(const match of source.matchAll(re))found.add(match[1]);
  return [...found];
}
function target(root, file, ref) {
  if(typeof ref!=='string'||!ref||/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(ref)||ref.includes('$'+'{')||ref.includes('*'))return null;
  let clean=ref.split(/[?#]/)[0];
  try {clean=decodeURIComponent(clean)} catch{return null}
  if(!checkExt.has(path.extname(clean).toLowerCase()))return null;
  if(clean.includes('\0')||clean.includes('\\')) return null;
  const absolute=path.resolve(clean.startsWith('/')?root:path.dirname(file),clean.replace(/^\//,''));
  return inRoot(root,absolute)?absolute:null;
}
export async function scanProject(root, config={}) {
  root=path.resolve(root);const st=await fs.stat(root);
  if(!st.isDirectory())throw new Error('Project path must be a folder');
  const budget={modelMB:config.modelMB??12,textureMB:config.textureMB??4,textureSide:config.textureSide??4096,triangles:config.triangles??150000,codeMB:config.codeMB??3};
  const findings=[],files=[],models=[],textures=[];
  function finding(severity,code,file,message,recommendation){findings.push({severity,code,file:rel(root,file),message,recommendation})}
  const maxFiles=config.maxFiles??30000,maxTextBytes=8*MB;
  const out=config.out?path.resolve(config.out):null;
  let capped=false;
  async function walk(dir){
    if(capped)return;
    let entries;
    try{entries=await fs.readdir(dir,{withFileTypes:true})}catch(e){finding('warning','UNREADABLE',dir,'Cannot read folder','Check folder access.');return}
    entries.sort((a,b)=>a.name.localeCompare(b.name));
    for(const entry of entries){
      if(capped)return;
      const file=path.join(dir,entry.name);
      if(entry.isSymbolicLink()||excludes.has(entry.name)||file===out||entry.name.startsWith('.'))continue;
      if(entry.isDirectory()){await walk(file);continue}
      if(!entry.isFile())continue;
      if(files.length>=maxFiles){capped=true;return}
      try{const info=await fs.stat(file);files.push({file,relative:rel(root,file),bytes:info.size,type:typeOf(file)})}catch{finding('warning','UNREADABLE',file,'Cannot stat file','Check file access.')}
    }
  }
  await walk(root);
  if(capped)finding('warning','SCAN_LIMIT',root,'File count limit reached; report is partial','Scan a narrower build folder.');
  const paths=new Set(files.map(f=>f.file));const folded=new Set(files.map(f=>f.file.toLowerCase()));
  const missingSet=new Set();
  function checkRefs(file, refs, confidence){
    for(const ref of refs){
      const resolved=target(root,file,ref);
      if(!resolved||paths.has(resolved))continue;
      const key=file+'|'+ref;if(missingSet.has(key))continue;missingSet.add(key);
      const caseMismatch=folded.has(resolved.toLowerCase());
      finding(confidence==='model'?'error':'warning',caseMismatch?'CASE_MISMATCH':'MISSING_REFERENCE',file,
        (caseMismatch?'Path capitalization differs: ':'Unresolved local reference: ')+ref,
        confidence==='model'?'Restore or update the glTF resource path.':'Check the path, public folder and build configuration; dynamic bases and aliases may produce false positives.');
    }
  }
  for(const f of files){
    const {file,bytes,type}=f,e=path.extname(file).toLowerCase();
    const sizeMB=bytes/MB;
    if(type==='model'){
      if(sizeMB>budget.modelMB)finding('warning','LARGE_MODEL',file,'Model is '+sizeMB.toFixed(1)+' MiB','Review mesh simplification, meshopt/Draco compression and LOD; measure visual quality.');
      if(e==='.glb'||e==='.gltf'){
        try{const doc=await readModel(file);const m=gltfTriangles(doc);models.push({file:f.relative,bytes,...m});
          if(m.triangles>budget.triangles)finding('warning','HIGH_POLYGONS',file,'Approx. '+m.triangles.toLocaleString('en-US')+' stored triangles','Use decimated LODs for distant objects; compare quality and draw calls.');
          checkRefs(file,[...(Array.isArray(doc.buffers)?doc.buffers:[]),...(Array.isArray(doc.images)?doc.images:[])].map(x=>x.uri).filter(Boolean),'model');
        }catch(err){finding('error','MODEL_PARSE',file,String(err.message).slice(0,250),'Validate the glTF/GLB export and re-export if needed.')}
      }
    }
    if(type==='texture'){
      if(sizeMB>budget.textureMB)finding('warning','LARGE_TEXTURE_FILE',file,'Texture is '+sizeMB.toFixed(1)+' MiB','Resize for target use; consider KTX2/Basis or WebP.');
      try{const d=await textureSize(file);if(d&&d.width&&d.height){
        const rgba8Bytes=d.width*d.height*4;
        textures.push({file:f.relative,bytes,...d,rgba8Bytes});
        if(Math.max(d.width,d.height)>budget.textureSide)finding('warning','TEXTURE_DIMENSIONS',file,d.width+' × '+d.height+' pixels (~'+(rgba8Bytes/MB).toFixed(1)+' MiB uncompressed RGBA8)','Consider smaller variants or GPU-compressed formats.');
      }}catch{finding('warning','TEXTURE_READ',file,'Unable to inspect texture header','Check whether the file is intact.')}
    }
    if(type==='code'){
      if(sizeMB>budget.codeMB)finding('warning','LARGE_CODE',file,'Source/bundle is '+sizeMB.toFixed(1)+' MiB','Review bundled assets and split optional code; check actual transfer size.');
      if(bytes<=maxTextBytes){try{checkRefs(file,references(await fs.readFile(file,'utf8')),'source')}catch{finding('warning','SOURCE_READ',file,'Source could not be inspected','Check permissions.')}}else finding('info','SOURCE_SKIPPED',file,'Source exceeds 8 MiB reference scanning limit','Scan unbundled source for better reference coverage.');
    }
  }
  const sizeByType={};for(const f of files){sizeByType[f.type]=(sizeByType[f.type]||0)+f.bytes}
  const sorted=files.slice().sort((a,b)=>b.bytes-a.bytes);
  return {schemaVersion:1,project:path.basename(root),createdAt:new Date().toISOString(),budget,partial:capped,summary:{files:files.length,bytes:files.reduce((s,f)=>s+f.bytes,0),assetCount:files.filter(f=>['model','texture','audio'].includes(f.type)).length,errors:findings.filter(f=>f.severity==='error').length,warnings:findings.filter(f=>f.severity==='warning').length,info:findings.filter(f=>f.severity==='info').length,sizeByType},largest:sorted.slice(0,30).map(({relative:file,bytes,type})=>({file,bytes,type})),models,textures,findings};
}
