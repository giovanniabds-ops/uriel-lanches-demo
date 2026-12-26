// Telas de dinheiro e entrega: receber (conta da mesa, em partes, Pix com QR, troco), bairros, motoboys e resumo do dia.
// O app.js entrega aqui as ferramentas dele e encaixa os pedaços de HTML e os toques que esta função devolve.
import { centavos, diaBr, semAcento } from './nucleo/util.js';
import { nomeItem } from './nucleo/comanda.js';
import { numeroZap } from './nucleo/whatsapp.js';
import { copiaECola, TIPOS_DE_CHAVE } from './nucleo/pix.js';
import { PAGAMENTOS, falta, recebido, porForma, listar, parteDe, notas, contas, chaveMesa, acertos, resumoDoDia } from './nucleo/dinheiro.js';

export function telasDeDinheiro(t) {
  const { $, e, reais, abre, fecha, pinta, pintei, erroNa, recado, fazer, novoId, copia, rascunho, salvaK, sacola, api } = t;
  const est = () => t.est(), cx = () => t.cx(), k = () => rascunho(), dono = () => est().usuario.funcao === 'dono', campo = c => (c / 100).toFixed(2).replace('.', ',');
  let qrcode = null, rc = null, ac = null, pixSolto = null;
  import('./qrcode.js').then(m => { qrcode = m.default; }).catch(() => {}); // sem ela, sobra o copia e cola
  const itensDe = p => p.itens.map(i => `${i.qtd}x ${nomeItem(i)}`).join(', ');

  // Os celulares abrem por http no Wi-Fi, onde o navegador não oferece a cópia nova: tenta a antiga antes de mostrar o texto.
  function copiar(b, txt) {
    if (navigator.clipboard) return copia(b, txt);
    const x = document.createElement('textarea'), antes = b.textContent; x.value = txt; x.style.cssText = 'position:fixed;opacity:0'; b.after(x); x.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} x.remove();
    if (!ok) return copia(b, txt); b.textContent = 'Copiado'; setTimeout(() => { b.textContent = antes; }, 2500);
  }

  // ---------- Pix com o valor ----------
  const codigo = valor => copiaECola(est().pix, valor);
  function desenhoQr(valor) { if (!qrcode) return ''; const q = qrcode(0, 'M'); q.addData(codigo(valor)); q.make(); return `<div class="qr" role="img" aria-label="QR do Pix de ${reais(valor)}">${q.createSvgTag({ cellSize: 4, margin: 16, scalable: true })}</div>`; }
  const htmlPix = (valor, telefone = '', teste = false) => { const n = numeroZap(telefone); return `<div class="pix">${desenhoQr(valor)}<div><p>${api.demo ? '<b>Código de exemplo: a chave não existe e ninguém recebe.</b>' : `Para <b>${e(est().pix.nome)}</b>. Confira se o nome aparece no banco do cliente.`}</p><div class="tg" style="margin-top:10px"><button data-a="copiaPix" data-n="${valor}">Copiar o código</button>${n ? `<a class="bt" target="_blank" rel="noopener" href="https://wa.me/${api.demo ? '' : n}?text=${encodeURIComponent(codigo(valor))}">Mandar no WhatsApp</a>` : ''}</div></div></div>
    ${teste ? '' : '<p class="aviso-pix">O sistema não sabe se o Pix caiu. Confira no banco antes de tocar em "Já recebi".</p>'}`; };
  // Fora do recebimento: na sacola, antes de mandar o pedido, e no teste da chave em Ajustes.
  function mostraPix(valor, volta) { pixSolto = { valor, volta };
    abre(`<div class="dc"><h2 tabindex="-1" autofocus style="outline:0">${volta === 'ajustes' ? 'Teste da chave' : 'Pix de ' + reais(valor)}</h2>${volta === 'ajustes' ? `<p style="margin-top:8px">Leia com o app de um banco. Tem de aparecer o nome certo e ${reais(valor)}. Não precisa pagar.</p>` : ''}${htmlPix(valor, volta === 'sacola' ? k().telefone : '', volta === 'ajustes')}</div><div class="df"><button data-a="${volta === 'sacola' ? 'sacola' : 'fecha'}" ${volta === 'sacola' ? '' : 'class="go"'}>Voltar</button>${volta === 'sacola' ? '<button class="go" data-a="pixSacola">Já recebi</button>' : ''}</div>`, 'pix'); }

  // ---------- receber: um pedido ou a conta da mesa ----------
  const pedidosDe = () => rc.pedidos.map(i => est().pedidos.find(p => p.id === i)).filter(Boolean), faltaRc = () => pedidosDe().reduce((s, p) => s + falta(p), 0);
  const agora = () => rc.parte.trim() ? centavos(rc.parte) : parteDe(faltaRc(), rc.pessoas);
  function abreReceber(ids) { rc = { id: novoId(), pedidos: ids, passo: '', pessoas: 1, parte: '', deu: '', dividir: false, visto: null, indo: false }; receber(); }
  function receber(aviso = '') {
    if (!rc) return; const L = pedidosDe(), f = faltaRc();
    if (!rc.indo && L.some(p => p.partes?.some(x => x.rec === rc.id))) { rc.id = novoId(); depois(); aviso = 'O recebimento anterior tinha entrado. Confira o que falta.'; } // a resposta se perdeu na rede, mas valeu
    if (!f) { if (!rc.indo) { rc = null; fecha(); recado(aviso ? 'O recebimento tinha entrado. Conta fechada.' : 'Esta conta já foi recebida.'); } return; }
    if (!aviso && !rc.indo && rc.visto != null && rc.visto !== f) { aviso = `A conta mudou em outro celular: agora faltam ${reais(f)}.`; rc.passo = ''; }
    if (!rc.indo) rc.visto = f; abre(htmlReceber(), 'receber'); if (aviso) erroNa('err', aviso);
  }
  function depois() { if (rc.pessoas > 1 && !rc.parte.trim()) rc.pessoas--; Object.assign(rc, { parte: '', deu: '', passo: '', visto: null }); }
  const troco = v => { const d = centavos(rc.deu); return !rc.deu.trim() ? '' : d == null ? 'Confira o valor.' : d < v ? `Ainda faltam ${reais(v - d)}.` : d === v ? 'Sem troco.' : `Troco: <strong>${reais(d - v)}</strong>`; };
  const quantoAgora = () => { const v = agora(), f = faltaRc(); return v == null ? 'Confira o valor.' : v >= f && !rc.parte.trim() ? 'Como pagou?' : `Agora ${reais(v)}. Como pagou?`; };
  function htmlReceber() {
    const L = pedidosDe(), f = faltaRc(), v = agora(), um = L[0], mesa = L.length > 1, pagas = L.flatMap(p => p.pago ? [] : porForma(p)).reduce((g, [n, x]) => ({ ...g, [n]: (g[n] ?? 0) + x }), {}), err = '<p id="err" class="erro" role="alert"></p>';
    const quem = mesa ? `${e(um.quem)}, pedidos ${listar(L.map(p => p.num))}` : `Pedido ${um.num}, ${e(um.quem)}`, titulo = h => `<h2 tabindex="-1" autofocus style="outline:0">${h}</h2><p style="margin-top:6px">${quem}</p>`;
    if (rc.passo === 'pix') return `<div class="dc">${titulo('Pix de ' + reais(v))}${htmlPix(v, um.telefone)}${err}</div><div class="df"><button data-a="rcVolta">Voltar</button><button class="go" data-a="rcSim" data-k="Pix">Já recebi</button></div>`;
    if (rc.passo === 'dinheiro') { const N = notas(v), tr = um.trocoPara; if (!mesa && tr > v && !N.includes(tr)) N.unshift(tr);
      return `<div class="dc">${titulo('Dinheiro: ' + reais(v))}<h3>O cliente deu quanto?</h3><div class="tg formas">${N.map(n => `<button data-a="rcNota" data-n="${n}" aria-pressed="${centavos(rc.deu) === n}" class="${centavos(rc.deu) === n ? 'on' : ''}">${reais(n)}</button>`).join('')}</div><label>Outro valor<input id="rc-deu" inputmode="decimal" value="${e(rc.deu)}" placeholder="Deixe vazio se deu certinho" autocomplete="off"></label><p id="rc-troco" class="troco" role="status">${troco(v)}</p>${err}</div><div class="df"><button data-a="rcVolta">Voltar</button><button class="go" data-a="rcSim" data-k="Dinheiro">Recebi ${reais(v)}</button></div>`; }
    const conta = mesa ? null : contas(est().pedidos).find(c => c.pedidos.length > 1 && c.pedidos.some(p => p.id === um.id)), noMotoboy = !mesa && um.motoboy && um.trocoFora;
    return `<div class="dc">${titulo('Receber ' + reais(f))}${mesa ? L.map(p => `<div class="li"><span><b>${p.num}</b> ${e(itensDe(p))}</span><b class="num">${reais(falta(p))}</b></div>`).join('') : ''}
      ${Object.keys(pagas).length ? `<p style="margin-top:8px">Já entrou: ${Object.entries(pagas).map(([n, x]) => `${reais(x)} em ${e(n)}`).join(', ')}.</p>` : ''}${noMotoboy ? `<p style="margin-top:8px">${e(um.motoboy.nome)} levou ${reais(um.trocoFora)} de troco. Se o cliente pagou em dinheiro, ele devolve ${reais(f + um.trocoFora)}.</p>` : ''}
      ${conta ? `<button data-a="receberConta" data-id="${e(conta.id)}" style="margin-top:12px;width:100%">Receber a conta toda: ${conta.pedidos.length} pedidos, ${reais(conta.falta)}</button>` : ''}
      <h3 id="rc-agora">${quantoAgora()}</h3><div class="tg formas">${PAGAMENTOS.map(x => `<button class="go" data-a="rcForma" data-k="${x}">${x}</button>`).join('')}</div>
      ${rc.dividir ? `<div class="dividir"><div class="row sp"><b>Dividir por</b><div class="q"><button data-a="rcPessoas" data-k="-1" aria-label="Uma pessoa a menos" ${rc.pessoas < 2 ? 'disabled' : ''}>−</button><b>${rc.pessoas}</b><button data-a="rcPessoas" data-k="1" aria-label="Uma pessoa a mais">+</button></div></div><p id="rc-cada" class="mut">${cada(f)}</p><label>Ou receber só este valor<input id="rc-parte" inputmode="decimal" value="${e(rc.parte)}" placeholder="0,00" autocomplete="off"></label></div>` : '<button data-a="rcDividir" style="margin-top:14px;width:100%">Dividir ou receber só uma parte</button>'}${err}</div><div class="df"><button data-a="fecha">Voltar</button></div>`;
  }
  const cada = f => rc.pessoas < 2 ? 'Uma pessoa paga tudo.' : f % rc.pessoas ? `${reais(parteDe(f, rc.pessoas))} para quem paga primeiro. Os centavos se acertam no fim.` : `${reais(f / rc.pessoas)} para cada pessoa.`;
  async function recebi(forma) {
    const v = agora(), f = faltaRc(), deu = forma === 'Dinheiro' && rc.deu.trim() ? centavos(rc.deu) : v;
    if (!v || v > f) return erroNa('err', `Confira o valor: precisa ser de até ${reais(f)}.`); if (deu == null || deu < v) return erroNa('err', 'O cliente deu menos que o valor. Confira.');
    const meu = rc; rc.indo = true; const r = await fazer('receberConta', { id: rc.id, pedidos: rc.pedidos, falta: rc.visto, forma, valor: v }, 'err'); meu.indo = false; if (rc !== meu) return;
    if (!r) { if (t.erro() === 'jaentrou') rc.id = novoId(); if (t.janela() === 'receber' && t.erro() !== 'rede') { const m = $('err')?.textContent; rc.visto = null; if (t.erro() !== 'aviso') rc.passo = ''; receber(m || ' '); } return; }
    const resta = faltaRc(), tr = deu > v ? ` Troco: ${reais(deu - v)}.` : '';
    if (!resta) { rc = null; if (t.janela() === 'receber') fecha(); return recado(`Recebido ${reais(v)} em ${forma}.${tr}`); }
    rc.id = novoId(); depois(); if (t.janela() === 'receber') receber(); recado(`Entrou ${reais(v)} em ${forma}.${tr} Faltam ${reais(resta)}.`);
  }

  // Lista "A receber": a mesa com mais de um pedido vira uma conta só.
  function aReceber(ab) {
    const C = contas(ab).filter(c => c.pedidos.length > 1), juntos = new Set(C.flatMap(c => c.pedidos.map(p => p.id))), outroDia = d => d !== est().dia ? ', de ' + diaBr(d) : '', ja = p => recebido(p) ? `<small>Já entrou ${reais(recebido(p))} de ${reais(p.total)}</small>` : '';
    const linhas = [...C.map(c => [c.pedidos[0].em, `<div class="li"><span><b>${e(c.nome)}</b>, ${c.pedidos.length} pedidos${outroDia(c.dia)}${c.pedidos.map(p => `<small><b>${p.num}</b> ${e(itensDe(p))}: ${reais(falta(p))}</small>`).join('')}${c.pedidos.map(ja).join('')}</span><b class="num">${reais(c.falta)}</b><button class="go" data-a="receberConta" data-id="${e(c.id)}">Receber</button></div>`]),
      ...ab.filter(p => !juntos.has(p.id)).map(p => [p.em, `<div class="li"><span><b>${p.num}</b> ${e(p.quem)}<small>${{ mesa: 'Mesa', retirada: 'Retirada', entrega: 'Entrega' }[p.tipo]}${p.pagamento ? ', vai pagar em ' + e(p.pagamento) : ''}${p.motoboy ? ', com ' + e(p.motoboy.nome) : ''}${outroDia(p.dia)}</small>${ja(p)}</span><b class="num">${reais(falta(p))}</b><button class="go" data-a="receber" data-id="${e(p.id)}">Receber</button></div>`])];
    return linhas.sort((a, b) => a[0] - b[0]).map(x => x[1]).join('') || '<p class="mut">Tudo recebido.</p>';
  }

  // ---------- motoboys ----------
  const lista = () => dono() ? cx()?.motoboys ?? [] : acertos(est().pedidos, est().dia);
  function motoboys() {
    const M = lista(); if (!M.length) return '';
    return `<div><h3>Motoboys</h3>${M.map(m => `<div class="li pe"><span><b>${e(m.nome)}</b><small>${m.entregas} ${m.entregas === 1 ? 'entrega' : 'entregas'}, taxas ${reais(m.taxas)}</small>${m.devolver ? `<small>Dinheiro dos clientes ${reais(m.dinheiro)}${m.troco ? `, troco que levou ${reais(m.troco)}` : ''}</small>` : ''}</span>${m.pendentes.length ? `<b class="num">${m.devolver ? 'Devolve ' + reais(m.devolver) : 'Nada a devolver'}</b><div class="row"><button class="go" data-a="acertar" data-id="${e(m.id)}">Acertar com ${e(m.nome)}</button></div>` : '<b>Acertado</b>'}</div>`).join('')}</div>`;
  }
  function acertar(aviso = '') {
    if (!ac) return; const m = lista().find(x => x.id === ac.motoboy), P = m?.pendentes ?? [];
    if (!P.length) { if (!ac.indo) { ac = null; fecha(); recado('Já está tudo acertado.'); } return; }
    const L = P.filter(p => !ac.fora.has(p.id)), total = L.reduce((s, p) => s + p.dinheiro + p.troco, 0), rua = L.filter(p => p.naRua).length; ac.pedidos = L.map(p => p.id); ac.valor = total;
    abre(`<div class="dc"><h2 tabindex="-1" autofocus style="outline:0">Acertar com ${e(m.nome)}</h2><p style="margin:8px 0">Toque para tirar uma entrega que ainda não voltou.</p>${P.map(p => { const vai = !ac.fora.has(p.id); return `<button class="marcar ${vai ? '' : 'fora'}" data-a="acTira" data-id="${e(p.id)}" aria-pressed="${vai}"><i aria-hidden="true">${vai ? '✓' : ''}</i><span><b>${p.num}</b> ${e(p.quem)}${p.dia !== est().dia ? ', de ' + diaBr(p.dia) : ''}<small>${p.cancelado ? 'Cancelado. ' : ''}${[p.dinheiro && `pago em dinheiro ${reais(p.dinheiro)}`, p.troco && `troco ${reais(p.troco)}`].filter(Boolean).join(' + ') || (p.falta ? `Falta receber ${reais(p.falta)}${p.vai ? ' em ' + e(p.vai) : ''}: continua em A receber` : 'Já estava pago')}</small></span><b class="num">${reais(p.dinheiro + p.troco)}</b></button>`; }).join('')}
      <div class="row sp" style="margin-top:14px"><b>Tem de devolver</b><b class="num" style="font-size:22px">${reais(total)}</b></div>${rua ? `<p class="mut" style="margin-top:8px">${rua === 1 ? 'O pedido que está na rua passa' : `Os ${rua} pedidos que estão na rua passam`} para entregue.</p>` : ''}<p id="err" class="erro" role="alert"></p></div><div class="df"><button data-a="fecha">Voltar</button><button class="go" data-a="acertou" ${L.length ? '' : 'disabled'}>${total ? 'Recebi ' + reais(total) + ', acertado' : 'Acertado'}</button></div>`, 'acerto'); if (aviso) erroNa('err', aviso);
  }
  async function acertou() {
    const meu = ac; ac.indo = true; const r = await fazer('acertarMotoboy', { id: ac.id, motoboy: ac.motoboy, pedidos: ac.pedidos, valor: ac.valor }, 'err'); meu.indo = false; if (ac !== meu) return;
    if (r) { ac = null; fecha(); return recado('Motoboy acertado.'); }
    if (t.erro() === 'jaentrou') ac.id = novoId(); if (t.erro() !== 'rede' && t.janela() === 'acerto') { const m = $('err')?.textContent; acertar(m); }
  }
  const nomes = (a, id, atual) => est().motoboys.map(m => `<button class="${m.id === atual ? 'on' : a === 'saiCom' ? 'go' : ''}" data-a="${a}" data-id="${e(id)}" data-k="${e(m.id)}">${e(m.nome)}</button>`).join('');
  function quemLeva(p) { abre(`<div class="dc"><h2 tabindex="-1" autofocus style="outline:0">Quem leva o pedido ${p.num}?</h2><div class="tg formas" style="margin-top:14px">${nomes('saiCom', p.id)}<button data-a="saiCom" data-id="${e(p.id)}" data-k="">Sem dizer quem</button></div><p id="err" class="erro" role="alert"></p></div><div class="df"><button data-a="fecha">Voltar</button></div>`); }
  async function sai(p, motoboy) {
    const nome = est().motoboys.find(m => m.id === motoboy)?.nome, r = await fazer('mudarSituacao', { id: p.id, de: 'pronto', para: 'saiu', motoboy: motoboy || undefined }); fecha();
    if (r) recado(`Pedido ${p.num}: saiu${nome ? ' com ' + nome : ' para entrega'}.`, { a: 'passo', id: p.id, de: 'saiu', para: 'pronto', t: 'Desfazer' });
  }
  // Chamado antes do toque "Saiu" da Fila. Devolve null quando não há motoboy cadastrado: segue como sempre.
  function aoSair(b) { const p = b.dataset.para === 'saiu' && b.dataset.de === 'pronto' && est().motoboys?.length ? est().pedidos.find(x => x.id === b.dataset.id) : null; if (!p) return null; return est().motoboys.length === 1 ? sai(p, est().motoboys[0].id) : (quemLeva(p), true); }
  // Na janela do pedido: quem levou, com um toque para trocar.
  const quemLevou = p => p.tipo !== 'entrega' || !['saiu', 'entregue'].includes(p.situacao) || p.acertado || est().usuario.funcao === 'chapa' || !est().motoboys?.length ? (p.motoboy ? `<p style="margin-top:14px">Quem levou: <b>${e(p.motoboy.nome)}</b></p>` : '') : `<h3>Quem levou</h3><div class="tg">${nomes('trocaMotoboy', p.id, p.motoboy?.id)}</div>`;

  // ---------- na sacola: mesas com conta aberta e bairros ----------
  function mesas() { const C = contas(est().pedidos).filter(c => c.dia === est().dia); return C.length ? `<p class="mut" style="margin-top:12px;font-size:14px">Acrescentar na conta de</p><div class="tg" style="margin-top:4px">${C.map(c => { const e1 = c.chave === chaveMesa(k().quem); return `<button data-a="naMesa" data-id="${e(c.id)}" data-k="${e(c.nome)}" aria-pressed="${e1}" class="${e1 ? 'on' : ''}">${e(c.nome)}</button>`; }).join('')}</div>` : ''; }
  const bairro = () => est().bairros?.find(x => x.id === k().bairro), termina = (s, fim) => semAcento(s).toLowerCase().trim().endsWith(semAcento(fim).toLowerCase());
  const bairros = () => est().bairros?.length ? `<label>Bairro<select id="sel-bairro"><option value="">Escolha para pôr a taxa</option>${est().bairros.map(x => `<option value="${e(x.id)}" ${x.id === k().bairro ? 'selected' : ''}>${e(x.nome)}, ${reais(x.taxa)}</option>`).join('')}</select></label>` : '';
  // O bairro vai junto do endereço: sai na comanda e na mensagem ao cliente.
  const endereco = () => { const x = k().tipo === 'entrega' && bairro(), s = k().endereco.trim(); return { endereco: x && s && !termina(s, x.nome) ? `${s}, ${x.nome}` : s }; };
  // Cliente de volta: acha o bairro no endereço e usa a taxa de hoje, não a do último pedido.
  const doCliente = () => { const x = k().tipo === 'entrega' && est().bairros?.filter(x => termina(k().endereco, x.nome)).sort((a, b) => b.nome.length - a.nome.length)[0]; k().bairro = x ? x.id : ''; if (x) k().taxa = campo(x.taxa); };

  // ---------- ajustes ----------
  const linhas = (L, a, f) => L.map(x => `<div class="li"><span>${e(x.nome)}</span>${f(x)}<button data-a="${a}" data-id="${e(x.id)}">Mudar</button></div>`).join('');
  const ajustes = () => `<div class="bloco"><h3>Pix com o valor</h3>${est().pix ? `<p style="margin:8px 0">Chave <b style="overflow-wrap:anywhere">${e(est().pix.chave)}</b>, de ${e(est().pix.nome)}, ${e(est().pix.cidade)}.</p><div class="tg"><button data-a="pix">Mudar</button><button data-a="pixTeste">Testar o QR</button></div>` : '<p style="margin:8px 0">Cadastre a chave e, ao receber, aparece um QR com o valor exato.</p><button data-a="pix">Cadastrar a chave</button>'}</div>
      <div class="bloco"><h3>Entrega: bairros e taxas</h3>${linhas(est().bairros, 'bairro', x => `<b class="num">${reais(x.taxa)}</b>`) || '<p class="mut" style="margin-top:8px">Nenhum bairro ainda. Sem eles, a taxa é digitada em cada pedido.</p>'}<button data-a="bairro" style="margin-top:12px">Novo bairro</button></div>
      <div class="bloco"><h3>Motoboys</h3>${linhas(est().motoboys, 'motoboy', () => '') || '<p class="mut" style="margin-top:8px">Cadastre só o nome, para anotar quem levou e fazer o acerto.</p>'}<button data-a="motoboy" style="margin-top:12px">Novo motoboy</button></div>`;
  const janelaDe = (f, x, titulo, campos, apaga) => { abre(`<form id="${f}" data-id="${e(x?.id ?? '')}" data-novo="${novoId()}"><div class="dc"><h2>${titulo}</h2>${campos}${apaga ? `<button type="button" data-a="${apaga}" data-id="${e(x.id)}" style="margin-top:16px">Apagar</button>` : ''}<p id="err" class="erro" role="alert"></p></div><div class="df"><button type="button" data-a="fecha">Voltar</button><button class="go">Salvar</button></div></form>`); $('m-nome')?.focus(); };
  const nomeInput = (x, dica) => `<label>Nome<input id="m-nome" maxlength="40" value="${e(x?.nome)}" placeholder="${dica}" autocomplete="off"></label>`;
  const janelaBairro = x => janelaDe('f-bairro', x, x ? 'Mudar bairro' : 'Novo bairro', nomeInput(x, '') + `<label>Taxa de entrega<input id="m-taxa" inputmode="decimal" value="${x ? campo(x.taxa) : ''}" placeholder="0,00" autocomplete="off"></label>`, x && 'apagaBairro');
  const janelaMotoboy = x => janelaDe('f-motoboy', x, x ? 'Mudar motoboy' : 'Novo motoboy', nomeInput(x, ''), x && 'apagaMotoboy');
  const janelaPix = () => { const x = est().pix; janelaDe('f-pix', null, 'Chave Pix', `<label>Tipo da chave<select id="x-tipo">${Object.entries(TIPOS_DE_CHAVE).map(([v, n]) => `<option value="${v}" ${v === x?.tipo ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Chave<input id="x-chave" maxlength="100" value="${e(x?.chave)}" autocomplete="off" autocapitalize="off" spellcheck="false"></label><label>Nome de quem recebe, como está no banco<input id="x-nome" maxlength="60" value="${e(x?.nome)}" autocomplete="off"></label><label>Cidade<input id="x-cidade" maxlength="40" value="${e(x?.cidade)}" autocomplete="off"></label><p class="mut" style="margin-top:10px;font-size:14px">Sai sem acento, com até 25 letras no nome e 15 na cidade. Para parar de mostrar o QR, apague a chave e salve.</p>`); };
  async function mandou(f) { // devolve true se o formulário era daqui
    const val = i => $(i).value.trim(), { id, novo } = f.dataset, base = { id: id || undefined, novo };
    if (f.id === 'f-pix') { if (await fazer('salvarPix', { tipo: $('x-tipo').value, chave: val('x-chave'), nome: val('x-nome'), cidade: val('x-cidade') }, 'err')) { fecha(); recado(est().pix ? 'Chave salva. Teste o QR antes de usar.' : 'Pix sem QR.'); } return true; }
    if (f.id === 'f-bairro') { const taxa = centavos(val('m-taxa')); if (taxa == null) return erroNa('err', 'Confira a taxa. Se não cobra, ponha 0.'), true; const nome = val('m-nome'); if (await fazer('salvarBairro', { ...base, nome, taxa }, 'err')) { recado(`${nome} salvo.`); id ? fecha() : janelaBairro(); } return true; } // em seguida já pede outro: são muitos bairros
    if (f.id === 'f-motoboy') { if (await fazer('salvarMotoboy', { ...base, nome: val('m-nome') }, 'err')) { fecha(); recado('Motoboy salvo.'); } return true; }
  }

  // ---------- resumo do dia ----------
  const textoResumo = () => resumoDoDia(cx(), est().loja.nome);
  const resumo = () => abre(`<div class="dc"><h2 tabindex="-1" autofocus style="outline:0">Resumo do dia</h2><pre class="resumo">${e(textoResumo())}</pre></div><div class="df"><button data-a="fecha">Voltar</button><button data-a="copiaResumo">Copiar</button><a class="bt go" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(textoResumo())}">Mandar no WhatsApp</a></div>`, 'resumo');

  const acha = (L, b) => L.find(x => x.id === b.dataset.id);
  const toques = {
    receber: b => abreReceber([b.dataset.id]), receberConta: b => { const c = acha(contas(est().pedidos), b); c ? abreReceber(c.pedidos.map(p => p.id)) : recado('Esta conta já foi recebida.'); },
    rcVolta: () => { rc.passo = ''; receber(); }, rcDividir: () => { rc.dividir = true; rc.pessoas = 2; receber(); }, rcPessoas: b => { rc.pessoas = Math.max(1, Math.min(30, rc.pessoas + +b.dataset.k)); rc.parte = ''; receber(); },
    rcForma: b => { const v = agora(), forma = b.dataset.k; if (!v || v > faltaRc()) return erroNa('err', `Confira o valor: precisa ser de até ${reais(faltaRc())}.`); if (forma === 'Dinheiro' || (forma === 'Pix' && est().pix)) { rc.passo = forma === 'Pix' ? 'pix' : 'dinheiro'; return void receber(); } return recebi(forma); },
    rcNota: b => { const n = campo(+b.dataset.n); rc.deu = rc.deu === n ? '' : n; receber(); }, rcSim: b => recebi(b.dataset.k),
    copiaPix: b => copiar(b, codigo(+b.dataset.n)), pix: janelaPix, pixTeste: () => mostraPix(1, 'ajustes'), qrSacola: () => { if (t.taxaRuim()) return erroNa('err', 'Confira a taxa de entrega.'); mostraPix(t.total(), 'sacola'); }, pixSacola: () => { k().pago = true; salvaK(); sacola(); recado('Pix recebido. Agora mande o pedido para a chapa.'); },
    acertar: b => { ac = { id: novoId(), motoboy: b.dataset.id, fora: new Set(), indo: false }; acertar(); }, acTira: b => { const i = b.dataset.id; ac.fora.has(i) ? ac.fora.delete(i) : ac.fora.add(i); acertar(); }, acertou,
    saiCom: b => sai(acha(est().pedidos, b), b.dataset.k), trocaMotoboy: async b => { const p = acha(est().pedidos, b), novo = p.motoboy?.id === b.dataset.k ? '' : b.dataset.k; if (await fazer('trocarMotoboy', { id: p.id, motoboy: novo }, 'err')) { t.ver(acha(est().pedidos, b)); recado(novo ? 'Motoboy anotado.' : 'Entrega sem motoboy.'); } },
    naMesa: b => { k().quem = b.dataset.k; salvaK(); sacola(); t.barra(); },
    bairro: b => janelaBairro(b.dataset.id ? acha(est().bairros, b) : null), motoboy: b => janelaMotoboy(b.dataset.id ? acha(est().motoboys, b) : null),
    apagaBairro: async b => { if (await fazer('apagarBairro', { id: b.dataset.id }, 'err')) { fecha(); recado('Bairro apagado.'); } }, apagaMotoboy: async b => { if (await fazer('apagarMotoboy', { id: b.dataset.id }, 'err')) { fecha(); recado('Motoboy apagado. As entregas dele continuam no Caixa.'); } },
    resumo, copiaResumo: b => copiar(b, textoResumo()),
  };
  document.addEventListener('input', ev => {
    const c = ev.target; if (!rc || !['rc-parte', 'rc-deu'].includes(c.id)) return;
    if (c.id === 'rc-parte') { rc.parte = c.value; $('rc-agora').textContent = quantoAgora(); } else { rc.deu = c.value; $('rc-troco').innerHTML = troco(agora()); for (const b of document.querySelectorAll('[data-a=rcNota]')) { const on = centavos(rc.deu) === +b.dataset.n; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on); } }
    pintei(htmlReceber()); // a tela já mostra o que foi digitado: não precisa trocar o campo
  });
  document.addEventListener('change', ev => { if (ev.target.id !== 'sel-bairro') return; k().bairro = ev.target.value; const x = bairro(); if (x) k().taxa = campo(x.taxa); salvaK(); sacola(); t.barra(); });
  $('dlg').addEventListener('close', () => setTimeout(() => { if (t.janela() !== 'receber' && !rc?.indo) rc = null; if (t.janela() !== 'acerto' && !ac?.indo) ac = null; }));
  // Outro celular mexeu: redesenha a janela que estiver aberta.
  const desenha = () => { const j = t.janela(); if (j === 'receber') receber(); if (j === 'acerto') acertar(); if (j === 'resumo') resumo(); if (j === 'pix' && !pixSolto) fecha(); };
  const devolva = p => recebido(p) ? `Já foi pago em ${listar(porForma(p).map(([n, v]) => p.partes?.length > 1 ? `${e(n)} (${reais(v)})` : e(n)))}: devolva ${reais(recebido(p))} ao cliente. ` : '';
  const botaoQr = () => k().pagamento === 'Pix' && est().pix ? '<button data-a="qrSacola" style="margin-top:8px">Mostrar QR com o valor</button>' : '';
  return { toques, aReceber, motoboys, aoSair, quemLevou, mesas, bairros, endereco, doCliente, ajustes, mandou, desenha, devolva, botaoQr, falta, temParte: p => recebido(p) > 0 };
}
