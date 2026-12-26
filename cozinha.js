// Telas da cozinha e da personalização. O app.js empresta as ferramentas dele em "x" e encaixa os pedaços daqui.
import { semAcento, hora } from './nucleo/util.js';
import { consumo } from './nucleo/receita.js';
import * as aparelho from './aparelho.js';

const N = s => semAcento(s).toLowerCase(), NA_CHAPA = ['hamburguer', 'hamburguer-caseiro', 'file-de-carne', 'file-de-frango', 'calabresa', 'salsicha', 'bacon', 'ovo'];
const TELA = { pedir: 'Pedir', fila: 'Fila', conversas: 'Conversas', caixa: 'Caixa', compras: 'Compras', cardapio: 'Cardápio' };

export function cozinha(x) {
  const { $, e, abre, fazer, recado, prod } = x, est = () => x.est(), dono = () => est().usuario.funcao === 'dono', chapa = () => est().usuario.funcao === 'chapa';
  let ultimo = null, busca = '', escolha = null, feitoFalta = '';
  const opc = (campo, lista, atual) => `<div class="tg">${lista.map(([v, t]) => `<button data-a="gosto" data-c="${campo}" data-k="${e(v)}" class="${v === atual ? 'on' : ''}" aria-pressed="${v === atual}">${e(t)}</button>`).join('')}</div>`;

  // ---------- este aparelho ----------
  const volume = () => aparelho.ler().volume ?? (est().usuario.funcao === 'atendente' ? 0 : 2);
  const letrao = () => aparelho.ler().chapa ?? chapa();
  const abrirEm = telas => telas.includes(aparelho.ler().abrir) ? aparelho.ler().abrir : telas[0];
  const blocoAparelho = () => { const g = aparelho.ler(); return `<div class="bloco"><h3>Só neste aparelho</h3>
    <p class="rot">Cores</p>${opc('tema', [['', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']], g.tema ?? '')}
    <p class="rot">Tamanho da letra</p>${opc('letra', [['', 'Normal'], ['grande', 'Grande'], ['enorme', 'Enorme']], g.letra ?? '')}
    <p class="rot">Letra de chapa na Fila, para ler de longe</p>${opc('chapa', [['1', 'Ligada'], ['', 'Desligada']], letrao() ? '1' : '')}
    <p class="rot">Som quando entra pedido</p>${opc('volume', Object.entries(aparelho.VOLUMES), String(volume()))}
    <p class="rot">Abrir em</p>${opc('abrir', x.telas().map(t => [t, t === 'caixa' && !dono() ? 'Receber' : TELA[t]]), abrirEm(x.telas()))}
    <details id="aj-tela" ${$('aj-tela')?.open ? 'open' : ''}><summary>${aparelho.seguraTela() ? 'A tela fica acesa na Fila. E se apagar?' : 'A tela do celular apaga sozinha?'}</summary><p>${aparelho.seguraTela() ? 'Com a Fila aberta, a tela não apaga. A economia de bateria pode impedir: desligue ou deixe no carregador.' : 'Neste celular o navegador não deixa o sistema segurar a tela acesa. Mude no próprio celular e deixe no carregador:'}</p>
      <p><b>Android:</b> Configurações, Tela, "Tempo limite da tela" (ou "Suspensão"). Escolha o maior tempo.</p><p><b>iPhone:</b> Ajustes, Tela e Brilho, Bloqueio Automático, "Nunca". No modo de pouca energia essa opção fica presa em 30 segundos.</p></details></div>`; };

  // ---------- loja e lista, em Ajustes (dono) ----------
  const campo = (id, rotulo, valor, extra = '') => `<label>${rotulo}<input id="l-${id}" data-loja="${id}" value="${e(valor)}" autocomplete="off" ${extra}></label>`, num = 'inputmode="numeric" maxlength="3"';
  const blocosDaLoja = () => { const l = est().loja, r = est().rotina, lista = q => r[q].map(i => `<div class="li"><span>${e(i.texto)}</span><button data-a="itemRotina" data-id="${e(i.id)}">Mudar</button></div>`).join('') || '<p class="mut">Nenhum item.</p>';
    return `<div class="bloco"><h3>Loja</h3>${campo('nome', 'Nome da loja, na comanda, nos avisos e no topo', l.nome, 'maxlength="40"')}${campo('mesas', 'Quantas mesas? Viram botões no pedido. 0 para digitar', l.mesas, num)}${campo('frase', 'Frase no fim da comanda', l.frase, 'maxlength="90" placeholder="Obrigado e volte sempre"')}
      <div class="tres">${campo('esperaPadrao', 'Espera padrão (min)', l.esperaPadrao, num)}${campo('amarelo', 'Amarelo depois de (min)', l.amarelo, num)}${campo('vermelho', 'Vermelho depois de (min)', l.vermelho, num)}</div><p class="mut peq">A espera padrão vale até ficarem prontos 3 pedidos. Depois o sistema mede sozinho. Amarelo e vermelho são as cores do pedido que demora na Fila.</p></div>
      <div class="bloco"><h3>Lista de abrir e fechar</h3><p class="rot">Para abrir</p>${lista('abrir')}<p class="rot">Para fechar</p>${lista('fechar')}<button data-a="itemRotina" style="margin-top:12px">Novo item</button></div>`; };
  function itemRotina(id) {
    const r = est().rotina, i = [...r.abrir, ...r.fechar].find(i => i.id === id), q = r.fechar.includes(i) ? 'fechar' : 'abrir';
    abre(`<form id="f-rotina" data-id="${e(i?.id ?? '')}" data-novo="${x.novoId()}"><div class="dc"><h2>${i ? 'Mudar item' : 'Novo item'}</h2><label>O que fazer<input id="r-texto" maxlength="60" value="${e(i?.texto)}" autocomplete="off"></label><label>Quando<select id="r-quando"><option value="abrir">Para abrir</option><option value="fechar" ${q === 'fechar' ? 'selected' : ''}>Para fechar</option></select></label><p id="err" class="erro" role="alert"></p></div><div class="df"><button type="button" data-a="fecha">Voltar</button>${i ? `<button type="button" data-a="apagaRotina" data-id="${e(i.id)}">Apagar</button>` : ''}<button class="go">Salvar</button></div></form>`);
  }

  // ---------- abrir e fechar: marcar ----------
  const falta = q => est().rotina[q].filter(i => !i.feito).length, quantos = q => `${est().rotina[q].length - falta(q)}/${est().rotina[q].length}`;
  const botaoRotina = () => { const { abrir, fechar } = est().rotina, q = falta('abrir') || !fechar.length ? 'abrir' : 'fechar'; return abrir.length + fechar.length ? `<button data-a="rotina">${q === 'abrir' ? 'Abertura' : 'Fechamento'} ${quantos(q)}</button>` : ''; };
  function rotina() {
    const r = est().rotina, lista = q => r[q].map(i => `<button class="tarefa" data-a="marca" data-id="${e(i.id)}" aria-pressed="${!!i.feito}"><i aria-hidden="true">${i.feito ? '✓' : ''}</i><span>${e(i.texto)}${i.feito ? `<small>${e(i.feito.quem)}, às ${hora(i.feito.em)}</small>` : ''}</span></button>`).join('') || '<p class="mut">Nenhum item.</p>';
    abre(`<div class="dc"><h2 tabindex="-1" autofocus style="outline:0">Abrir e fechar</h2><h3>Para abrir ${quantos('abrir')}</h3>${lista('abrir')}<h3>Para fechar ${quantos('fechar')}</h3>${lista('fechar')}<p class="mut peq">Zera sozinho no dia seguinte.${dono() ? ' Para mudar a lista, vá em Ajustes.' : ''}</p></div><div class="df"><button class="go" data-a="fecha">Voltar</button></div>`, 'rotina');
  }

  // ---------- acabou o ingrediente ----------
  const emFalta = () => est().ingredientes.filter(i => i.modo), sem = i => i.modo === 'sem', lanches = n => n === 1 ? '1 lanche' : `${n} lanches`;
  const naFila = i => i.naFila.length ? `<p class="aviso">${i.naFila.length > 1 ? 'Os pedidos ' + i.naFila.slice(0, -1).join(', ') + ' e ' + i.naFila.at(-1) + ' estão' : 'O pedido ' + i.naFila[0] + ' está'} na fila e ${i.naFila.length > 1 ? 'levam' : 'leva'} ${e(i.nome.toLowerCase())}. Fale com o cliente.</p>` : '';
  function faltas() {
    const i = escolha && est().ingredientes.find(i => i.id === escolha);
    if (i) return abre(`<div class="dc"><h2 tabindex="-1" autofocus style="outline:0">Acabou: ${e(i.nome)}</h2><p style="margin:8px 0 14px">${i.lanches ? `${lanches(i.lanches)[0].toUpperCase() + lanches(i.lanches).slice(1)} do cardápio ${i.lanches > 1 ? 'levam' : 'leva'} ${e(i.nome.toLowerCase())}.` : 'Nenhum lanche leva, só o adicional.'} Volta sozinho amanhã.</p>${naFila(i)}
      <div class="escolha"><button class="go" data-a="acabou" data-id="${e(i.id)}" data-k="esgotar">${i.lanches ? `Esgotar ${i.lanches > 1 ? 'os ' + lanches(i.lanches) : 'o lanche'}` : 'Esgotar o adicional'}</button>${i.podeSem ? `<button data-a="acabou" data-id="${e(i.id)}" data-k="sem">Vender sem ${e(i.nome.toLowerCase())}<small>O lanche já entra no pedido com "sem ${e(i.nome.toLowerCase())}"</small></button>` : ''}</div><p id="err" class="erro" role="alert"></p></div><div class="df"><button data-a="faltas">Voltar</button></div>`, 'faltas-escolha');
    abre(`<div class="dc"><h2 tabindex="-1" autofocus style="outline:0">Acabou algo?</h2>${emFalta().map(i => `<div class="acab"><div class="li"><span><b>${e(i.nome)}</b><small>${sem(i) ? 'Vendendo sem' : i.lanches ? lanches(i.lanches) + (i.lanches > 1 ? ' esgotados' : ' esgotado') : 'Adicional esgotado'}. ${e(i.quem)}, às ${hora(i.em)}</small></span><button data-a="acabou" data-id="${e(i.id)}" data-k="">Voltou</button></div>${naFila(i)}</div>`).join('')}
      <input id="fl-busca" type="search" placeholder="Buscar ingrediente ou bebida" aria-label="Buscar ingrediente" value="${e(busca)}" autocomplete="off" style="margin-top:12px"><div id="fl-lista">${listaFaltas()}</div><p id="err" class="erro" role="alert"></p></div><div class="df"><button class="go" data-a="fecha">Voltar</button></div>`, 'faltas');
  }
  const listaFaltas = () => { const q = N(busca.trim()); return `<div class="ingr">${est().ingredientes.filter(i => !i.modo && N(i.nome).includes(q)).map(i => `<button data-a="falta" data-id="${e(i.id)}">${e(i.nome)}</button>`).join('') || '<p class="mut">Nada com esse nome.</p>'}</div>`; };
  document.addEventListener('input', ev => { if (ev.target.id === 'fl-busca') { busca = ev.target.value; faltas(); } });
  // Põe "sem X" no pedido que está sendo anotado quando X acaba, e tira se X voltar. Devolve o recado para quem anota.
  function acerta() {
    const av = new Set(); let mudou = false;
    for (const i of x.k().itens) {
      const p = prod(i.produto), hoje = p?.semHoje ?? [], auto = i.auto ?? [], volta = auto.filter(n => !hoje.includes(n)), entra = hoje.filter(n => !i.sem.includes(n)); if (!volta.length && !entra.length) continue;
      mudou = true; i.sem = [...i.sem.filter(n => !volta.includes(n)), ...entra]; i.auto = [...auto.filter(n => !volta.includes(n)), ...entra];
      if (entra.length) av.add(`Acabou ${entra.join(', ')}: ${p.nome} vai sem. Avise o cliente.`); else if (p) av.add(`Voltou ${volta.join(', ')}: ${p.nome} vai completo.`);
    }
    if (mudou) x.salvaK(); return [...av].join(' ');
  }
  const semNada = i => i.sem.every(s => i.auto?.includes(s)) && !i.mais.length && !i.obs;
  const situacao = p => p.esgotado ? (p.faltou?.length ? 'Esgotado: acabou ' + e(p.faltou.join(', ')) : 'Esgotado hoje') : (p.semHoje?.length ? `<strong class="sem">Hoje vai sem ${e(p.semHoje.join(', sem '))}</strong> ` : '') + e(p.descricao);
  const situacaoCurta = p => Array.isArray(p.faltou) ? (p.faltou.length ? `<small class="sem">Acabou ${e(p.faltou.join(', '))}</small>` : p.semHoje.length ? `<small class="sem">Hoje vai sem ${e(p.semHoje.join(', sem '))}</small>` : '') : p.faltou ? '<small class="sem">Acabou o ingrediente</small>' : '';
  function faltaNoItem(p, i) { // lanche já na fila que leva o que acabou
    const F = emFalta(), l = prod(i.produto); if (p.situacao !== 'novo' || !F.length || !l) return ''; const g = consumo(l, i);
    return F.filter(f => g[f.id]).map(f => `<span class="acabou">Acabou: ${e(f.nome)}</span>`).join('');
  }

  // ---------- fila ----------
  const barraFila = () => {
    const n = emFalta().length, p = ultimo && x.ped(ultimo.id), vale = !!p && p.situacao === ultimo.para;
    return `<div class="tb"><button data-a="faltas" class="${n ? 'on' : ''}">Acabou algo?${n ? ` (${n})` : ''}</button><button data-a="passo" data-desfaz="1" ${vale ? `data-id="${e(p.id)}" data-de="${ultimo.para}" data-para="${ultimo.de}"` : 'disabled'}>Desfazer${vale ? ` ${p.num}` : ''}</button>${botaoRotina()}</div>${volume() && !aparelho.somPronto() ? '<p class="mut peq">Toque na tela uma vez para o som funcionar.</p>' : ''}`;
  };
  function naChapa(A) { // quanto pôr na chapa agora, somando todos os pedidos
    const g = {}; for (const p of A) if (p.situacao === 'novo') for (const i of p.itens) { const l = prod(i.produto); if (l && !l.bebida) for (const [k, n] of Object.entries(consumo(l, i))) g[k] = (g[k] ?? 0) + n; }
    const L = NA_CHAPA.filter(k => g[k]).map(k => `${g[k]}x ${e(est().ingredientes.find(i => i.id === k)?.nome.toLowerCase() ?? k)}`); return L.length ? `<small>Na chapa: ${L.join(', ')}</small>` : '';
  }
  const ha = p => { const m = Math.max(0, Math.floor((x.agora() - (p.desde ?? p.em)) / 6e4)); return m ? ` há ${m} min` : ''; };

  // ---------- espera ----------
  const uns = () => `uns ${est().espera.minutos} min`;
  const faixaEspera = () => `<button data-a="espera"><span>Espera agora: <b>${uns()}</b></span><span class="mut">Mudar</span></button>${falta('abrir') ? botaoRotina() : ''}`;
  function telaEspera() {
    const s = est().espera, por = s.base === 'medido' ? 'Medido pelos últimos pedidos e pela fila.' : 'É o tempo padrão. Depois de 3 pedidos prontos o sistema mede sozinho.';
    abre(`<div class="dc"><h2 tabindex="-1" autofocus style="outline:0">Espera agora: ${uns()}</h2><p style="margin-top:8px">${por} ${s.fila ? `${s.fila} na fila da chapa.` : 'Nada na fila.'}</p><h3>Hoje está mais devagar? Some</h3><div class="tg">${[0, 5, 10, 15, 20, 30].map(n => `<button data-a="soma-espera" data-k="${n}" class="${s.mais === n ? 'on' : ''}" aria-pressed="${s.mais === n}">${n ? `+${n} min` : 'Nada'}</button>`).join('')}</div><p class="mut peq">Vale para todos os celulares e só hoje.</p><p id="err" class="erro" role="alert"></p></div><div class="df"><button class="go" data-a="fecha">Voltar</button></div>`, 'espera');
  }

  // ---------- mesas e nome ----------
  const mesas = k => k.tipo === 'mesa' && est().loja.mesas ? `<div class="mesas" role="group" aria-label="Mesa">${Array.from({ length: est().loja.mesas }, (_, n) => `Mesa ${n + 1}`).map((m, n) => `<button data-a="mesa" data-k="${m}" aria-label="${m}" aria-pressed="${k.quem === m}" class="${k.quem === m ? 'on' : ''}">${n + 1}</button>`).join('')}</div>` : '';
  document.addEventListener('input', ev => { if (ev.target.id === 'k-quem') document.querySelectorAll('.mesas button').forEach(b => { const sim = b.dataset.k === ev.target.value; b.classList.toggle('on', sim); b.setAttribute('aria-pressed', sim); }); });
  const logo = () => { const n = est().loja.nome; return n === 'Uriel Lanches' ? '<h1>Uriel</h1><span>Lanches e cachorro quente</span>' : `<h1 class="${n.length > 12 ? 'longo' : ''}">${e(n)}</h1>`; };

  document.addEventListener('change', async ev => {
    const c = ev.target.dataset.loja; if (!c) return; const v = ev.target.value.trim(), n = /^\d+$/.test(v) ? +v : NaN;
    if (await fazer('configurarLoja', { [c]: c === 'nome' || c === 'frase' ? v : n })) recado('Salvo.'); else if (est()) ev.target.value = est().loja[c];
  });
  document.addEventListener('submit', async ev => {
    const f = ev.target; if (f.id !== 'f-rotina') return;
    if (await fazer('salvarItemRotina', { id: f.dataset.id || undefined, novo: f.dataset.novo, texto: $('r-texto').value, quando: $('r-quando').value }, 'err')) { x.fecha(); recado('Lista atualizada.'); }
  });

  const JANELAS = { faltas, 'faltas-escolha': faltas, rotina, espera: telaEspera };
  return {
    volume, tocar: () => aparelho.tocar(volume()), letrao, abrirEm, blocoAparelho, blocosDaLoja, acerta, semNada, situacao, situacaoCurta, faltaNoItem, barraFila, naChapa, ha, faixaEspera, uns, mesas, logo,
    redesenha: j => JANELAS[j]?.(), aoMostrar: t => aparelho.telaAcesa(t === 'fila'),
    passou: (d, foi) => { ultimo = d.desfaz || !foi ? null : { id: d.id, de: d.de, para: d.para }; },
    toques: {
      faltas: () => { escolha = null; busca = ''; faltas(); }, rotina, espera: telaEspera, itemRotina: b => itemRotina(b.dataset.id),
      falta: b => { const i = est().ingredientes.find(i => i.id === b.dataset.id); if (i.bebida && !i.podeSem) return fazer('acabouIngrediente', { id: i.id, modo: 'esgotar' }, 'err').then(r => { if (r) { busca = ''; faltas(); } }); escolha = i.id; faltas(); },
      acabou: async b => { if (await fazer('acabouIngrediente', { id: b.dataset.id, modo: b.dataset.k }, 'err')) { escolha = null; busca = ''; faltas(); } },
      marca: b => { const r = est().rotina, i = [...r.abrir, ...r.fechar].find(i => i.id === b.dataset.id); return fazer('marcarRotina', { id: b.dataset.id, feito: !i?.feito }); },
      apagaRotina: async b => { if (await fazer('apagarItemRotina', { id: b.dataset.id }, 'err')) { x.fecha(); recado('Item apagado.'); } },
      'soma-espera': async b => { if (await fazer('somarEspera', { mais: +b.dataset.k }, 'err')) { x.fecha(); recado(`Espera agora: ${uns()}.`); } },
      mesa: b => { x.k().quem = b.dataset.k; x.salvaK(); x.sacola(); },
      gosto: b => { const { c, k } = b.dataset; aparelho.por({ [c]: c === 'volume' ? +k : c === 'chapa' ? !!k : k }); if (c === 'volume') aparelho.tocar(+k); x.desenha(true); },
    },
  };
}
