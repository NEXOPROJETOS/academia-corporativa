'use strict';
// Rendering tests: fixture data is isolated in this VM, with no backend calls.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', 'assets', 'js', 'index');
const sources = ['helpers', 'rules', 'navigation', 'learner'].map(name => fs.readFileSync(path.join(root, name+'.js'), 'utf8')).join('\n');
function fixture({ staff = false, empty = false, signedIn = true } = {}) {
  const elements = new Map();
  const node = (id) => {
    if (!elements.has(id)) elements.set(id, { innerHTML: '', textContent: '', classList: { toggle(){} }, setAttribute(){} });
    return elements.get(id);
  };
  const u = { id: 1, name: 'Ana <Silva>', role: staff ? 'admin' : 'aluno', theme: 'light', jobTitle: 'Analista', points: 99 };
  const second = { id: 2, name: 'Outra Pessoa', role: 'aluno' };
  const S = {
    settings: { platformName:'Academia Corporativa', accent:'#245da8' },
    users:[u,second], notifications:[{userId:1,read:false},{userId:2,read:false}],
    courses:empty ? [] : [
      {id:10,title:'Segurança <manual>',status:'publicado',category:'curso',mandatory:true,level:'iniciante',createdAt:1},
      {id:20,title:'Integração',status:'publicado',category:'curso',mandatory:true,level:'iniciante',createdAt:2},
      {id:30,title:'Curso particular',status:'rascunho',category:'curso',createdAt:3},
      {id:40,title:'Padrão de serviço',status:'publicado',category:'padrao_servico',mandatory:false,createdAt:4},
      {id:50,title:'Avaliação pendente',status:'publicado',category:'curso',mandatory:true,createdAt:5}
    ],
    enrollments:empty ? [] : [{userId:1,courseId:10,dueDate:'2030-01-10'},{userId:1,courseId:20},{userId:1,courseId:50,dueDate:'2029-11-01'},{userId:2,courseId:30},{userId:1,courseId:99}],
    lessons:empty ? [] : [
      {id:11,courseId:10,duration:25,position:1},{id:12,courseId:10,duration:15,position:2},
      {id:21,courseId:20,duration:35,position:1},{id:31,courseId:30,duration:100,position:1},{id:51,courseId:50,duration:10,position:1}
    ],
    progress:empty ? [] : [{userId:1,lessonId:11},{userId:1,lessonId:11},{userId:1,lessonId:21},{userId:1,lessonId:51},{userId:2,lessonId:31},{userId:1,lessonId:999}],
    quizzes:empty ? [] : [{courseId:50}], attempts:[], ratings:[], favorites:[], certificates:empty ? [] : [{userId:1,courseId:20,at:1234567890000,code:'CERT-ANA'},{userId:2,courseId:30,at:1234567890000,code:'CERT-OTHER'}],
    depts:[], redemptions:[], log:[]
  };
  const ctx = vm.createContext({
    S, VIEWS:{},ACTIONS:{},FORMS:{},REFRESH:{}, ROLE:{aluno:'Colaborador',admin:'Administrador'},
    FILTERS:{C:{q:'',cat:'',area:'',level:'',status:'',sort:'recent'}},
    me:()=>signedIn ? u : null,isStaff:()=>staff,isAdmin:()=>staff,
    document:{getElementById:node,documentElement:{dataset:{},style:{setProperty(){}}},body:{classList:{toggle:(k,v)=>node('body').session=v}}},
    location:{hash:'#/home'}, clearTimeout,setTimeout,
    O:{context:{organizationId:'A',unitId:null,sectorId:null},organizations:[{id:'A',name:'Empresa A',status:'active'}],units:[],sectors:[]},
    ownActiveMemberships:()=>[{organizationId:'A',unitId:null,sectorId:null}],organizationalContextChanging:false
  });
  vm.runInContext(sources,ctx);
  return {ctx,run:code=>vm.runInContext(code,ctx),html:()=>node('app').innerHTML,node};
}
test('dashboard calculates distinct completed lesson duration, obligations and enrollments', () => {
  const f=fixture();
  assert.deepEqual(JSON.parse(JSON.stringify(f.run('developmentSummary(me())'),null,0)).minutes,70);
  f.run('VIEWS.home()'); const h=f.html();
  assert.match(h,/Meu desenvolvimento/); assert.match(h,/1<small> \/ 3/);
  assert.match(h,/1h10/); assert.match(h,/Pendências obrigatórias<\/span><strong>2/);
  assert.match(h,/Segurança &lt;manual&gt;/); assert.match(h,/aria-valuenow="50"/);
  assert.ok(h.indexOf('Avaliação pendente') < h.lastIndexOf('Segurança &lt;manual&gt;'));
  assert.doesNotMatch(h,/Curso particular|\bXP\b|check-in|saldo|ganhar pontos/i);
});
test('empty dashboard uses zero data and actionable empty state', () => {
  const f=fixture({empty:true}); f.run('VIEWS.home()'); const h=f.html();
  assert.match(h,/0<small> \/ 0/); assert.match(h,/0 min/);
  assert.match(h,/ainda não está inscrito/); assert.match(h,/Nenhum treinamento obrigatório pendente/);
  assert.match(h,/href="#\/courses"/);
});
test('navigation keeps organization control and staff-only administration', () => {
  const f=fixture(); f.run('renderChrome()');
  assert.equal(f.node('body').session,true); assert.match(f.node('nav').innerHTML,/href="#\/home" aria-current="page">Início/);
  assert.match(f.node('user-area').innerHTML,/Meu desenvolvimento/);
  assert.match(f.node('user-area').innerHTML,/certificates/); assert.doesNotMatch(f.node('nav').innerHTML,/admin\/dashboard|store|ranking/);
  assert.match(f.node('user-area').innerHTML,/data-org-context="organization"/);
  assert.match(f.node('user-area').innerHTML,/Ana &lt;Silva&gt;/);
  const staff=fixture({staff:true}); staff.run('renderChrome()'); assert.match(staff.node('nav').innerHTML,/admin\/dashboard/);
  const guest=fixture({signedIn:false}); guest.run('renderChrome()'); assert.equal(guest.node('body').session,false);
  assert.equal(guest.node('user-area').innerHTML,'');
});
test('knowledge catalog retains videos, updates, filters, favorites and access restrictions', () => {
  const f=fixture(); f.run('VIEWS.courses()'); const h=f.html();
  assert.match(h,/Conhecimento/); assert.match(h,/#\/videos/); assert.match(h,/#\/updates/);
  assert.match(h,/data-filter="C.q"/); assert.match(h,/data-action="fav"/); assert.doesNotMatch(h,/Curso particular|course-cover-art/);
  f.run('VIEWS.mine()'); assert.doesNotMatch(f.html(),/Padrão de serviço|Curso particular/);
});
test('certificates and professional profile retain ownership restrictions', () => {
  const f=fixture(); f.run('VIEWS.certificates()');
  assert.match(f.html(),/#\/certificate\/CERT-ANA/); assert.doesNotMatch(f.html(),/CERT-OTHER/);
  f.run('VIEWS.profile(2)'); assert.match(f.html(),/Ana &lt;Silva&gt;/); assert.doesNotMatch(f.html(),/Outra Pessoa/);
  const staff=fixture({staff:true}); staff.run('VIEWS.profile(2)'); assert.match(staff.html(),/Outra Pessoa/);
});

test('resume chooses the latest accessible lesson for this learner and clears a stale tab', () => {
  const f = fixture();
  f.run(`S.lessons.push({ id: 13, position: 3, courseId: 10, title: 'Última aula' });
    S.watch = { '1:13': { pos: 15, updatedAt: 200 }, '2:12': { pos: 33, updatedAt: 999 } };
    courseTab = 'sobre'; curCourse = 10; curLesson = 11;
    ACTIONS.resume({id: '10'}, null, {});`);
  assert.equal(f.run('curLesson'), 13);
  assert.equal(f.run('courseTab'), 'aulas');
  f.run('course(10).sequential = true; ACTIONS.resume({id: "10"}, null, {})');
  assert.equal(f.run('curLesson'), 12);
});
test('the last lesson opens a pending exam and a passed exam leaves the queue', () => {
  const f = fixture();
  f.run('S.progress.find(p => p.lessonId === 51).at = 500; VIEWS.home()');
  assert.match(f.html(), /Abrir avaliação/);
  f.run('ACTIONS.resume({id: "50"}, null, {})');
  assert.equal(f.run('courseTab'), 'prova');
  assert.equal(f.run('curCourse'), 50);
  f.run('S.attempts.push({courseId:50,userId:1,passed:true}); VIEWS.home()');
  assert.doesNotMatch(f.html(), /Abrir avaliação/);
});
test('paths group only my enrollments, sort by level and count courses with their exams', () => {
  const f = fixture();
  f.run(`course(10).level = 'avancado'; course(10).area = course(20).area = 'Área <A>';
    VIEWS.paths()`);
  assert.match(f.html(), /Área &lt;A&gt;/);
  assert.match(f.html(), /1 de 2 cursos concluídos/);
  assert.ok(f.html().indexOf('Integração') < f.html().indexOf('Segurança'));
  assert.doesNotMatch(f.html(), /Curso particular|Padrão de serviço/);
  const empty = fixture({empty:true});
  empty.run('VIEWS.paths()');
  assert.match(empty.html(), /Explorar catálogo/);
});
test('library protects unassigned files in the list and in the download action', async () => {
  const f = fixture();
  f.run(`course(10).materials = [{id:2,name:'Folha <A>'}];
    course(40).materials = [{id:3,name:'Anexo privado'}]; VIEWS.library()`);
  assert.match(f.html(), /Folha &lt;A&gt;/);
  assert.match(f.html(), /Padrão de serviço/);
  assert.doesNotMatch(f.html(), /Anexo privado/);
  await assert.rejects(f.run("ACTIONS['mat-dl']({id:'40',mid:'3'})"), /Inscreva-se/);
  await assert.rejects(f.run("ACTIONS['mat-dl']({id:'10',mid:'3'})"), /não encontrado/);
});
test('catalog ignores accents, hides private areas and clears incompatible filters', () => {
  const f = fixture();
  f.run("course(30).area = 'Área restrita'; FILTERS.C.q='seguranca'; VIEWS.courses()");
  assert.match(f.html(), /Segurança/);
  assert.doesNotMatch(f.html(), /Área restrita|Integração/);
  f.run("FILTERS.C.status='nao'; VIEWS.mine()");
  assert.match(f.html(), /Integração/);
  assert.doesNotMatch(f.html(), /Padrão de serviço/);
});
test('routine notifications stay available without old badge alerts', () => {
  const f = fixture();
  f.ctx.save = () => {};
  f.run(`S.notifications = [{userId:1,link:'#/profile',text:'🚀 Nova conquista: Primeiro passo!'},
    {userId:1,text:'Aula publicada',at:1}]; renderChrome(); VIEWS.notifications()`);
  assert.match(f.node('user-area').innerHTML,/corporate-unread">1</);
  assert.match(f.html(), /Aula publicada/);
  assert.doesNotMatch(f.html(), /Nova conquista/);
  assert.equal(f.ctx.S.notifications[0].read, undefined);
});

test('guest login presents real authentication fields and calls the server', async () => {
  const f = fixture({ signedIn:false });
  f.ctx.LOCAL_MODE = false;
  f.ctx.location.hash = "#/login";
  f.run('viewLogin()');
  assert.match(f.html(), /<form data-form="login">/);
  assert.match(f.html(), /name="email" type="email"/);
  assert.match(f.html(), /name="password" type="password"/);
  assert.match(f.html(), /data-action="forgot"/);
  assert.doesNotMatch(f.html(), /admin@local.test|enter-demo|disabled/);
  let credentials, user;
  f.ctx.backend = { auth:{ signInWithPassword: async d => {
    credentials = d; return {data:{user:{id:'test-user'}},error:null};
  } } };
  f.ctx.loadRemoteState = async u => { user = u; return true; };
  f.ctx.audit = () => {};
  f.ctx.save = () => {};
  await f.run('FORMS.login({email:" Test@example.org ",password:"test-password"})');
  assert.equal(credentials.email,'test@example.org');
  assert.equal(credentials.password,'test-password');
  assert.equal(user.id,'test-user');
  assert.equal(f.ctx.location.hash,'#/home');
  f.ctx.backend.auth.signInWithPassword = async () => ({error:{message:'invalid'}});
  await assert.rejects(f.run('FORMS.login({email:"test@example.org",password:"wrong"})'),/E-mail ou senha incorretos/);
});

test('course program protects sequential lessons and courses without enrollment', () => {
  const f = fixture();
  f.ctx.modal = null;
  f.ctx.openModal = (title, html) => { f.ctx.modal = html; };
  f.ctx.closeModal = () => {};
  f.run('course(10).sequential = true; S.lessons.push({id:13,courseId:10,title:"Aula bloqueada",position:3}); ACTIONS.program({id:"10"})');
  assert.match(f.ctx.modal,/data-id="13" disabled/);
  f.run('ACTIONS["jump-to-lesson"]({id:"13"})');
  assert.notEqual(f.run('curLesson'),13);
  f.run('ACTIONS["jump-to-lesson"]({id:"12"})');
  assert.equal(f.run('curLesson'),12);
  f.ctx.modal = null;
  f.run('ACTIONS.program({id:"40"})');
  assert.equal(f.ctx.modal,null);
});
