// ============================================================================
// 6. NAVEGAÇÃO, TEMA E LOGIN
// ============================================================================
const app = $('app'), nav = $('nav');
let mediaController = null;
let routeVersion = 0;
const routeIsCurrent = version => version === routeVersion && !organizationalContextChanging;
function stopMedia() { const previous = mediaController; mediaController = null; previous?.dispose(); }

// Aplica tema, cor de destaque e nome da plataforma.
function applyTheme() {
  document.documentElement.dataset.theme = me()?.theme === 'light' ? 'light' : 'dark';
  const accent = (S.settings.accent || '').toLowerCase();
  document.documentElement.style.setProperty('--brand', accent === '#0b6e5f' ? '#7057f5' : (S.settings.accent || '#7057f5'));
  $('brand-name').textContent = S.settings.platformName;
  $('brand').setAttribute('aria-label', `${S.settings.platformName} — Aprender abre possibilidades`);
  document.title = S.settings.platformName;
}
let contextDraft = null;
let contextDraftOwner = null;
const sameScope = (a, b) => !!a && !!b && ['organizationId','unitId','sectorId'].every(k => (a[k] || null) === (b[k] || null));
function currentContextDraft() {
  const owner = me()?.id;
  if (contextDraftOwner !== owner) { contextDraft = null; contextDraftOwner = owner; }
  return contextDraft || O.context;
}
function contextAllowed(next) {
  if (!next.organizationId) return isAdmin() && !next.unitId && !next.sectorId;
  return validOrganizationalScope(next.organizationId, next.unitId, next.sectorId)
    && (isAdmin() || ownActiveMemberships(next.organizationId).some(m =>
      membershipCoversScope(m, next.organizationId, next.unitId, next.sectorId)));
}
function organizationalContextFields() {
  const next = currentContextDraft();
  const { organizationId, unitId, sectorId } = next;
  const admin = isAdmin();
  const memberships = ownActiveMemberships();
  const activeMemberships = memberships.filter(item => item.organizationId === organizationId);
  const organizations = O.organizations.filter(item => item.status === 'active'
    && (admin || memberships.some(m => m.organizationId === item.id)));
  const units = O.units.filter(item => item.status === 'active' && item.organizationId === organizationId
    && (admin || activeMemberships.some(m => !m.unitId || m.unitId === item.id)));
  const sectors = O.sectors.filter(item => item.status === 'active' && item.organizationId === organizationId && item.unitId === unitId
    && (admin || activeMemberships.some(m => (!m.unitId || m.unitId === unitId) && (!m.sectorId || m.sectorId === item.id))));
  const organizationWide = admin || activeMemberships.some(m => !m.unitId && !m.sectorId);
  const unitWide = admin || activeMemberships.some(m => (!m.unitId || m.unitId === unitId) && !m.sectorId);
  const options = (items, selected, placeholder, label, field, disabled = false, emptyDisabled = false) => `<label class="org-context-field"><span>${label}</span><select data-org-context="${field}" ${disabled || organizationalContextChanging ? 'disabled' : ''}>
    <option value="" ${emptyDisabled ? 'disabled' : ''} ${!selected ? 'selected' : ''}>${placeholder}</option>${items.map(item => `<option value="${esc(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}
  </select></label>`;
  const dirty = !sameScope(next,O.context);
  const ready = dirty && contextAllowed(next);
  return `<p class="context-help">Escolha o escopo completo e aplique uma única vez.</p>
    ${options(organizations, organizationId, admin ? 'Dados sem organização' : 'Selecione', 'Organização', 'organization', !organizations.length, !admin)}
    ${options(units, unitId, organizationWide ? 'Todas as unidades' : 'Selecione uma unidade', 'Unidade', 'unit', !organizationId || !units.length, Boolean(organizationId && !organizationWide))}
    ${options(sectors, sectorId, unitWide ? 'Todos os setores' : 'Selecione um setor', 'Setor', 'sector', !unitId || !sectors.length, Boolean(unitId && !unitWide))}
    <div class="context-actions"><button class="btn context-apply" type="button" data-action="apply-org-context" ${!ready || organizationalContextChanging ? 'disabled' : ''}>Aplicar seleção</button>
    ${dirty ? '<button type="button" class="context-cancel" data-action="cancel-org-context">Cancelar</button>' : ''}</div>
    <p class="context-status" role="status">${dirty ? (ready ? 'Alterações pendentes. Os dados atuais ainda não mudaram.' : 'Complete os campos autorizados.') : 'Escopo atual aplicado.'}</p>`;
}
function organizationalContextControls() {
  if (!O || !me()) return '';
  return `<div id="org-context-fields" class="organizational-context" aria-label="Escopo dos dados" aria-busy="${organizationalContextChanging}">${organizationalContextFields()}</div>`;
}
function redrawContextFields(focusField) {
  const container = $('org-context-fields');
  if (container) {
    container.innerHTML = organizationalContextFields();
    if (focusField) container.querySelector?.(`[data-org-context="${focusField}"]`)?.focus({preventScroll:true});
  }
}
function discardOrganizationalContextDraft(redraw = true) {
  contextDraft = null;
  if (redraw && me()) redrawContextFields();
}
// Os selects apenas editam uma seleção local. Nenhum RPC, fetch ou recarga nesta função.
function stageOrganizationalContextChange(field, value) {
  if (organizationalContextChanging || organizationalContextRecoveryRequired || !me()) return;
  const next = { ...currentContextDraft() };
  const admin = isAdmin();
  if (field === 'organization') {
    next.organizationId = value || null; next.unitId = null; next.sectorId = null;
    if (value && !admin) {
      const membership = preferredMembership(value);
      if (membership) { next.unitId = membership.unitId || null; next.sectorId = membership.sectorId || null; }
    }
  } else if (field === 'unit') {
    next.unitId = value || null; next.sectorId = null;
    if (value && !admin) next.sectorId = preferredMembership(next.organizationId,value)?.sectorId || null;
  } else if (field === 'sector') next.sectorId = value || null;
  else return;
  contextDraft = next;
  redrawContextFields(field);
}
ACTIONS['cancel-org-context'] = () => discardOrganizationalContextDraft();
ACTIONS['apply-org-context'] = async () => {
  if (organizationalContextChanging || organizationalContextRecoveryRequired || !me()) return;
  const next = { ...currentContextDraft() };
  if (sameScope(next,O.context)) return;
  if (!contextAllowed(next)) { toast('Selecione um escopo válido para sua conta.',true); return; }
  if (typeof finishingLessons !== 'undefined' && finishingLessons.size) {
    toast('Aguarde a gravação da aula antes de trocar o escopo.',true); return;
  }
  organizationalContextChanging = true; ++routeVersion;
  document.querySelectorAll('[data-org-context], [data-action="apply-org-context"], [data-action="cancel-org-context"]').forEach(el => { el.disabled = true; });
  closeModal(); stopMedia();
  $('app').innerHTML = '<div class="panel empty" role="status" aria-live="polite">Atualizando o escopo dos dados…</div>';
  try {
    await changeOrganizationalContext(next.organizationId,next.unitId,next.sectorId);
    discardOrganizationalContextDraft(false);
    if (typeof resetCourseFilters === 'function') resetCourseFilters();
    if (typeof deskFilter !== 'undefined') deskFilter = 'pending';
    if (typeof curCourse !== 'undefined') { curCourse = null; curLesson = null; courseTab = 'aulas'; }
  } catch (error) {
    discardOrganizationalContextDraft(false);
    toast(error.message || 'Não foi possível trocar a organização.',true);
  } finally {
    organizationalContextChanging = false;
    // A antiga rota pode apontar para um curso que não existe no novo escopo.
    if (['course','quiz','certificate'].includes((location.hash || '').split('/')[1])) { history.replaceState(null,'','#/home'); }
    await route(false);
  }
};
ACTIONS['reload-organization-context'] = () => location.reload();
// Navegação da academia: mantém os controles organizacionais e os acessos por função.
// Ícones de traço, sem dependência de rede. Os rótulos ficam nos controles.
const academyIcons = {
  home: 'M3 10l9-7 9 7v10H15v-7H9v7H3Z',
  mine: 'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1ZM12 6v14',
  courses: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  paths: 'M6 6h10a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h12m-3-3 3 3-3 3M6 4a2 2 0 1 0 0 4 2 2 0 1 0 0-4',
  library: 'M4 4v16M9 4v16M14 4l5 16',
  certificates: 'M7 14l-1 8 6-3 6 3-1-8M19 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0M9 9l2 2 4-4',
  admin: 'M4 20V10m8 10V4m8 16v-6',
  bookmark: 'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  bell: 'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20q2 2 4 0',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  exit: 'M10 4H4v16h6m0-8h11m-4-4 4 4-4 4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6'
};
function academyIcon(name) {
  return `<svg class="ac-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${academyIcons[name]}"/></svg>`;
}

// Não altera os registros de conquistas legados.
function learningNotifications(uid) {
  return S.notifications.filter(n => n.userId === uid &&
    !(n.link === '#/profile' && /Nova conquista:|Você subiu para o nível/.test(n.text)));
}
function renderChrome() {
  const u = me(); applyTheme();
  document.body.classList.toggle('corporate-session', !!u);
  if (!u) { discardOrganizationalContextDraft(false); nav.innerHTML = ''; $('user-area').innerHTML = ''; return; }
  const cur = location.hash.split('/')[1] || 'home';
  const groups = [['home','Início'], ['mine','Meus cursos','course','quiz'], ['paths','Trilhas'], ['courses','Catálogo'], ['videos','Vídeos'], ['library','Biblioteca','updates']];
  if (isStaff()) groups.push(['admin/dashboard', isAdmin() ? 'Administração' : 'Gestão', 'admin']);
  nav.innerHTML = groups.map(([k,name,...related]) => `<a href="#/${k}" ${k===cur || related.includes(cur) ? 'aria-current="page"' : ''}>${name}</a>`).join('');
  const context = organizationalContextControls();
  const org = O.organizations.find(item => item.id === O.context.organizationId);
  const unit = O.units.find(item => item.id === O.context.unitId);
  const sector = O.sectors.find(item => item.id === O.context.sectorId);
  const expanded = $('me-menu')?.open || (!org && !isAdmin());
  const unread = learningNotifications(u.id).filter(n => !n.read).length;
  $('user-area').innerHTML = `<a class="nav-bell" href="#/notifications" aria-label="Notificações${unread ? ', '+unread+' não lidas' : ''}">${academyIcon('bell')}${unread ? `<span class="corporate-unread">${unread}</span>` : ''}</a>
    <details class="me-menu" id="me-menu" ${expanded ? 'open' : ''}>
      <summary aria-label="Menu da conta e organização"><span>${esc(initials(u.name))}</span><b>${esc(u.name.trim().split(/\s+/)[0])}</b><i aria-hidden="true"></i></summary>
      <div class="me-links">
        <div class="me-identity"><strong>${esc(u.name)}</strong><small>${esc([org?.name,unit?.name,sector?.name].filter(Boolean).join(' · ') || 'Selecionar organização')}</small></div>
        ${context}
        <a href="#/profile">Meu desenvolvimento</a><a href="#/certificates">Certificados</a>
        <a href="#/account">Minha conta</a><button type="button" data-action="logout">Sair</button>
      </div></details>`;
}

// Navega para um endereço (se já está nele, apenas redesenha).
const go = (h) => (location.hash === h ? route() : (location.hash = h));
const rerender = () => route(false); // redesenha a tela atual sem voltar ao topo

// ROTEADOR: lê o endereço (#/courses, #/store...) e decide qual tela mostrar.
async function route(scroll = true) {
  const version = ++routeVersion;
  if (organizationalContextChanging) return;
  if (organizationalContextRecoveryRequired) {
    renderChrome();
    app.innerHTML = '<section class="panel empty"><h1>Conexão interrompida</h1><p>Não foi possível confirmar a organização ativa. Recarregue a plataforma antes de continuar.</p><button class="btn" data-action="reload-organization-context">Recarregar plataforma</button></section>';
    return;
  }
  stopMedia();
  const [, page, a, b] = (location.hash || '#/home').split('/');
  try {
    if (!backendReady) await initializeBackend();
    if (!routeIsCurrent(version)) return;
    if (new URLSearchParams(location.search).get('recovery') === '1') { renderChrome(); VIEWS.resetPassword(); return; }
    if (page === 'verify') { renderChrome(); await viewVerify(a); return; } // verificação pública de certificado
    const u = me(); renderChrome();
    if (!u) { page === 'register' ? viewRegister() : viewLogin(); return; }
    if (!isAdmin() && !O.context.organizationId) {
      app.innerHTML = '<section class="panel empty"><h1>Vínculo organizacional necessário</h1><p>Esta conta ainda não tem acesso a uma organização ativa. Solicite ao administrador que associe seu usuário a uma unidade ou setor.</p></section>';
      return;
    }
    if (u.mustChange && page !== 'account') { go('#/account'); return; } // troca de senha obrigatória
    if (scroll) closeModal();
    await (VIEWS[page] || VIEWS.home)(a, b);
  } catch (e) {
    if (!routeIsCurrent(version)) return;
    app.innerHTML = `<div class="panel empty"><h2>Não foi possível abrir</h2><p>${esc(e.message)}</p><a class="btn" href="#/home">Voltar ao início</a></div>`;
  }
  if (routeIsCurrent(version)) { renderChrome(); if (scroll) window.scrollTo(0, 0); }
}
VIEWS.login = VIEWS.register = () => go('#/home');
VIEWS.resetPassword = () => {
  app.innerHTML = `<section class="auth panel"><h1>Redefinir senha</h1><form data-form="resetpassword">
    <label>Nova senha (8+ caracteres, letras e números)<input name="password" type="password" autocomplete="new-password" required minlength="8"></label>
    <label>Repita a nova senha<input name="password2" type="password" autocomplete="new-password" required minlength="8"></label>
    <button class="btn" type="submit">Salvar senha</button></form></section>`;
};

// ---------- Login e cadastro ----------
function authStory() {
  return `<div class="book-login login-editorial"><div>
      <h1>Conhecimento para evoluir no trabalho.</h1>
      <p>Aprenda novos processos, consulte procedimentos e acompanhe sua formação profissional.</p>
      <div class="login-topics"><span>Integração</span><span>Capacitação contínua</span><span>Treinamentos</span></div>
    </div></div>`;
}
function viewLogin() {
  app.innerHTML = `<section class="auth-screen">
    ${authStory()}
    <div class="auth panel"><h2>Entre na sua conta</h2>
      <p class="muted">Use seu e-mail e sua senha de acesso.</p>
      ${LOCAL_MODE ? '<div class="notice">Modo de teste local — e-mail: <strong>admin@local.test</strong> · senha: <strong>admin123</strong>. Seus dados ficam salvos somente neste navegador.</div>' : ''}
      <form data-form="login">
        <label>E-mail<input name="email" type="email" autocomplete="username" placeholder="voce@empresa.com.br" required></label>
        <label>Senha<input name="password" type="password" autocomplete="current-password" placeholder="Sua senha" required></label>
        <button class="btn" type="submit">Entrar na plataforma <span aria-hidden="true">→</span></button>
        <button class="link-btn" type="button" data-action="forgot">Esqueci a senha</button>
      </form>
      ${S.settings.openSignup ? '<p class="auth-switch">Ainda não tem conta? <a href="#/register">Criar meu acesso</a></p>' : '<p class="auth-switch muted">Cadastros são feitos pelo administrador.</p>'}</div>
  </section>`;
}
function viewRegister() {
  if (!S.settings.openSignup) return viewLogin();
  app.innerHTML = `<section class="auth-screen">
    ${authStory()}
    <div class="auth panel"><h2>Crie seu acesso</h2>
      <p class="muted">Preencha seus dados para entrar na plataforma.</p>
      <div class="notice">A conta será criada como aluno. Um administrador poderá ajustar seu perfil depois.</div>
      <form data-form="register">
        <label>Nome completo<input name="name" autocomplete="name" placeholder="Como podemos chamar você?" required minlength="2"></label>
        <label>E-mail<input name="email" type="email" autocomplete="username" placeholder="voce@empresa.com.br" required></label>
        ${sel('Departamento', 'dept', [['', 'Selecione...'], ...S.depts.map((d) => [d, d])], '')}
        <label>Senha (8+ caracteres, letras e números)<input name="password" type="password" autocomplete="new-password" required minlength="8"></label>
        <label>Repita a senha<input name="password2" type="password" autocomplete="new-password" required minlength="8"></label>
        <button class="btn" type="submit">Criar minha conta <span aria-hidden="true">→</span></button>
      </form><p class="auth-switch">Já tem conta? <a href="#/login">Entrar</a></p></div>
  </section>`;
}
FORMS.login = async (d) => {
  if (LOCAL_MODE) {
    const email = d.email.trim().toLowerCase();
    const u = S.users.find((x) => x.email.toLowerCase() === email);
    if (!u || !(await verifyLocalPassword(d.password, localPasswords[u.authId]))) fail('E-mail ou senha incorretos.');
    if (!u.active || u.pending) fail(u.pending ? 'A conta aguarda aprovação.' : 'A conta está desativada. Fale com o administrador.');
    sessionId = u.id; sessionAuthId = u.authId; u.lastLogin = Date.now();
    localStorage.setItem(LOCAL_SESSION_KEY, String(u.id));
    audit('Login'); save(); go('#/home'); return;
  }
  const { data, error } = await backend.auth.signInWithPassword({ email: d.email.trim().toLowerCase(), password: d.password });
  if (error) fail('E-mail ou senha incorretos.');
  if (!(await loadRemoteState(data.user))) return;
  audit('Login'); save(); go('#/home');
};
FORMS.register = async (d) => {
  if (!S.settings.openSignup) fail('Cadastro fechado.');
  if (d.name.trim().length < 2) fail('Informe o nome (mínimo 2 letras).');
  if (d.password !== d.password2) fail('As senhas não coincidem.');
  if (!pwOk(d.password)) fail(PW_MSG);
  const avatar = normalizeAvatar(AVATAR_DEFAULT);
  if (LOCAL_MODE) {
    const email = d.email.trim().toLowerCase();
    if (S.users.some((u) => u.email.toLowerCase() === email)) fail('Já existe uma conta com este e-mail.');
    const u = { id: nid(), authId: `local-${nid()}`, name: d.name.trim(), email, role: 'aluno', dept: d.dept || '',
      jobTitle: '', active: true, pending: !!S.settings.requireApproval, points: 0, xp: 0, badges: [], theme: 'dark', avatar,
      createdAt: Date.now(), lastLogin: null, streak: 0, lastCheckin: null, fails: 0, lockUntil: 0, mustChange: false };
    S.users.push(u); localPasswords[u.authId] = await hashLocalPassword(d.password);
    localStorage.setItem(LOCAL_PASSWORDS_KEY, JSON.stringify(localPasswords)); save();
    if (u.pending) { toast('Cadastro criado. A conta aguarda aprovação do administrador.'); go('#/login'); return; }
    sessionId = u.id; sessionAuthId = u.authId; u.lastLogin = Date.now(); localStorage.setItem(LOCAL_SESSION_KEY, String(u.id));
    audit('Cadastro'); save(); go('#/home'); return;
  }
  const { data, error } = await backend.auth.signUp({ email: d.email.trim().toLowerCase(), password: d.password, options: { data: { name: d.name.trim(), dept: d.dept || '', avatar } } });
  if (error) fail(error.message);
  if (!data.session) { toast('Cadastro criado. Confirme o e-mail para entrar.'); go('#/login'); return; }
  if (!(await loadRemoteState(data.user))) { go('#/login'); return; }
  audit('Cadastro'); save(); go('#/home');
};
ACTIONS.forgot = async () => {
  if (LOCAL_MODE) { toast('A redefinição por e-mail será configurada quando o banco estiver pronto. Para testar, use a conta de demonstração.'); return; }
  const email = prompt('Informe o e-mail da conta para receber o link de redefinição:');
  if (!emailOk(email)) return;
  const { error } = await backend.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: location.origin + location.pathname + '?recovery=1' });
  if (error) fail(error.message);
  toast('Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.');
};
FORMS.resetpassword = async (d) => {
  if (d.password !== d.password2) fail('As senhas não coincidem.');
  if (!pwOk(d.password)) fail(PW_MSG);
  if (LOCAL_MODE) fail('A redefinição por link será configurada quando o banco estiver pronto.');
  const { error } = await backend.auth.updateUser({ password: d.password });
  if (error) fail(error.message);
  history.replaceState(null, '', location.pathname); toast('Senha redefinida. Entre novamente.'); await backend.auth.signOut(); go('#/login');
};
ACTIONS.logout = async () => {
  audit('Logout'); save(); clearTimeout(saveTimer);
  let saveError = null;
  if (!LOCAL_MODE) {
    try { await saveQueue; await syncRemoteState(); }
    catch (error) { saveError = error; }
    try {
      const { error } = await backend.auth.signOut();
      if (error) throw error;
    } catch (error) {
      sessionId = null; sessionAuthId = null; remoteReady = false; go('#/login');
      toast(`Não foi possível encerrar a sessão no Supabase: ${error.message}`, true);
      return;
    }
  } else localStorage.removeItem(LOCAL_SESSION_KEY);
  sessionId = null; sessionAuthId = null; remoteReady = false; go('#/login');
  if (saveError) toast(`Sessão encerrada, mas houve uma falha ao salvar: ${saveError.message}`, true);
};
