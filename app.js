// Telas do sistema. Recebe a "api": no notebook ela fala com o servidor; na demonstração, com dados de exemplo.
import { reais as emReais, centavos, hora, diaBr, semAcento } from './nucleo/util.js';
import { ingredientes } from './nucleo/receita.js';
import { linhasDoPedido, quebrar, nomeItem } from './nucleo/comanda.js';
import { FUNCOES, CANAIS, PAGAMENTOS } from './nucleo/nucleo.js';
import { MODOS } from './nucleo/bytes.js';
import { numeroZap, textoZap, mostraZap } from './nucleo/whatsapp.js';
import { conversas, blocoAtendimento } from './conversas.js';
import { compras, sobra } from './compras.js';
import { ligarPainel } from './painel.js';
import { telasDeDinheiro } from './dinheiro.js';
import { cozinha } from './cozinha.js';

const $ = i => document.getElementById(i), e = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const reais = c => emReais(c).replace(' ', '\u00a0'); // o R$ não se separa do valor
const N = s => semAcento(s).toLowerCase(), novoId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
const TIPO = { mesa: 'Mesa', retirada: 'Retirada', entrega: 'Entrega' };
const TELAS = { dono: ['pedir', 'fila', 'conversas', 'caixa', 'compras', 'cardapio'], atendente: ['pedir', 'fila', 'conversas', 'caixa', 'cardapio'], chapa: ['fila', 'cardapio'] };
const NOMES = { pedir: 'Pedir', fila: 'Fila', conversas: 'Conversas', caixa: 'Caixa', compras: 'Compras', cardapio: 'Cardápio' };
const guarda = { ler() { try { return JSON.parse(localStorage.getItem('uriel-carrinho')); } catch { return null; } }, por(v) { try { localStorage.setItem('uriel-carrinho', JSON.stringify(v)); } catch {} } };
const vazio = () => ({ id: novoId(), itens: [], canal: 'Balcão', tipo: 'mesa', quem: '', endereco: '', telefone: '', taxa: '', pagamento: '', pago: true, troco: '', jaImpresso: true, confira: [] }), novoGasto = () => ({ id: novoId(), oque: '', valor: '', gaveta: false });

export function iniciar(api) {
  let est = null, eu = null, tela = '', trilha = [], cat = '', ed = null, k = { ...vazio(), ...guarda.ler() }, cx = null, cxDia = null, cxErro = '', ajustes = {}, vistos = null, sujo = false, enviando = false, conectado = true, quemEntra = null, tique;
  let desvio = 0, visto = 0, janela = '', gasto = novoGasto(), ultimoErro = '', mexeu = 0, ordem = '', pintado = new WeakMap(); const correndo = new Set();
  const agora = () => Date.now() + desvio; // o relógio que vale é o do notebook, não o do celular
  const funcao = () => est.usuario.funcao, dono = () => funcao() === 'dono', inicio = () => C.abrirEm(telas());
  const prod = id => est.produtos.find(p => p.id === id), adic = id => est.adicionais.find(a => a.id === id);
  const salvaK = () => guarda.por(k), telas = () => TELAS[funcao()].filter(t => t !== 'conversas' || est.temZap); // Conversas só aparece com o WhatsApp ligado
  const cp = compras({ $, e, pinta: (...a) => pinta(...a), fazer: (...a) => fazer(...a), abre: (...a) => abre(...a), fecha: () => fecha(), recado: (...a) => recado(...a), erroNa: (...a) => erroNa(...a), copia: (...a) => copia(...a), reais, novoId, est: () => est, erro: () => ultimoErro });
  const cv = conversas({ $, e, pinta: (...a) => pinta(...a), api, fazer: (...a) => fazer(...a), abre: (...a) => abre(...a), fecha: () => fecha(), recado: (...a) => recado(...a), erroNa: (...a) => erroNa(...a), reais, novoId, bipe: () => C.tocar(), est: () => est, agora: () => agora(), erro: () => ultimoErro, prod, adic, janela: () => D.open ? janela : '', temPedido: () => k.itens.length > 0,
    // Põe na sacola um pedido lido pela IA. "soma" junta com o que já estava lá.
    poeNaSacola(d, confira, soma) { const itens = d.itens.filter(i => prod(i.produto)); k = { ...(soma ? k : vazio()), ...d, itens: soma ? [...k.itens, ...itens] : itens, confira }; salvaK(); if (tela !== 'pedir') ir('pedir'); else pedir(); sacola(); } });

  // ---------- recados e janelas ----------
  let apaga; const recado = (t, botao) => { clearTimeout(apaga); $('recado').innerHTML = e(t) + (botao ? ` <button data-a="${botao.a}" data-id="${e(botao.id)}" data-de="${botao.de}" data-para="${botao.para}">${botao.t}</button>` : ''); const b = $('barra'); /* não cobre o Ver pedido */ $('recado').style.bottom = tela === 'pedir' && b?.firstChild ? innerHeight - b.getBoundingClientRect().top + 'px' : ''; apaga = setTimeout(() => $('recado').replaceChildren(), botao ? 7000 : 4500); };
  // Só mexe na tela se algo mudou, e devolve o foco e o cursor para o mesmo lugar.
  function pinta(el, h) {
    if (pintado.get(el) === h) return false; pintado.set(el, h);
    const f = document.activeElement, d = f?.dataset, sel = f && f !== el && el.contains(f) && (f.id ? '#' + CSS.escape(f.id) : d.a && `[data-a="${d.a}"]` + ['id', 'k', 'n', 'c', 't', 'acao'].map(x => d[x] === undefined ? '' : `[data-${x}="${CSS.escape(d[x])}"]`).join(''));
    let cursor; try { cursor = f?.selectionStart; } catch {}
    el.innerHTML = h;
    if (sel) { const n = el.querySelector(sel); n?.focus({ preventScroll: true }); if (cursor != null) try { n.setSelectionRange(cursor, cursor); } catch {} }
    return true;
  }
  const D = $('dlg'), abre = (h, qual = '') => { const y = D.open && qual && qual === janela ? D.scrollTop : 0; if (!D.open || qual !== janela) pintado.delete(D); janela = qual; pinta(D, h); if (!D.open) D.showModal(); D.scrollTop = y; }, fecha = () => { janela = ''; if (D.open) D.close(); };
  D.addEventListener('click', ev => { if (ev.target === D) fecha(); }); D.addEventListener('close', () => { if (!D.open) janela = ''; });
  const erroNa = (id, m) => { const x = $(id); if (x) { x.textContent = m; x.scrollIntoView({ block: 'nearest' }); } else recado(m); };

  const C = cozinha({ $, e, abre, fecha, fazer, recado, prod, novoId, agora, salvaK, est: () => est, k: () => k, ped: id => ped(id), telas: () => telas(), sacola: () => sacola(), desenha: f => desenha(f) });
  async function fazer(comando, dados, onde) {
    ultimoErro = '';
    try { const r = await api.fazer(comando, dados); await atualizar(); return r; }
    catch (x) {
      if (x.codigo === 'entrar') return entrar(); ultimoErro = x.codigo;
      pintado = new WeakMap(D.open ? [[D, pintado.get(D)]] : []); // o que o toque mudou na tela não valeu: desenha de novo
      if (x.codigo === 'rede') desenha(); else await atualizar();
      onde ? erroNa(onde, x.message) : recado(x.message); return null;
    }
  }
  async function atualizar() {
    try { est = await api.estado(); desvio = est.agora - Date.now(); conectado = true; gastoFoi(); } catch (x) { if (x.codigo === 'entrar') return entrar(); conectado = false; if (est) cabeca(); return; }
    if (vistos) { const novos = est.pedidos.filter(p => !vistos.has(p.id) && p.situacao === 'novo'); if (novos.length) C.tocar(); }
    vistos = new Set([...(vistos ?? []), ...est.pedidos.map(p => p.id)]);
    if (tela === 'caixa' && dono()) lerCaixa();
    desenha(); cv.chegou();
  }
  // O gasto do formulário já está na lista (a resposta é que se perdeu)? Limpa, ou separa o que foi digitado depois.
  function gastoFoi() {
    const g = est.gastos?.find(g => g.id === gasto.id); if (!g) return;
    if (g.oque === gasto.oque.replace(/\s+/g, ' ').trim() && g.valor === centavos(gasto.valor) && g.gaveta === gasto.gaveta) { gasto = novoGasto(); recado('Gasto lançado.'); } else gasto = { ...gasto, id: novoId() };
  }

  // ---------- entrar ----------
  const EMBLEMA = '<h1><img class="emblema" src="emblema.svg" width="186" height="214" alt="Uriel Lanches e Cachorro Quente"></h1>';
  function semConexao() { est = null; $('app').className = ''; $('app').innerHTML = '<div id="entrar">' + EMBLEMA + '<p>Sem conexão com o notebook do carrinho. Confira se ele está ligado e se este celular está no Wi-Fi do carrinho.</p><button data-a="recomeca">Tentar de novo</button></div>'; }
  async function entrar(msg = '') {
    est = null; tela = ''; C.aoMostrar(''); clearInterval(tique); fecha(); $('app').className = '';
    try { eu = await api.eu(); } catch { return semConexao(); }
    if (eu.usuario) return dentro();
    let h;
    if (eu.primeiro && !eu.local) h = '<p>Falta criar o acesso do dono. Faça isso no notebook do carrinho.</p><button data-a="recomeca">Já criei</button>';
    else if (eu.primeiro) h = `<form id="f-primeiro"><p>Primeiro acesso: crie o do dono.</p><label>Nome<input id="nome1" maxlength="30" autocomplete="off" value="Danilo"></label><label>PIN, de 4 a 8 números<input id="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></label><label>Digite o PIN de novo<input id="pin2" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></label><p class="erro" id="err" role="alert">${e(msg)}</p><button class="on">Criar e entrar</button></form>`;
    else if (quemEntra && !api.demo) h = `<form id="f-pin"><p>${e(quemEntra.nome)}, digite seu PIN</p><input id="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="current-password" aria-label="PIN"><p class="erro" id="err" role="alert">${e(msg)}</p><button class="on">Entrar</button><button type="button" class="sair" data-a="outra">Voltar</button><p class="dica">${quemEntra.funcao === 'dono' ? 'Esqueceu o PIN? No notebook, feche o sistema e abra o arquivo "ESQUECI O PIN", na pasta do programa.' : 'Esqueceu o PIN? O dono cria outro em Ajustes.'}</p></form>`;
    else h = `<div class="quem"><p>${api.demo ? `Veja o sistema como cada pessoa. Na demonstração não pede PIN. Ela fica no ar até ${e(api.demo.ate)}.` : 'Quem está entrando?'}</p>${eu.pessoas.map(p => `<button data-a="sou" data-id="${e(p.id)}">${e(p.nome)}<span>${FUNCOES[p.funcao]}</span></button>`).join('')}${api.demo ? '<p><a href="apresentacao/">Ver a apresentação do sistema</a></p>' : ''}<p class="erro" id="err" role="alert">${e(msg)}</p></div>`;
    $('app').innerHTML = `<div id="entrar">${EMBLEMA}${h}</div>`; $('pin')?.focus();
  }
  async function dentro() {
    try { est = await api.estado(); } catch (x) { return x.codigo === 'entrar' && eu.usuario ? (eu.usuario = null, entrar()) : semConexao(); }
    quemEntra = null; vistos = null; pintado = new WeakMap(); trilha = history.state?.trilha ?? [];
    // Um passo de reserva: na primeira tela, o voltar do celular fecha a janela aberta em vez de sair do sistema.
    if (!history.state?.trilha) try { history.replaceState({ base: true }, ''); history.pushState({ trilha }, ''); } catch {}
    $('app').className = 'dentro';
    $('app').innerHTML = `<header><button id="voltar" data-a="voltar" hidden>Voltar</button><button id="logo" data-a="inicio"></button><p id="eu"></p><button data-a="ir" data-t="ajustes" id="bt-ajustes">Ajustes</button></header>
      <div id="faixa" ${api.demo ? '' : 'hidden'}></div><div id="alerta" role="alert"></div>
      <nav aria-label="Telas">${telas().map(t => `<button data-a="ir" data-t="${t}">${t === 'caixa' && !dono() ? 'Receber' : NOMES[t]}${t === 'fila' ? '<b id="nf"></b>' : t === 'conversas' ? '<b id="nc"></b>' : ''}</button>`).join('')}</nav>
      <section id="pedir"><div id="espera"></div><div class="achar"><input id="busca" type="search" enterkeyhint="done" placeholder="Número ou nome do lanche" aria-label="Buscar no cardápio" autocomplete="off"><button data-a="clientes">Clientes</button></div><div id="chips"></div><div id="lista"></div><div id="barra"></div></section>
      ${['fila', 'conversas', 'caixa', 'compras', 'cardapio', 'ajustes'].map(t => `<section id="${t}"></section>`).join('')}`;
    if (api.demo) $('faixa').innerHTML = '<span>Demonstração com dados de exemplo, no ar até ' + e(api.demo.ate) + '. Nada é impresso nem cobrado de verdade.</span><button data-a="sair">Trocar de pessoa</button>';
    at = null; await Promise.race([lerAtalhos(), new Promise(r => setTimeout(r, 1500))]); // antes de desenhar, para a lista não pular
    const h = location.hash.slice(1); if (!podeIr(h)) trilha = []; mostra(podeIr(h) ? h : inicio()); await atualizar(); if (!est) return;
    clearInterval(tique); tique = setInterval(() => { if (est && !document.hidden) { desenha(); } }, 20e3);
  }

  // ---------- navegação: Voltar e Início em toda tela ----------
  const podeIr = t => t === 'ajustes' || telas().includes(t);
  function mostra(t) {
    tela = t; pintado.delete($(t)); document.querySelectorAll('section').forEach(s => { s.style.display = s.id === t ? 'block' : 'none'; });
    document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.t === t));
    $('voltar').hidden = t === inicio(); $('bt-ajustes').hidden = t === 'ajustes';
    anota('replaceState'); C.aoMostrar(t);
    if (t === 'caixa' && dono()) lerCaixa(); if (t === 'ajustes') lerAjustes(); desenha(true); scrollTo(0, 0);
  }
  // Cada passo do navegador guarda o caminho até ali: voltar e avançar do celular não bagunçam o botão Voltar.
  const anota = como => { try { history[como]({ trilha }, '', '#' + tela); } catch {} };
  const ir = t => { if (t === tela || !podeIr(t)) return; fecha(); trilha = t === inicio() ? [] : [...trilha, tela]; tela = t; anota('pushState'); mostra(t); };
  function voltar() {
    if (trilha.length && history.state?.trilha?.length === trilha.length) return history.back();
    const t = trilha.at(-1) ?? inicio(); trilha = trilha.slice(0, -1); mostra(podeIr(t) ? t : inicio());
  }
  addEventListener('popstate', ev => { if (!est) return; if (D.open) { fecha(); anota('pushState'); return; } if (ev.state?.base) return history.back(); trilha = ev.state?.trilha ?? []; const h = location.hash.slice(1); mostra(podeIr(h) ? h : inicio()); });

  const DESENHO = { pedir, fila, conversas: cv.desenha, caixa, compras: cp.desenha, cardapio, ajustes: telaAjustes };
  // Com o dedo na tela, espera: se o botão trocasse de lugar no meio do toque, o toque se perderia ou cairia em outro.
  let dedo = -1e9; addEventListener('pointerdown', () => { dedo = performance.now(); }, true);
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { dedo = -1e9; if (sujo) setTimeout(() => { if (sujo) desenha(); }, 60); }, true);
  function desenha(forcar) {
    if (!est) return; if (!forcar && performance.now() - dedo < 3000) { sujo = true; return; } sujo = false; const mudou = C.acerta(); cabeca(); if (tela === 'pedir') barra(); C.redesenha(janela); if (janela === 'sacola' && !enviando) { const antes = visto; sacola(); if (visto !== antes) erroNa('err', `Um preço mudou agora no cardápio: o pedido dá ${reais(visto)}.`); }
    if (mudou) janela === 'sacola' ? erroNa('err', mudou) : recado(mudou);
    din.desenha();
    const foco = document.activeElement; if (!forcar && foco?.matches('input:not([type=checkbox]),select,textarea') && $(tela).contains(foco)) { sujo = true; return; }
    DESENHO[tela]?.();
  }
  addEventListener('focusout', () => setTimeout(() => { if (sujo && !document.activeElement?.matches('input,select,textarea')) desenha(); }, 150));
  function cabeca() {
    if (pinta($('logo'), C.logo())) $('logo').setAttribute('aria-label', est.loja.nome + ', ir ao início');
    const u = $('eu'); u.innerHTML = conectado ? `<b>${e(est.usuario.nome)}</b><br>${FUNCOES[funcao()]}` : 'Sem conexão<br>com o notebook'; u.className = conectado ? '' : 'caiu';
    const nf = $('nf'); if (nf) nf.textContent = est.pedidos.filter(aberto).length || '';
    const nc = $('nc'); if (nc) nc.textContent = cv.conta() || '';
    const F = est.impressao.fila, duvida = F.filter(t => t.estado === 'conferir'), espera = F.filter(t => t.estado === 'aguardando'), s = est.situacaoImpressora,
      presa = F.find(t => t.estado === 'no_windows' && (t.motivo || agora() - t.enviadoEm > 120e3)) ?? F.find(t => t.estado === 'aguardando' && t.tentativas >= 2), nomeT = t => t.num ? `do pedido ${t.num}` : 'de teste';
    let h = '';
    if ((s && !s.ok && (espera.length || est.impressao.escolhida)) || presa) h += `<div class="row sp"><span><b>Impressora parada: ${e(presa ? presa.motivo || 'comanda parada há mais de 2 minutos na fila do Windows' : s.motivo)}.</b> ${espera.length ? `${espera.length} comanda${espera.length > 1 ? 's esperam' : ' espera'} e ${espera.length > 1 ? 'saem' : 'sai'} sozinha${espera.length > 1 ? 's' : ''} quando ela voltar. Até lá, siga pela Fila.` : 'Os pedidos continuam na Fila.'}</span></div>`;
    h += duvida.slice(0, 3).map(t => `<div class="row sp"><span><b>A comanda ${nomeT(t)} saiu no papel?</b> ${e(t.motivo)}.</span><span class="row"><button data-a="papel" data-id="${t.id}" data-acao="saiu">Saiu</button><button data-a="papel" data-id="${t.id}" data-acao="imprimir">Imprimir de novo</button></span></div>`).join('');
    if (est.zapFora) h += `<div><b>O WhatsApp parou de chegar aqui:</b> ${e(est.zapFora)}. Até voltar, atenda pelo celular da loja.</div>`;
    if (est.copia?.falha) h += `<div><b>A cópia de segurança não está sendo feita:</b> ${e(est.copia.falha)}. Os pedidos continuam gravados no notebook.</div>`;
    if (pinta($('alerta'), h)) mexeu = performance.now();
  }

  // ---------- pedir ----------
  let at = null; // mais pedidos e clientes
  const lerAtalhos = async () => { if (funcao() !== 'chapa') try { at = await api.atalhos(); } catch {} };
  const ESPERE = 'Espere o pedido anterior chegar na chapa.', MUDAM = new Set(['soma', 'repete', 'soDados', 'por', 'tira', 'qt', 'tipo', 'canal', 'pag', 'pago', 'jaImp', 'limpa']);
  const semNada = C.semNada;
  function soma(idP) { // um toque no "+": põe mais um, sem abrir as opções
    const p = prod(idP), ja = k.itens.find(i => i.produto === idP && semNada(i)); if (!p?.ativo || p.esgotado) return;
    if (ja) ja.qtd = Math.min(50, ja.qtd + 1); else k.itens.push({ produto: idP, qtd: 1, sem: [], mais: [], obs: '' });
    const falta = C.acerta(); if (falta) recado(falta);
    salvaK(); pedir(); // a busca fica como está: se a lista mudasse agora, um segundo toque cairia em outro lanche
  }
  function enter() { // número + Enter põe direto, se só um lanche tem esse número
    if (enviando) return recado(ESPERE); const q = $('busca').value.trim(), L = est.produtos.filter(p => p.ativo && p.numero && +p.numero === +q); if (!/^\d+$/.test(q)) return; // no cardápio impresso, 01 a 07 valem para dois lanches
    if (L.length > 1) return recado(`O ${+q} pode ser ${L.map(p => p.nome + (p.artesanal ? ' (artesanal)' : '')).join(' ou ')}. Toque no + do certo.`);
    if (!L.length) return recado(`Nenhum lanche com o número ${q}.`); if (L[0].esgotado) return recado(`${L[0].nome} está esgotado.`);
    $('busca').value = ''; soma(L[0].id); recado(`${L[0].nome} no pedido.`);
  }
  const linha = (p, num) => { const n = k.itens.reduce((s, i) => s + (i.produto === p.id ? i.qtd : 0), 0); return `<div class="lin"><button class="it" data-a="abrir" data-id="${e(p.id)}" ${p.esgotado ? 'disabled' : ''}><i>${e(p.numero)}</i><div>${e(p.nome)}${num && p.artesanal ? ' (artesanal)' : ''}<span>${C.situacao(p)}</span></div><b class="num">${reais(p.preco)}</b></button>${p.esgotado ? '' : `<button class="um ${n ? 'on' : ''}" data-a="soma" data-id="${e(p.id)}" aria-label="Pôr mais 1 ${e(nomeItem(p))}${n ? `, já tem ${n}` : ''}">${n ? n + 'x' : '+'}</button>`}</div>`; };

  // ---------- clientes: repetir o último pedido ----------
  async function clientes() { await lerAtalhos(); if (!at) return recado('Não consegui ler os clientes. Tente de novo.');
    abre(`<div class="dc"><h2 tabindex="-1" autofocus style="outline:0">Clientes</h2><p class="mut" style="margin:6px 0 12px">${k.itens.length ? 'Já há um pedido começado. "Repetir" troca os lanches dele.' : 'Repita o último pedido ou use só os dados.'}</p><input id="cli" type="search" placeholder="Nome ou telefone" aria-label="Buscar cliente" autocomplete="off"><div id="cli-lista"></div><p class="mut" style="margin-top:14px;font-size:14px">Endereço e telefone ficam guardados por 7 dias. Nome e pedido, por 30.</p></div><div class="df"><button class="go" data-a="fecha">Voltar</button></div>`, 'clientes'); listaClientes(); }
  function listaClientes() {
    const q = N($('cli').value.trim()), dig = q.replace(/\D/g, ''), L = at.clientes.filter(c => !q || N(c.quem).includes(q) || (dig.length > 2 && (c.telefone.replace(/\D/g, '') + ' ' + numeroZap(c.telefone)).includes(dig))).slice(0, 30);
    pinta($('cli-lista'), L.map(c => `<div class="cli"><b>${e(c.quem)}</b> <span class="mut">${TIPO[c.tipo]}, ${c.dia === est.dia ? 'hoje' : diaBr(c.dia).slice(0, 5)}</span><p>${e(c.itens.map(i => `${i.qtd}x ${i.nome}`).join(', '))}</p>${c.endereco || c.telefone ? `<p class="mut">${e([c.endereco, c.telefone].filter(Boolean).join(', '))}</p>` : ''}<div class="row"><button class="go" data-a="repete" data-id="${e(c.id)}">Repetir pedido</button><button data-a="soDados" data-id="${e(c.id)}">Só os dados</button></div></div>`).join('') || `<p style="padding:18px 0">${q ? 'Nenhum cliente com esse nome ou telefone.' : 'Ainda não há clientes. Quem pede retirada ou entrega aparece aqui.'}</p>`);
  }
  function usaCliente(c, comItens) {
    const { quem, tipo, endereco, telefone, taxa: t } = c, fora = [], confira = [];
    if (comItens) { k = { ...vazio(), itens: [] }; for (const i of c.itens) { const p = prod(i.produto); if (!p?.ativo) { fora.push(i.nome); continue; } const tem = ingredientes(p.descricao).slice(1).map(x => x.nome), perdeu = [...i.sem.filter(s => !tem.includes(s)).map(s => 'sem ' + s), ...i.sumiu.map(s => '+ ' + s), ...i.mais.filter(a => adic(a)?.ativo === false).map(a => '+ ' + adic(a).nome)]; if (perdeu.length) confira.push(`${nomeItem(p)} era ${perdeu.join(', ')}`); k.itens.push({ produto: i.produto, qtd: i.qtd, sem: i.sem.filter(s => tem.includes(s)), mais: i.mais.filter(a => adic(a) && adic(a).ativo !== false), obs: i.obs }); } }
    const falta = C.acerta(); if (falta) confira.push(falta.replace(/\.$/, ''));
    if (k.conversa && numeroZap(telefone) !== numeroZap(k.telefone)) { delete k.conversa; k.id = novoId(); } // outro cliente: o pedido não pode ir para a conversa aberta
    Object.assign(k, { quem, tipo, endereco, telefone, taxa: t ? (t / 100).toFixed(2).replace('.', ',') : '', canal: c.canal === 'B2' ? 'WhatsApp' : c.canal, ...((comItens || tipo !== k.tipo) && { pago: tipo !== 'entrega' }) });
    din.doCliente(); salvaK(); pedir(); if (k.itens.length) { sacola(); const m = [fora.length && `Saiu do cardápio e ficou de fora: ${fora.join(', ')}.`, confira.length && `O cardápio mudou, confira com o cliente: ${confira.join('; ')}.`].filter(Boolean).join(' '); if (m) erroNa('err', m); } else { fecha(); recado(fora.length ? `${fora.join(', ')} saiu do cardápio. Os dados de ${quem} já estão no pedido.` : `Dados de ${quem} no pedido. Escolha os lanches.`); }
  }

  // ---------- avisar o cliente ----------
  const dicaZap = () => { const n = numeroZap(k.telefone); return n ? 'WhatsApp: ' + mostraZap(n) : k.telefone.trim() ? 'Não parece um celular completo. Sem ele, não dá para avisar pelo WhatsApp.' : ''; };
  // Abre a conversa no WhatsApp deste celular com o texto pronto. Na demonstração não usa número: a pessoa escolhe para quem mandar.
  function zap(p, txt) {
    if (p.conversa) return est.conversas?.some(c => c.id === p.conversa) ? `<button data-a="conversa" data-id="${e(p.conversa)}">Conversa</button>` : ''; // veio pela IA: o aviso sai pelo mesmo número
    const n = funcao() === 'chapa' ? '' : numeroZap(p.telefone), t = n && textoZap(p, est.loja.nome); if (!t) return '';
    return `<a class="bt" data-zap="${e(p.id)}" data-de="${p.situacao}" target="_blank" rel="noopener" href="https://wa.me/${api.demo ? '' : n}?text=${encodeURIComponent(t)}">${p.avisado === p.situacao ? 'Avisar de novo' : txt}</a>`;
  }
  function pedir() {
    pinta($('espera'), C.faixaEspera());
    const cats = [...new Set(est.produtos.filter(p => p.ativo).map(p => p.categoria))], curto = c => c.replace(/^Lanches (Com |de )?/i, '').replace(/^Hambúrguer Caseiro /, '');
    pinta($('chips'), '<button data-a="escrever" class="esc">Ditar ou colar</button>' + ['', ...cats].map(c => `<button data-a="cat" data-c="${e(c)}" class="${cat === c ? 'on' : ''}">${c ? e(curto(c)) : 'Todos'}</button>`).join(''));
    const q = N($('busca').value.trim()), num = /^\d+$/.test(q);
    let L = est.produtos.filter(p => p.ativo && (q ? (num ? p.numero && (+p.numero === +q || p.numero.startsWith(q)) : N(p.nome + ' ' + p.descricao).includes(q)) : !cat || p.categoria === cat));
    // "01" traz o artesanal 01 antes do 1; "1" traz o 1 antes do 01.
    const perto = p => (p.numero === q ? 2 : 0) + (+p.numero === +q ? 1 : 0);
    if (num) L = [...L].sort((a, b) => perto(b) - perto(a));
    let h = '', g = null;
    const topo = q || cat ? [] : (at?.mais ?? []).map(prod).filter(p => p?.ativo && !p.esgotado).slice(0, 6);
    if (topo.length) h += `<h3>Mais pedidos</h3>${topo.map(p => linha(p)).join('')}`;
    for (const p of L) {
      if (!num && p.categoria !== g) h += `<h3>${e(curto(g = p.categoria))}</h3>`;
      h += linha(p, num);
    }
    pinta($('lista'), h || '<p style="padding:24px 0">Nenhum lanche com esse número ou nome.</p>'); barra();
  }
  const valorItem = i => (prod(i.produto)?.preco ?? 0) + i.mais.reduce((s, a) => s + (adic(a)?.preco ?? 0), 0), totalItem = i => valorItem(i) * i.qtd;
  const taxa = () => k.tipo === 'entrega' ? centavos(k.taxa || '0') : 0, total = () => k.itens.reduce((s, i) => s + totalItem(i), 0) + (taxa() ?? 0);
  const barra = () => { const n = k.itens.reduce((s, i) => s + i.qtd, 0); const q = k.quem.trim(); pinta($('barra'), !n && q ? `<div class="ini"><span>Pedido de <b>${e(q)}</b>: escolha os lanches</span><button data-a="limpa">Limpar</button></div>` : n ? `<button data-a="sacola"><span>Ver pedido${q ? ' de ' + e(q) : ''} (${n})</span><span class="num">${reais(total())}</span></button>` : ''); };
  const opc = (a, lista, atual) => `<div class="tg">${lista.map(([v, t]) => `<button data-a="${a}" data-k="${e(v)}" class="${v === atual ? 'on' : ''}" aria-pressed="${v === atual}">${e(t)}</button>`).join('')}</div>`;

  function item() {
    const p = prod(ed.produto);
    abre(`<div class="dc"><h2>${e(nomeItem(p))}</h2><p class="mut" style="margin-top:6px">${e(p.descricao)}</p>${p.bebida ? '' : `${ingredientes(p.descricao).length > 1 ? `<h3>Tirar</h3><div class="tg">${ingredientes(p.descricao).slice(1).map(({ nome: n }) => `<button data-a="tirarIng" data-k="${e(n)}" aria-pressed="${ed.sem.includes(n) || !!p.semHoje?.includes(n)}" class="${ed.sem.includes(n) || p.semHoje?.includes(n) ? 'off' : ''}" ${p.semHoje?.includes(n) ? 'disabled' : ''}>${e(n)}${p.semHoje?.includes(n) ? ' (acabou)' : ''}</button>`).join('')}</div>` : ''}<h3>Adicionar</h3><div class="tg">${est.adicionais.filter(a => a.ativo !== false || ed.mais.includes(a.id)).map(a => { const tem = ed.mais.includes(a.id); return `<button data-a="maisIng" data-k="${e(a.id)}" aria-pressed="${tem}" class="${tem ? 'on' : ''}" ${a.esgotado && !tem ? 'disabled' : ''}>${e(a.nome)} ${a.esgotado ? 'esgotado' : reais(a.preco)}</button>`; }).join('')}</div>`}<label>Observação<input id="obs" maxlength="120" value="${e(ed.obs)}" placeholder="Bem passado, cortar ao meio" autocomplete="off"></label></div>
      <div class="df"><button data-a="${ed.pos == null ? 'fecha' : 'sacola'}">Voltar</button><div class="q"><button data-a="menos" aria-label="Menos">−</button><b>${ed.qtd}</b><button data-a="mais" aria-label="Mais">+</button></div><button class="go" data-a="por">${ed.pos == null ? 'Pôr' : 'Salvar'} ${reais(totalItem(ed))}</button></div>`, 'item');
  }
  const sacola = () => { visto = total(); abre(htmlSacola(), 'sacola'); };
  function htmlSacola() {
    const ent = k.tipo === 'entrega', nome = { mesa: 'Mesa ou nome', retirada: 'Nome do cliente', entrega: 'Nome do cliente' }[k.tipo];
    return `<div class="dc"><h2>Pedido</h2>${k.confira?.length ? `<div class="conf"><h3>Confira antes de mandar</h3>${k.confira.map(c => `<p>${e(c)}</p>`).join('')}<button data-a="conferi">Conferi</button></div>` : ''}${k.itens.map((i, n) => { const p = prod(i.produto); return `<div class="li pe"><span><b>${i.qtd}x</b> ${e(p ? nomeItem(p) : 'Fora do cardápio')}${!p || p.esgotado || i.mais.some(a => adic(a)?.esgotado ?? true) ? ` <span class="sem">${p?.esgotado ? 'esgotado' : p ? 'adicional esgotado' : 'tire do pedido'}</span>` : ''}<small>${e([...i.sem.map(s => 'sem ' + s), ...i.mais.map(a => '+ ' + (adic(a)?.nome ?? '')), i.obs].filter(Boolean).join(', '))}</small></span><b class="num">${reais(totalItem(i))}</b><div class="row"><button data-a="qt" data-n="${n}" data-k="-1" aria-label="Um a menos" ${i.qtd < 2 ? 'disabled' : ''}>−</button><button data-a="qt" data-n="${n}" data-k="1" aria-label="Um a mais">+</button><button data-a="editar" data-n="${n}">Mudar</button><button data-a="tira" data-n="${n}">Tirar</button></div></div>`; }).join('')}
      <h3>Como vai</h3>${opc('tipo', Object.entries(TIPO), k.tipo)}${C.mesas(k)}${k.tipo === 'mesa' ? din.mesas() : ''}<label>${nome}<input id="k-quem" maxlength="60" value="${e(k.quem)}" autocomplete="off"></label>
      ${ent ? `<label>Endereço<input id="k-endereco" maxlength="160" value="${e(k.endereco)}" autocomplete="off"></label>` : ''}${k.tipo === 'mesa' ? '' : `<label>WhatsApp ou telefone com DDD, se tiver<input id="k-telefone" inputmode="tel" maxlength="20" value="${e(k.telefone)}" autocomplete="off"><small id="zap" class="mut">${dicaZap()}</small></label>`}${ent ? din.bairros() + `<label>Taxa de entrega<input id="k-taxa" inputmode="decimal" value="${e(k.taxa)}" placeholder="0,00" autocomplete="off"></label>` : ''}
      <h3>De onde veio</h3>${opc('canal', CANAIS.map(c => [c, c]), k.canal)}${k.canal === 'B2' ? `<div style="margin-top:8px">${opc('jaImp', [['1', 'O B2 já imprimiu'], ['', 'Imprimir comanda']], k.jaImpresso ? '1' : '')}</div>` : ''}
      <h3>Pagamento</h3>${opc('pag', [['', 'Pagar depois'], ...PAGAMENTOS.map(p => [p, p])], k.pagamento)}${k.pagamento ? `<div style="margin-top:8px">${opc('pago', [['1', 'Já recebi'], ['', ent ? 'Receber na entrega' : 'Receber depois']], k.pago ? '1' : '')}</div>` : ''}${din.botaoQr()}
      ${k.pagamento === 'Dinheiro' && !k.pago ? `<label>Troco para quanto?<input id="k-troco" inputmode="decimal" value="${e(k.troco)}" placeholder="100,00" autocomplete="off"></label>` : ''}<p id="err" class="erro" role="alert"></p></div>
      <div class="df"><button data-a="fecha">Voltar</button><button class="go" data-a="envia" id="envia">Mandar para a chapa ${reais(visto)}</button></div>`;
  }
  async function envia() {
    if (enviando) return; const tx = taxa(), tr = k.pagamento === 'Dinheiro' && !k.pago && k.troco.trim() ? centavos(k.troco) : null;
    if (tx == null) return erroNa('err', 'Confira a taxa de entrega.'); if (k.troco.trim() && k.pagamento === 'Dinheiro' && !k.pago && tr == null) return erroNa('err', 'Confira o valor do troco.');
    const uns = C.uns(); // o tempo de antes deste pedido entrar na fila
    enviando = true; $('envia').disabled = true; $('envia').textContent = 'Mandando…';
    const { itens, confira, ...resto } = k, r = await fazer('criarPedido', { ...resto, ...din.endereco(), itens, taxa: tx, trocoPara: tr, pago: !!k.pagamento && k.pago, jaImpresso: k.canal === 'B2' && k.jaImpresso, totalVisto: visto }, 'err');
    enviando = false; if (!r) { if (ultimoErro === 'jaentrou') return jaEntrou(); if (ultimoErro === 'foicancelado') { k.id = novoId(); salvaK(); } if (est && janela === 'sacola') { const m = $('err').textContent; pintado.delete(D); sacola(); erroNa('err', m); if (ultimoErro === 'rede') $('envia').textContent = 'Mandar de novo ' + reais(visto); } return; }
    const impresso = resto.canal === 'B2' && resto.jaImpresso; if (k.id === resto.id) { k = vazio(); salvaK(); } janela = ''; $('busca').value = ''; cat = ''; desenha(true); const p = est.pedidos.find(x => x.id === r.id);
    abre(`<div class="dc"><h2 style="margin-bottom:14px">Pedido ${r.num} ${impresso ? 'entrou na fila' : 'foi para a chapa'}</h2><p class="diga">Diga ao cliente: <b>${uns}</b></p>${impresso ? '<p>Sem imprimir outra comanda.</p>' : p ? papel(p, true) : '<p>A comanda está na Fila.</p>'}</div><div class="df">${p ? zap(p, 'Mandar resumo no WhatsApp') : ''}<button class="go" data-a="fecha">Novo pedido</button></div>`);
  }

  // A resposta se perdeu na rede, o pedido entrou, e a pessoa mudou alguma coisa antes de mandar de novo.
  function jaEntrou() {
    const p = ped(k.id);
    abre(`<div class="dc"><h2>${p ? `O pedido ${p.num} já tinha ido` : 'Este pedido já tinha ido'}</h2><p style="margin:10px 0 14px">A rede falhou, mas ele chegou antes da sua última mudança.${p ? ` Foi com ${reais(p.total)}. Agora, na sua tela, dá ${reais(visto)}.` : ''}</p><div class="tg"><button class="go" data-a="trocaPedido">Cancelar aquele e mandar este</button><button data-a="deixaPedido">Deixar como foi</button></div><p id="err" class="erro" role="alert"></p>${p ? `<div style="margin-top:16px">${papel(p)}</div>` : ''}</div><div class="df"><button data-a="sacola">Voltar</button></div>`);
  }

  // ---------- comanda na tela: as mesmas linhas que vão para a impressora ----------
  const papel = (p, nova) => `<div class="prn ${nova ? 'nova' : ''}"><p><b>Comanda</b><span>${situacaoPapel(p)}</span></p><div class="slot"></div><div class="out"><div class="tk">${quebrar(linhasDoPedido(p, { loja: est.loja.nome, frase: est.loja.frase, via: p.situacao === 'cancelado' ? 'cancelamento' : 'comanda' }), 48).map(l => `<div class="${l.centro ? 'c ' : ''}${l.neg ? 'n ' : ''}${l.alto ? 'a ' : ''}${l.largo ? 'l' : ''}"><span>${e(l.txt)}</span></div>`).join('')}</div></div></div>`;
  function situacaoPapel(p) { const t = est.impressao.fila.filter(t => t.pedido === p.id).at(-1); return !t ? 'enviada à impressora' : t.estado === 'conferir' ? 'conferir se saiu' : t.estado === 'aguardando' ? (est.situacaoImpressora?.ok ? 'na fila' : 'esperando a impressora') : 'imprimindo'; }

  // ---------- fila ----------
  const aberto = p => ['novo', 'pronto', 'saiu'].includes(p.situacao);
  const itensHtml = p => `<ul>${p.itens.map(i => `<li><b>${i.qtd}x</b> ${e(nomeItem(i))}${i.sem.map(s => `<span class="sem">sem ${e(s)}</span>`).join('')}${i.mais.map(a => `<span class="mais">+ ${e(a.nome)}</span>`).join('')}${i.obs ? `<span class="obs">${e(i.obs)}</span>` : ''}${C.faltaNoItem(p, i)}</li>`).join('')}</ul>`;
  function fila() {
    const VEZ = { novo: 0, pronto: 1, saiu: 2 }, A = est.pedidos.filter(aberto).sort((a, b) => VEZ[a.situacao] - VEZ[b.situacao] || a.em - b.em), fim = est.pedidos.filter(p => !aberto(p) && (p.dia === est.dia || p.pago)).reverse(), min = p => Math.max(0, Math.floor((agora() - p.em) / 6e4)), fazerJa = {};
    const o = A.map(p => p.id + p.situacao).join(); if (o !== ordem) { ordem = o; mexeu = performance.now(); }
    for (const p of A) if (p.situacao === 'novo') for (const i of p.itens) if (!prod(i.produto)?.bebida) { const n = nomeItem({ ...i, numero: '' }); fazerJa[n] = (fazerJa[n] ?? 0) + i.qtd; }
    const R = Object.entries(fazerJa).sort((a, b) => b[1] - a[1]);
    $('fila').classList.toggle('letrao', C.letrao());
    pinta($('fila'), `<div class="row sp"><h2>Fila da chapa</h2>${api.demo ? `<div class="row"><button data-a="simula" data-c="iFood">Simular iFood</button><button data-a="simula" data-c="B2">Simular B2</button><button data-a="semPapel">${api.demo.temPapel() ? 'Acabar o papel' : 'Pôr papel'}</button></div>` : ''}</div>${C.barraFila()}
      ${R.length ? `<div class="fazer"><strong>Fazer agora</strong>${R.map(([n, q]) => `<span><b>${q}x</b> ${e(n)}</span>`).join('')}${C.naChapa(A)}</div>` : ''}
      <div id="cartoes">${A.map(p => {
        const m = min(p), [para, txt] = p.situacao === 'novo' ? ['pronto', 'Pronto'] : p.situacao === 'pronto' && p.tipo === 'entrega' ? ['saiu', 'Saiu para entrega'] : ['entregue', 'Entregue'];
        return `<div class="card ${p.situacao === 'novo' ? (m >= est.loja.vermelho ? 'tarde' : m >= est.loja.amarelo ? 'demora' : '') : p.situacao}"><div class="top"><strong>${p.num}</strong><span>${p.situacao === 'novo' ? m + ' min' : (p.situacao === 'pronto' ? 'Pronto' : p.motoboy ? 'Com ' + e(p.motoboy.nome) : 'Na rua') + C.ha(p)}</span></div><div><b>${e(p.canal)}, ${TIPO[p.tipo].toLowerCase()}</b> ${e(p.quem)}${p.exemplo ? ' <span class="mut">simulado</span>' : ''}${itensHtml(p)}</div><div class="act row"><button class="go" data-a="passo" data-id="${e(p.id)}" data-de="${p.situacao}" data-para="${para}">${txt}</button><button data-a="ver" data-id="${e(p.id)}">Comanda</button>${zap(p, 'Avisar cliente')}</div></div>`;
      }).join('') || '<p>Nenhum pedido na chapa. Os novos aparecem aqui sozinhos.</p>'}</div>
      ${fim.length ? `<details ${$('fim')?.open ? 'open' : ''} id="fim"><summary>Já terminados hoje (${fim.length})</summary>${fim.map(p => `<div class="li"><span><b>${p.num}</b> ${e(p.quem)}<small>${p.situacao === 'cancelado' ? 'Cancelado: ' + e(p.motivo) : 'Entregue'}, ${p.dia !== est.dia ? `pedido de ${diaBr(p.dia)}, recebido hoje` : hora(p.em)}</small></span><button data-a="ver" data-id="${e(p.id)}">Comanda</button></div>`).join('')}</details>` : ''}`);
  }
  function ver(p) {
    const pode = funcao() !== 'chapa', volta = { pronto: ['novo', 'Voltar para a chapa'], saiu: ['pronto', 'Ainda não saiu'], entregue: ['pronto', 'Ainda não entregou'] }[p.situacao];
    abre(`<div class="dc"><h2 style="margin-bottom:14px">Pedido ${p.num}</h2>${papel(p)}${din.quemLevou(p)}<div class="tg" style="margin-top:16px"><button data-a="reimprimir" data-id="${e(p.id)}">Imprimir de novo</button>${volta ? `<button data-a="passo" data-fecha="1" data-id="${e(p.id)}" data-de="${p.situacao}" data-para="${volta[0]}">${volta[1]}</button>` : ''}${pode && !p.pago && p.situacao !== 'cancelado' ? `<button data-a="receber" data-id="${e(p.id)}">Receber ${reais(din.falta(p))}</button>` : ''}${dono() && din.temParte(p) && (!p.idExterno || p.partes?.length) && p.situacao !== 'cancelado' ? `<button data-a="desreceber" data-id="${e(p.id)}">Desfazer recebimento</button>` : ''}${pode && p.situacao !== 'cancelado' && (p.situacao !== 'entregue' || dono()) ? `<button data-a="cancelar" data-id="${e(p.id)}">Cancelar pedido</button>` : ''}</div><p id="err" class="erro" role="alert"></p></div><div class="df"><button class="go" data-a="fecha">Voltar</button></div>`);
  }

  // ---------- caixa ----------
  async function lerCaixa() { try { cx = await api.caixa(cxDia ?? est.dia); cxErro = ''; } catch (x) { cxErro = x.message; if (cx) { cxDia = cx.dia === est?.dia ? null : cx.dia; pintado.delete($('caixa')); recado(x.message); } } if (tela === 'caixa') desenha(); }
  const barras = G => { const m = Math.max(1, ...G.map(g => g[1])); return G.map(([n, v]) => `<div style="padding:7px 0"><div class="row sp"><span>${e(n)}</span><b class="num">${reais(v)}</b></div><div class="br"><i style="width:${v / m * 100}%"></i></div></div>`).join('') || '<p class="mut">Nada ainda.</p>'; };
  function caixa() {
    const ab = est.pedidos.filter(p => !p.pago && p.situacao !== 'cancelado'), receber = `<div><h3>A receber</h3>${din.aReceber(ab)}</div>`;
    if (!dono()) { pinta($('caixa'), `<h2 style="margin-bottom:16px">Receber</h2><div class="cols">${receber}${din.motoboys()}</div>`); return; }
    if (!cx) { pinta($('caixa'), `<h2>Caixa</h2><p style="margin-top:12px">${e(cxErro) || 'Somando…'}</p>`); return; }
    const g = cx.gaveta, hoje = cx.dia === est.dia;
    pinta($('caixa'), `<div class="row sp"><h2>Caixa</h2><div class="row"><select id="cx-dia" aria-label="Dia" style="width:auto">${cx.dias.map(d => `<option value="${d}" ${d === cx.dia ? 'selected' : ''}>${d === est.dia ? 'Hoje' : diaBr(d)}</option>`).join('')}</select><button data-a="resumo">Resumo do dia</button></div></div>
      <div class="big"><div>Vendas<strong class="num">${reais(cx.vendas)}</strong></div><div>Pedidos<strong>${cx.pedidos}</strong></div><div>Gastos lançados<strong class="num">${reais(cx.gasto)}</strong></div><div>Vendas menos gastos<strong class="num">${reais(cx.sobra)}</strong></div></div>
      <div class="cols">${receber}${din.motoboys()}<div><h3>Por pagamento</h3>${barras(cx.porPagamento)}${cx.aReceber ? `<p class="mut">Falta receber ${reais(cx.aReceber)}</p>` : ''}</div>
      <div><h3>Gastos</h3>${hoje ? `<form class="f" id="f-gasto"><input id="g-oque" placeholder="Pão, gás, motoboy" aria-label="Com o quê" maxlength="60" value="${e(gasto.oque)}" autocomplete="off"><input id="g-valor" inputmode="decimal" placeholder="Valor" aria-label="Valor" value="${e(gasto.valor)}" autocomplete="off"><label class="marca"><input type="checkbox" id="g-gaveta" ${gasto.gaveta ? 'checked' : ''}>Saiu do dinheiro da gaveta</label><button class="go">Lançar gasto</button></form>` : ''}${cx.gastos.map(x => `<div class="li"><span>${e(x.oque)}${x.gaveta ? '<small>da gaveta</small>' : ''}</span><b class="num">${reais(x.valor)}</b><button data-a="apagaGasto" data-id="${e(x.id)}">Apagar</button></div>`).join('') || '<p class="mut" style="margin-top:8px">Nenhum gasto lançado.</p>'}</div>
      <div><h3>Dinheiro da gaveta</h3><div class="li"><span>Troco que começou</span><input id="gv-troco" data-gaveta="troco" inputmode="decimal" style="width:110px" value="${g.troco ? reais(g.troco).slice(3) : ''}" placeholder="0,00"></div><div class="li"><span>Entrou em dinheiro${g.deOutroDia ? `<small>${reais(g.deOutroDia)} de pedidos de outro dia</small>` : ''}</span><b class="num">${reais(g.entrou)}</b></div>${g.devolvido ? `<div class="li"><span>Devolvido em cancelamentos</span><b class="num">${reais(g.devolvido)}</b></div>` : ''}<div class="li"><span>Saiu em gastos</span><b class="num">${reais(g.saiu)}</b></div>${g.comMotoboy ? `<div class="li"><span>${g.comMotoboy > 0 ? 'Troco que está com motoboy' : 'Troco de outro dia que voltou'}</span><b class="num">${reais(Math.abs(g.comMotoboy))}</b></div>` : ''}<div class="li"><span><b>Deve ter</b></span><b class="num">${reais(g.esperado)}</b></div><div class="li"><span>Contei</span><input id="gv-contado" data-gaveta="contado" inputmode="decimal" style="width:110px" value="${g.contado == null ? '' : reais(g.contado).slice(3)}" placeholder="0,00"></div>${g.diferenca == null ? '' : `<p style="margin-top:8px" class="${g.diferenca ? 'sem' : ''}">${g.diferenca === 0 ? 'Bateu certinho.' : (g.diferenca > 0 ? 'Sobraram ' : 'Faltaram ') + reais(Math.abs(g.diferenca))}</p>`}</div>
      <div><h3>De onde veio</h3>${barras(cx.porCanal)}</div><div><h3>Mais vendidos</h3>${cx.maisVendidos.map(([n, q]) => `<div class="li"><span>${e(n)}</span><b>${q}</b></div>`).join('') || '<p class="mut">Nada ainda.</p>'}</div>
      ${cx.cancelados.length ? `<div><h3>Cancelados</h3>${cx.cancelados.map(p => `<div class="li"><span><b>${p.num}</b> ${e(p.quem)}<small>${e(p.motivo)}. Por ${e(p.por)}, às ${hora(p.em)}${p.dia !== cx.dia ? ', pedido de ' + diaBr(p.dia) : ''}${p.estava !== 'novo' ? ', depois de pronto' : ''}</small>${p.pago ? `<small class="sem">Já tinha entrado ${reais(p.recebido)} em ${e(p.pago)}</small>` : ''}</span><b class="num">${reais(p.total)}</b></div>`).join('')}</div>` : ''}</div>`);
  }

  // ---------- cardápio ----------
  function cardapio() {
    let g = null; const d = dono(), tem = (p, adicional) => `<button data-a="esgota" data-id="${e(p.id)}" ${adicional ? 'data-c="1"' : ''} aria-pressed="${p.esgotado}" class="${p.esgotado ? 'go' : ''}" style="width:104px;padding:0">${p.esgotado ? 'Esgotado' : 'Tem'}</button>`;
    const linha = (p, acao, adicional) => `<div class="li"><span>${e(p.numero ?? '')} ${e(p.nome)}${p.ativo !== false ? '' : '<small>Fora do cardápio</small>'}${C.situacaoCurta(p)}${d ? `<small class="num">${reais(p.preco)}${sobra(p, reais)}</small>` : ''}</span>${d ? `<button data-a="${acao}" data-id="${e(p.id)}">Mudar</button>` : ''}${tem(p, adicional)}</div>`;
    pinta($('cardapio'), `<div class="row sp"><h2>Cardápio</h2>${d ? '<button data-a="produto">Novo item</button>' : ''}</div><p style="margin-top:8px">Marque o que acabou. Vale na hora para todos e volta sozinho no dia seguinte.${d ? ' A sobra conta só os ingredientes: não desconta embalagem, gás nem taxa de aplicativo.' : ''}</p>${est.produtos.map(p => `${p.categoria !== g ? `<h3 style="margin-top:20px">${e(g = p.categoria)}</h3>` : ''}${linha(p, 'produto')}`).join('')}
      <div class="row sp" style="margin-top:24px"><h3>Adicionais</h3>${d ? '<button data-a="adicional">Novo adicional</button>' : ''}</div>${est.adicionais.map(a => linha(a, 'adicional', true)).join('')}`);
  }
  const adicional = a => abre(`<form id="f-adicional" data-id="${e(a?.id ?? '')}" data-novo="${novoId()}"><div class="dc"><h2>${a ? 'Mudar adicional' : 'Novo adicional'}</h2><label>Nome<input id="a-nome" maxlength="40" value="${e(a?.nome)}" autocomplete="off"></label><label>Preço<input id="a-preco" inputmode="decimal" value="${a ? reais(a.preco).slice(3) : ''}" autocomplete="off"></label><label class="marca"><input type="checkbox" id="a-ativo" ${a?.ativo === false ? '' : 'checked'}>Aparece para vender</label><p id="err" class="erro" role="alert"></p></div><div class="df"><button type="button" data-a="fecha">Voltar</button><button class="go">Salvar</button></div></form>`);
  function produto(p) {
    const cats = [...new Set(est.produtos.map(x => x.categoria))];
    abre(`<form id="f-produto" data-id="${e(p?.id ?? '')}" data-novo="${novoId()}"><div class="dc"><h2>${p ? 'Mudar item' : 'Novo item'}</h2><label>Nome<input id="p-nome" maxlength="60" value="${e(p?.nome)}" autocomplete="off"></label><label>Número no cardápio<input id="p-numero" maxlength="4" inputmode="numeric" value="${e(p?.numero)}" autocomplete="off"></label><label>Preço<input id="p-preco" inputmode="decimal" value="${p ? reais(p.preco).slice(3) : ''}" autocomplete="off"></label><label>Categoria<select id="p-categoria">${cats.map(c => `<option ${c === p?.categoria ? 'selected' : ''}>${e(c)}</option>`).join('')}</select></label><label>Ingredientes, separados por vírgula<input id="p-descricao" maxlength="300" value="${e(p?.descricao)}" autocomplete="off"></label><label class="marca"><input type="checkbox" id="p-ativo" ${p?.ativo === false ? '' : 'checked'}>Aparece para vender</label><p id="err" class="erro" role="alert"></p></div><div class="df"><button type="button" data-a="fecha">Voltar</button><button class="go">Salvar</button></div></form>`);
  }

  // ---------- ajustes ----------
  async function lerAjustes() {
    ajustes = { ...ajustes, erro: '' };
    try { if (dono()) [ajustes.impressoras, ajustes.equipe] = await Promise.all([api.impressoras(), api.equipe()]); ajustes.celulares = await api.celulares(); } catch (x) { ajustes.erro = x.message; }
    if (tela === 'ajustes') desenha();
  }
  function telaAjustes() {
    const i = est.impressora, L = ajustes.impressoras ?? [];
    pinta($('ajustes'), `<h2>Ajustes</h2>${ajustes.erro ? `<p class="erro">${e(ajustes.erro)}</p>` : ''}${dono() ? `
      <div class="bloco"><h3>Impressora</h3><label>Qual impressora<select id="i-nome"><option value="">Escolha</option>${L.map(x => `<option value="${e(x.nome)}" ${x.nome === i.nome ? 'selected' : ''}>${e(x.nome)}${x.padrao ? ' (padrão)' : ''}</option>`).join('')}${i.nome && !L.some(x => x.nome === i.nome) ? `<option value="${e(i.nome)}" selected>${e(i.nome)} (não encontrada)</option>` : ''}</select></label>
        ${i.nome ? `<p style="margin:12px 0">${i.testada ? 'Teste aprovado no papel.' : 'Imprima um teste e olhe o papel.'} Modo: ${MODOS[i.modo].nome}.</p><div class="tg"><button class="go" data-a="teste">Imprimir teste</button>${i.testada ? '' : '<button data-a="testeOk">Saiu certo</button><button data-a="testeRuim">Saiu estranho, tentar outro modo</button>'}</div>
        <label class="marca"><input type="checkbox" id="i-acentos" ${i.acentos ? 'checked' : ''}>Imprimir com acentos (marque se no teste eles saíram certos)</label><label>Vias da comanda<select id="i-vias">${[1, 2, 3].map(n => `<option ${n === i.vias ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}</div>
      <div class="bloco"><h3>Equipe</h3>${(ajustes.equipe ?? []).map(p => `<div class="li"><span>${e(p.nome)}<small>${FUNCOES[p.funcao]}${p.ativo ? '' : ', sem acesso'}</small></span><button data-a="pessoa" data-id="${e(p.id)}">Mudar</button></div>`).join('')}<button data-a="pessoa" style="margin-top:12px">Nova pessoa</button></div>
      ${blocoAtendimento(est, { e, reais, demo: !!api.demo })}
      <div class="bloco"><h3>iFood e B2</h3><p class="li"><span>iFood<small>Falta abrir a conta de desenvolvedor no portal do iFood, com o CNPJ</small></span></p><p class="li"><span>B2<small>Falta pedir ao suporte do B2 a documentação e a chave da API</small></span></p><p class="mut" style="margin-top:8px">Enquanto isso eles continuam imprimindo como hoje. Pedido do B2 pode ser lançado à mão em Pedir.</p></div>${C.blocosDaLoja()}` : ''}${C.blocoAparelho()}
      <div class="bloco"><h3>Painel de senhas</h3><p style="margin:8px 0 12px">Uma tela para o cliente ver quando o número dele fica pronto. Serve TV, tablet ou celular parado${ajustes.celulares?.length ? `: abra <b>${e(ajustes.celulares[0].url)}/painel.html</b> nele` : ''}. Mostra só números e não pede PIN.</p><button data-a="painel">Ver o painel aqui</button></div>
      ${dono() ? din.ajustes() : ''}
      <div class="bloco"><h3>Abrir em outro celular</h3>${ajustes.celulares?.length ? ajustes.celulares.map(c => `<p style="margin:8px 0">Conecte no Wi-Fi do carrinho e aponte a câmera, ou digite <b>${e(c.url)}</b></p><div class="qr">${c.qr}</div>`).join('') : `<p style="margin-top:8px">${api.demo ? 'No sistema de verdade, aqui aparece um código para os celulares da equipe entrarem.' : 'Conecte o notebook no Wi-Fi do carrinho para aparecer o código.'}</p>`}</div>
      <div class="bloco row"><button data-a="sair">${api.demo ? 'Trocar de pessoa' : 'Sair'}</button>${api.demo ? '<button data-a="recomecaDemo">Recomeçar o exemplo</button>' : ''}</div>`);
  }
  const pessoa = p => abre(`<form id="f-pessoa" data-id="${e(p?.id ?? '')}"><div class="dc"><h2>${p ? e(p.nome) : 'Nova pessoa'}</h2><label>Nome<input id="e-nome" maxlength="30" value="${e(p?.nome)}" autocomplete="off"></label><label>Função<select id="e-funcao">${Object.entries(FUNCOES).map(([v, t]) => `<option value="${v}" ${v === (p?.funcao ?? 'atendente') ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>${p ? 'PIN novo (deixe vazio para manter)' : 'PIN, de 4 a 8 números'}<input id="e-pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></label>${p ? `<label class="marca"><input type="checkbox" id="e-ativo" ${p.ativo ? 'checked' : ''}>Pode entrar no sistema</label>` : ''}<p id="err" class="erro" role="alert"></p></div><div class="df"><button type="button" data-a="fecha">Voltar</button><button class="go">Salvar</button></div></form>`);

  async function copia(b, t) { try { await navigator.clipboard.writeText(t); const antes = b.textContent; b.textContent = 'Copiado'; setTimeout(() => { b.textContent = antes; }, 2500); } catch { abre(`<div class="dc"><h2>Copie o texto</h2><pre style="white-space:pre-wrap;font:inherit;user-select:all">${e(t)}</pre></div><div class="df"><button class="go" data-a="fecha">Voltar</button></div>`); } }
  const ped = id => est.pedidos.find(p => p.id === id), troca = (l, x) => l.includes(x) ? l.filter(y => y !== x) : [...l, x];

  // ---------- toques ----------
  const A = {
    ...cv.acoes, ...cp.acoes, painel: () => { abre('<div id="tela" class="cheia"></div><div class="df"><button data-a="fecha">Voltar</button></div>', 'painel'); const parar = ligarPainel($('tela'), api.painel); D.addEventListener('close', parar, { once: true }); }, conferi: () => { k.confira = []; salvaK(); sacola(); },
    recomeca: () => entrar(), outra: () => { quemEntra = null; entrar(); },
    ...C.toques,
    sou: async b => { quemEntra = eu.pessoas.find(p => p.id === b.dataset.id); if (api.demo) { await api.entrar(quemEntra.id); return entrar(); } entrar(); },
    sair: async () => { try { await api.sair(); } catch {} k = vazio(); salvaK(); tela = ''; trilha = []; anota('replaceState'); entrar(); }, inicio: () => { fecha(); if (tela !== inicio()) ir(inicio()); },
    voltar, ir: b => ir(b.dataset.t), fecha,
    soma: b => soma(b.dataset.id), clientes, repete: b => usaCliente(at.clientes.find(c => c.id === b.dataset.id), true), soDados: b => usaCliente(at.clientes.find(c => c.id === b.dataset.id), false),
    cat: b => { cat = b.dataset.c; $('busca').value = ''; pedir(); }, abrir: b => { ed = { produto: b.dataset.id, qtd: 1, sem: [], mais: [], obs: '', pos: null }; item(); },
    tirarIng: b => { ed.sem = troca(ed.sem, b.dataset.k); item(); }, maisIng: b => { ed.mais = troca(ed.mais, b.dataset.k); item(); },
    menos: () => { ed.qtd = Math.max(1, ed.qtd - 1); item(); }, mais: () => { ed.qtd = Math.min(50, ed.qtd + 1); item(); },
    por: () => { const { pos, ...i } = ed; if (pos == null) k.itens.push(i); else k.itens[pos] = i; salvaK(); $('busca').value = ''; const falta = C.acerta(); if (falta && pos == null) recado(falta); pedir(); pos == null ? fecha() : sacola(); },
    sacola, editar: b => { ed = { ...structuredClone(k.itens[b.dataset.n]), pos: +b.dataset.n }; if (prod(ed.produto)) item(); }, tira: b => { k.itens.splice(b.dataset.n, 1); if (!k.itens.length) k = vazio(); salvaK(); barra(); k.itens.length ? sacola() : fecha(); },
    qt: b => { const i = k.itens[b.dataset.n]; i.qtd = Math.max(1, Math.min(50, i.qtd + +b.dataset.k)); salvaK(); pedir(); sacola(); }, limpa: () => { k = vazio(); salvaK(); pedir(); }, deixaPedido: () => { k = vazio(); salvaK(); barra(); fecha(); }, trocaPedido: async () => { if (await fazer('cancelarPedido', { id: k.id, motivo: 'Trocado por outro pedido' }, 'err')) { k.id = novoId(); salvaK(); sacola(); await envia(); } },
    tipo: b => { k.tipo = b.dataset.k; k.pago = k.tipo !== 'entrega'; salvaK(); sacola(); barra(); }, jaImp: b => { k.jaImpresso = !!b.dataset.k; salvaK(); sacola(); }, canal: b => { k.canal = b.dataset.k; salvaK(); sacola(); }, pag: b => { k.pagamento = b.dataset.k; salvaK(); sacola(); }, pago: b => { k.pago = !!b.dataset.k; salvaK(); sacola(); }, envia,
    passo: async b => { if (b.closest('#cartoes') && performance.now() - mexeu < 350) return; /* os cartões acabaram de mudar de lugar: esse toque era para outro */ const { id, de, para, fecha: f } = b.dataset, p = ped(id); b.disabled = true; const r = await fazer('mudarSituacao', { id, de, para }); C.passou({ id, de, para, desfaz: b.dataset.desfaz || b.closest('#recado') }, r); if (tela === 'fila') desenha(true); if (f) fecha(); if (r && p) { recado(`Pedido ${p.num}: ${{ novo: 'voltou para a chapa', pronto: 'pronto', saiu: 'saiu para entrega', entregue: 'entregue' }[para]}.`, b.closest('#recado') || f || b.dataset.desfaz ? null : { a: 'passo', id, de: para, para: de, t: 'Desfazer' }); } },
    ver: b => ver(ped(b.dataset.id)), reimprimir: async b => { if (await fazer('reimprimir', { id: b.dataset.id }, 'err')) { fecha(); recado('Comanda mandada de novo.'); } },
    papel: b => { if (performance.now() - mexeu > 350) return fazer('resolverImpressao', { id: b.dataset.id, acao: b.dataset.acao }); },
    desreceber: async b => { if (await fazer('desfazerRecebimento', { id: b.dataset.id }, 'err')) fecha(); },
    cancelar: b => { const p = ped(b.dataset.id); abre(`<form id="f-cancela" data-id="${e(p.id)}"><div class="dc"><h2>Cancelar o pedido ${p.num}?</h2><p style="margin-top:8px">${din.devolva(p)}${['novo', 'pronto'].includes(p.situacao) ? 'A chapa recebe um aviso impresso.' : ''}</p><label>Motivo<input id="motivo" maxlength="80" autocomplete="off" placeholder="Cliente desistiu"></label><p id="err" class="erro" role="alert"></p></div><div class="df"><button type="button" data-a="fecha">Voltar</button><button class="go">Cancelar pedido</button></div></form>`); $('motivo').focus(); },
    apagaGasto: b => { const t = performance.now(); if (!(t - b.dataset.ok < 5000)) { b.dataset.ok = t; b.textContent = 'Apagar mesmo'; setTimeout(() => { b.textContent = 'Apagar'; }, 5000); return; } if (t - b.dataset.ok > 500) return fazer('apagarGasto', { id: b.dataset.id }); },
    esgota: b => { const p = b.dataset.c ? adic(b.dataset.id) : prod(b.dataset.id); return fazer('marcarEsgotado', { id: p.id, adicional: !!b.dataset.c, esgotado: !p.esgotado }); }, adicional: b => adicional(b.dataset.id ? adic(b.dataset.id) : null), produto: b => produto(b.dataset.id ? prod(b.dataset.id) : null), pessoa: b => pessoa(ajustes.equipe?.find(p => p.id === b.dataset.id)),
    teste: async () => { if (await fazer('testarImpressora', {})) recado('Teste mandado. Olhe o papel.'); }, testeOk: () => fazer('configurarImpressora', { testada: true }),
    testeRuim: async () => { const M = Object.keys(MODOS), n = M[(M.indexOf(est.impressora.modo) + 1) % M.length]; if (await fazer('configurarImpressora', { modo: n })) { await fazer('testarImpressora', {}); recado(`Mandei outro teste no modo ${MODOS[n].nome}.`); } },
    simula: b => api.demo.simular(b.dataset.c), semPapel: () => { api.demo.papel(!api.demo.temPapel()); }, recomecaDemo: () => { k = vazio(); salvaK(); api.demo.recomecar(); recado('Exemplo recomeçado.'); },
  };
  // Receber, Pix, bairros, motoboys e resumo do dia moram em dinheiro.js.
  const din = telasDeDinheiro({ $, e, reais, abre, fecha, pinta, pintei: h => pintado.set(D, h), erroNa, recado, fazer, novoId, copia, salvaK, sacola, barra, ver, total, taxaRuim: () => taxa() == null, api, est: () => est, cx: () => cx, rascunho: () => k, erro: () => ultimoErro, janela: () => janela }), passo = A.passo;
  Object.assign(A, din.toques, { passo: b => b.closest('#cartoes') && performance.now() - mexeu < 350 ? undefined : din.aoSair(b) ?? passo(b) });
  document.addEventListener('click', ev => { const z = ev.target.closest('a[data-zap]'); if (z) { if (z.closest('#cartoes') && performance.now() - mexeu < 350) return ev.preventDefault(); if (D.contains(z)) z.textContent = 'Mandar de novo'; const p = ped(z.dataset.zap); if (p && p.avisado !== p.situacao) fazer('avisou', { id: p.id, de: z.dataset.de }); return; } const b = ev.target.closest('button[data-a]'); if (b && enviando && MUDAM.has(b.dataset.a)) return recado(ESPERE); if (b && Object.hasOwn(A, b.dataset.a)) umaVez(b.dataset.a + (b.dataset.id ?? ''), () => A[b.dataset.a](b)); });
  // O mesmo toque não vale duas vezes enquanto o primeiro não termina, nem logo em seguida.
  async function umaVez(qual, fn) { if (correndo.has(qual)) return; const r = fn(); if (!r?.then) return; correndo.add(qual); try { await r; } finally { setTimeout(() => correndo.delete(qual), 400); } }
  document.addEventListener('input', ev => {
    const t = ev.target; cv.digitou(t); cp.digitou(t); if (t.id === 'busca') pedir(); if (t.id === 'cli') listaClientes(); if (t.id === 'obs') ed.obs = t.value;
    if (t.id.startsWith('k-')) { k[t.id.slice(2)] = t.value; salvaK(); if (t.id === 'k-telefone') $('zap').textContent = dicaZap(); if (t.id === 'k-taxa') { visto = total(); $('envia').textContent = 'Mandar para a chapa ' + reais(visto); barra(); } pintado.set(D, htmlSacola()); /* a tela já mostra o que foi digitado: não precisa trocar o campo */ }
    if (t.id === 'g-oque' || t.id === 'g-valor') gasto[t.id.slice(2)] = t.value;
  });
  document.addEventListener('focusin', ev => { if (ev.target.id === 'busca') ev.target.select(); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'busca') { ev.preventDefault(); enter(); } });
  document.addEventListener('change', async ev => {
    const t = ev.target, d = t.dataset, inteiro = v => v.trim() === '' ? null : /^\d+$/.test(v.trim()) ? +v : NaN;
    if (d.atende) { const v = ['ligada', 'direto', 'avisar'].includes(d.atende) ? t.checked : d.atende === 'recados' ? t.value : t.value.trim() ? centavos(t.value) : d.atende === 'taxa' ? null : NaN; if ((v === null && t.value.trim()) || Number.isNaN(v)) { pintado.delete($('ajustes')); return recado('Confira o valor.'); } if (await fazer('configurarAtendimento', { [d.atende]: v })) recado('Guardado.'); }
    if (d.estoque) { const n = inteiro(t.value); if (Number.isNaN(n)) { pintado.delete($('compras')); recado('Use um número inteiro.'); return; } fazer('salvarEstoque', { id: d.estoque, [d.c]: n }); }
    if (t.id === 'g-gaveta') gasto.gaveta = t.checked;
    if (d.gaveta) { const v = t.value.trim() === '' ? (d.gaveta === 'troco' ? 0 : null) : centavos(t.value); if (v === null && t.value.trim()) { pintado.delete($('caixa')); recado('Confira o valor.'); return; } await fazer('conferirGaveta', { dia: cx.dia, [d.gaveta]: v }); }
    if (t.id === 'cx-dia') { cxDia = t.value === est.dia ? null : t.value; t.blur(); lerCaixa(); }
    if (t.id === 'i-nome') { t.blur(); fazer('configurarImpressora', { nome: t.value }); } if (t.id === 'i-acentos') fazer('configurarImpressora', { acentos: t.checked }); if (t.id === 'i-vias') { t.blur(); fazer('configurarImpressora', { vias: +t.value }); }
  });
  document.addEventListener('submit', ev => { ev.preventDefault(); const bt = ev.target.querySelector('button:not([type=button])'); umaVez(ev.target.id, async () => { bt.disabled = true; try { await mandou(ev.target); } finally { bt.disabled = false; } }); });
  async function mandou(f) {
    if (['f-conversa', 'f-ditado'].includes(f.id)) return cv.mandou(f);
    if (f.id === 'f-comprei') return cp.mandou(f);
    const val = i => $(i).value.trim(), tenta = async fn => { try { await fn(); return true; } catch (x) { erroNa('err', x.message); return false; } };
    if (await din.mandou(f)) return;
    if (f.id === 'f-primeiro' && val('pin') !== val('pin2')) return erroNa('err', 'Os dois PINs não são iguais. Digite de novo.');
    if (f.id === 'f-primeiro' && await tenta(() => api.primeiro(val('nome1'), val('pin')))) entrar();
    if (f.id === 'f-pin') { if (await tenta(() => api.entrar(quemEntra.id, val('pin')))) entrar(); else { $('pin').value = ''; $('pin').focus(); } }
    if (f.id === 'f-gasto') { const v = centavos(val('g-valor')); if (!val('g-oque') || !v) return recado('Diga com o que gastou e o valor.'); document.activeElement?.blur(); const { id } = gasto;
      if (await api.fazer('lancarGasto', { id, oque: gasto.oque, valor: v, gaveta: gasto.gaveta }).catch(x => { recado(x.message); if (x.codigo === 'entrar') entrar(); if (x.codigo === 'jaentrou') { if (gasto.id === id) gasto.id = novoId(); atualizar(); } })) { if (gasto.id === id) gasto = novoGasto(); recado('Gasto lançado.'); await atualizar(); } }
    if (f.id === 'f-cancela' && await fazer('cancelarPedido', { id: f.dataset.id, motivo: val('motivo') }, 'err')) { fecha(); recado('Pedido cancelado.'); }
    if (f.id === 'f-produto') { const preco = centavos(val('p-preco')); if (!preco) return erroNa('err', 'Confira o preço.'); if (await fazer('salvarProduto', { id: f.dataset.id || undefined, novo: f.dataset.novo, nome: val('p-nome'), numero: val('p-numero'), preco, categoria: $('p-categoria').value, descricao: val('p-descricao'), ativo: $('p-ativo').checked }, 'err')) { fecha(); recado('Cardápio atualizado.'); } }
    if (f.id === 'f-adicional') { const preco = centavos(val('a-preco')); if (!preco) return erroNa('err', 'Confira o preço.'); if (await fazer('salvarAdicional', { id: f.dataset.id || undefined, novo: f.dataset.novo, nome: val('a-nome'), preco, ativo: $('a-ativo').checked }, 'err')) { fecha(); recado('Adicionais atualizados.'); } }
    if (f.id === 'f-pessoa' && await tenta(() => api.salvarPessoa({ id: f.dataset.id || undefined, nome: val('e-nome'), funcao: $('e-funcao').value, pin: val('e-pin') || undefined, ativo: $('e-ativo')?.checked ?? true }))) { fecha(); lerAjustes(); recado('Equipe atualizada.'); }
  }
  api.aoMudar(() => { if (est) atualizar(); }, ok => { if (conectado !== ok && est) { conectado = ok; cabeca(); if (ok) atualizar(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && est) atualizar(); });
  entrar();
}
