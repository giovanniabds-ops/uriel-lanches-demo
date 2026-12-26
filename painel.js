// Painel de senhas para o cliente: preparando e pronto. Abre numa TV, tablet ou celular velho, sem PIN, porque só mostra números.
export function ligarPainel(el, ler) {
  let antes = null, audio; const toca = () => { try { audio ||= new AudioContext(); for (const [i, f] of [660, 880].entries()) { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .25; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .5); o.frequency.value = f; o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .5); } } catch {} };
  async function volta() {
    let d; try { d = await ler(); } catch { el.querySelector('.pn')?.classList.add('caiu'); return; }
    const s = JSON.stringify(d); if (s === antes?.s) return el.querySelector('.pn')?.classList.remove('caiu'); const novos = antes ? d.prontos.filter(n => !antes.d.prontos.includes(n)) : [];
    el.innerHTML = `<div class="pn"><div class="pr"><h2>Pronto</h2><div>${d.prontos.map(n => `<b class="${novos.includes(n) ? 'chama' : ''}">${+n}</b>`).join('') || '<p>Seu número aparece aqui.</p>'}</div></div><div class="pp"><h2>Preparando</h2><div>${d.preparando.map(n => `<b>${+n}</b>`).join('')}</div></div></div>`; antes = { s, d }; if (novos.length) toca();
  }
  volta(); const t = setInterval(volta, 2500); return () => { clearInterval(t); audio?.close(); };
}
if (document.body?.id === 'painel') { ligarPainel(document.getElementById('tela'), async () => { const r = await fetch('/api/painel', { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw 0; return r.json(); }); document.addEventListener('click', () => document.documentElement.requestFullscreen?.().catch(() => {})); }
