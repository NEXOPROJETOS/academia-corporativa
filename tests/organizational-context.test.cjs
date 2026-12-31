'use strict';
// Run: node --test tests/organizational-context.test.cjs (no live Supabase writes).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', 'assets', 'js', 'index');
const dataSource = fs.readFileSync(path.join(root, 'data.js'), 'utf8');
const navigationSource = fs.readFileSync(path.join(root, 'navigation.js'), 'utf8');
const helpers = fs.readFileSync(path.join(root, 'helpers.js'), 'utf8');
const auditSource = helpers.slice(helpers.indexOf('function audit(action)'), helpers.indexOf('function notify(')).trim();

function scope(organizationId = null, unitId = null, sectorId = null) {
  return { organizationId, unitId, sectorId };
}
function fixture({ admin = true, memberships = [], initial = scope('A'), failSave = false, failLoad = false, failRollback = false, failSwitch = false, delayed = false, globalRows = [] } = {}) {
  const calls = [], notices = [], selects = [{ disabled: false }], el = { innerHTML: '' };
  const organizations = ['A','B','C'].map(id => ({ id, name: id, status: 'active' }));
  const units = [{ id: 'U', name: 'U', organizationId: 'B', status: 'active' }];
  const sectors = [{ id: 'X', name: 'X', organizationId: 'B', unitId: 'U', status: 'active' }];
  let server = initial, release;
  const backend = {
    rpc: async (name, args) => {
      if (name === 'organizational_bootstrap') return { data: { organizations, units, sectors, memberships, context: server } };
      if (name !== 'set_active_organizational_context') throw Error(name);
      const next = scope(args.p_organization_id, args.p_unit_id, args.p_sector_id);
      calls.push(next);
      if (delayed && calls.length === 1) await new Promise(resolve => { release = resolve; });
      if (failRollback && calls.length > 1) return { error: { message: 'rollback indisponível' } };
      if (failSwitch && calls.length === 1) return { error: { message: 'RPC indisponível' } };
      server = next;
      return { data: next };
    },
    auth: {getSession: async () => ({ data: { session: { user: { id: 'me' } } } })},
    from: () => {
      const query = { select(){return query}, is(){return query}, in(){return query}, range: async () => ({ data: globalRows }) };
      return query;
    }
  };
  const sandbox = {
    window: { supabase: { createClient: () => backend } }, document: { querySelectorAll: () => selects },
    $: () => el, esc: String, ACTIONS: {}, FORMS: {}, VIEWS: {}, clearTimeout, setTimeout,
    closeModal(){}, toast: (message) => notices.push(message), location: {}, initial, organizations, units, sectors, memberships,
    admin, failSave, failLoad, calls, notices, serverScope: () => server
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(dataSource + '\n' + navigationSource + '\n' + auditSource, context);
  vm.runInContext(`
    sessionId = 1; sessionAuthId = 'me'; remoteReady = true;
    S.users = [{ id: 1, authId: 'me', role: admin ? 'admin' : 'aluno' }];
    S.courses = [{ id: 99, title: 'Original' }];
    O = { context: initial, organizations, units, sectors, memberships };
    profileSnapshots.set('me', 'profile-before');
    remoteRecordSnapshots.set('original', {snapshot: 'original'});
    function me() { return S.users.find(u => u.id === sessionId); }
    function isAdmin() { return me()?.role === 'admin'; }
    syncRemoteState = async () => { if (failSave) throw Error('falha ao salvar'); };
    loadRemoteState = async () => {
      S = DEFAULTS(); profileSnapshots.clear(); remoteRecordSnapshots.clear();
      await loadOrganizationalState(admin);
      if (failLoad) throw Error('falha ao carregar');
      S.users = [{ id: 1, authId: 'me', role: admin ? 'admin' : 'aluno' }];
      remoteReady = true;
      return true;
    };
    route = async () => { if (organizationalContextChanging) throw Error('route during transition'); };
    renderChrome = () => {};
  `, context);
  return {
    context, calls, notices, selects,
    run: (script) => vm.runInContext(script, context),
    server: () => server,
    release: () => release?.(),
    change: (org) => vm.runInContext(`stageOrganizationalContextChange('organization', ${JSON.stringify(org)}); ACTIONS['apply-org-context']()`, context)
  };
}

test('administrator can select another organization and use all-unit scope without membership', async () => {
  const f = fixture(); await f.change('B');
  assert.equal(f.run('O.context.organizationId'), 'B');
  assert.match(f.run('organizationalContextControls()'), /Todas as unidades/);
  assert.equal(f.run('remoteReady'), true);
  assert.equal(f.run('organizationalContextChanging'), false);
});

test('no organization: application audit is not queued as an invalid record', () => {
  const f = fixture({ initial: scope() });
  f.run("audit('Login'); audit('Logout')");
  assert.equal(f.run('S.audit.length'), 0);
  f.run("O.context.organizationId = 'A'; audit('Teste')");
  assert.equal(f.run('S.audit.length'), 1);
});

test('failed sync preserves previous state without switching server scope', async () => {
  const f = fixture({ failSave: true }); await f.change('B');
  assert.equal(f.calls.length, 0);
  assert.equal(f.run('O.context.organizationId'), 'A');
  assert.equal(f.run('S.courses[0].title'), 'Original');
  assert.match(f.notices[0], /falha ao salvar/);
});

test('failed server request confirms rollback and preserves previous data', async () => {
  const f = fixture({ failSwitch: true }); await f.change('B');
  assert.equal(f.calls.length, 2);
  assert.equal(f.server().organizationId, 'A');
  assert.equal(f.run('S.courses[0].title'), 'Original');
});

test('failed load rolls back server, UI and snapshot maps', async () => {
  const f = fixture({ failLoad: true }); await f.change('B');
  assert.equal(f.server().organizationId, 'A');
  assert.equal(f.run('O.context.organizationId'), 'A');
  assert.equal(f.run('S.courses[0].title'), 'Original');
  assert.equal(f.run("profileSnapshots.get('me')"), 'profile-before');
  assert.equal(f.run("remoteRecordSnapshots.get('original').snapshot"), 'original');
  assert.equal(f.run('remoteReady'), true);
});

test('when rollback is impossible, old data cannot be displayed or saved', async () => {
  const f = fixture({ failLoad: true, failRollback: true }); await f.change('B');
  assert.equal(f.run('organizationalContextRecoveryRequired'), true);
  assert.equal(f.run('remoteReady'), false);
  assert.equal(f.run('S.users.length'), 0);
  assert.equal(f.run('S.courses.length'), 0);
  assert.equal(f.run('profileSnapshots.size'), 0);
});

test('rapid simultaneous changes do not race; first choice finishes before another is allowed', async () => {
  const f = fixture({ delayed: true });
  const first = f.change('B');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.selects[0].disabled, true);
  assert.equal(f.run('organizationalContextChanging'), true);
  await f.change('C');
  f.release(); await first;
  assert.equal(f.calls.length, 1);
  assert.equal(f.run('O.context.organizationId'), 'B');
  await f.change('C');
  assert.equal(f.run('O.context.organizationId'), 'C');
});

test('non-admin uses own valid memberships only, never another user’s role', async () => {
  const f = fixture({ admin: false, memberships: [
    {userId:'other', active:true, organizationId:'B', unitId:null, sectorId:null, role:'organization_admin'},
    {userId:'me', active:true, organizationId:'B', unitId:'U', sectorId:'X', role:'collaborator'}
  ]});
  await f.change('B');
  assert.deepEqual(f.calls[0], scope('B','U','X'));
  assert.equal(f.run('activeOrganizationRole()'), 'collaborator');
  assert.doesNotMatch(f.run('organizationalContextControls()'), /Todas as unidades|Todos os setores/);
});

test('inactive and mismatched scopes are not offered or chosen', async () => {
  const f = fixture({ admin: false, memberships: [
    {userId:'me',active:true,organizationId:'B',unitId:'U',sectorId:'X',role:'collaborator'},
    {userId:'me',active:true,organizationId:'C',unitId:'U',sectorId:null,role:'unit_admin'}
  ]});
  f.run("O.sectors[0].status = 'inactive'");
  assert.equal(f.run('ownActiveMemberships().length'), 0);
  await f.change('C');
  assert.equal(f.calls.length, 0);
});

test('authenticated public config returns records with metadata for snapshot merge', async () => {
  const f = fixture({ globalRows: [{id:'setting-1',collection:'settings',record_id:'platform',owner_id:null,payload:{platformName:'Teste'}}] });
  const rows = await f.run('loadPublicConfig(true)');
  assert.equal(rows[0].id, 'setting-1');
  assert.equal(f.run('S.settings.platformName'), 'Teste');
});

test('hydrated legacy records keep their database identity, even if list order changes', () => {
  const f = fixture({initial: scope()});
  f.run(`hydrateRecords([
    {collection:'audit',record_id:'original:42',payload:{at:42,userId:1,action:'Antigo'},organization_id:null,unit_id:null,sector_id:null},
    {collection:'audit',record_id:'original:12',payload:{at:12,userId:1,action:'Outro'},organization_id:null,unit_id:null,sector_id:null}
  ]); S.audit.reverse()`);
  assert.equal(f.run("rowsForCollection('audit')[0].record_id"), 'original:12');
  assert.equal(f.run("rowsForCollection('audit')[1].record_id"), 'original:42');
});

test('scope serialization preserves explicit nulls on existing organization-wide records', () => {
  const f = fixture({initial: scope('B','U','X')});
  f.run(`hydrateRecords([{collection:'courses',record_id:'9',payload:{id:9,title:'Geral'},organization_id:'B',unit_id:null,sector_id:null}])`);
  assert.equal(f.run("rowsForCollection('courses')[0].unit_id"), null);
  assert.equal(f.run("rowsForCollection('courses')[0].sector_id"), null);
});

test('choosing organization, unit and sector remains local until one explicit apply', async () => {
  const f = fixture();
  f.run("stageOrganizationalContextChange('organization','B')");
  assert.match(f.run('organizationalContextFields()'), /Alterações pendentes/);
  f.run("stageOrganizationalContextChange('unit','U'); stageOrganizationalContextChange('sector','X')");
  assert.equal(f.calls.length, 0);
  assert.equal(f.run('O.context.organizationId'), 'A');
  assert.equal(f.run('S.courses[0].title'), 'Original');
  await f.run("ACTIONS['apply-org-context']()");
  assert.deepEqual(f.calls, [scope('B','U','X')]);
  assert.equal(f.run('O.context.sectorId'), 'X');
  await f.run("ACTIONS['apply-org-context']()");
  assert.equal(f.calls.length, 1);
});
test('cancel clears only pending choices without network or discarding data', async () => {
  const f = fixture();
  f.run("stageOrganizationalContextChange('organization','B'); stageOrganizationalContextChange('unit','U'); ACTIONS['cancel-org-context']()");
  assert.equal(f.run('currentContextDraft().organizationId'), 'A');
  await f.run("ACTIONS['apply-org-context']()");
  assert.equal(f.calls.length,0);
  assert.equal(f.run('S.courses[0].id'),99);
});
test('mismatched draft unit/sector is never applied', async () => {
  const f = fixture();
  f.run("stageOrganizationalContextChange('organization','A'); stageOrganizationalContextChange('unit','U'); stageOrganizationalContextChange('sector','X')");
  await f.run("ACTIONS['apply-org-context']()");
  assert.equal(f.calls.length,0);
  assert.match(f.notices[0],/escopo válido/);
});
