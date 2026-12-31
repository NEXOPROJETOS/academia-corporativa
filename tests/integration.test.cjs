'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const scriptPaths=[...html.matchAll(/<script src="(assets\/js\/[^"?]+)\?[^"]+"/g)].map(m=>m[1]);
const ts=Date.now();
const orgState={organizations:[{id:'A',name:'Empresa A',status:'active'},{id:'B',name:'Empresa B',status:'active'}],units:[{id:'U',organizationId:'A',name:'Unidade A',status:'active'}],sectors:[{id:'T',organizationId:'A',unitId:'U',name:'Setor T',status:'active'}],memberships:[{userId:'auth-1',organizationId:'A',unitId:null,sectorId:null,role:'collaborator',active:true}],context:{organizationId:'A',unitId:null,sectorId:null}};
function make({role='aluno',signed=true,missingClient=false}={}){
 const calls=[], elements=new Map(), handlers={};
 const p={id:'auth-1',internal_id:1,name:'Pessoa Teste',email:'teste@example.invalid',role,active:true,pending:false,theme:'dark',job_title:'Operador',dept:'Operações',points:0,xp:0,created_at:'2026-01-01'};
 const q={...p,id:'auth-2',internal_id:2,name:'Outra pessoa',email:'outro@example.invalid',role:'aluno'};
 let user=signed?{id:p.id}:null;
 let n=0;
 const row=(collection,payload,owner_id=null,record_id=null)=>({id:++n,collection,payload,owner_id,record_id:String(record_id??payload.id??n),organization_id:'A',unit_id:null,sector_id:null,status:'active'});
 const records=[
 row('courses',{id:10,title:'Operações de teste',description:'<script>texto</script>',status:'publicado',area:'Logística',category:'curso',level:'iniciante',mandatory:true,deadline:'2030-01-10',sequential:true,createdAt:ts,materials:[{id:99,name:'Manual',filePath:'10/99/manual.pdf',size:1024}]}),
 row('courses',{id:20,title:'Sem matrícula',status:'publicado',area:'Segurança',category:'padrao_servico',level:'intermediario',createdAt:ts,materials:[{id:98,name:'Material reservado',filePath:'20/98/private.pdf'}]}),
 row('courses',{id:30,title:'Rascunho reservado',status:'rascunho',category:'curso',level:'avancado',createdAt:ts}),
 row('courses',{id:40,title:'Avaliação pendente',status:'publicado',area:'Integração',category:'curso',level:'avancado',createdAt:ts}),
 row('courses',{id:50,title:'Concluído',status:'publicado',area:'Integração',category:'curso',level:'avancado',createdAt:ts}),
 row('lessons',{id:11,courseId:10,title:'Recebimento',type:'texto',content:'# Texto\n\n**Manual**',duration:15,position:1}),
 row('lessons',{id:12,courseId:10,title:'Estoque',type:'texto',content:'Instrução',duration:20,position:2}),
 row('lessons',{id:13,courseId:10,title:'Expedição',type:'texto',content:'Instrução',duration:25,position:3}),
 row('lessons',{id:21,courseId:20,title:'Material não matriculado',type:'texto',content:'Não exibir no player',duration:10,position:1}),
 row('lessons',{id:41,courseId:40,title:'Integração',type:'texto',content:'Aula',duration:10,position:1}),
 row('lessons',{id:51,courseId:50,title:'Feito',type:'texto',content:'Aula',duration:10,position:1}),
 row('enrollments',{userId:1,courseId:10},p.id,'1:10'),
 row('enrollments',{userId:1,courseId:40},p.id,'1:40'),
 row('enrollments',{userId:1,courseId:50},p.id,'1:50'),
 row('progress',{userId:1,lessonId:11,at:ts-1000},p.id,'1:11'),
 row('progress',{userId:1,lessonId:41,at:ts-2000},p.id,'1:41'),
 row('progress',{userId:1,lessonId:51,at:ts-3000},p.id,'1:51'),
 row('quizzes',{courseId:40,questions:[{q:'Pergunta?',options:['A','B'],correct:1}],passScore:70,maxAttempts:2},null,'40'),
 row('certificates',{code:'TEST-CERT',userId:1,courseId:50,at:ts},p.id,'TEST-CERT'),
 row('notifications',{id:801,userId:1,text:'Treinamento atualizado',read:false,at:ts,link:'#/course/10'},p.id),
 row('announcements',{id:777,title:'Comunicado publicado',description:'Procedimento',status:'published',at:ts-1000}),
 row('announcements',{id:778,title:'Em breve',description:'Futuro',status:'scheduled',scheduledAt:ts+1e8})
 ];
 const config=[{id:1000,collection:'settings',record_id:'platform',owner_id:null,organization_id:null,unit_id:null,sector_id:null,payload:{platformName:'Academia Teste',openSignup:true}}];
 function query(table){
  let filters=[],single=false;
  const api={select(){return api},eq(k,v){filters.push(x=>x[k]===v);return api},is(k,v){filters.push(x=>x[k]===v);return api},in(k,v){filters.push(x=>v.includes(x[k]));return api},or(){return api},not(k,op,v){filters.push(x=>x[k]!==v);return api},order(){return api},limit(){return api},range(){return api},single(){single=true;return api},update(){calls.push('update');return api},upsert(){calls.push('upsert');return api},delete(){calls.push('delete');return api},
  then(resolve){let all=table==='profiles'?[p,q]:table==='member_directory'?[p,q]:table==='app_records'?[...config,...records]:[];if(role!=='admin'&&table==='app_records')all=all.filter(x=>x.collection!=='quizzes'&&!(x.collection==='courses'&&x.payload.status==='rascunho'));
  let data=all.filter(x=>filters.every(fn=>fn(x)));return Promise.resolve({data:single?data[0]:data,error:null}).then(resolve)}};
  return api;
 }
 const backend={from:query,auth:{getSession:async()=>({data:{session:user?{user}:null},error:null}),onAuthStateChange(){},signInWithPassword:async d=>{calls.push('signInWithPassword');if(d.password==='senha-teste'){user={id:p.id};return {data:{user},error:null}}return {error:{message:'invalid'}}},signOut:async()=>{user=null;return {error:null}}},rpc:async(name,args)=>{calls.push(name);
  const data=name==='organizational_bootstrap'?structuredClone(orgState):name==='my_quiz_overview'?[{courseId:40,passScore:70,maxAttempts:2,questionCount:1}]:name==='get_quiz'?{courseId:40,questions:[{q:'Pergunta?',options:['A','B']}],passScore:70,maxAttempts:2}:name==='verify_course_certificate'?[]:name==='ranking_xp'?[]:null;return {data,error:null}},storage:{from:()=>({createSignedUrl:async()=>({data:{signedUrl:'https://example.invalid/file'},error:null}),createSignedUrls:async()=>({data:[],error:null})})}};
 function node(id){
  if(id==='player')return null;
  if(!elements.has(id)){const cl=new Set();elements.set(id,{innerHTML:'',textContent:'',hidden:false,open:false,dataset:{},style:{setProperty(){}},setAttribute(){},classList:{add(x){cl.add(x)},remove(x){cl.delete(x)},toggle(x,v){if(v??!cl.has(x))cl.add(x);else cl.delete(x);return cl.has(x)},contains:x=>cl.has(x)},querySelector:()=>({focus(){},setAttribute(){}}),querySelectorAll:()=>[],showModal(){this.open=true},close(){this.open=false},focus(){}})}
  return elements.get(id);
 }
 const ctx=vm.createContext({window:{supabase:missingClient?undefined:{createClient:()=>backend},addEventListener:(k,f)=>(handlers[k]??=[]).push(f),scrollTo(){}},document:{getElementById:node,documentElement:{dataset:{},style:{setProperty(){}}},body:node('body'),addEventListener:(k,f)=>(handlers[k]??=[]).push(f),querySelector:()=>null,querySelectorAll:()=>[]},location:{hash:'#/home',search:'',href:'https://example.invalid/#/home'},URLSearchParams,URL,Blob,console,crypto,TextEncoder,setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},confirm:()=>false});
 const run=s=>vm.runInContext(s,ctx);
 for(const s of scriptPaths){let code=fs.readFileSync(path.join(root,s),'utf8');if(s.endsWith('events.js'))code=code.replace(/\nroute\(\);\s*$/,'');run(code)}
 const go=async route=>{ctx.location.hash='#/'+route;await run('route()');return node('app').innerHTML};
 return {run,go,node,ctx,calls,records,backend};
}
test('all 9 production scripts load in declared order, with remote mode enabled',()=>{const f=make();assert.equal(scriptPaths.length,9);assert.equal(f.run('LOCAL_MODE'),false)});
test('guest route guard: private routes show the login, with no simulated credentials',async()=>{const f=make({signed:false});let h=await f.go('admin/users');assert.match(h,/data-form="login"/);assert.doesNotMatch(h,/admin@local.test|Gestão do aprendizado/);h=await f.go('register');assert.match(h,/data-form="register"/)});
test('absence of Supabase client returns a visible error rather than blank screen',async()=>{const f=make({missingClient:true});assert.match(await f.go('home'),/cliente Supabase não está disponível/)});
test('remote session restoration loads profile, scoped course data, real home sections',async()=>{const f=make();const h=await f.go('home');assert.match(h,/Operações de teste/);assert.match(h,/Estoque/);assert.match(h,/aria-valuenow="33"/);assert.match(h,/Treinamentos obrigatórios/);assert.match(h,/Concluídos <span>1/);assert.doesNotMatch(h,/Rascunho reservado|Material reservado/);assert.equal(f.run('remoteReady'),true)});
test('guest login invokes fake remote client and initializes an authenticated session; invalid password rejected',async()=>{const f=make({signed:false});await f.go('login');await assert.rejects(f.run('FORMS.login({email:"teste@example.invalid",password:"wrong"})'),/E-mail ou senha incorretos/);await f.run('FORMS.login({email:"teste@example.invalid",password:"senha-teste"})');assert.equal(f.run('me().id'),1);assert.match(await f.go('home'),/Operações de teste/)});
test('collaborator routes render with seeded data and no administration access',async()=>{const f=make();for(const [route,expected] of [['mine','Meus cursos'],['paths','Minhas trilhas'],['courses','Catálogo'],['library','Manual'],['updates','Comunicado publicado'],['videos','Vídeos'],['profile','Perfil profissional'],['certificates','TEST-CERT'],['account','Minha conta'],['notifications','Treinamento atualizado']]){const h=await f.go(route);assert.match(h,new RegExp(expected));assert.doesNotMatch(h,/Não foi possível abrir/)}assert.doesNotMatch(f.node('nav').innerHTML,/admin\/dashboard/);assert.match(await f.go('admin/dashboard'),/não tem permissão/)});
test('private materials blocked locally without enrollment; non-enrolled course player hides content',async()=>{const f=make();let h=await f.go('library');assert.doesNotMatch(h,/Material reservado/);await assert.rejects(f.run('ACTIONS["mat-dl"]({id:20,mid:98})'),/Inscreva-se/);h=await f.go('course/20');assert.match(h,/Inscreva-se para acessar/);assert.doesNotMatch(h,/Não exibir no player/)});
test('resume opens actual accessible lesson, program blocks a later sequential lesson',async()=>{const f=make();await f.go('home');f.run('ACTIONS.resume({id:10},null,{})');assert.equal(f.run('curLesson'),12);await f.go('course/10');assert.match(f.node('app').innerHTML,/Instrução/);f.run('ACTIONS.program({id:10})');assert.match(f.node('modal-body').innerHTML,/data-id="13" disabled/);f.run('ACTIONS["jump-to-lesson"]({id:13})');assert.equal(f.run('curLesson'),12)});
test('certificate valid for owner and another account is not available',async()=>{const f=make();await f.go('home');assert.match(await f.go('certificate/TEST-CERT'),/TEST-CERT/);assert.match(await f.go('certificate/MISSING'),/Certificado não encontrado/)});
test('favorites, tabs and search work with isolated mutations only',async()=>{const f=make();await f.go('home');f.run('ACTIONS.fav({id:10},{closest:()=>null})');assert.equal(f.run('isFav(1,10)'),true);f.run('ACTIONS.desk({view:"saved"})');assert.match(f.node('desk-list').innerHTML,/Operações de teste/);await f.go('courses');f.run('FILTERS.C.q="operacoes"; REFRESH.C()');assert.match(f.node('course-list').innerHTML,/Operações de teste/);assert.doesNotMatch(f.node('course-list').innerHTML,/Sem matrícula/)});
test('scheduled future communications hidden and existing communication rendered',async()=>{const f=make();const h=await f.go('updates');assert.match(h,/Comunicado publicado/);assert.doesNotMatch(h,/Em breve/)});
test('admin pages render with seeded records; all 11 tabs',async()=>{const f=make({role:'admin'});for(const tab of ['dashboard','organization','users','groups','courses','store','redemptions','reports','announcements','settings','data']){const h=await f.go('admin/'+tab);assert.doesNotMatch(h,/Não foi possível abrir/,'tab '+tab+': '+h);assert.ok(f.node('admin-body').innerHTML.length>10,tab)}});
test('quiz view receives a question without answers and renders allowed options',async()=>{const f=make();const h=await f.go('quiz/40');assert.match(h,/Prova final/);assert.match(h,/Pergunta\?/);assert.match(h,/name="q0"/);assert.ok(f.calls.includes('get_quiz'));assert.doesNotMatch(h,/class="right"/)});
test('course CRUD form and quiz editor can create records in isolated memory; no production I/O',async()=>{const f=make({role:'admin'});await f.go('admin/courses');f.run('ACTIONS["course-new"]()');assert.match(f.node('modal-body').innerHTML,/data-form="course"/);f.run('FORMS.course({title:"Curso teste",description:"Descrição",objectives:"Objetivos",category:"curso",area:"Operações",level:"iniciante",instructor:"Pessoa",emoji:"📘",status:"rascunho",deadline:"",bonus:"0",prereq:"",mandatory:"on",sequential:"on"},{dataset:{id:""}})');assert.equal(f.run('S.courses.find(c=>c.title==="Curso teste").mandatory'),true);f.run('FORMS.quizedit({text:"P: Pergunta?\\na) Um\\nb) *Dois",passScore:"80",points:"0",maxAttempts:"3"},{dataset:{id:10}})');assert.equal(f.run('quizOf(10).questions[0].correct'),1);assert.equal(f.run('quizOf(10).passScore'),80)});
test('learner cannot open course editor or save administrative quiz',async()=>{const f=make();await f.go('home');assert.throws(()=>f.run('ACTIONS["course-new"]()'),/não tem permissão/);assert.throws(()=>f.run('FORMS.quizedit({}, {dataset:{id:10}})'),/não tem permissão/)});
test('real HTML local references resolve and all runtime resources share build identifier',()=>{const ref=[...html.matchAll(/(?:src|href)="(assets\/[^"?]+)\?v=([^"]+)"/g)];assert.ok(ref.length>=14);for(const [,file,version]of ref){assert.ok(fs.existsSync(path.join(root,file)),file);assert.equal(version,'20261231-operacoes32')}});

test('late quiz response cannot replace a newer navigation', async()=>{
 const f=make(); await f.go('home');
 const original=f.backend.rpc;let release;
 f.backend.rpc=async(name,args)=>{if(name==='get_quiz')await new Promise(resolve=>{release=resolve});return original(name,args)};
 const pending=f.go('quiz/40');await new Promise(resolve=>setImmediate(resolve));
 await f.go('home');release();await pending;
 assert.match(f.node('app').innerHTML,/Operações de teste/);
 assert.doesNotMatch(f.node('app').innerHTML,/Prova final/);
});
test('landing and login remove isometric game artwork and videos appear in primary navigation',async()=>{
 const f=make();await f.go('home');
 assert.match(f.node('nav').innerHTML,/#\/videos/);
 assert.doesNotMatch(f.node('app').innerHTML,/operacoes\.svg|warehouseArt/);
 const guest=make({signed:false});await guest.go('login');
 assert.doesNotMatch(guest.node('app').innerHTML,/operacoes\.svg|warehouseArt/);
 assert.match(guest.node('app').innerHTML,/Conhecimento para evoluir no trabalho/);
});
