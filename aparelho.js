// O que vale só neste celular: gosto da pessoa, som e tela acesa. Fica guardado no aparelho e nunca vai para o notebook.
const CHAVE = 'uriel-aparelho';
let gosto = {}; try { gosto = JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch {}
export const ler = () => gosto;
export function por(m) { gosto = { ...gosto, ...m }; try { localStorage.setItem(CHAVE, JSON.stringify(gosto)); } catch {} globalThis.aplicaAparelho?.(); }

// ---------- som ----------
export const VOLUMES = { 0: 'Desligado', 1: 'Baixo', 2: 'Médio', 3: 'Alto' };
const FORCA = { 1: .08, 2: .3, 3: 1 };
let audio = null;
// O navegador só deixa tocar depois de um toque na tela.
addEventListener('pointerdown', () => { try { audio ||= new AudioContext(); if (audio.state !== 'running') audio.resume(); } catch {} }, true);
export const somPronto = () => audio?.state === 'running';
export function tocar(volume) {
  if (!volume) return;
  try {
    audio ||= new AudioContext(); const t = audio.currentTime + .02;
    [660, 880, 660, 880].forEach((f, n) => {
      const o = audio.createOscillator(), g = audio.createGain(), i = t + n * .18; o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, i); g.gain.linearRampToValueAtTime(FORCA[volume], i + .01); g.gain.setValueAtTime(FORCA[volume], i + .12); g.gain.linearRampToValueAtTime(0, i + .16);
      o.connect(g).connect(audio.destination); o.start(i); o.stop(i + .17);
    });
  } catch {}
  try { navigator.vibrate?.([200, 80, 200]); } catch {}
}

// ---------- tela acesa ----------
// O navegador só segura a tela em endereço seguro (https ou o próprio notebook). Pelo Wi-Fi, em http, isto não existe: a ajuda ensina a mudar no celular.
export const seguraTela = () => 'wakeLock' in navigator;
let trava = null, quero = false;
async function segurar() {
  if (!quero || trava || document.hidden || !seguraTela()) return;
  try { const t = trava = await navigator.wakeLock.request('screen'); t.addEventListener('release', () => { if (trava === t) trava = null; }); if (!quero) { trava = null; t.release(); } } catch { trava = null; }
}
export function telaAcesa(sim) { quero = sim; if (sim) return segurar(); const t = trava; trava = null; t?.release().catch(() => {}); }
document.addEventListener('visibilitychange', segurar);
