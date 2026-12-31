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
  assert.equal(f.node('body').session,true); assert.match(f.node('nav').innerHTML,/Meu desenvolvimento/);
  assert.match(f.node('nav').innerHTML,/certificates/); assert.doesNotMatch(f.node('nav').innerHTML,/admin\/dashboard|store|ranking/);
  assert.match(f.node('user-area').innerHTML,/data-org-context="organization"/);
  assert.match(f.node('user-area').innerHTML,/Ana &lt;Silva&gt;/);
  const staff=fixture({staff:true}); staff.run('renderChrome()'); assert.match(staff.node('nav').innerHTML,/admin\/dashboard/);
  const guest=fixture({signedIn:false}); guest.run('renderChrome()'); assert.equal(guest.node('body').session,false);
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
