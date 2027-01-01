#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {scanProject} from './scan.mjs';
import {renderReport} from './report.mjs';
const HELP='GameDoctor v0.1\n\nUsage: node src/cli.mjs <project-folder> [--out <folder>] [--runtime <json>] [--model-mb <n>] [--texture-mb <n>] [--texture-side <n>] [--triangles <n>] [--code-mb <n>] [--fail-on error|warning]\n\nBy default, writes report.html and report.json into ./gamedoctor-report. Never modifies source assets. Network-free.';
const mapping={'--model-mb':'modelMB','--texture-mb':'textureMB','--texture-side':'textureSide','--triangles':'triangles','--code-mb':'codeMB'};
async function main(){
  const args=process.argv.slice(2);
  if(!args.length||args.includes('--help')||args.includes('-h')){console.log(HELP);return}
  if(args.includes('--version')){console.log('0.1.0');return}
  let root=null,out=path.resolve('gamedoctor-report'),runtime=null,failOn=null;const config={};
  for(let i=0;i<args.length;i++){
    const k=args[i];
    if(!k.startsWith('-')){if(root!==null)throw new Error('Specify one project folder');root=k;continue}
    if(!['--out','--runtime','--fail-on',...Object.keys(mapping)].includes(k))throw new Error('Unknown option '+k);
    const val=args[++i];if(!val||val.startsWith('--'))throw new Error('Missing value for '+k);
    if(k==='--out')out=path.resolve(val);
    else if(k==='--runtime')runtime=val;
    else if(k==='--fail-on'){if(!['error','warning'].includes(val))throw new Error('Invalid --fail-on');failOn=val}
    else{const n=Number(val);if(!Number.isFinite(n)||n<=0)throw new Error('Invalid positive number for '+k);config[mapping[k]]=n}
  }
  if(!root)throw new Error('Specify a project folder');
  // Avoid accidentally skipping the whole project or overwriting an existing game's report files.
  const source=await fs.realpath(path.resolve(root));
  const relative=path.relative(out,source);
  if(!relative||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))throw new Error('Output folder must not be the project or its parent');
  const report=await scanProject(source,{...config,out});
  if(runtime){
    const stat=await fs.stat(runtime);if(stat.size>4*1024*1024)throw new Error('Runtime file too large');
    const data=JSON.parse(await fs.readFile(runtime,'utf8'));
    if(data.kind!=='gamedoctor-runtime'||data.schemaVersion!==1||!data.timing||!Number.isFinite(data.timing.averageFPS))throw new Error('Invalid GameDoctor runtime JSON');
    report.runtime=data;
  }
  await fs.mkdir(out,{recursive:true});
  const actualOut=await fs.realpath(out);
  const check=path.relative(actualOut,source);
  if(!check||(!check.startsWith('..'+path.sep)&&check!=='..'&&!path.isAbsolute(check)))throw new Error('Output resolves to the project or its parent');
  // Refuse to follow symlinks at report destinations.
  for(const name of ['report.html','report.json']){
    const dst=path.join(out,name);
    try {const st=await fs.lstat(dst);if(!st.isFile()||st.isSymbolicLink())throw new Error('Unsafe report output: '+name);
      const prefix=(await fs.readFile(dst,'utf8')).slice(0,1024);
      if(name.endsWith('.html')?!prefix.includes('<title>GameDoctor · '):!prefix.includes('"schemaVersion": 1'))throw new Error('Refusing to overwrite a non-GameDoctor file: '+name)} catch(e){if(e.code!=='ENOENT')throw e}
  }
  await fs.writeFile(path.join(out,'report.html'),renderReport(report),'utf8');
  await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2),'utf8');
  console.log('GameDoctor | '+report.project+' | '+report.summary.files+' files | '+report.summary.errors+' errors, '+report.summary.warnings+' warnings');
  console.log('HTML: '+path.join(out,'report.html')+'\nJSON: '+path.join(out,'report.json'));
  if((failOn==='error'&&report.summary.errors)||(failOn==='warning'&&(report.summary.errors||report.summary.warnings)))process.exitCode=2;
}
main().catch(e=>{console.error('GameDoctor: '+e.message);process.exitCode=1});
