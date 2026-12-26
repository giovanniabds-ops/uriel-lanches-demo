// Cores e tamanho da letra deste aparelho, postos antes de desenhar para a tela não piscar. Não é módulo de propósito: o navegador espera por ele.
(function () {
  globalThis.aplicaAparelho = function () {
    var a = {}, r = document.documentElement; try { a = JSON.parse(localStorage.getItem('uriel-aparelho')) || {}; } catch (e) {}
    a.tema === 'light' || a.tema === 'dark' ? r.dataset.theme = a.tema : delete r.dataset.theme;
    a.letra === 'grande' || a.letra === 'enorme' ? r.dataset.letra = a.letra : delete r.dataset.letra;
  };
  aplicaAparelho();
})();
