/* A presentation preference local to the current page. */
window.GGFCCompetitionTheme = (() => {
  const root = document.documentElement;
  const option = '__GGFC_CHAMPIONS__';
  function set(active) {
    if (active) root.dataset.competitionTheme = 'champions';
    else delete root.dataset.competitionTheme;
  }
  return Object.freeze({option, set, get active(){return root.dataset.competitionTheme === 'champions';}});
})();
