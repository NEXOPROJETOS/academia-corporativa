'use strict';
// Mock the HTMLMediaElement and storage; never access production.
const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const dir=path.join(__dirname,'../assets/js/index');
const learner=fs.readFileSync(path.join(dir,'learner.js'),'utf8');
const helpers=fs.readFileSync(path.join(dir,'helpers.js'),'utf8');
const mediaCode=learner.slice(learner.indexOf('function videoFeedback('),learner.indexOf('// Conclui a aula'));
const ytCode=learner.slice(learner.indexOf('function ytId('),learner.indexOf('const ANNOUNCEMENT_CATEGORIES'));
const rangeCode=helpers.slice(helpers.indexOf('function addRange('),helpers.indexOf('// Apaga um curso'));
const libraryCode=learner.slice(learner.indexOf('VIEWS.videos ='),learner.indexOf('// ---------- PÁGINA DO CURSO'));
const finishCode=learner.slice(learner.indexOf('const finishingLessons ='),learner.indexOf('ACTIONS.lesson ='));
function fixture({type='video',url='',enrolled=true,locked=false,failed=false,delayed=false,position=0,minWatchPct=90}={}){
  const events=new Map(), calls=[], nodes={}, notices=[], timers=new Set();
  let release, player, now=0;
  class FakeVideo {
    constructor(){Object.assign(this,{dataset:{lesson:'12'},duration:10,currentTime:0,paused:true,seeking:false,ended:false,playbackRate:1,readyState:0,error:null});}
    addEventListener(k,fn){if(!events.has(k))events.set(k,new Set());events.get(k).add(fn)}
    removeEventListener(k,fn){events.get(k)?.delete(fn)}
    emit(k){for(const fn of events.get(k)||[])fn()}
    set src(value){assert.ok(events.get('loadedmetadata')?.size,'listeners before src');this._src=value}
    get src(){return this._src}
    load(){}
    pause(){this.paused=true;this.emit('pause')}
    removeAttribute(k){if(k==='src')this._src=undefined}
  }
  player=new FakeVideo();
  for (const id of ['video-status','video-message','video-retry'])nodes[id]={hidden:false,textContent:''};
  const l={id:12,courseId:10,type,filePath:type==='video'?'10/12/test.mp4':null,url,title:'Aula',position:1,duration:1}, c={id:10,title:'Curso',sequential:locked};
  const sandbox={
    URL, Date:{now:()=>now}, LOCAL_MODE:false, backend:{storage:{from:bucket=>({createSignedUrl:async path=>{
      calls.push([bucket,path]);if(delayed)await new Promise(resolve=>release=resolve);
      return failed?{error:{message:'arquivo ausente'}}:{data:{signedUrl:'https://files.example.invalid/test.mp4'}}
    }})}}, S:{watch:{'1:12':{pos:position,dur:10,ranges:[]}},settings:{minWatchPct},lessons:[l]}, O:{context:{organizationId:'A',unitId:'U',sectorId:'X'}},
    $:id=>id==='player'?player:nodes[id], lesson:id=>Number(id)===12?l:null, course:()=>c, lessonsOf:()=>[l], me:()=>({id:1}), isStaff:()=>false,isEnrolled:()=>enrolled,lockedLesson:()=>locked,
    isDone:()=>calls.some(x=>x==='complete_lesson'),rpc:async name=>{calls.push(name);return {}},save:()=>calls.push('save'),toast:msg=>notices.push(msg),
    sameScope:(a,b)=>['organizationId','unitId','sectorId'].every(k=>a[k]===b[k]), setTimeout:fn=>{timers.add(fn);return fn},clearTimeout:fn=>timers.delete(fn),
    ACTIONS:{},VIEWS:{},app:{innerHTML:''},esc:String,fmtDur:String,fail:msg=>{throw Error(msg)},location:{hash:'#/videos'},go:h=>calls.push(h), tag:()=>'',renderChrome(){},document:{querySelector:()=>null},courseProg:()=>({pct:100,done:1,total:1})
  };
  const ctx=vm.createContext(sandbox);
  const run=s=>vm.runInContext(s,ctx);
  run('let mediaController=null;function stopMedia(){const p=mediaController;mediaController=null;p?.dispose()} let curCourse=null,curLesson=null,courseTab="aulas";'+ytCode+rangeCode+mediaCode+libraryCode+finishCode);
  return {run,calls,notices,nodes,events,player,release:()=>release?.(),removePlayer:()=>player=null,tick:(seconds)=>{now+=seconds*1000;player.currentTime+=seconds;player.emit('timeupdate')},range:()=>run("covered(S.watch['1:12'].ranges)")};
}
test('YouTube parser accepts supported URL forms and rejects deceptive hosts',()=>{
  const f=fixture();
  for(const url of ['https://www.youtube.com/watch?list=abc&v=ZW_15MSocVs','https://youtu.be/ZW_15MSocVs?t=2','https://youtube.com/shorts/ZW_15MSocVs','https://m.youtube.com/live/ZW_15MSocVs','https://www.youtube-nocookie.com/embed/ZW_15MSocVs'])assert.equal(f.run('ytId('+JSON.stringify(url)+')'),'ZW_15MSocVs');
  for(const url of ['https://youtube.com.evil.invalid/watch?v=ZW_15MSocVs','https://evil.invalid/?v=ZW_15MSocVs','javascript:alert(1)','https://youtube.com/watch?v=too-short'])assert.equal(f.run('ytId('+JSON.stringify(url)+')'),'');
});
test('direct video uses HTTPS and rejects untrusted schemes and embedded credentials',()=>{
  const f=fixture({type:'link',url:'https://files.example.invalid/video.mp4'});
  assert.equal(f.run("safeVideoURL('http://example.invalid/v.mp4')"),'');
  assert.equal(f.run("safeVideoURL('https://user:pass@example.invalid/v.mp4')"),'');
  assert.equal(f.run("safeVideoURL('javascript:alert(1)')"),'');
  return f.run('setupMedia()').then(()=>{assert.equal(f.player.src,'https://files.example.invalid/video.mp4');assert.equal(f.calls.length,0)});
});
test('player requests only the selected private video and restores metadata position',async()=>{
  const f=fixture({position:3});await f.run('setupMedia()');assert.deepEqual(f.calls,[['course-videos','10/12/test.mp4']]);f.player.emit('loadedmetadata');assert.equal(f.player.currentTime,3);assert.equal(f.nodes['video-status'].hidden,true);
});
test('playing time counts, paused time and jumps do not',async()=>{
  const f=fixture();await f.run('setupMedia()');f.player.emit('loadedmetadata');f.player.paused=false;f.player.emit('playing');f.tick(1);f.tick(1);assert.equal(f.range(),2);
  f.player.pause();f.tick(2);assert.equal(f.range(),2);
  f.player.seeking=true;f.player.emit('seeking');f.player.currentTime=9;f.player.emit('timeupdate');f.player.seeking=false;f.player.emit('seeked');assert.equal(f.range(),2);
  assert.ok(!f.calls.includes('complete_lesson'));
});
test('threshold completion only once; repeated timeupdates do not duplicate completion',async()=>{
  const f=fixture({minWatchPct:50});await f.run('setupMedia()');f.player.emit('loadedmetadata');f.player.paused=false;f.player.emit('playing');for(let i=0;i<7;i++)f.tick(1);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(f.calls.filter(x=>x==='complete_lesson').length,1);
});
test('private file access failure provides visible feedback and retry without duplicate listeners',async()=>{
  const f=fixture({failed:true});await f.run('setupMedia()');assert.match(f.nodes['video-message'].textContent,/Não foi possível acessar/);assert.equal(f.nodes['video-retry'].hidden,false);
  await f.run("ACTIONS['retry-video']()");assert.equal(f.events.get('loadedmetadata').size,1);assert.equal(f.calls.filter(Array.isArray).length,2);
});
test('browser codec and network failures display actionable feedback',async()=>{
  const f=fixture();await f.run('setupMedia()');f.player.error={code:4};f.player.emit('error');assert.match(f.nodes['video-message'].textContent,/MP4/);
  f.player.error={code:2};f.player.emit('error');assert.match(f.nodes['video-message'].textContent,/conexão/);
});
test('delayed signed URL cannot attach after navigation or scope change',async()=>{
  const f=fixture({delayed:true});const p=f.run('setupMedia()');f.run("O.context.organizationId='B'; stopMedia()");f.release();await p;assert.equal(f.player.src,undefined);assert.equal(f.events.get('loadedmetadata').size,0);
});
test('videos outside enrollment or sequential gate cannot be opened or signed',async()=>{
  const f=fixture({enrolled:false});await f.run('setupMedia()');assert.equal(f.calls.length,0);assert.throws(()=>f.run("ACTIONS['watch-video']({id:12})"),/não está disponível/);f.run('VIEWS.videos()');assert.match(f.run('app.innerHTML'),/Nenhum vídeo/);
  const g=fixture({locked:true});await g.run('setupMedia()');assert.equal(g.calls.length,0);assert.throws(()=>g.run("ACTIONS['watch-video']({id:12})"),/aula anterior/);g.run('VIEWS.videos()');assert.match(g.run('app.innerHTML'),/data-id="12" disabled/);
});
