// ============================================================================
// 9. EVENTOS (o que acontece em cada clique, formulário e digitação)
// ============================================================================
// Envio de QUALQUER formulário: o atributo data-form diz qual é e FORMS[nome] trata.
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-form]'); if (!form) return;
  e.preventDefault(); if (organizationalContextChanging || organizationalContextRecoveryRequired) return;
  const fn = FORMS[form.dataset.form]; if (!fn) return;
  const btn = form.querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
  try { await fn(formJSON(form), form); } catch (err) { toast(err.message, true); } finally { if (btn) btn.disabled = false; }
});

// Clique em QUALQUER elemento com data-action: ACTIONS[nome] trata. Clicar no fundo escuro fecha a janela.
document.addEventListener('click', async (e) => {
  const menu = $('me-menu');
  if (menu?.open && (!menu.contains(e.target) || e.target.closest('a[href^="#/"]'))) { menu.open = false; discardOrganizationalContextDraft(); }
  if (e.target === $('modal')) { closeModal(); return; }
  const el = e.target.closest('[data-action]'); if (!el) return;
  if (organizationalContextChanging || (organizationalContextRecoveryRequired && el.dataset.action !== 'reload-organization-context')) return;
  const fn = ACTIONS[el.dataset.action]; if (!fn) return;
  try { await fn(el.dataset, el, e); } catch (err) { toast(err.message, true); }
});
ACTIONS.close = () => closeModal();
ACTIONS.menu = () => {
  const open = $('topbar').classList.toggle('open');
  $('topbar').querySelector('.menu-btn').setAttribute('aria-expanded', String(open));
};

// Digitação e filtros: atualiza listas na hora (data-filter="Nome.campo"), mostra campos da aula e muda a velocidade do vídeo.
function onInput(e) {
  if (organizationalContextChanging || organizationalContextRecoveryRequired) return;
  const el = e.target;
  if (e.type === 'change' && el.dataset?.orgContext) {
    stageOrganizationalContextChange(el.dataset.orgContext, el.value);
    return;
  }
  if (e.type === 'change' && el.dataset?.organizationField) {
    refreshOrganizationForm(el.form);
    return;
  }
  if (el.dataset && el.dataset.filter) { const [ns, key] = el.dataset.filter.split('.'); FILTERS[ns][key] = el.type === 'checkbox' ? el.checked : el.value; if (REFRESH[ns]) REFRESH[ns](); return; }
  if (el.name === 'type' && el.form && el.form.dataset.form === 'lesson') syncLessonForm(el.form);
  if (el.dataset && el.dataset.speed !== undefined) { const v = $('player'); if (v) v.playbackRate = Number(el.value); }
  if (el.dataset && el.dataset.note) { S.notes[me().id + ':' + el.dataset.note] = el.value; if (e.type === 'change') save(); } // anotações da aula
}
document.addEventListener('input', onInput);
document.addEventListener('change', onInput);

// Erros inesperados aparecem como aviso em vez de falhar em silêncio.
window.addEventListener('unhandledrejection', (e) => toast(e.reason?.message || 'Algo deu errado.', true));
document.addEventListener('keydown', e => {
  const menu = $('me-menu');
  if (e.key === 'Escape' && menu?.open && !$('modal')?.open) { menu.open = false; discardOrganizationalContextDraft(); menu.querySelector('summary')?.focus(); }
});
window.addEventListener('hashchange', () => { if ($('me-menu')) $('me-menu').open = false; discardOrganizationalContextDraft(); $('topbar').classList.remove('open'); $('topbar').querySelector('.menu-btn').setAttribute('aria-expanded', 'false'); route(true); });

// INÍCIO: ao abrir a página, mostra a tela correta (login, início...).
route();
