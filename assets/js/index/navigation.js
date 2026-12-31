// ============================================================================
// 6. NAVEGAÇÃO, TEMA E LOGIN
// ============================================================================
const app = $('app'), nav = $('nav');
let mediaUrl = null;
function stopMedia() { if (mediaUrl?.startsWith('blob:')) URL.revokeObjectURL(mediaUrl); mediaUrl = null; }

// Aplica tema, cor de destaque e nome da plataforma.
function applyTheme() {
  document.documentElement.dataset.theme = me()?.theme === 'light' ? 'light' : 'dark';
  const accent = (S.settings.accent || '').toLowerCase();
  document.documentElement.style.setProperty('--brand', accent === '#0b6e5f' ? '#7057f5' : (S.settings.accent || '#7057f5'));
  $('brand-name').textContent = S.settings.platformName;
  $('brand').setAttribute('aria-label', `${S.settings.platformName} — Aprender abre possibilidades`);
  document.title = S.settings.platformName;
}
function organizationalContextControls() {
  if (!O || !me()) return '';
  const { organizationId, unitId, sectorId } = O.context;
  const admin = isAdmin();
  const memberships = ownActiveMemberships();
  const activeMemberships = memberships.filter((item) => item.organizationId === organizationId);
  const organizations = O.organizations.filter((item) => item.status === 'active'
    && (admin || memberships.some((membership) => membership.organizationId === item.id)));
  const units = O.units.filter((item) => item.status === 'active' && item.organizationId === organizationId
    && (admin || activeMemberships.some((membership) => !membership.unitId || membership.unitId === item.id)));
  const sectors = O.sectors.filter((item) => item.status === 'active'
    && item.organizationId === organizationId && item.unitId === unitId
    && (admin || activeMemberships.some((membership) => (!membership.unitId || membership.unitId === unitId)
      && (!membership.sectorId || membership.sectorId === item.id))));
  const organizationWide = admin || activeMemberships.some((membership) => !membership.unitId && !membership.sectorId);
  const unitWide = admin || activeMemberships.some((membership) =>
    (!membership.unitId || membership.unitId === unitId) && !membership.sectorId);
  const options = (items, selected, placeholder, label, field, disabled = false, emptyDisabled = false) => `<label class="org-context-field"><span>${label}</span><select data-org-context="${field}" ${disabled || organizationalContextChanging ? 'disabled' : ''}>
    <option value="" ${emptyDisabled ? 'disabled' : ''} ${!selected ? 'selected' : ''}>${placeholder}</option>${items.map((item) => `<option value="${esc(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}
  </select></label>`;
  return `<div class="organizational-context" aria-label="Escopo dos dados" aria-busy="${organizationalContextChanging}">
    ${options(organizations, organizationId, admin ? 'Dados sem organização' : 'Selecione', 'Organização', 'organization', !organizations.length, !admin)}
    ${options(units, unitId, organizationWide ? 'Todas as unidades' : 'Selecione uma unidade', 'Unidade', 'unit', !organizationId || !units.length, Boolean(organizationId && !organizationWide))}
    ${options(sectors, sectorId, unitWide ? 'Todos os setores' : 'Selecione um setor', 'Setor', 'sector', !unitId || !sectors.length, Boolean(unitId && !unitWide))}
  </div>`;
}
async function handleOrganizationalContextChange(field, value) {
  if (organizationalContextChanging || organizationalContextRecoveryRequired) return;
  const next = { ...O.context };
  const admin = isAdmin();
  if (field === 'organization') {
    next.organizationId = value || null; next.unitId = null; next.sectorId = null;
    if (value && !admin) {
      const membership = preferredMembership(value);
      if (membership) {
        next.unitId = membership.unitId || null;
        next.sectorId = membership.sectorId || null;
      }
    }
  } else if (field === 'unit') {
    next.unitId = value || null; next.sectorId = null;
    if (value && !admin) {
      const membership = preferredMembership(next.organizationId, value);
      next.sectorId = membership?.sectorId || null;
    }
  } else if (field === 'sector') {
    next.sectorId = value || null;
  } else return;
  if (next.organizationId === O.context.organizationId
      && next.unitId === O.context.unitId && next.sectorId === O.context.sectorId) return;
  if (next.organizationId ? !validOrganizationalScope(next.organizationId, next.unitId, next.sectorId)
    || (!admin && !ownActiveMemberships(next.organizationId).some((membership) =>
      membershipCoversScope(membership, next.organizationId, next.unitId, next.sectorId)))
    : !admin) {
    toast('Selecione um escopo válido para sua conta.', true);
    renderChrome();
    return;
  }
  organizationalContextChanging = true;
  document.querySelectorAll('[data-org-context]').forEach((select) => { select.disabled = true; });
  closeModal();
  stopMedia();
  $('app').innerHTML = '<div class="panel empty" role="status" aria-live="polite">Atualizando o escopo dos dados…</div>';
  try {
    await changeOrganizationalContext(next.organizationId, next.unitId, next.sectorId);
    if (typeof resetCourseFilters === 'function') resetCourseFilters();
  } catch (error) {
    toast(error.message || 'Não foi possível trocar a organização.', true);
  } finally {
    organizationalContextChanging = false;
    await route(false);
  }
}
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
  if (!u) { nav.innerHTML = ''; $('user-area').innerHTML = ''; return; }
  const cur = location.hash.split('/')[1] || 'home';
  const link = (href, label, related = []) => {
    const page = href.split('/')[0], active = cur === page || related.includes(cur);
    return `<a href="#/${href}"${active ? ' class="active" aria-current="page"' : ''}>${academyIcon(page)}${label}</a>`;
  };
  nav.innerHTML = `<span class="ac-nav-title">Meu desenvolvimento</span>` +
    link('home', 'Início') + link('mine', 'Meus cursos', ['course', 'quiz']) +
    link('paths', 'Minhas trilhas') + link('certificates', 'Certificados', ['certificate']) +
    '<span class="ac-nav-title">Explorar</span>' + link('courses', 'Catálogo') +
    link('library', 'Biblioteca', ['videos', 'updates']) +
    (isStaff() ? link('admin/dashboard', isAdmin() ? 'Administração' : 'Gestão') : '');
  const unread = learningNotifications(u.id).filter(n => !n.read).length;
  const context = organizationalContextControls();
  const org = O.organizations.find(item => item.id === O.context.organizationId);
  const expanded = $('org-switch')?.open || !org;
  $('user-area').innerHTML = `${context ? `<details id="org-switch" ${expanded ? 'open' : ''}><summary>${esc(org?.name || 'Selecionar organização')}</summary>${context}</details>` : ''}
    <a class="corporate-utility" href="#/notifications">${academyIcon('bell')}Notificações${unread ? `<span class="corporate-unread">${unread}</span>` : ''}</a>
    <a class="corporate-utility" href="#/account">${academyIcon('user')}Minha conta</a>
    <div class="ac-account"><a class="user-link corporate-user" href="#/profile"><span class="corporate-initials" aria-hidden="true">${esc(initials(u.name))}</span><span class="corporate-user-text"><strong>${esc(u.name)}</strong><small>${esc(u.jobTitle || ROLE[u.role] || '')}</small></span></a>
    <button class="corporate-utility" data-action="logout" aria-label="Sair" title="Sair">${academyIcon('exit')}</button></div>`;
}
// Navega para um endereço (se já está nele, apenas redesenha).
const go = (h) => (location.hash === h ? route() : (location.hash = h));
const rerender = () => route(false); // redesenha a tela atual sem voltar ao topo

// ROTEADOR: lê o endereço (#/courses, #/store...) e decide qual tela mostrar.
async function route(scroll = true) {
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
    app.innerHTML = `<div class="panel empty"><h2>Não foi possível abrir</h2><p>${esc(e.message)}</p><a class="btn" href="#/home">Voltar ao início</a></div>`;
  }
  renderChrome(); if (scroll) window.scrollTo(0, 0);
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
  return `<div class="ac-welcome"><span class="ac-label">${esc(S.settings.platformName)}</span>
    <h1>Aprenda no seu ritmo.</h1><p>Da integração à reciclagem, encontre as aulas e os procedimentos da sua equipe.</p></div>`;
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
