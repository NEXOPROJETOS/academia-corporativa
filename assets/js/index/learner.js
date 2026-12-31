// ============================================================================
// 7. TELAS DO ALUNO
// ============================================================================
// Cursos que o usuário pode ver: staff vê todos; aluno vê os publicados e os que já está inscrito.
const visibleCourses = (u) => S.courses.filter((c) => isStaff() || c.status === 'publicado' || isEnrolled(u.id, c.id));
// Seletor de filtro: ao mudar, atualiza a lista na hora (veja o evento "input" na seção 9).
const fsel = (label, key, opts, val) => `<label>${label}<select data-filter="${key}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
function ytId(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (!['https:','http:'].includes(u.protocol) || u.username || u.password) return '';
    const host = u.hostname.toLowerCase().replace(/^www\./,'').replace(/^m\./,'');
    const parts = u.pathname.split('/').filter(Boolean);
    const id = host === 'youtu.be' ? parts[0]
      : ['youtube.com','youtube-nocookie.com','music.youtube.com'].includes(host)
        ? (parts[0] === 'watch' ? u.searchParams.get('v') : ['embed','shorts','live','v'].includes(parts[0]) ? parts[1] : '') : '';
    return /^[\w-]{11}$/.test(id || '') ? id : '';
  } catch { return ''; }
}
const ANNOUNCEMENT_CATEGORIES = {
  novo: { label: 'NOVO', className: 'new' },
  comunicado: { label: 'COMUNICADO', className: 'notice' },
  melhoria: { label: 'MELHORIA', className: 'improve' }
};
const announcementStatus = (item) => item.status || 'published';
const announcementDate = (item) => Number(item.status === 'scheduled' ? item.scheduledAt : (item.publishedAt || item.at)) || 0;
const isAnnouncementVisible = (item, now = Date.now()) => {
  const status = announcementStatus(item);
  if (!['published', 'scheduled'].includes(status)) return false;
  const date = announcementDate(item);
  return date <= now;
};
const visibleAnnouncements = () => S.announcements.filter((item) => isAnnouncementVisible(item))
  .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || announcementDate(b) - announcementDate(a));
const announcementCard = (item, imageUrl = '') => {
  const category = ANNOUNCEMENT_CATEGORIES[item.category] || ANNOUNCEMENT_CATEGORIES.comunicado;
  const description = item.description || item.text || '';
  return `<article class="update-card">
    <div class="update-card-meta"><span class="update-category ${category.className}">${category.label}</span>
      <time datetime="${new Date(announcementDate(item)).toISOString()}">${fmtDate(announcementDate(item))}</time></div>
    ${item.pinned ? '<span class="update-pinned">Fixada</span>' : ''}
    <h3>${esc(item.title)}</h3><p>${esc(description)}</p>
    ${imageUrl ? `<img class="update-image" src="${esc(imageUrl)}" alt="${esc(item.imageAlt || item.title)}" loading="lazy">` : ''}
  </article>`;
};

// ---------- INÍCIO ----------
// Mantém a ordem das aulas em caso de empate. Vídeos em andamento retomam na posição salva.
function studyStep(u, c, p, completedAt) {
  const lessons = lessonsOf(c.id);
  let current = null, activity = 0, lastWatch = -1;
  for (const lesson of lessons) {
    const video = S.watch?.[u.id + ':' + lesson.id];
    const watched = Number(video?.updatedAt) || (video?.pos > 0 ? 1 : 0);
    activity = Math.max(activity, watched, completedAt.get(lesson.id) || 0);
    if (watched > lastWatch && !completedAt.has(lesson.id) && !lockedLesson(lesson, lessons, u, c)) {
      current = lesson;
      lastWatch = watched;
    }
  }
  return { current, activity, exam: p.total > 0 && p.done === p.total && !p.quizOk };
}
function developmentSummary(u) {
  const completedAt = new Map();
  for (const item of S.progress) {
    if (item.userId === u.id) completedAt.set(item.lessonId,
      Math.max(completedAt.get(item.lessonId) || 0, Number(item.at) || 0));
  }
  const mine = S.enrollments.filter(e => e.userId === u.id)
    .map(e => ({ e, c: course(e.courseId), p: courseProg(u.id, e.courseId) })).filter(x => x.c);
  const pending = mine.filter(x => !x.p.complete);
  const required = pending.filter(x => x.c.mandatory)
    .sort((a, b) => (dueOf(a.e, a.c) || '9').localeCompare(dueOf(b.e, b.c) || '9'));
  const minutes = [...completedAt.keys()].map(lesson).filter(Boolean)
    .reduce((total, l) => total + Math.max(0, Number(l.duration) || 0), 0);
  const steps = pending.map(x => ({ ...x, ...studyStep(u, x.c, x.p, completedAt) }))
    .filter(x => x.current || x.exam)
    .sort((a, b) => b.activity - a.activity || Number(!!b.p.done) - Number(!!a.p.done)
      || Number(a.exam) - Number(b.exam) || (dueOf(a.e, a.c) || '9').localeCompare(dueOf(b.e, b.c) || '9'));
  return { mine, pending, required, minutes: Math.round(minutes), completed: mine.length - pending.length, next: steps[0] };
}
const corporateProgress = p => `<div class="corporate-progress" role="progressbar" aria-label="Aulas concluídas" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.pct}"><span style="width:${p.pct}%"></span></div>`;
function programFor(c, u) {
  const lessons = lessonsOf(c.id);
  return `<ol class="syllabus">${lessons.map((l,i) => {
    const done = isDone(u.id,l.id), locked = lockedLesson(l,lessons,u,c);
    return `<li><button type="button" data-action="jump-to-lesson" data-id="${l.id}" ${locked?'disabled':''}>
      <span class="number">${done?'✓':i+1}</span><span>${esc(l.title)}
      <small>${locked?'Conclua a aula anterior':done?'Concluída':fmtDur(l.duration)}</small></span>
      ${locked?'':academyIcon('arrow')}</button></li>`;
  }).join('')}</ol>`;
}
ACTIONS.program = d => {
  const c = course(d.id), u = me();
  if (!u || !c || !isEnrolled(u.id,c.id)) return;
  openModal(c.title, programFor(c,u));
};
ACTIONS['jump-to-lesson'] = d => {
  const l = lesson(d.id), u = me();
  const c = l && course(l.courseId);
  if (!u || !l || !c || !isEnrolled(u.id,c.id) || lockedLesson(l,lessonsOf(c.id),u,c)) return;
  curCourse = l.courseId; curLesson = l.id; courseTab = 'aulas';
  closeModal(); go('#/course/'+curCourse);
};
// Entrada editorial: destaque para o próximo passo real, sem ilustrações de jogo.
function studyHero({next,mine,pending}) {
  if (!next) return `<section class="opening opening-editorial opening-empty"><div class="opening-inner"><div class="current">
    <div class="context-line">Academia de desenvolvimento</div>
    <h1>${pending.length?'Aulas a publicar':mine.length?'Treinamentos em dia':'Comece seu próximo aprendizado'}</h1>
    <p class="chapter">${pending.length?'Os conteúdos das suas matrículas ainda não estão disponíveis.':mine.length?'Você concluiu os treinamentos inscritos. Explore novos conteúdos.':'Você ainda não está inscrito em cursos. Explore o catálogo da sua organização.'}</p>
    <div class="study-actions"><a class="return" href="#/courses">Ver catálogo ${academyIcon('arrow')}</a><a class="hero-secondary" href="#/videos">Vídeos</a><a class="hero-secondary" href="#/library">Biblioteca</a></div>
    </div></div></section>`;
  const {c,p,current,exam,e} = next;
  const pos = exam ? 0 : lessonsOf(c.id).findIndex(l => l.id === current.id)+1;
  const headline = exam ? 'Avaliação final' : current.title || c.title;
  const exhausted = exam && quizOf(c.id)?.maxAttempts && S.attempts.filter(a=>a.userId===me().id && a.courseId===c.id).length >= quizOf(c.id).maxAttempts;
  return `<section class="opening opening-editorial"><div class="opening-inner">
    <div class="current"><div class="context-line">${esc(c.title)}</div>
      <h1>${esc(headline)}</h1>
      <div class="chapter">${exam ? (exhausted ? 'Limite de tentativas atingido. Consulte o instrutor.' : 'Todas as aulas concluídas. Sua avaliação está disponível.') : `Aula ${pos} de ${p.total}<span aria-hidden="true">·</span>${academyIcon('clock')} ${fmtDur(current.duration)}`}</div>
      <div class="study-actions"><a class="return" ${exhausted?'':'data-action="resume"'} href="#/course/${c.id}" data-id="${c.id}">${exam?(exhausted?'Ver treinamento':'Abrir avaliação'):p.done || next.activity?'Continuar aula':'Iniciar curso'} ${academyIcon('arrow')}</a>
        ${p.total ? `<button type="button" data-action="program" aria-haspopup="dialog" data-id="${c.id}">Ver aulas</button>` : ''}</div>
    </div><aside class="opening-overview" aria-label="Progresso do curso"><div class="overview-label">Progresso do treinamento</div>
        <strong>${p.pct}<small>%</small></strong>
        ${corporateProgress(p)}
        <p>${p.done} de ${p.total} aulas concluídas</p>
        ${dueTag(dueOf(e,c),p.complete)}
        <a href="#/mine">Meus cursos ${academyIcon('arrow')}</a>
      </aside></div></section>`;
}

ACTIONS.resume = (data, el, event) => {
  if (event?.ctrlKey || event?.metaKey || event?.shiftKey || event?.altKey) return;
  const step = developmentSummary(me()).next;
  if (step?.c.id !== Number(data.id)) return;
  curCourse = step.c.id;
  curLesson = step.current?.id || null;
  courseTab = step.exam ? 'prova' : 'aulas';
};
// A lista usa somente cursos e matrículas carregados para o escopo ativo.
let deskFilter = 'pending';
function deskCourses() {
  const u = me(), d = developmentSummary(u);
  const lists = {
    pending: d.pending.map(x => x.c),
    finished: d.mine.filter(x => x.p.complete).map(x => x.c),
    saved: visibleCourses(u).filter(c => isFav(u.id, c.id))
  };
  const tabs = [['pending','Em andamento'],['finished','Concluídos'],['saved','Salvos']];
  return `<div class="desk-tabs">${tabs.map(([key,label]) => `<button data-action="desk" data-view="${key}" aria-pressed="${key === deskFilter}">${label} <span>${lists[key].length}</span></button>`).join('')}</div>
    <div aria-live="polite">${lists[deskFilter].map(c => courseCard(c,u)).join('') || `<p class="muted">${deskFilter === 'saved' ? 'Use o marcador ao lado de um curso para guardá-lo aqui.' : deskFilter === 'pending' && !d.mine.length ? 'Você ainda não está inscrito em cursos.' : 'Nenhum curso nesta lista.'}</p>`}</div>`;
}
ACTIONS.desk = d => {
  if (!['pending','finished','saved'].includes(d.view)) return;
  const list = $('desk-list'); if (!list) return;
  deskFilter = d.view;
  list.innerHTML = deskCourses();
  list.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
};
function requiredDesk(d) {
  const rows = d.required.slice(0,5).map(({c,e,p}) => `<div class="corporate-required-row"><div><a href="#/course/${c.id}">${esc(c.title)}</a><small>${p.done}/${p.total} aulas${p.quizOk ? '' : ' · Prova pendente'}</small></div><div>${dueTag(dueOf(e,c)) || '<span class="corporate-status">Sem prazo definido</span>'}</div></div>`);
  return `<aside class="case ac-agenda"><h2>Treinamentos obrigatórios</h2>
    ${rows.length ? `<div class="corporate-required-list">${rows.join('')}</div><a class="another" href="#/mine">Ver meus cursos ${academyIcon('arrow')}</a>` : '<p>Nenhum treinamento obrigatório pendente.</p>'}
    <div class="ac-agenda-links"><a href="#/library">Consultar procedimentos ${academyIcon('arrow')}</a><a href="#/updates">Atualizações ${academyIcon('arrow')}</a></div></aside>`;
}
VIEWS.home = () => {
  const u = me(), d = developmentSummary(u);
  app.innerHTML = `<div class="desk">${studyHero(d)}
    <div class="desk-inner"><section>
      <div class="desk-head"><h2>Meus cursos</h2><a href="#/courses">Catálogo ${academyIcon('arrow')}</a></div>
      <div id="desk-list">${deskCourses()}</div>
    </section>${requiredDesk(d)}</div>
    <div class="desk-summary"><details class="ac-summary"><summary>Meu desenvolvimento</summary>
      <section class="corporate-metrics" aria-label="Indicadores de capacitação">
        <div><span>Cursos concluídos</span><strong>${d.completed}<small> / ${d.mine.length}</small></strong><small>Dos cursos inscritos</small></div>
        <div><span>Carga horária concluída</span><strong>${fmtDur(d.minutes)}</strong><small>Duração das aulas concluídas</small></div>
        <div><span>Pendências obrigatórias</span><strong>${d.required.length}</strong><small>${d.required.length ? 'Treinamentos a concluir' : 'Nenhuma pendência obrigatória'}</small></div>
      </section><a class="btn ghost small" href="#/profile">Ver perfil profissional</a></details></div></div>`;
};

ACTIONS.checkin = async () => { const t = LOCAL_MODE ? checkin(me().id) : await rpc('daily_checkin'); if (t) toast(`Check-in feito! +${t} pontos`); renderChrome(); rerender(); };
ACTIONS.seed = async () => { need('admin'); await seedDemo(); toast('Cursos, aulas e produtos de demonstração carregados.'); rerender(); };

VIEWS.updates = async () => {
  const version = routeVersion;
  await refreshAnnouncements();
  if (!routeIsCurrent(version)) return;
  const items = visibleAnnouncements();
  const images = await announcementImageURLs(items);
  if (!routeIsCurrent(version)) return;
  app.innerHTML = `<div class="updates-history">
    <div class="page-head"><div><span class="eyebrow">ACADEMIA CORPORATIVA</span><h1>Atualizações</h1><p class="muted">Novidades, comunicados e melhorias da plataforma.</p></div><a class="btn ghost" href="#/home">Voltar ao início</a></div>
    ${items.length ? `<div class="updates-history-list">${items.map((item) => announcementCard(item, images.get(String(item.id)))).join('')}</div>` : '<div class="panel empty"><h2>Nenhuma novidade publicada</h2><p class="muted">Quando houver atualizações, elas aparecerão aqui.</p></div>'}
  </div>`;
};

// ---------- CATÁLOGO DE CURSOS ("Cursos" e "Meus cursos") ----------
let catalogMode = 'all';
function resetCourseFilters() {
  Object.assign(FILTERS.C, { q: '', area: '', level: '', status: '', cat: '', sort: 'recent' });
}
ACTIONS['clear-courses'] = () => { resetCourseFilters(); viewCatalog(); };
function openCatalog(mode) {
  if (mode !== catalogMode) resetCourseFilters();
  catalogMode = mode;
  viewCatalog();
}
VIEWS.courses = () => openCatalog('all');
VIEWS.mine = () => openCatalog('mine');
// Aplica busca, filtros e ordenação.
function filterCourses(u) {
  const f = FILTERS.C; let L = visibleCourses(u);
  if (catalogMode === 'mine') L = L.filter((c) => isEnrolled(u.id, c.id));
  const q = searchKey(f.q); if (q) L = L.filter((c) => searchKey([c.title, c.description, c.area, c.instructor].join(' ')).includes(q));
  if (f.cat) L = L.filter((c) => c.category === f.cat); if (f.area) L = L.filter((c) => c.area === f.area); if (f.level) L = L.filter((c) => c.level === f.level);
  const st = { inscritos: (c) => isEnrolled(u.id, c.id), nao: (c) => !isEnrolled(u.id, c.id), andamento: (c) => isEnrolled(u.id, c.id) && !courseProg(u.id, c.id).complete && courseProg(u.id, c.id).done > 0,
    concluidos: (c) => courseProg(u.id, c.id).complete, obrigatorios: (c) => c.mandatory, favoritos: (c) => isFav(u.id, c.id) }[f.status];
  if (st) L = L.filter(st);
  const by = { recent: (a, b) => b.createdAt - a.createdAt, title: (a, b) => a.title.localeCompare(b.title), popular: (a, b) => S.enrollments.filter((e) => e.courseId === b.id).length - S.enrollments.filter((e) => e.courseId === a.id).length, rating: (a, b) => avgRating(b.id).avg - avgRating(a.id).avg }[f.sort];
  return L.sort(by);
}
const courseListHTML = () => {
  const u = me(), L = filterCourses(u), count = $('course-result-count');
  if (count) count.textContent = `${L.length} ${L.length === 1 ? 'curso encontrado' : 'cursos encontrados'}`;
  return L.length ? L.map(c => courseCard(c, u)).join('') : `<div class="panel empty" style="grid-column:1/-1">Nenhum curso encontrado. <button class="btn ghost small" data-action="clear-courses">Limpar filtros</button></div>`;
};
REFRESH.C = () => { $('course-list').innerHTML = courseListHTML(); };
function viewCatalog() {
  const f = FILTERS.C, areas = [...new Set(visibleCourses(me()).map((c) => c.area).filter(Boolean))].sort();
  const mine = catalogMode === 'mine', resultCount = filterCourses(me()).length;
  app.innerHTML = `<header class="corporate-page-heading corporate-catalog-heading"><div><h1>${mine ? 'Meus cursos' : 'Catálogo'}</h1><p>${mine ? 'Acompanhe seus cursos e retome de onde parou.' : 'Conhecimento por área, nível e formato.'}</p></div>
      <div class="actions">${mine ? '<a class="btn ghost" href="#/courses">Explorar catálogo</a>' : '<a class="btn ghost" href="#/videos">Vídeos</a><a class="btn ghost" href="#/updates">Atualizações</a>'}${isStaff() ? '<button class="btn" data-action="course-new">+ Criar curso</button>' : ''}</div></header>
    <div class="catalog-tools"><label class="catalog-search">${academyIcon('search')}<input type="search" aria-label="Buscar no catálogo" data-filter="C.q" value="${esc(f.q)}" placeholder="Busque por curso, tema ou instrutor..."></label>
      <details class="course-filters"><summary><span aria-hidden="true">☷</span> Filtrar e ordenar</summary><div class="course-filter-grid">
        ${fsel('Tipo de conteúdo', 'C.cat', [['', 'Todos os tipos'], ['curso', 'Cursos'], ['padrao_servico', 'Padrões de serviço']], f.cat)}
        ${fsel('Área', 'C.area', [['', 'Todas as áreas'], ...areas.map((a) => [a, a])], f.area)}
        ${fsel('Nível', 'C.level', [['', 'Todos os níveis'], ...Object.entries(LEVELS)], f.level)}
        ${fsel('Seu progresso', 'C.status', [['', 'Todas as situações'], ['andamento', 'Em andamento'], ['concluidos', 'Concluídos'], ['obrigatorios', 'Obrigatórios'], ['favoritos', 'Favoritos'], ...(catalogMode === 'all' ? [['inscritos', 'Inscrito'], ['nao', 'Não inscrito']] : [])], f.status)}
        ${fsel('Ordenar por', 'C.sort', [['recent', 'Mais recentes'], ['title', 'Título (A-Z)'], ['popular', 'Mais populares'], ['rating', 'Melhor avaliados']], f.sort)}</div></details>
    </div>
    <div class="catalog-results-heading"><h2>${mine ? 'Suas inscrições' : 'Cursos disponíveis'}</h2><span class="catalog-result-count" id="course-result-count"></span></div>
    <div class="grid course-grid" id="course-list">${courseListHTML()}</div>`;
  $('course-result-count').textContent = `${resultCount} ${resultCount === 1 ? 'curso encontrado' : 'cursos encontrados'}`;
}
// Capas locais por assunto. Cursos sem correspondência usam uma capa abstrata.
const searchKey = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function courseImage(c) {
  const subject = searchKey([c.title, c.area].join(' '));
  if (/seguranc|prevenc|acidente|\bepi\b|\bnr[ -]?\d/.test(subject)) return 'safety';
  if (/inventario|estoque|recebimento|conferencia|expedicao|codigo de barras/.test(subject)) return 'inventory';
  if (/lideranca|comunicacao|integracao|pessoas|equipe|gestao|atendimento/.test(subject)) return 'team';
  if (/logistica|operac|armazen|empilhadeira/.test(subject)) return 'operations';
  return 'abstract';
}
// As ilustrações representam temas; nenhuma associação a IDs ou cursos de demonstração.
const handbookIcons = {
  operations:'M8 16 32 5 56 16 32 28ZM8 16v28l24 12 24-12V16M32 28v28M19 11l24 12v10l5-2v-10L24 9M12 38l11 5m-11-1 7 3',
  safety:'M6 41h52v7H6zM11 41v-6q0-17 15-20v-4h12v4q15 3 15 20v6M26 15l2 18m10-18-2 18M18 24l3 10m25-10-3 10',
  inventory:'M10 54V10h44v44M10 30h44M10 50h44M15 15h12v15H15zm18 0h16v15H33zM15 36h20v14H15zm26 0h8v14h-8z',
  team:'M5 9h39v26H23L12 45V35H5ZM16 19h17M16 25h10M50 22h8v26h-7v8l-11-8H27v-7',
  abstract:'M7 9h22l3 4 3-4h22v41H36l-4 4-4-4H7ZM32 13v41M14 21h11M14 27h11M39 21h11M39 27h11'
};
function coverStamp(c) {
  const theme = courseImage(c);
  return `<span aria-hidden="true" class="stamp plate-${theme}"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"><path d="${handbookIcons[theme]}"/></svg></span>`;
}
function courseCard(c, u) {
  const en = enrollment(u.id, c.id), p = courseProg(u.id, c.id), fav = isFav(u.id, c.id);
  const status = p.complete ? 'Concluído' : p.total && p.done === p.total && !p.quizOk ? 'Avaliação pendente' : p.done+' de '+p.total+' aulas';
  const meta = [en ? status : p.total + (p.total === 1 ? ' aula' : ' aulas'), fmtDur(courseHours(c.id)), LEVELS[c.level]].filter(Boolean).map(esc).join(' · ');
  return `<article class="ledger-row">
    ${coverStamp(c)}
    <div class="course-title"><small>${esc(c.area || CAT[c.category] || 'Curso')}${c.mandatory ? ' · Obrigatório' : ''}${c.status !== 'publicado' ? ' · Rascunho' : ''}</small>
    <h3><a href="#/course/${c.id}">${esc(c.title)}</a></h3>
    <div class="ledger-meta">${meta}${en ? dueTag(dueOf(en,c),p.complete) : ''}</div></div>
    ${en && !p.complete ? `<div class="ledger-progress" role="progressbar" aria-label="Aulas concluídas" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.pct}">
       <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/><circle cx="24" cy="24" r="21" pathLength="100" stroke-dasharray="${p.pct} 100"/></svg>
       <span>${p.pct}%</span></div>` : ''}
    <button data-action="fav" data-id="${c.id}" aria-pressed="${fav}" aria-label="${fav?'Remover dos favoritos':'Adicionar aos favoritos'} · ${esc(c.title)}">${academyIcon('bookmark')}</button>
  </article>`;
}

// Trilhas são agrupamentos pessoais. Não criam matrículas nem mudam pré-requisitos.
VIEWS.paths = () => {
  const groups = new Map(), levels = Object.keys(LEVELS);
  for (const item of developmentSummary(me()).mine) {
    const name = item.c.area?.trim() || 'Formação geral';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(item);
  }
  const rank = c => levels.includes(c.level) ? levels.indexOf(c.level) : levels.length;
  app.innerHTML = `<header class="corporate-page-heading"><h1>Minhas trilhas</h1><p>Seus cursos agrupados por área, do nível inicial ao avançado.</p></header>
    ${[...groups].map(([name, items]) => {
      const count = items.filter(item => item.p.complete).length;
      items.sort((a, b) => rank(a.c) - rank(b.c));
      return `<section class="corporate-section"><div class="corporate-section-heading"><h2>${esc(name)}</h2><span class="muted small">${count} de ${items.length} ${items.length === 1 ? 'curso concluído' : 'cursos concluídos'}</span></div>
        ${items.map(({c, p}, i) => `<a class="ac-step" href="#/course/${c.id}"><span class="corporate-initials">${p.complete ? '✓' : i + 1}</span><span>${esc(c.title)}
          <small>${esc(LEVELS[c.level] || 'Todos os níveis')} · ${p.complete ? 'Concluído' : p.total && p.done === p.total ? 'Avaliação pendente' : p.done + ' de ' + p.total + ' aulas'}</small></span>${academyIcon('arrow')}</a>`).join('')}</section>`;
    }).join('') || '<p>Ao se inscrever em um curso, você começa sua primeira trilha.</p>'}
    <a class="btn ghost" href="#/courses">Explorar catálogo</a>`;
};
const canReadMaterials = c => c && (isStaff() || isEnrolled(me().id, c.id));
VIEWS.library = () => {
  const courses = visibleCourses(me());
  const resources = courses.filter(canReadMaterials).flatMap(c => (c.materials || []).map(m =>
    `<div class="corporate-required-row"><div><strong>${esc(m.name)}</strong><small>${esc(c.title)}</small></div>
    <button class="btn ghost small" data-action="mat-dl" data-id="${c.id}" data-mid="${m.id}">Baixar</button></div>`));
  const standards = courses.filter(c => c.category === 'padrao_servico');
  app.innerHTML = `<header class="corporate-page-heading corporate-catalog-heading"><div><h1>Biblioteca</h1><p>Materiais de apoio e procedimentos para consultar no trabalho.</p></div>
    <div class="actions"><a class="btn ghost" href="#/videos">Vídeos</a><a class="btn ghost" href="#/updates">Atualizações</a></div></header>
    <section class="corporate-section"><h2>Arquivos dos cursos</h2><div class="corporate-required-list">${resources.join('') || '<p class="muted">Nenhum material disponível para baixar.</p>'}</div></section>
    ${standards.length ? `<h2>Padrões de serviço</h2><div class="course-grid">${standards.map(c => courseCard(c, me())).join('')}</div>` : ''}`;
};
ACTIONS.go = (d) => { location.hash = d.href; };
ACTIONS.fav = (d, el) => { const u = me(), id = Number(d.id); if (!u || !visibleCourses(u).some(c => c.id === id)) return; S.favorites = isFav(u.id, id) ? S.favorites.filter((f) => !(f.userId === u.id && f.courseId === id)) : [...S.favorites, { userId: u.id, courseId: id }]; save();
  const list = el?.closest('#desk-list');
  if (list) {
    list.innerHTML = deskCourses();
    (list.querySelector(`button[data-action="fav"][data-id="${id}"]`) || list.querySelector('[data-view="saved"]'))?.focus({preventScroll:true});
    return;
  }
  rerender();
};
function refreshAvatarBuilder(builder, form) {
  const avatar = avatarFromForm(form);
  builder.querySelector('.avatar-preview-art').innerHTML = avatarSVG(avatar);
  builder.querySelectorAll('.avatar-choice').forEach((choice) => {
    const selected = avatar[choice.dataset.key] === choice.dataset.value;
    choice.classList.toggle('selected', selected);
    choice.setAttribute('aria-pressed', String(selected));
    const optionArt = choice.querySelector('.avatar-option-art');
    if (optionArt) optionArt.innerHTML = avatarSVG({ ...avatar, [choice.dataset.key]: choice.dataset.value });
  });
}
ACTIONS['avatar-pick'] = (d, el) => {
  if (!Object.hasOwn(AVATAR_OPTIONS, d.key)) fail('Esta opção de personagem não existe.');
  const option = AVATAR_OPTIONS[d.key].find(([id]) => id === d.value);
  if (!option) fail('Esta aparência não está disponível.');
  const builder = el.closest('.avatar-builder'), form = el.closest('form');
  if (!builder || !form) fail('Não foi possível atualizar o personagem.');
  const input = form.elements[`avatar_${d.key}`];
  if (!input) fail('Campo do personagem não encontrado.');
  input.value = d.value;
  refreshAvatarBuilder(builder, form);
};
ACTIONS['avatar-randomize'] = (d, el) => {
  const builder = el.closest('.avatar-builder'), form = el.closest('form');
  if (!builder || !form) fail('Não foi possível sortear o personagem.');
  Object.entries(AVATAR_OPTIONS).forEach(([key, options]) => {
    form.elements[`avatar_${key}`].value = options[Math.floor(Math.random() * options.length)][0];
  });
  refreshAvatarBuilder(builder, form);
};

// Biblioteca central: lista vídeos dos cursos acessíveis e abre a aula selecionada.
VIEWS.videos = () => {
  const u = me();
  const videos = S.lessons.filter((l) => ['video', 'link'].includes(l.type) && (isStaff() || isEnrolled(u.id, l.courseId)))
    .map((l) => ({ l, c: course(l.courseId) })).filter((x) => x.c)
    .sort((a, b) => a.c.title.localeCompare(b.c.title) || a.l.position - b.l.position);
  app.innerHTML = `<div class="page-head"><div><h1>Vídeos</h1><p class="muted">Aulas em vídeo disponíveis nos seus cursos.</p></div><span class="muted small">${videos.length} ${videos.length === 1 ? 'vídeo' : 'vídeos'}</span></div>
    ${videos.length ? `<div class="grid">${videos.map(({ l, c }) => {
      const locked = lockedLesson(l,lessonsOf(c.id),u,c), w = S.watch[u.id + ':' + l.id], pct = w?.dur ? Math.min(100, Math.round((covered(w.ranges || []) / w.dur) * 100)) : 0;
      return `<article class="card"><div class="spread"><span class="tag">${l.type === 'video' ? 'Arquivo de vídeo' : 'Vídeo por link'}</span><span class="muted small">${l.duration ? fmtDur(l.duration) : 'Duração não informada'}</span></div>
        <h2>${esc(l.title)}</h2><p class="muted small">${esc(c.title)}${l.module ? ` · ${esc(l.module)}` : ''}</p>
        ${pct ? `<div class="bar" aria-label="${pct}% assistido"><span style="width:${pct}%"></span></div><span class="muted small">${pct}% assistido</span>` : ''}
        <button class="btn" data-action="watch-video" data-id="${l.id}" ${locked ? 'disabled' : ''}>${locked ? 'Conclua a aula anterior' : w?.pos > 0 ? 'Continuar reprodução' : 'Reproduzir vídeo'}</button></article>`;
    }).join('')}</div>` : `<div class="panel empty"><h2>Nenhum vídeo disponível</h2><p>${isStaff() ? 'Adicione aulas do tipo vídeo ou link aos cursos para que apareçam aqui.' : 'Inscreva-se em um curso com aulas em vídeo para encontrá-las aqui.'}</p>${isStaff() && S.courses.length ? `<a class="btn" href="#/admin/courses">Gerenciar cursos</a>` : ''}</div>`}`;
};
ACTIONS['watch-video'] = (d) => {
  const l = lesson(d.id);
  if (!l || !['video','link'].includes(l.type) || !course(l.courseId) || (!isStaff() && !isEnrolled(me().id, l.courseId))) fail('Este vídeo não está disponível para sua conta.');
  if (lockedLesson(l,lessonsOf(l.courseId),me(),course(l.courseId))) fail('Conclua a aula anterior para liberar este vídeo.');
  curCourse = l.courseId; courseTab = 'aulas'; curLesson = l.id; go('#/course/' + l.courseId);
};

// ---------- PÁGINA DO CURSO ----------
let courseTab = 'aulas', curLesson = null, curCourse = null; // aba aberta, aula tocando e curso atual
// Em cursos "sequenciais" a aula só abre depois de concluir a anterior.
const lockedLesson = (l, ls, u, c) => { const i = ls.findIndex((x) => x.id === l.id); return c.sequential && !isStaff() && i > 0 && !isDone(u.id, ls[i - 1].id); };

VIEWS.course = async (id) => {
  id = Number(id); const c = course(id); if (!c) fail('Curso não encontrado.');
  const u = me(), staff = isStaff();
  if (c.status !== 'publicado' && !staff && !isEnrolled(u.id, id)) fail('Este curso não está disponível.');
  if (curCourse !== id) { curCourse = id; courseTab = 'aulas'; curLesson = null; }
  const en = enrollment(u.id, id), canView = !!en || staff, ls = lessonsOf(id), p = courseProg(u.id, id), cert = certOf(u.id, id), q = quizOf(id), r = avgRating(id);
  const pre = c.prereq ? course(c.prereq) : null, preOk = !pre || staff || !!certOf(u.id, pre.id);
  // Escolhe a aula aberta: a primeira não concluída e liberada.
  if (!curLesson || !lesson(curLesson) || lesson(curLesson).courseId !== id || lockedLesson(lesson(curLesson), ls, u, c)) curLesson = (ls.find((l) => !isDone(u.id, l.id) && !lockedLesson(l, ls, u, c)) || ls[0] || {}).id || null;
  const mine = S.ratings.find((x) => x.userId === u.id && x.courseId === id)?.stars || 0;
  const tabs = [['aulas', 'Aulas'], ['sobre', 'Sobre e materiais'], ['discussao', `Discussão (${S.comments.filter((x) => x.courseId === id).length})`], ...(q ? [['prova', 'Prova']] : [])];
  const body = courseTab === 'sobre' ? tabSobre(c, canView) : courseTab === 'discussao' ? tabDiscussao(c, u, canView) : courseTab === 'prova' && q ? tabProva(c, u, canView, p) : tabAulas(c, ls, u, canView, preOk, pre);
  app.innerHTML = `<a class="ac-back" href="${en ? '#/mine' : '#/courses'}">← ${en ? 'Meus cursos' : 'Catálogo'}</a>
    <div class="ac-classroom"><div class="spread" style="align-items:flex-start"><div style="flex:1 1 380px">
      <div class="tags">${tag(CAT[c.category], c.category === 'padrao_servico' ? 'service' : '')}${c.mandatory ? tag('Obrigatório', 'bad') : ''}${c.sequential ? tag('Aulas em sequência') : ''}${c.status !== 'publicado' ? tag('Rascunho', 'warn') : ''}${tag(LEVELS[c.level] || '')}</div>
      <h1 style="margin-top:8px">${esc(c.title)}</h1><p class="muted">${esc(c.description)}</p>
      <div class="muted small">${[c.instructor, c.area, fmtDur(courseHours(id))].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="stars" style="margin-top:6px">${r.n ? `<strong>★ ${r.avg.toFixed(1)}</strong> <span class="muted small">(${r.n})</span> ` : '<span class="muted small">Sem avaliações </span>'}${en ? [1, 2, 3, 4, 5].map((n) => `<button class="${n <= mine ? 'on' : ''}" data-action="rate" data-id="${id}" data-stars="${n}" aria-label="${n} estrelas">★</button>`).join('') : ''}</div></div>
      <div class="actions">${!en && !staff ? `<button class="btn" data-action="enroll" data-id="${id}" ${preOk ? '' : 'disabled'}>Inscrever-me</button>` : ''}${en && !staff ? `<button class="btn ghost small" data-action="unenroll" data-id="${id}">Cancelar inscrição</button>` : ''}
        <button class="btn ghost small" data-action="fav" data-id="${id}">${isFav(u.id, id) ? 'Salvo' : 'Salvar curso'}</button>
        ${staff ? `<button class="btn ghost small" data-action="course-edit" data-id="${id}">Editar curso</button><button class="btn ghost small" data-action="quiz-edit" data-id="${id}">${q ? 'Editar prova' : 'Criar prova'}</button><button class="btn ghost small" data-action="assign-open" data-id="${id}">Atribuir</button><button class="btn ghost small" data-action="course-publish" data-id="${id}">${c.status === 'publicado' ? 'Despublicar' : 'Publicar'}</button>` : ''}</div></div>
      ${pre && !preOk ? `<div class="notice" style="margin-top:12px">Pré-requisito: conclua primeiro <a href="#/course/${pre.id}">${esc(pre.title)}</a>.</div>` : ''}
      ${en ? `<div style="margin-top:14px"><div class="bar"><span id="prog-bar" style="width:${p.pct}%"></span></div><div class="actions small muted" style="margin-top:4px"><span id="prog-text">${p.done}/${p.total} aulas · ${p.pct}%</span>${q ? (p.quizOk ? tag('Prova aprovada ✓', 'ok') : tag('Prova pendente', 'warn')) : ''}${dueTag(dueOf(en, c), p.complete)}${cert ? `<a class="btn gold small" href="#/certificate/${cert.code}">Ver certificado</a>` : ''}</div></div>` : ''}</div>
    <div class="tabs">${tabs.map(([k, l]) => `<button class="${courseTab === k ? 'on' : ''}" data-action="ctab" data-tab="${k}">${l}</button>`).join('')}</div>${body}`;
  if (courseTab === 'aulas') await setupMedia();
};
ACTIONS.ctab = (d) => { courseTab = d.tab; rerender(); };
ACTIONS.enroll = async (d) => {
  const u = me(), c = course(d.id), pre = c.prereq ? course(c.prereq) : null;
  if (pre && !isStaff() && !certOf(u.id, pre.id)) fail(`Conclua antes: ${pre.title}`);
  const added = !isEnrolled(u.id, c.id);
  if (added && LOCAL_MODE) S.enrollments.push({ userId: u.id, courseId: c.id, at: Date.now(), dueDate: '' });
  audit(`Inscrição: ${c.title}`);
  if (added && !LOCAL_MODE) await rpc('enroll_in_course', { p_course_id: String(c.id) }); // o servidor valida curso publicado e pré-requisito
  save(); toast('Inscrição feita!'); rerender();
};
ACTIONS.unenroll = async (d) => { if (!confirm('Cancelar sua inscrição? Seu progresso é mantido.')) return; const u = me(); if (LOCAL_MODE) { S.enrollments = S.enrollments.filter((e) => !(e.userId === u.id && e.courseId === Number(d.id))); save(); } else await rpc('unenroll_from_course', { p_course_id: String(d.id) }); rerender(); };
ACTIONS.rate = (d) => { const u = me(), id = Number(d.id); S.ratings = S.ratings.filter((x) => !(x.userId === u.id && x.courseId === id)); S.ratings.push({ userId: u.id, courseId: id, stars: Number(d.stars) }); save(); toast('Obrigado pela avaliação!'); rerender(); };

// Aba AULAS: player (ou texto) à esquerda e lista de aulas por módulo à direita.
function tabAulas(c, ls, u, canView, preOk, pre) {
  const staff = isStaff();
  if (!ls.length) return panel('<div class="empty">Este curso ainda não tem aulas.</div>' + (staff ? `<div style="text-align:center"><button class="btn" data-action="lesson-new" data-id="${c.id}">+ Adicionar aula</button></div>` : ''));
  let lastMod = null;
  const items = ls.map((x) => {
    let h = ''; const mod = x.module || ''; if (mod !== lastMod) { h = `<li class="mod">${esc(mod || 'Aulas')}</li>`; lastMod = mod; }
    const lk = lockedLesson(x, ls, u, c), dn = isDone(u.id, x.id);
    return h + `<li class="l ${dn ? 'done' : ''} ${x.id === curLesson ? 'active' : ''} ${lk ? 'locked' : ''}" data-id="${x.id}">
      <button class="ac-lesson" data-action="lesson" data-id="${x.id}" ${x.id === curLesson ? 'aria-current="step"' : ''}>
        <span class="check">${dn ? '✓' : ''}</span><span>${esc(x.title)}</span>
        <small>${lk ? 'Bloqueada' : x.duration ? x.duration + ' min' : ''}</small></button>
      ${staff ? `<button class="btn ghost small" data-action="lesson-up" data-id="${x.id}" aria-label="Subir">↑</button><button class="btn ghost small" data-action="lesson-down" data-id="${x.id}" aria-label="Descer">↓</button><button class="btn ghost small" data-action="lesson-edit" data-id="${x.id}" aria-label="Editar">✎</button><button class="btn danger small" data-action="lesson-del" data-id="${x.id}" aria-label="Excluir">✕</button>` : ''}</li>`;
  }).join('');
  const main = canView ? lessonView(c, ls, lesson(curLesson), u) : panel(`<div class="empty"><p>Inscreva-se para acessar as aulas.</p><button class="btn" data-action="enroll" data-id="${c.id}" ${preOk ? '' : 'disabled'}>Inscrever-me</button></div>`);
  return `<div class="course-layout"><div>${main}</div><aside class="panel"><div class="spread"><h3>Aulas (${ls.length})</h3>${staff ? `<button class="btn small" data-action="lesson-new" data-id="${c.id}">+ Aula</button>` : ''}</div><ul class="lessons">${items}</ul></aside></div>`;
}
// Conteúdo da aula aberta: vídeo, YouTube ou texto, botões e anotações.
function lessonView(c, ls, l, u) {
  const dn = isDone(u.id, l.id), next = ls[ls.findIndex((x) => x.id === l.id) + 1], yt = l.type === 'link' ? ytId(l.url) : '';
  const tracked = l.type === 'video' || (l.type === 'link' && !yt); // só vídeos próprios/diretos têm controle de quanto foi assistido
  const media = l.type === 'texto' ? `<article class="panel prose">${renderText(l.content || '')}</article>`
    : yt ? `<div class="video-frame"><iframe class="player" src="https://www.youtube-nocookie.com/embed/${yt}?rel=0" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen title="${esc(l.title)}"></iframe>
      <p class="video-fallback">Se a reprodução incorporada estiver indisponível, <a href="https://www.youtube.com/watch?v=${yt}" target="_blank" rel="noopener noreferrer">abra no YouTube</a>.</p></div>`
    : `<div class="video-frame"><video id="player" class="player" controls controlsList="nodownload" playsinline preload="metadata" data-lesson="${l.id}" aria-label="${esc(l.title)}"></video><div id="video-status" class="video-status" role="status"><span id="video-message">Preparando vídeo…</span><button type="button" id="video-retry" data-action="retry-video" class="btn ghost small" hidden>Tentar novamente</button></div></div>`;
  return media + `<div class="panel" style="margin-top:16px"><div class="spread"><div><h2>${esc(l.title)}</h2><div class="muted small">${esc(l.module || '')}</div></div>
    <div class="actions" id="lesson-actions">${dn ? tag('Concluída ✓', 'ok') : tracked && !isStaff() ? `<span class="muted small">Conclui sozinha ao assistir ${S.settings.minWatchPct}%</span>` : `<button class="btn" data-action="complete" data-id="${l.id}">Marcar como concluída</button>`}
      ${next ? `<button class="btn ghost" data-action="lesson-next" data-id="${next.id}">Próxima aula →</button>` : ''}</div></div>
    ${tracked ? '<label class="small">Velocidade <select data-speed style="width:auto;display:inline-block"><option>0.75</option><option selected>1</option><option>1.25</option><option>1.5</option><option>2</option></select></label>' : ''}
    <label>Minhas anotações (salvas automaticamente)<textarea data-note="${l.id}" placeholder="Escreva aqui...">${esc(S.notes[u.id + ':' + l.id] || '')}</textarea></label></div>`;
}
// O player usa apenas a aula aberta. Links privados são assinados sob demanda.
function videoFeedback(message='', retry=false) {
  const box = $('video-status'), msg = $('video-message'), button = $('video-retry');
  if (!box || !msg || !button) return;
  box.hidden = !message; msg.textContent = message; button.hidden = !retry;
}
function safeVideoURL(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
  } catch { return ''; }
}
function normalizedWatch(key) {
  const item = S.watch[key] || (S.watch[key] = {pos:0,ranges:[],dur:0});
  if (!Array.isArray(item.ranges)) item.ranges = [];
  return item;
}
async function setupMedia() {
  const v = $('player'); if (!v) return;
  const lid = Number(v.dataset.lesson), l = lesson(lid), u = me();
  if (!l || !u || (!isStaff() && !isEnrolled(u.id,l.courseId)) || lockedLesson(l,lessonsOf(l.courseId),u,course(l.courseId))) return;
  stopMedia();
  const actor = u.id, scope = {...O.context}, key = actor + ':' + lid;
  let last = null, wall = null, dirty = false, lastSave = 0, restored = false, disposed = false, timer = null, objectURL = null, completing = false, retryAfter = 0, wasPlaying = false;
  const listeners = [];
  const controller = {
    dispose() {
      if (dirty && me()?.id === actor && sameScope(scope,O.context)) save();
      disposed = true; clearTimeout(timer);
      for (const [event,handler] of listeners) v.removeEventListener?.(event,handler);
      // Preserve the DOM node for a retry, but abort the original media request.
      v.pause?.(); v.removeAttribute?.('src'); v.load?.();
      if (objectURL) URL.revokeObjectURL(objectURL);
    }
  };
  mediaController = controller;
  const active = () => !disposed && mediaController === controller && $('player') === v && me()?.id === actor && sameScope(scope,O.context);
  const duration = () => Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
  const flush = () => { if (active() && dirty) { save(); dirty = false; lastSave = Date.now(); } };
  const checkCompletion = () => {
    if (!active() || isDone(actor,lid) || completing || Date.now() < retryAfter) return;
    const w = normalizedWatch(key);
    if (w.dur > 0 && Math.min(w.dur,covered(w.ranges)) / w.dur * 100 >= S.settings.minWatchPct) {
      flush(); completing = true;
      finishLesson(lid).catch(error => { retryAfter = Date.now() + 15000; if (active()) { videoFeedback('Não foi possível salvar a conclusão. Tente novamente ao reproduzir o vídeo.',true); toast(error.message || 'Falha ao salvar a aula.',true); } }).finally(() => { completing = false; });
    }
  };
  const bind = (event, fn) => { const handler = () => { if (active()) fn(); }; listeners.push([event,handler]); v.addEventListener(event,handler); };
  const onMetadata = () => {
    clearTimeout(timer);
    const w = normalizedWatch(key), d = duration();
    if (d) w.dur = d;
    if (!restored) {
      restored = true;
      const pos = Number(w.pos);
      if (d && pos > 0 && pos < d - 1) { try { v.currentTime = pos; } catch { /* alguns formatos só permitem após canplay */ } }
    }
    last = v.currentTime; wall = Date.now();
    videoFeedback();
  };
  bind('loadedmetadata',onMetadata);
  bind('canplay',() => { if (!restored) onMetadata(); clearTimeout(timer); videoFeedback(); });
  bind('playing',() => { wasPlaying = true; clearTimeout(timer); last = v.currentTime; wall = Date.now(); videoFeedback(); });
  bind('seeking',() => { last = null; wall = null; });
  bind('seeked',() => { const w = normalizedWatch(key); w.pos = v.currentTime; last = v.currentTime; wall = Date.now(); dirty = true; });
  bind('timeupdate',() => {
    const d = duration(), t = v.currentTime, now = Date.now();
    if (!Number.isFinite(t) || !d) return;
    const w = normalizedWatch(key);
    const delta = last === null ? Infinity : t-last;
    const expected = wall === null ? 0 : (now-wall)/1000 * Math.max(0.25,Number(v.playbackRate)||1);
    // Só conta avanço durante reprodução, nunca um salto de busca ou um vídeo pausado.
    if ((!v.paused || (v.ended && wasPlaying)) && !v.seeking && delta > 0 && delta <= Math.max(1.25,expected+0.75)) addRange(w.ranges,Math.max(0,last),Math.min(t,d));
    last = t; wall = now; w.pos = t; w.dur = d;
    if (!v.paused && !v.seeking) w.updatedAt = now;
    dirty = true;
    if (now-lastSave >= 5000) flush();
    checkCompletion();
  });
  bind('pause',() => { if (!v.ended) { wasPlaying = false; last = null; wall = null; } flush(); });
  bind('ended',() => { wasPlaying = false; flush(); checkCompletion();
    const w = normalizedWatch(key);
    if (!isDone(actor,lid) && !(w.dur && covered(w.ranges)/w.dur*100 >= S.settings.minWatchPct)) videoFeedback(`Assista pelo menos ${S.settings.minWatchPct}% da aula para concluir.`);
  });
  bind('error',() => {
    clearTimeout(timer);
    const code = v.error?.code;
    const message = code === 4 ? 'Formato ou link não compatível com o navegador. Prefira MP4 (H.264/AAC) ou WebM e um endereço direto.'
      : code === 2 ? 'Falha na conexão com o vídeo. Verifique sua internet e tente novamente.'
      : code === 3 ? 'O navegador não conseguiu decodificar este arquivo. Verifique o formato do vídeo.'
      : 'Não foi possível reproduzir este vídeo. Tente carregar novamente.';
    videoFeedback(message,true);
  });
  bind('stalled',() => videoFeedback('Aguardando dados do vídeo. Se continuar assim, tente carregar novamente.',true));
  videoFeedback('Preparando vídeo…');
  try {
    let src;
    if (l.type === 'video') {
      if (!LOCAL_MODE && l.filePath) {
        const {data,error} = await backend.storage.from('course-videos').createSignedUrl(l.filePath,3600);
        if (!active()) return;
        if (error || !data?.signedUrl) throw new Error('Não foi possível acessar o arquivo de vídeo. Verifique o arquivo e as permissões.');
        src = data.signedUrl;
      } else if (LOCAL_MODE && l.fileId) {
        const blob = await idbGet(l.fileId); if (!active()) return;
        if (!blob) throw new Error('Arquivo de vídeo não encontrado.');
        objectURL = URL.createObjectURL(blob); src = objectURL;
      } else throw new Error('O arquivo desta aula não está disponível no armazenamento.');
    } else {
      src = safeVideoURL(l.url);
      if (!src) throw new Error('O vídeo precisa de um endereço HTTPS válido e reproduzível.');
    }
    if (!active()) return;
    // Os listeners já estão instalados quando o navegador começa a carregar.
    timer = setTimeout(() => { if (active() && v.readyState < 1) videoFeedback('O vídeo está demorando para carregar. Tente novamente.',true); },15000);
    v.src = src; v.load?.();
  } catch (error) { if (active()) videoFeedback(error.message || 'Não foi possível carregar o vídeo.',true); }
}
ACTIONS['retry-video'] = async () => { if ($('player')) await setupMedia(); };
// Conclui a aula e atualiza a tela sem interromper o vídeo.
const finishingLessons = new Set(); // evita enviar a mesma conclusão várias vezes enquanto o servidor responde
async function finishLesson(lid) {
  const u = me(), target = lesson(lid), c = target && course(target.courseId);
  if (!u || !target || !c || (!isStaff() && !isEnrolled(u.id,c.id)) || lockedLesson(target,lessonsOf(c.id),u,c)) fail('Esta aula não está disponível.');
  if (isDone(u.id,lid) || finishingLessons.has(lid)) return;
  const actor = u.id, scope = {...O.context}, cid = c.id;
  let r;
  if (LOCAL_MODE) r = completeLesson(actor,lid);
  else {
    finishingLessons.add(lid);
    try {
      const res = await rpc('complete_lesson', { p_lesson_id: String(lid) });
      r = { earned: Number(res?.earned) || 0, cert: res?.certificate || null };
    } finally { finishingLessons.delete(lid); }
  }
  if (!r || me()?.id !== actor || !sameScope(scope,O.context)) return;
  toast('Aula concluída!');
  if (r.cert) setTimeout(() => { if (me()?.id === actor && sameScope(scope,O.context)) toast('Curso concluído! Seu certificado foi emitido.'); },2600);
  if (location.hash !== '#/course/'+cid || !lesson(lid)) return;
  const li = document.querySelector(`.lessons li[data-id="${lid}"]`); if (li) { li.classList.add('done'); li.querySelector('.check').textContent = '✓'; }
  const list = lessonsOf(cid);
  const next = list[list.findIndex(item => item.id === lid) + 1];
  const unlocked = next && document.querySelector(`.lessons li.locked[data-id="${next.id}"]`);
  if (unlocked) { unlocked.classList.remove('locked'); unlocked.querySelector('small').textContent = next.duration ? next.duration + ' min' : ''; }
  const progress = courseProg(actor,cid);
  if ($('prog-bar')) { $('prog-bar').style.width = progress.pct+'%'; $('prog-text').textContent = `${progress.done}/${progress.total} aulas · ${progress.pct}%`; }
  const a = $('lesson-actions'); if (curLesson === lid && a && !a.querySelector('.tag')) a.insertAdjacentHTML('afterbegin',tag('Concluída ✓','ok'));
  renderChrome();
}
ACTIONS.lesson = (d) => { const l = lesson(d.id), c = course(l.courseId); if (lockedLesson(l, lessonsOf(c.id), me(), c)) return toast('Conclua a aula anterior para liberar esta.', true); curLesson = l.id; rerender(); };
ACTIONS['lesson-next'] = (d) => { const l = lesson(d.id), c = course(l.courseId); if (lockedLesson(l, lessonsOf(c.id), me(), c)) return toast('Conclua esta aula para liberar a próxima.', true); curLesson = l.id; rerender(); window.scrollTo(0, 0); };
ACTIONS.complete = async (d) => { await finishLesson(Number(d.id)); rerender(); };

// Aba SOBRE E MATERIAIS: descrição completa e arquivos de apoio para baixar.
function tabSobre(c, canView) {
  const mats = c.materials || [];
  return panel(`<h2>Sobre o curso</h2><div class="prose">${renderText(c.description)}</div>${c.objectives ? `<h3>Objetivos</h3><div class="prose">${renderText(c.objectives)}</div>` : ''}`)
    + panel(`<h2>Materiais de apoio</h2>${mats.length ? `<ul>${mats.map((m) => `<li>${esc(m.name)} <span class="muted small">(${Math.max(1, Math.round(m.size / 1024))} KB)</span> ${canView ? `<button class="btn small ghost" data-action="mat-dl" data-id="${c.id}" data-mid="${m.id}">Baixar</button>` : ''}${isStaff() ? ` <button class="btn small danger" data-action="mat-del" data-id="${c.id}" data-mid="${m.id}">Excluir</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Nenhum material enviado.</p>'}
      ${isStaff() ? `<form data-form="material" data-id="${c.id}" class="row"><label>Nome do material<input name="name" required></label><label>Arquivo<input type="file" name="file" required></label><div><button class="btn" type="submit">Enviar material</button></div></form>` : ''}`);
}
FORMS.material = async (d, form) => {
  need('staff'); const c = course(form.dataset.id), f = form.file.files[0]; if (!f) fail('Escolha um arquivo.');
  const id = nid(), filename = f.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-100) || 'arquivo';
  let filePath = null, fileId = id;
  if (LOCAL_MODE) await idbPut(fileId, f);
  else {
    filePath = `${c.id}/${id}/${filename}`;
    const { error } = await backend.storage.from('course-materials').upload(filePath, f, { contentType: f.type, upsert: false });
    if (error) fail(error.message);
    fileId = null;
  }
  (c.materials = c.materials || []).push({ id, name: d.name.trim() || f.name, filePath, fileId, size: f.size, type: f.type });
  save(); toast('Material enviado.'); rerender();
};
ACTIONS['mat-dl'] = async (d) => {
  const c = course(d.id);
  if (!canReadMaterials(c)) fail('Inscreva-se para acessar os materiais.');
  const m = c.materials?.find(x => x.id === Number(d.mid));
  if (!m) fail('Material não encontrado.');
  if (m.filePath && !LOCAL_MODE) {
    const { data, error } = await backend.storage.from('course-materials').createSignedUrl(m.filePath, 300);
    if (error) fail(error.message); const response = await fetch(data.signedUrl); if (!response.ok) fail('Não foi possível baixar o material.');
    downloadBlob(m.name, await response.blob());
  } else { const blob = await idbGet(m.fileId); if (!blob) fail('Arquivo não encontrado neste navegador.'); downloadBlob(m.name, blob); }
};
ACTIONS['mat-del'] = async (d) => {
  need('staff'); if (!confirm('Excluir este material?')) return;
  const c = course(d.id), m = c.materials.find((x) => x.id === Number(d.mid));
  if (m.filePath && !LOCAL_MODE) { const { error } = await backend.storage.from('course-materials').remove([m.filePath]); if (error) fail(error.message); }
  if (m.fileId) await idbDel(m.fileId); c.materials = c.materials.filter((x) => x !== m); save(); rerender();
};

// Aba DISCUSSÃO: perguntas e respostas do curso.
function tabDiscussao(c, u, canView) {
  const cs = S.comments.filter((x) => x.courseId === c.id), top = cs.filter((x) => !x.parentId).sort((a, b) => b.at - a.at);
  const one = (x, reply) => { const a = user(x.userId) || { id: 0, name: 'Usuário removido' };
    return `<div class="comment ${reply ? 'reply' : ''}">${avatar(a, 'sm')}<div style="flex:1"><strong>${esc(a.name)}</strong> ${a.role && a.role !== 'aluno' ? tag(ROLE[a.role]) : ''} <span class="muted small">${fmtDate(x.at)}</span>
      <div>${esc(x.text).replace(/\n/g, '<br>')}</div><div class="actions">${canView && !reply ? `<button class="btn ghost small" data-action="reply" data-id="${x.id}" data-course="${c.id}">Responder</button>` : ''}${x.userId === u.id || isStaff() ? `<button class="btn danger small" data-action="comment-del" data-id="${x.id}">Excluir</button>` : ''}</div></div></div>`; };
  return panel(`<h2>Discussão</h2>${canView ? `<form data-form="comment" data-id="${c.id}"><label>Escreva uma pergunta ou comentário<textarea name="text" required maxlength="1000"></textarea></label><button class="btn" type="submit">Publicar</button></form>` : '<p class="muted">Inscreva-se para participar.</p>'}`)
    + panel(top.length ? top.map((x) => one(x, false) + cs.filter((y) => y.parentId === x.id).sort((a, b) => a.at - b.at).map((y) => one(y, true)).join('')).join('') : '<div class="empty">Ninguém comentou ainda. Seja o primeiro!</div>');
}
FORMS.comment = (d, form) => { const u = me(); if (!d.text.trim()) fail('Escreva algo.'); S.comments.push({ id: nid(), courseId: Number(form.dataset.id), userId: u.id, text: d.text.trim(), at: Date.now(), parentId: 0 }); save(); rerender(); };
ACTIONS.reply = (d) => { const t = prompt('Sua resposta:'); if (!t || !t.trim()) return; S.comments.push({ id: nid(), courseId: Number(d.course), userId: me().id, text: t.trim().slice(0, 1000), at: Date.now(), parentId: Number(d.id) }); save(); rerender(); };
ACTIONS['comment-del'] = (d) => { const id = Number(d.id), x = S.comments.find((c) => c.id === id); if (x.userId !== me().id && !isStaff()) fail('Sem permissão.'); if (!confirm('Excluir este comentário?')) return; S.comments = S.comments.filter((c) => c.id !== id && c.parentId !== id); save(); rerender(); };

// Aba PROVA: regras, melhor nota e histórico de tentativas.
function tabProva(c, u, canView, p) {
  const q = quizOf(c.id), mine = S.attempts.filter((a) => a.userId === u.id && a.courseId === c.id), best = mine.reduce((m, a) => Math.max(m, a.score), 0);
  const left = q.maxAttempts ? q.maxAttempts - mine.length : Infinity, allDone = p.done === p.total;
  return panel(`<h2>Prova final</h2><p>${q.questions.length} perguntas · nota mínima ${q.passScore}% · ${q.maxAttempts ? q.maxAttempts + ' tentativas' : 'tentativas ilimitadas'}.</p>
    ${mine.length ? `<p>Melhor nota: <strong>${best}%</strong> ${mine.some((a) => a.passed) ? tag('Aprovado ✓', 'ok') : tag('Ainda não aprovado', 'bad')} · tentativas usadas: ${mine.length}</p>` : ''}
    ${!canView ? '<p class="muted">Inscreva-se para fazer a prova.</p>' : !allDone && !isStaff() ? '<p class="muted">Conclua todas as aulas para liberar a prova.</p>' : left <= 0 && !isStaff() ? '<p class="muted">Você usou todas as tentativas. Fale com o instrutor.</p>' : `<a class="btn" href="#/quiz/${c.id}">${mine.length ? 'Tentar novamente' : 'Fazer a prova'}</a>`}`)
    + (mine.length ? panel(`<h3>Histórico de tentativas</h3><div class="table-wrap"><table><tr><th>Data</th><th>Nota</th><th>Resultado</th></tr>${mine.slice().reverse().map((a) => `<tr><td>${fmtDate(a.at)}</td><td>${a.score}%</td><td>${a.passed ? 'Aprovado' : 'Reprovado'}</td></tr>`).join('')}</table></div>`) : '');
}

// ---------- PROVA (fazer e ver resultado) ----------
VIEWS.quiz = async (cid) => {
  const version = routeVersion;
  cid = Number(cid); const c = course(cid), q = quizOf(cid), u = me(); if (!c || !q) fail('Prova não encontrada.');
  if (!isEnrolled(u.id, cid) && !isStaff()) fail('Inscreva-se no curso para fazer a prova.');
  const p = courseProg(u.id, cid); if (p.done < p.total && !isStaff()) fail('Conclua todas as aulas antes da prova.');
  const used = S.attempts.filter((a) => a.userId === u.id && a.courseId === cid).length; if (q.maxAttempts && used >= q.maxAttempts && !isStaff()) fail('Você usou todas as tentativas.');
  const questions = LOCAL_MODE ? q.questions : ((await callRpc('get_quiz', { p_course_id: String(cid) }))?.questions || []); // sem gabarito
  if (!routeIsCurrent(version)) return;
  app.innerHTML = `<div class="page-head"><div><a href="#/course/${cid}">← ${esc(c.title)}</a><h1>Prova final</h1></div><span class="muted">Nota mínima: ${q.passScore}%</span></div>
    <form data-form="quiz" data-id="${cid}">${questions.map((x, i) => `<div class="q"><strong>${i + 1}. ${esc(x.q)}</strong>${x.options.map((o, j) => `<label class="opt"><input type="radio" name="q${i}" value="${j}" required> ${esc(o)}</label>`).join('')}</div>`).join('')}
    <button class="btn" type="submit">Enviar respostas</button></form>`;
};
// Corrige a prova, registra a tentativa e dá pontos/certificado na primeira aprovação.
FORMS.quiz = async (d, form) => {
  if (!LOCAL_MODE) { // a correção acontece no servidor; o gabarito só volta depois do envio
    const cid = Number(form.dataset.id), total = form.querySelectorAll('.q').length;
    const answers = Array.from({ length: total }, (_, i) => Number(d['q' + i]));
    const res = await rpc('submit_quiz', { p_course_id: String(cid), p_answers: answers });
    renderChrome(); showQuizResult({ ...res.attempt, userId: me().id, courseId: cid, answers }, res.certificate ? { code: res.certificate } : null, res.review); window.scrollTo(0, 0); return;
  }
  const cid = Number(form.dataset.id), q = quizOf(cid), u = me();
  const answers = q.questions.map((x, i) => Number(d['q' + i])), right = answers.filter((a, i) => a === q.questions[i].correct).length;
  const score = Math.round((right / q.questions.length) * 100), passed = score >= q.passScore;
  const first = passed && !S.attempts.some((a) => a.userId === u.id && a.courseId === cid && a.passed);
  const att = { id: nid(), userId: u.id, courseId: cid, score, passed, at: Date.now(), answers }; S.attempts.push(att);
  let cert = null; if (first) { if (q.points > 0) award(u.id, q.points, `Prova aprovada: ${course(cid).title}`); cert = checkCourseCompletion(u.id, cid); }
  checkBadges(u.id); save(); renderChrome(); showQuizResult(att, cert); window.scrollTo(0, 0);
};
function showQuizResult(att, cert, review) {
  const c = course(att.courseId), q = quizOf(att.courseId), u = me(), left = q.maxAttempts ? q.maxAttempts - S.attempts.filter((a) => a.userId === u.id && a.courseId === att.courseId).length : Infinity;
  app.innerHTML = `<div class="panel"><h1>${att.passed ? 'Avaliação aprovada' : 'Avaliação não aprovada'}</h1><p class="price">Sua nota: ${att.score}%</p><p class="muted">Nota mínima: ${q.passScore}%</p>
    ${cert ? `<p>${tag('Certificado emitido ✓', 'ok')} <a class="btn gold small" href="#/certificate/${cert.code}">Ver certificado</a></p>` : ''}
    <div class="actions"><a class="btn ghost" href="#/course/${c.id}">Voltar ao curso</a>${!att.passed && left > 0 ? `<a class="btn" href="#/quiz/${c.id}">Tentar novamente</a>` : ''}</div></div>
    ${(review || q.questions).map((x, i) => `<div class="q"><strong>${i + 1}. ${esc(x.q)}</strong>${x.options.map((o, j) => `<div class="${j === x.correct ? 'right' : att.answers[i] === j ? 'wrong' : ''}" style="padding:6px 8px;border-radius:8px">${j === x.correct ? '✓' : att.answers[i] === j ? '✗' : '○'} ${esc(o)}</div>`).join('')}${x.explain ? `<p class="muted small">💡 ${esc(x.explain)}</p>` : ''}</div>`).join('')}`;
}

// ---------- CERTIFICADO (com verificação pública) ----------
function certHTML(ct) {
  const u = user(ct.userId), c = course(ct.courseId), url = location.href.split('#')[0] + '#/verify/' + ct.code;
  return `<div class="cert"><div style="font-size:3rem">🎓</div><h1>Certificado de Conclusão</h1><p>Certificamos que</p><div class="name">${esc(u?.name || 'Aluno')}</div>
    <p>concluiu com êxito o ${c?.category === 'padrao_servico' ? 'padrão de serviço' : 'curso'}</p><h2>${esc(c?.title || 'Curso removido')}</h2>
    <p>Carga horária: ${fmtDur(courseHours(ct.courseId))} · Instrutor: ${esc(c?.instructor || '—')}</p><p>Emitido em ${new Date(ct.at).toLocaleDateString('pt-BR')} por ${esc(S.settings.platformName)}</p>
    <p class="small" style="color:#5b6b7a">Código de verificação: <strong>${ct.code}</strong><br>${esc(url)}</p></div>`;
}
VIEWS.certificate = (code) => {
  const ct = S.certificates.find((x) => x.code === code); if (!ct) fail('Certificado não encontrado.');
  if (ct.userId !== me().id && !isStaff()) fail('Você não tem acesso a este certificado.');
  app.innerHTML = `<div class="no-print actions" style="margin-bottom:14px"><button class="btn" data-action="print">Imprimir / salvar em PDF</button><a class="btn ghost" href="#/profile">Voltar</a></div>${certHTML(ct)}`;
};
async function viewVerify(code) {
  const version = routeVersion;
  if (LOCAL_MODE) {
    const cert = S.certificates.find((x) => x.code === code);
    if (!cert) {
      app.innerHTML = '<div class="panel empty"><h2>Certificado não encontrado</h2><p>O código não existe nesta plataforma local.</p></div>'; return;
    }
    app.innerHTML = certHTML(cert);
    return;
  }
  const { data, error } = await backend.rpc('verify_course_certificate', { p_code: code });
  if (!routeIsCurrent(version)) return;
  if (error) fail(error.message);
  const cert = Array.isArray(data) ? data[0] : data;
  if (!cert?.valid) {
    app.innerHTML = '<div class="panel empty"><h2>Certificado não encontrado</h2><p>O código não existe nesta plataforma.</p></div>'; return;
  }
  const url = location.href.split('#')[0] + '#/verify/' + encodeURIComponent(cert.certificate_code);
  app.innerHTML = `<div class="notice" style="background:#dcf3e2;color:#17692f">✓ Certificado válido, emitido por ${esc(cert.platform_name)}.</div>
    <div class="cert"><div style="font-size:3rem">🎓</div><h1>Certificado de Conclusão</h1><p>Certificamos que</p><div class="name">${esc(cert.learner_name)}</div>
      <p>concluiu com êxito o ${cert.course_category === 'padrao_servico' ? 'padrão de serviço' : 'curso'}</p><h2>${esc(cert.course_title)}</h2>
      <p>Emitido em ${new Date(cert.issued_at).toLocaleDateString('pt-BR')} por ${esc(cert.platform_name)}</p>
      <p class="small" style="color:#5b6b7a">Código de verificação: <strong>${esc(cert.certificate_code)}</strong><br>${esc(url)}</p></div>`;
}
ACTIONS.print = () => window.print();

// ---------- LOJA DE PONTOS ----------
function storeGridHTML(u) {
  const f = FILTERS.S; let L = S.products.filter((p) => p.active); const q = f.q.toLowerCase();
  if (q) L = L.filter((p) => (p.name + ' ' + p.description).toLowerCase().includes(q)); if (f.cat) L = L.filter((p) => p.category === f.cat); if (f.afford) L = L.filter((p) => u.points >= p.cost);
  L.sort((a, b) => a.cost - b.cost);
  if (!L.length) return '<div class="panel empty" style="grid-column:1/-1">Nenhum produto encontrado.</div>';
  return L.map((p) => {
    const out = !p.unlimited && p.stock <= 0, got = S.redemptions.filter((r) => r.userId === u.id && r.productId === p.id && r.status !== 'cancelado').length, lim = p.limit && got >= p.limit;
    return `<div class="card"><div class="cover" style="--h:${hue(p.id)}">${p.image ? `<img src="${p.image}" alt="" style="max-height:88px;border-radius:6px">` : `<span>${esc(p.emoji || '🎁')}</span>`}</div>
      ${tag(esc(p.category || 'Geral'))}<h3>${esc(p.name)}</h3><p class="muted clamp">${esc(p.description)}</p><div class="price">${p.cost} pontos</div>
      <div class="muted small">${p.unlimited ? 'Estoque ilimitado' : out ? 'Sem estoque' : p.stock + ' em estoque'}${p.limit ? ` · limite ${p.limit} por pessoa` : ''}</div>
      <button class="btn" data-action="redeem" data-id="${p.id}" ${out || lim || u.points < p.cost ? 'disabled' : ''}>${out ? 'Esgotado' : lim ? 'Limite atingido' : u.points < p.cost ? `Faltam ${p.cost - u.points} pts` : 'Trocar pontos'}</button></div>`;
  }).join('');
}
REFRESH.S = () => { $('store-grid').innerHTML = storeGridHTML(me()); };
const STATUS_TAG = { pendente: 'warn', aprovado: '', entregue: 'ok', cancelado: 'bad' };
VIEWS.store = () => {
  const u = me(), f = FILTERS.S, cats = [...new Set(S.products.map((p) => p.category).filter(Boolean))].sort();
  const mine = S.redemptions.filter((r) => r.userId === u.id).slice().reverse(), hist = S.log.filter((l) => l.userId === u.id).slice().reverse().slice(0, 40);
  app.innerHTML = `<div class="page-head"><h1>Loja de pontos</h1><div class="price">Seu saldo: ${u.points} pontos</div></div>
    <div class="panel"><div class="row"><label>Buscar<input data-filter="S.q" value="${esc(f.q)}" placeholder="Nome do produto..."></label>${fsel('Categoria', 'S.cat', [['', 'Todas'], ...cats.map((c) => [c, c])], f.cat)}
      <label class="check" style="align-self:end"><input type="checkbox" data-filter="S.afford" ${f.afford ? 'checked' : ''}> Só os que posso trocar agora</label></div></div>
    <div class="grid" id="store-grid">${storeGridHTML(u)}</div>
    <h2 style="margin-top:28px">Minhas trocas</h2><div class="panel table-wrap">${mine.length ? `<table><tr><th>Produto</th><th>Pontos</th><th>Código</th><th>Situação</th><th>Data</th><th></th></tr>
      ${mine.map((r) => `<tr><td>${esc(r.productName)}</td><td>${r.cost}</td><td><strong>${r.code}</strong></td><td>${tag(r.status, STATUS_TAG[r.status])}${r.note ? `<div class="muted small">${esc(r.note)}</div>` : ''}</td><td>${fmtDate(r.at)}</td><td>${r.status === 'pendente' ? `<button class="btn small danger" data-action="redeem-cancel-mine" data-id="${r.id}">Cancelar</button>` : ''}</td></tr>`).join('')}</table>` : '<p class="muted">Você ainda não fez nenhuma troca.</p>'}</div>
    <h2>Histórico de pontos</h2><div class="panel table-wrap">${hist.length ? `<table><tr><th>Motivo</th><th>Pontos</th><th>Data</th></tr>${hist.map((h) => `<tr><td>${esc(h.reason)}</td><td>${h.delta > 0 ? '+' : ''}${h.delta}</td><td>${fmtDate(h.at)}</td></tr>`).join('')}</table>` : '<p class="muted">Assista a aulas e faça o check-in para ganhar pontos.</p>'}</div>`;
};
// Estorno: devolve os pontos gastos SEM aumentar o XP (nível e ranking não mudam).
function refund(uid, amt, reason) { const u = user(uid); if (!u) return; u.points += amt; S.log.push({ id: nid(), userId: uid, delta: amt, reason, at: Date.now() }); }
// Cancela um pedido: devolve pontos e estoque.
function cancelRedemption(r, note) {
  if (['entregue', 'cancelado'].includes(r.status)) fail('Este pedido não pode ser cancelado.');
  r.status = 'cancelado'; r.note = note || ''; refund(r.userId, r.cost, `Estorno: ${r.productName}`);
  const p = product(r.productId); if (p && !p.unlimited) p.stock++;
  notify(r.userId, `Sua troca "${r.productName}" foi cancelada e os pontos foram devolvidos.`, '#/store');
}
// TROCAR PONTOS POR PRODUTO: confere estoque, saldo e limite; desconta pontos; cria o pedido com código.
// Para mudar as regras da loja, edite esta ação.
ACTIONS.redeem = async (d) => {
  const u = me(), p = product(d.id); if (!p || !p.active) fail('Produto indisponível.');
  if (!p.unlimited && p.stock <= 0) fail('Produto sem estoque.'); if (u.points < p.cost) fail('Pontos insuficientes.');
  const got = S.redemptions.filter((r) => r.userId === u.id && r.productId === p.id && r.status !== 'cancelado').length; if (p.limit && got >= p.limit) fail('Você atingiu o limite deste produto.');
  if (!confirm(`Trocar ${p.cost} pontos por "${p.name}"?`)) return;
  if (!LOCAL_MODE) { const res = await rpc('redeem_product', { p_product_id: String(p.id) }); toast(`Troca realizada! Código: ${res.code}`); renderChrome(); rerender(); return; } // saldo, estoque e limite validados no servidor
  if (!p.unlimited) p.stock--; award(u.id, -p.cost, `Troca: ${p.name}`);
  const r = { id: nid(), userId: u.id, productId: p.id, productName: p.name, cost: p.cost, status: 'pendente', code: genCode(8), at: Date.now(), note: '' }; S.redemptions.push(r);
  S.users.filter((x) => x.role === 'admin').forEach((a) => notify(a.id, `🎁 Nova troca: ${p.name} (${u.name})`, '#/admin/redemptions'));
  checkBadges(u.id); audit(`Troca: ${p.name}`); save(); toast(`Troca realizada! Código: ${r.code}`); renderChrome(); rerender();
};
ACTIONS['redeem-cancel-mine'] = async (d) => { const r = S.redemptions.find((x) => x.id === Number(d.id) && x.userId === me().id); if (!r || r.status !== 'pendente') fail('Só dá para cancelar pedidos pendentes.'); if (!confirm('Cancelar esta troca e receber os pontos de volta?')) return; if (LOCAL_MODE) { cancelRedemption(r, 'Cancelado pelo usuário'); save(); } else await rpc('cancel_redemption', { p_redemption_id: String(r.id), p_note: 'Cancelado pelo usuário' }); renderChrome(); rerender(); };

// ---------- RANKING ----------
let rankingRefreshTimer = null;
REFRESH.R = () => rerender();
VIEWS.ranking = async () => {
  const u = me(), f = FILTERS.R;
  let periodScores;
  if (LOCAL_MODE) {
    const now = new Date(), weekStart = new Date(now);
    weekStart.setHours(0, 0, 0, 0);
    weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    periodScores = S.log.reduce((scores, entry) => {
      if (entry.delta <= 0 || String(entry.reason || '').startsWith('Estorno:')) return scores;
      const score = scores.get(entry.userId) || { week: 0, month: 0 };
      if (entry.at >= weekStart.getTime()) score.week += entry.delta;
      if (entry.at >= monthStart.getTime()) score.month += entry.delta;
      scores.set(entry.userId, score);
      return scores;
    }, new Map());
  } else {
    const { data, error } = await backend.rpc('ranking_xp');
    if (error) fail(`Não foi possível carregar o ranking por período. Execute novamente supabase/schema.sql. ${error.message}`);
    periodScores = new Map((data || []).map((row) => [Number(row.user_id), {
      week: Number(row.weekly_xp) || 0, month: Number(row.monthly_xp) || 0
    }]));
  }
  let leaders = S.users.filter((x) => x.active && !x.pending && x.role === 'aluno' && (!f.dept || x.dept === f.dept));
  leaders = leaders.map((x) => {
    const periods = periodScores.get(x.id) || { week: 0, month: 0 };
    const score = f.scope === 'geral' ? x.xp : f.scope === 'mes' ? periods.month : periods.week;
    return { x, score };
  }).sort((a, b) => b.score - a.score || b.x.xp - a.x.xp || a.x.name.localeCompare(b.x.name, 'pt-BR'));
  const medal = (place, compact = false) => `<span class="rank-medal rank-medal-${place} ${compact ? 'compact' : ''}" role="img" aria-label="${place}º lugar"><span class="medal-ribbon" aria-hidden="true"></span><span class="medal-face" aria-hidden="true">★</span></span>`;
  const period = f.scope === 'geral' ? 'Todo o período' : f.scope === 'mes' ? 'Este mês' : 'Esta semana';
  const top = leaders.slice(0, 3), podium = [top[1], top[0], top[2]].filter(Boolean);
  if (rankingRefreshTimer) clearInterval(rankingRefreshTimer);
  rankingRefreshTimer = setInterval(() => {
    if (location.hash.split('/')[1] !== 'ranking') {
      clearInterval(rankingRefreshTimer);
      rankingRefreshTimer = null;
      return;
    }
    rerender();
  }, 60000);
  app.innerHTML = `<div class="ranking-page">
    <header class="ranking-heading"><div><span class="eyebrow">JORNADA EM MOVIMENTO</span><h1>Ranking</h1><p>Aprendizado que vira conquista. Quem está avançando agora?</p></div><span class="ranking-live"><i></i> Atualizado automaticamente</span></header>
    <section class="ranking-filters"><div class="ranking-period-tabs" role="group" aria-label="Período do ranking">
      ${[['semana', 'Esta semana'], ['mes', 'Este mês'], ['geral', 'Geral']].map(([value, label]) => `<button type="button" class="${f.scope === value ? 'active' : ''}" data-action="ranking-period" data-value="${value}" aria-pressed="${f.scope === value}">${label}</button>`).join('')}
    </div>${fsel('Departamento', 'R.dept', [['', 'Todos os departamentos'], ...S.depts.map((d) => [d, d])], f.dept)}</section>
    <div class="ranking-period-note"><span class="ranking-period-icon">◷</span><span><strong>${period}</strong> · ${f.scope === 'semana' ? 'a semana recomeça automaticamente toda segunda-feira' : f.scope === 'mes' ? 'o placar reinicia automaticamente no primeiro dia do mês' : 'XP acumulado desde o início'}</span><span class="ranking-reset">Atualização automática a cada minuto</span></div>
    ${leaders.length ? `${top.length ? `<section class="ranking-podium" aria-label="Pódio da ${period.toLowerCase()}">${podium.map((r) => {
      const place = leaders.indexOf(r) + 1;
      return `<article class="podium-card place-${place} ${r.x.id === u.id ? 'current-user' : ''}">${medal(place)}${avatar(r.x, 'lg')}<strong class="podium-name">${esc(r.x.name)}</strong><span class="podium-dept">${esc(r.x.dept || 'Sem departamento')}</span><b class="podium-score">${r.score.toLocaleString('pt-BR')} <small>XP</small></b><span class="podium-level">Nível ${levelInfo(r.x.xp).level}</span><div class="podium-base"><span>${String(place).padStart(2, '0')}</span></div></article>`;
    }).join('')}</section>` : ''}
    <section class="ranking-list panel"><div class="ranking-list-heading"><div><span class="eyebrow">PLACAR COMPLETO</span><h2>Todos os participantes</h2></div><span>${leaders.length} ${leaders.length === 1 ? 'participante' : 'participantes'}</span></div><div class="table-wrap"><table><thead><tr><th>Posição</th><th>Participante</th><th>Departamento</th><th>Nível</th><th>${f.scope === 'geral' ? 'XP total' : 'XP no período'}</th></tr></thead><tbody>
      ${leaders.map((r, i) => `<tr class="${r.x.id === u.id ? 'me ranking-me' : ''}"><td>${i < 3 ? medal(i + 1, true) : `<span class="ranking-position">${String(i + 1).padStart(2, '0')}</span>`}</td><td><span class="ranking-person">${avatar(r.x, 'sm')}<strong>${esc(r.x.name)}${r.x.id === u.id ? '<small>Você</small>' : ''}</strong></span></td><td>${esc(r.x.dept || '—')}</td><td><span class="ranking-level">${levelInfo(r.x.xp).level}</span></td><td><strong class="ranking-xp">${r.score.toLocaleString('pt-BR')} <small>XP</small></strong></td></tr>`).join('')}
    </tbody></table></div></section>` : '<div class="panel empty">Ainda não há participantes neste ranking.</div>'}
  </div>`;
};
ACTIONS['ranking-period'] = (d) => {
  if (!['semana', 'mes', 'geral'].includes(d.value)) fail('Período de ranking inválido.');
  FILTERS.R.scope = d.value; rerender();
};

// ---------- PERFIL E CERTIFICADOS ----------
function corporateCertificates(t) {
  const certs = S.certificates.filter((c) => c.userId === t.id).slice().sort((a,b) => b.at - a.at);
  return certs.length ? `<div class="corporate-required-list">${certs.map((c) => `<div class="corporate-required-row"><div><strong>${esc(course(c.courseId)?.title || 'Curso removido')}</strong><small>Emitido em ${new Date(c.at).toLocaleDateString('pt-BR')}</small></div><a class="corporate-primary" href="#/certificate/${encodeURIComponent(c.code)}">Abrir certificado</a></div>`).join('')}</div>` : '<p class="corporate-empty">Nenhum certificado disponível.</p>';
}
VIEWS.certificates = () => {
  app.innerHTML = `<header class="corporate-page-heading"><h1>Certificados</h1><p>Consulte e acesse seus certificados de conclusão.</p></header><section class="corporate-section">${corporateCertificates(me())}</section>`;
};
VIEWS.profile = (id) => {
  const me_ = me(), t = id && isStaff() ? user(id) : me_; if (!t) fail('Usuário não encontrado.');
  const d = developmentSummary(t);
  app.innerHTML = `<header class="corporate-page-heading"><h1>Perfil profissional</h1></header>
    <section class="corporate-section corporate-profile"><span class="corporate-initials large" aria-hidden="true">${esc(initials(t.name))}</span><div><h2>${esc(t.name)}</h2><p>${esc(t.jobTitle || ROLE[t.role] || '')}${t.dept ? ' · ' + esc(t.dept) : ''}</p><small>${esc(t.email)}</small></div>${t.id === me_.id ? '<a class="btn ghost" href="#/account">Editar perfil</a>' : ''}</section>
    <section class="corporate-metrics" aria-label="Capacitação"><div><span>Cursos concluídos</span><strong>${d.completed}<small> / ${d.mine.length}</small></strong></div><div><span>Carga horária concluída</span><strong>${fmtDur(d.minutes)}</strong></div><div><span>Pendências obrigatórias</span><strong>${d.required.length}</strong></div></section>
    <section class="corporate-section"><div class="corporate-section-heading"><h2>Certificados</h2></div>${corporateCertificates(t)}</section>`;
};

// ---------- NOTIFICAÇÕES ----------
VIEWS.notifications = () => {
  const all = learningNotifications(me().id), L = all.reverse().slice(0, 100);
  app.innerHTML = `<div class="page-head"><h1>Notificações</h1></div>${panel(L.length ? L.map((n) => `<div class="spread" style="padding:9px 0;border-bottom:1px solid var(--line)"><div>${n.read ? '' : '● '}${n.link ? `<a href="${esc(n.link)}">${esc(n.text)}</a>` : esc(n.text)}</div><span class="muted small">${fmtDate(n.at)}</span></div>`).join('') : '<div class="empty">Nada por aqui ainda.</div>')}`;
  all.forEach(n => { n.read = true; }); save(); // marca como lidas ao abrir
};

// ---------- MINHA CONTA ----------
VIEWS.account = () => {
  const u = me();
  app.innerHTML = `<div class="page-head"><h1>Minha conta</h1></div>${u.mustChange ? '<div class="notice">Por segurança, defina uma nova senha para continuar.</div>' : ''}
    <div class="row">${u.mustChange ? '' : `<section class="panel account-profile-panel"><h2>Meus dados</h2><form data-form="profile">${fld('Nome', 'name', u.name, 'required minlength="2"')}${fld('Cargo', 'jobTitle', u.jobTitle)}
      ${sel('Departamento', 'dept', [['', 'Nenhum'], ...S.depts.map((d) => [d, d])], u.dept)}${sel('Tema', 'theme', [['dark', 'Escuro'], ['light', 'Claro']], u.theme === 'light' ? 'light' : 'dark')}<p class="muted small">O tema afeta apenas sua conta.</p><p class="muted small">E-mail: ${esc(u.email)}</p><button class="btn" type="submit">Salvar alterações</button></form></section>`}
    <section class="panel"><h2>Alterar senha</h2><form data-form="password"><label>Senha atual<input name="current" type="password" autocomplete="current-password" required></label>
      <label>Nova senha (8+ caracteres, letras e números)<input name="next" type="password" autocomplete="new-password" required minlength="8"></label><button class="btn" type="submit">Salvar senha</button></form></section></div>`;
};
FORMS.profile = async (d, form) => {
  const u = me(); if (d.name.trim().length < 2) fail('Informe o nome.');
  const patch = { name: d.name.trim(), job_title: d.jobTitle.trim(), dept: d.dept, theme: d.theme };
  if (!LOCAL_MODE) {
    const { error } = await backend.from('profiles').update(patch).eq('id', sessionAuthId);
    if (error) fail(error.message);
  }
  Object.assign(u, { name: patch.name, jobTitle: patch.job_title, dept: patch.dept, theme: patch.theme });
  profileSnapshots.set(u.authId, profileSnapshot(u)); save(); applyTheme(); toast('Dados salvos.'); rerender();
};
FORMS.password = async (d, form) => {
  const u = me(); if (!pwOk(d.next)) fail(PW_MSG);
  if (LOCAL_MODE) {
    if (!(await verifyLocalPassword(d.current, localPasswords[u.authId]))) fail('A senha atual está incorreta.');
    localPasswords[u.authId] = await hashLocalPassword(d.next);
    localStorage.setItem(LOCAL_PASSWORDS_KEY, JSON.stringify(localPasswords));
  } else {
    const { error: verifyError } = await backend.auth.signInWithPassword({ email: u.email, password: d.current });
    if (verifyError) fail('A senha atual está incorreta.');
    const { error } = await backend.auth.updateUser({ password: d.next });
    if (error) fail(error.message);
  }
  audit('Senha alterada'); save(); form.reset(); toast('Senha alterada.'); if (location.hash !== '#/home') go('#/home'); else rerender();
};
