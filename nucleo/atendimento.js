// Conversas do WhatsApp atendidas pela IA. Aqui ficam as regras, sem rede: a IA só sugere o que dizer e o que o cliente quer.
// Preço, soma, conferência com o cardápio e a decisão de mandar para a chapa são sempre deste arquivo.
import { Aviso, reais, chave, diaDeTrabalho } from './util.js';
import { ingredientes } from './receita.js';
import { textoZap, mostraZap, numeroZap } from './whatsapp.js';
import { copiaECola } from './pix.js';
import { falta } from './dinheiro.js';
import { efeito, faltasDeHoje, porqueEsgotado } from './cozinha.js';

const H = 3600e3, MIN = 60e3;
export const ESPERA_FALA = 4000; // o cliente costuma mandar várias mensagens curtas: espera ele parar
export const atendimentoPadrao = () => ({ ligada: true, direto: false, avisar: true, taxa: null, recados: '', teto: 300 }); // teto: gasto diário da IA, em centavos de dólar
export const configAtendimento = b => ({ ...atendimentoPadrao(), ...b.ler('config', 'loja')?.atendimento });
const limpo = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim().slice(0, max);
const linhaUnica = (v, max) => limpo(v, max * 2).replace(/\s+/g, ' ').slice(0, max);
const esgotou = (x, agora) => !!x.esgotado && x.esgotado === diaDeTrabalho(agora);

const proximo = (b, qual) => b.gravar('contador', { id: qual, n: (b.ler('contador', qual)?.n ?? 0) + 1 }).n;
const novaConversa = (b, base, agora) => ({ id: 'c' + proximo(b, 'conversa'), em: agora, loja: '', idLoja: '', cliente: '', telefone: '', nome: '', estado: 'ia', chamou: '', pendente: false, ultima: 0, vez: 0, janela: 0, msgs: [], rascunho: null, resumo: '', conferir: null, pedido: null, ...base });
function por(b, c, de, texto, agora, extra = {}) {
  const m = { id: 'm' + proximo(b, 'mensagem'), em: agora, de, texto: limpo(texto, 1500), ...extra };
  return b.gravar('conversas', { ...c, em: agora, msgs: [...c.msgs, m].slice(-60) });
}
const dizer = (b, c, de, texto, agora, extra) => por(b, c, de, texto, agora, { envio: 'aguardando', tentativas: 0, proxima: 0, ...extra });

// ---------- o que chega do WhatsApp ----------
// evento: { tipo:'mensagem'|'eco'|'falhou', wa, idLoja, loja, cliente, telefone, nome, texto, em }
export function chegou(b, ev, agora = Date.now()) {
  return b.transacao(() => {
    if (ev.wa && ev.tipo !== 'falhou') { if (b.ler('vistas', ev.wa)) return null; b.gravar('vistas', { id: ev.wa, em: agora }); } // a Meta entrega a mesma mensagem mais de uma vez
    const todas = b.todos('conversas');
    if (ev.tipo === 'falhou') { const c = todas.find(c => c.msgs.some(m => m.wa === ev.wa)); return c ? b.gravar('conversas', { ...c, ...(c.msgs.find(m => m.wa === ev.wa).resumo && { resumo: '' }), chamou: 'Uma mensagem não chegou no cliente', msgs: c.msgs.map(m => m.wa === ev.wa ? { ...m, envio: 'falhou' } : m) }) : null; }
    let c = todas.find(c => c.idLoja === ev.idLoja && c.cliente === ev.cliente) ?? todas.find(c => c.idLoja === ev.idLoja && ev.telefone && c.telefone === ev.telefone) ?? novaConversa(b, { idLoja: ev.idLoja, loja: ev.loja, cliente: ev.cliente }, agora);
    c = { ...c, telefone: ev.telefone || c.telefone, nome: linhaUnica(ev.nome, 60) || c.nome, loja: ev.loja || c.loja };
    if (ev.tipo === 'eco') return por(b, { ...c, estado: 'pessoa', pendente: false, chamou: '' }, 'pessoa', ev.texto, agora, { quem: 'pelo celular', wa: ev.wa }); // alguém respondeu pelo aplicativo: a IA sai da frente
    if (c.estado === 'pessoa' && !c.chamou && !c.conferir && agora - (falouEquipe(c) || c.em) > 2 * H) c = { ...c, estado: 'ia' }; // ficou esquecida com uma pessoa
    return por(b, { ...c, pendente: true, ultima: agora, vez: c.vez + 1, janela: ev.em || agora }, 'cliente', ev.texto || '[mensagem que não dá para ler aqui]', agora, { wa: ev.wa, dita: ev.em && agora - ev.em > 5 * MIN ? ev.em : undefined, ouvindo: ev.audio ? agora : undefined });
  });
}
// Quando alguém da equipe cuidou desta conversa pela última vez.
const falouEquipe = c => Math.max(c.porEm ?? 0, c.msgs.findLast(m => m.de === 'pessoa')?.em ?? 0);
// O áudio é ouvido depois de a mensagem já estar gravada. Enquanto isso, só esta conversa espera.
export const ESPERA_AUDIO = 90e3;
export const ouviu = (b, wa, texto, agora = Date.now()) => b.transacao(() => { const c = b.todos('conversas').find(c => c.msgs.some(m => m.wa === wa)); return c && b.gravar('conversas', { ...c, ultima: agora, vez: c.vez + 1, msgs: c.msgs.map(m => m.wa === wa ? { ...m, ouvindo: undefined, texto: limpo(texto, 1500) || m.texto } : m) }); });

// ---------- conferência do que a IA entendeu ----------
const chaveDe = r => JSON.stringify([r.itens.map(i => [i.produto, i.qtd, [...i.sem].sort(), [...i.mais].sort(), i.obs]), r.tipo, r.quem, r.endereco, r.pagamento, r.troco]);
const marcaDe = r => chaveDe(r) + JSON.stringify([r.valores, r.taxa]); // o resumo que o cliente viu: se um preço mudar, ele vê outro antes de confirmar
const jaFechou = (c, k) => [].concat(c.fechado ?? []).includes(k);
const DEGRACA = /(?:de gra[cç]a|gr[aá]tis|cortesia|por conta da casa|descont\w*)/i;
export function conferirRascunho(b, p, agora = Date.now()) {
  const problemas = [], itens = [], ditos = [], faltas = faltasDeHoje(b, agora), ads = b.todos('adicionais').filter(a => a.ativo !== false);
  for (const i of Array.isArray(p?.itens) ? p.itens.slice(0, 40) : []) {
    const l = b.ler('produtos', String(i?.produto)); if (!l?.ativo) { problemas.push(`O lanche "${linhaUnica(i?.produto, 30)}" não existe no cardápio.`); continue; }
    const { faltou, semHoje } = efeito(l, faltas); if (esgotou(l, agora) || faltou.length) { problemas.push(`${l.nome} está esgotado hoje. Ofereça outro.`); ditos.push({ produto: l.id, qtd: i.qtd, sem: (i.sem ?? []).map(s => ingredientes(l.descricao).find(x => chave(x.nome) === chave(s))?.nome ?? s), mais: i.mais ?? [], obs: linhaUnica(i.obs, 120) }); continue; }
    const pode = ingredientes(l.descricao).slice(1).map(x => x.nome), sem = [], mais = [];
    for (const s of i.sem ?? []) { const g = pode.find(x => chave(x) === chave(s)); g ? sem.includes(g) || sem.push(g) : problemas.push(`${l.nome} não leva "${linhaUnica(s, 30)}": não há o que tirar.`); }
    for (const m of i.mais ?? []) { const a = ads.find(x => x.id === m); if (!a || l.bebida) problemas.push(`O adicional "${linhaUnica(m, 30)}" não vale para ${l.nome}.`); else if (esgotou(a, agora) || porqueEsgotado(b, a, true, agora).length) problemas.push(`O adicional ${a.nome} está esgotado hoje.`); else if (!mais.includes(a.id)) mais.push(a.id); }
    for (const s of semHoje) if (!sem.includes(s)) problemas.push(`Acabou ${s}: ${l.nome} hoje só vai sem ${s}. Avise o cliente e, se ele quiser assim, ponha em "sem".`);
    const qtd = Number.isInteger(i.qtd) && i.qtd > 0 ? i.qtd : 1; if (qtd > 30) problemas.push('Pedido de mais de 30 do mesmo lanche: chame uma pessoa.');
    const obs = linhaUnica(i.obs, 120), na = `-${chave(obs)}-`, pago = ads.find(a => na.includes(`-${chave(a.nome)}-`) && !na.includes(`-sem-${chave(a.nome)}-`) && (!pode.some(x => chave(x) === chave(a.nome)) || /-(extra|mais|dobro|adicional)-/.test(na)));
    if (obs && (pago || DEGRACA.test(obs))) problemas.push(pago ? `"${obs}" não cabe em "obs": ${pago.nome} é adicional pago. Ponha em "mais" ou tire.` : `Tire "${obs}" de "obs": nada sai de graça nem com desconto.`);
    const x = { produto: l.id, qtd: Math.min(30, qtd), sem, mais, obs }; itens.push(x); ditos.push({ ...x, mais: i.mais ?? [] });
  }
  const pag = ['Pix', 'Dinheiro', 'Cartão', 'Vale-refeição'].includes(p?.pagamento) ? p.pagamento : '', tipo = ['retirada', 'entrega'].includes(p?.tipo) ? p.tipo : '';
  const r = { itens, tipo, quem: linhaUnica(p?.quem, 60), endereco: tipo === 'entrega' ? linhaUnica(p?.endereco, 160) : '', pagamento: pag, troco: pag === 'Dinheiro' && Number.isInteger(p?.troco) && p.troco > 0 ? p.troco * 100 : null };
  const preco = i => b.ler('produtos', i.produto).preco + i.mais.reduce((s, a) => s + b.ler('adicionais', a).preco, 0);
  r.valores = itens.map(i => preco(i) * i.qtd); r.lanches = r.valores.reduce((s, v) => s + v, 0);
  r.taxa = tipo === 'entrega' ? taxaDe(b, r.endereco) : 0; r.total = r.lanches + (r.taxa ?? 0);
  if (r.troco === r.total) r.troco = null; // vai pagar o valor certo
  if (r.troco && r.troco < r.total) { problemas.push(`Troco para ${reais(r.troco)} não cobre o total de ${reais(r.total)}. Pergunte de novo.`); r.troco = null; }
  return { rascunho: r, problemas, temItens: !!itens.length, dito: chaveDe({ ...r, itens: ditos }) };
}
export const oQueFalta = r => [!r.itens.length && 'o que vai querer', !r.tipo && 'se é para retirar ou entregar', !r.quem && 'seu nome', r.tipo === 'entrega' && !r.endereco && 'o endereço com número e bairro', !r.pagamento && 'como vai pagar'].filter(Boolean);
const nomeDe = (b, i) => { const p = b.ler('produtos', i.produto); return (p.artesanal ? 'Artesanal ' : '') + p.nome; };
export function textoResumo(b, r) {
  const L = r.itens.map((i, n) => { const x = [...i.sem.map(s => 'sem ' + s), ...i.mais.map(a => '+ ' + b.ler('adicionais', a).nome), i.obs].filter(Boolean).join(', '); return `${i.qtd}x ${nomeDe(b, i)}${x ? ` (${x})` : ''}: ${reais(r.valores[n])}`; });
  const entrega = r.tipo === 'entrega';
  return ['*Confira seu pedido*', ...L, ...(entrega ? [r.taxa == null ? 'Entrega: a taxa será confirmada pela equipe' : `Entrega: ${reais(r.taxa)}`] : []), `*Total: ${reais(r.total)}${entrega && r.taxa == null ? ' + entrega' : ''}*`, '',
    `Nome: ${r.quem}`, entrega ? `Entregar em: ${r.endereco}` : 'Retirar no carrinho', `Pagamento: ${r.pagamento}${r.troco ? `, troco para ${reais(r.troco)}` : ''}`, '', 'Está certo? Responda *sim* para confirmar ou diga o que mudar.'].join('\n');
}
// Valor em dinheiro que a IA escreveu e não está no cardápio, na taxa, nos recados do dono nem na conta do pedido.
export function valorInventado(b, texto, r, pedido) {
  const VALOR = /R\$\s*\d[\d.]*(?:,\d{1,2})?|\d+(?:,\d{1,2})?\s*(?:reais|real|contos?|pilas?)\b|\b\d+,\d{2}\b/gi, t = String(texto), L = t.match(VALOR) ?? [], recados = configAtendimento(b).recados;
  // Presente, desconto e valor por extenso: só se o dono escreveu nos recados, ou se a frase é uma negativa.
  for (const m of t.matchAll(new RegExp(DEGRACA.source + '|\\d+\\s*(?:%|por cento)|\\b(?:um|dois|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|quinze|vinte|trinta|quarenta|cinquenta|sessenta|cem)\\s+(?:reais|real|contos?)\\b', 'gi'))) if (!/(?:\bn[aã]o|\bnem|\bsem)\b[^.!?\n]{0,40}$/i.test(t.slice(0, m.index)) && !chave(recados).includes(chave(m[0]))) return m[0];
  if (!L.length) return '';
  const cent = s => { const n = s.replace(/[^\d,]/g, '').split(','); return +n[0] * 100 + +(n[1] ?? '0').padEnd(2, '0'); }, cfg = configAtendimento(b);
  const pode = new Set([...b.todos('produtos'), ...b.todos('adicionais')].map(x => x.preco).concat(cfg.taxa ?? [], b.todos('bairros').map(x => x.taxa), r ? [...r.valores, r.lanches, r.total, r.troco ?? 0] : [], pedido ? [pedido.total, pedido.taxa ?? 0, falta(pedido)] : [], (recados.match(VALOR) ?? []).map(cent)));
  for (const p of r?.itens ?? []) { const l = b.ler('produtos', p.produto); pode.add(l.preco + p.mais.reduce((s, a) => s + b.ler('adicionais', a).preco, 0)); }
  return L.find(s => !pode.has(cent(s))) ?? '';
}

// Taxa pelo bairro escrito no endereço. O nome tem de vir sozinho entre vírgulas ou logo depois do número: "Rua Centro América" não é o bairro Centro.
// Bairro desconhecido, ou dois diferentes no mesmo endereço: vale a taxa geral, e sem ela uma pessoa decide.
export function taxaDe(b, endereco) {
  const n = s => chave(s), partes = String(endereco ?? '').split(/[,;.\n]|\s-\s|\bbairro\b/i).map(s => n(s.replace(/^.*\d\S*\s+/, ''))), achei = b.todos('bairros').filter(x => partes.includes(n(x.nome)));
  return achei.length === 1 ? achei[0].taxa : configAtendimento(b).taxa;
}

// O que a IA recebe em cada resposta. Só o que ela precisa: nada de outro cliente.
export function contexto(b, c, agora = Date.now(), extra = {}) {
  const p = c.pedido && b.ler('pedidos', c.pedido);
  return { agora, nome: c.nome, temTelefone: !!c.telefone, msgs: c.msgs.slice(-30).map(m => ({ de: m.de === 'cliente' ? 'cliente' : m.de === 'pessoa' ? 'equipe' : 'loja', em: m.dita ?? m.em, texto: m.texto })),
    rascunho: c.rascunho, falta: c.rascunho ? oQueFalta(c.rascunho) : [], resumoMostrado: !!c.rascunho && c.resumo === marcaDe(c.rascunho), conferindo: !!c.conferir,
    pedido: p ? { num: p.num, situacao: p.situacao, total: p.total, minutos: Math.round((agora - p.em) / MIN) } : null,
    esgotados: [...b.todos('produtos').filter(x => x.ativo && (esgotou(x, agora) || efeito(x, faltasDeHoje(b, agora)).faltou.length)).map(x => x.id), ...b.todos('adicionais').filter(x => esgotou(x, agora) || porqueEsgotado(b, x, true, agora).length).map(x => 'adicional ' + x.id)],
    acabou: [...faltasDeHoje(b, agora).values()].filter(f => f.modo === 'sem').map(f => f.nome), ...extra };
}
const passar = (b, c, motivo, texto, agora) => { const x = { ...c, estado: 'pessoa', pendente: false, chamou: linhaUnica(motivo, 120) || 'O cliente quer falar com uma pessoa' }; return texto ? dizer(b, x, 'ia', texto, agora) : b.gravar('conversas', x); };
const OI = loja => `Oi! Aqui é o atendimento automático da ${loja}. Se preferir falar com uma pessoa, é só pedir.`;

// Aplica a resposta da IA. Devolve { refazer: [problemas] } quando ela errou e merece outra chance, ou {} quando já foi resolvido.
export function aplicar(b, idConversa, r, { ultimaChance = false, agora = Date.now(), nomeDaIA = 'IA do WhatsApp', criar } = {}) {
  return b.transacao(() => {
    let c = b.ler('conversas', idConversa); if (!c || c.estado !== 'ia') return {};
    const loja = b.ler('config', 'loja').nome, oi = c.msgs.some(m => m.de !== 'cliente') ? '' : OI(loja) + '\n\n', fala = limpo(r?.resposta, 900), diz = r?.acao === 'conversar' ? fala : '', anterior = c.pedido && b.ler('pedidos', c.pedido);
    if (r?.acao === 'chamar_pessoa') { const x = conferirRascunho(b, r.pedido, agora); passar(b, x.temItens && !c.conferir && !jaFechou(c, x.dito) ? { ...c, rascunho: x.rascunho } : c, r.motivo, oi + (fala && !valorInventado(b, fala, x.rascunho, anterior) ? fala : 'Vou chamar alguém da equipe para te atender aqui mesmo. Só um instante.'), agora); return {}; }
    const { rascunho, problemas, dito } = conferirRascunho(b, r?.pedido, agora), v = valorInventado(b, diz, rascunho, anterior);
    // A IA repetiu o pedido que já foi para a chapa: não é outro. Só vira outro se o cliente viu um resumo novo.
    if (!c.conferir && !v && jaFechou(c, dito) && (r.acao === 'conversar' || (r.acao === 'cliente_confirmou' && c.resumo !== marcaDe(rascunho)))) { dizer(b, { ...c, rascunho: null, resumo: '', pendente: false }, 'ia', oi + (diz || 'Seu pedido já está anotado. Obrigado!'), agora); return {}; }
    if (v) problemas.push(`Você escreveu "${v}", que não está no cardápio. Não some nem invente valores, desconto ou brinde: o sistema mostra o total.`);
    if (problemas.length) { if (!ultimaChance) return { refazer: problemas }; passar(b, { ...c, rascunho }, problemas[0], oi + 'Vou chamar alguém da equipe para acertar seu pedido. Só um instante.', agora); return {}; }
    // Depois de confirmado, o pedido só muda pela mão de uma pessoa: a chapa já pode ter começado.
    if (c.conferir && (r.acao !== 'conversar' || (rascunho.itens.length && chaveDe(rascunho) !== chaveDe(c.conferir.rascunho)))) { passar(b, c, 'O cliente quer mexer num pedido já confirmado', oi + 'Seu pedido já está com a equipe. Vou chamar alguém para ver essa mudança.', agora); return {}; }
    if (c.conferir) { dizer(b, { ...c, pendente: false }, 'ia', oi + (fala || 'Seu pedido está com a equipe. Já te confirmo aqui.'), agora); return {}; }
    const falta = oQueFalta(rascunho), marca = marcaDe(rascunho);
    c = { ...c, rascunho, pendente: false };
    if (r.acao === 'cliente_confirmou' && !falta.length && c.resumo === marca) {
      const id = 'zap-' + c.id + '-' + proximo(b, 'pedido-zap'), cfg = configAtendimento(b); c = { ...c, conferir: { id, em: agora, rascunho }, rascunho: null, resumo: '', chamou: '' };
      if (cfg.direto && rascunho.taxa != null && criar) { b.gravar('conversas', c); criar(dadosDoPedido(c, rascunho.taxa), { nome: nomeDaIA, funcao: 'atendente' }); return {}; }
      dizer(b, c, 'ia', oi + 'Recebido! A equipe está conferindo e já te confirmo aqui.', agora); return {};
    }
    if (r.acao !== 'conversar' && !falta.length) { dizer(b, { ...c, resumo: marca }, 'ia', oi + textoResumo(b, rascunho), agora, { resumo: true }); return {}; }
    const pergunta = r.acao !== 'conversar' && falta.length ? `Só falta me dizer ${falta.length > 1 ? falta.slice(0, -1).join(', ') + ' e ' + falta.at(-1) : falta[0]}.` : '';
    dizer(b, { ...c, resumo: c.resumo === marca ? marca : '' }, 'ia', oi + (pergunta || fala || 'Não entendi. Pode escrever de outro jeito?'), agora); return {};
  });
}
// "lanches": a soma que está na tela de quem confere, se um preço mudou depois que o cliente confirmou.
export const dadosDoPedido = (c, taxa, lanches = c.conferir.rascunho.lanches) => { const r = c.conferir.rascunho, total = lanches + (r.tipo === 'entrega' ? taxa : 0); return { id: c.conferir.id, conversa: c.id, canal: 'WhatsApp', tipo: r.tipo, quem: r.quem, endereco: r.endereco, telefone: c.telefone ? mostraZap(c.telefone) : '', taxa: r.tipo === 'entrega' ? taxa : 0, pagamento: r.pagamento, pago: false, trocoPara: r.troco > total ? r.troco : null, totalVisto: total, itens: r.itens }; };

// Chamado por criarPedido quando o pedido veio de uma conversa: confirma para o cliente.
const depoisDoSim = c => c.conferir && c.msgs.findLast(m => m.de === 'cliente' && m.em > c.conferir.em)?.texto.slice(0, 160) || '';
export function pedidoAceito(b, p, agora) {
  const c = b.ler('conversas', p.conversa); if (!c) return; const x = b.ler('config', 'pix'), pix = p.pagamento === 'Pix' && falta(p) > 0 && x?.chave ? x : null;
  // O cliente escreveu depois de confirmar: o recado dele continua esperando resposta, com quem já estava.
  const r = c.conferir?.rascunho ?? c.rascunho, novo = c.pendente || !!depoisDoSim(c), ids = new Map(b.todos('adicionais').map(a => [a.nome, a.id]));
  const fechado = [...(r ? [chaveDe(r)] : []), chaveDe({ ...p, itens: p.itens.map(i => ({ ...i, mais: i.mais.map(a => ids.get(a.nome)) })), troco: p.trocoPara ?? null })];
  dizer(b, { ...c, fechado, conferir: null, pedido: p.id, rascunho: null, resumo: '', ...(!novo && { chamou: '', estado: 'ia', pendente: false }) }, 'ia', textoZap(p, b.ler('config', 'loja').nome) + (pix ? `\n\nSe quiser adiantar, copie o código da próxima mensagem e pague ${reais(falta(p))} no Pix copia e cola, em nome de ${pix.nome}. A equipe confere no banco.` : ''), agora);
  if (pix) dizer(b, b.ler('conversas', c.id), 'ia', copiaECola(pix, falta(p)), agora);
}
// O pedido desta conversa ainda pode entrar? Vale o que o cliente confirmou, o que alguém terminou em Pedir, ou a troca de um que acabou de ser cancelado.
export const esperaPedido = (b, d) => { const c = b.ler('conversas', String(d.conversa)); return !!c && (c.conferir ? c.conferir.id === d.id : (!!c.rascunho && !String(d.id).startsWith('zap-')) || b.ler('pedidos', String(c.pedido))?.situacao === 'cancelado'); };
// Ficou pronto para buscar, ou saiu para entrega: o cliente fica sabendo sozinho. Espera um pouco, para dar tempo de desfazer um toque errado.
export const ESPERA_AVISO = 15e3;
export function etapaMudou(b, p, agora) {
  let c = p.conversa && b.ler('conversas', p.conversa); if (!c) return p;
  if (c.msgs.some(m => m.etapa && m.envio === 'aguardando')) c = b.gravar('conversas', { ...c, msgs: c.msgs.filter(m => !(m.etapa && m.envio === 'aguardando')) });
  if (p.situacao === 'cancelado') { b.gravar('conversas', { ...c, estado: 'pessoa', chamou: `O pedido ${p.num} foi cancelado. Avise o cliente.` }); return p; }
  if (p.situacao !== (p.tipo === 'entrega' ? 'saiu' : 'pronto') || !configAtendimento(b).avisar || !podeAvisar(c, agora)) return p;
  if (c.msgs.some(m => m.etapa === p.situacao && m.ped === p.id && m.envio !== 'falhou')) return p; // desfez e marcou de novo: o cliente já sabe
  dizer(b, c, 'ia', textoZap(p, b.ler('config', 'loja').nome), agora, { etapa: p.situacao, ped: p.id, proxima: agora + ESPERA_AVISO });
  return b.gravar('pedidos', { ...p, avisado: p.situacao });
}
export const podeAvisar = (c, agora) => !!c && agora - c.janela < 23.5 * H; // a Meta só deixa responder livremente até 24 h depois da última mensagem do cliente

const QUEM = ['dono', 'atendente'];
const conversa = (b, id) => b.ler('conversas', String(id)) ?? (() => { throw new Aviso('Essa conversa não existe mais.'); })();
export const COMANDOS_ATENDIMENTO = {
  assumirConversa: { quem: QUEM, faz: (b, d, u, agora) => b.gravar('conversas', { ...conversa(b, d.id), estado: 'pessoa', chamou: '', pendente: false, por: u.nome, porEm: agora }) },
  devolverConversa: { quem: QUEM, faz(b, d) { const c = conversa(b, d.id); return b.gravar('conversas', { ...c, estado: 'ia', chamou: '', por: '', pendente: c.msgs.at(-1)?.de === 'cliente' }); } },
  escreverConversa: { quem: QUEM, faz(b, d, u, agora) {
    const c = conversa(b, d.id), texto = limpo(d.texto, 1000); if (!texto) throw new Aviso('Escreva a mensagem.');
    if (typeof d.msg !== 'string' || !/^[\w-]{6,64}$/.test(d.msg)) throw new Aviso('Mensagem sem identificação. Atualize a página.');
    const ja = c.msgs.find(m => m.chave === d.msg); if (ja && ja.texto !== texto) throw new Aviso(`A mensagem anterior já tinha ido: "${ja.texto.slice(0, 80)}". Se precisar corrigir, mande outra.`, 'jaentrou'); if (ja) return c; // a rede caiu e o celular mandou de novo
    if (!podeAvisar(c, agora)) throw new Aviso('Passaram 24 horas da última mensagem do cliente. O WhatsApp só deixa responder quando ele escrever de novo.');
    return por(b, { ...c, estado: 'pessoa', chamou: '', pendente: false, por: u.nome }, 'pessoa', texto, agora, { quem: u.nome, chave: d.msg, envio: 'aguardando', tentativas: 0, proxima: 0 });
  } },
  // Recusar tira da lista de conferência e deixa a conversa com quem recusou, para explicar ao cliente.
  recusarPedidoIA: { quem: QUEM, faz(b, d, u, agora) { const c = conversa(b, d.id); if (c.conferir?.id !== d.pedido) throw new Aviso('Outra pessoa já resolveu esse pedido.', 'mudou'); return b.gravar('conversas', { ...c, conferir: null, rascunho: c.conferir.rascunho, resumo: '', estado: 'pessoa', por: u.nome, porEm: agora, chamou: '', pendente: false }); } },
  configurarAtendimento: { quem: ['dono'], faz(b, d) {
    const loja = b.ler('config', 'loja'), a = configAtendimento(b);
    for (const k of ['ligada', 'direto', 'avisar']) if (d[k] !== undefined) a[k] = !!d[k];
    if (d.taxa !== undefined) { if (d.taxa !== null && !(Number.isInteger(d.taxa) && d.taxa >= 0 && d.taxa <= 20000)) throw new Aviso('Confira a taxa de entrega.'); a.taxa = d.taxa; }
    if (d.teto !== undefined) { if (!(Number.isInteger(d.teto) && d.teto >= 0 && d.teto <= 10000)) throw new Aviso('O limite por dia vai de 0 a 100 dólares.'); a.teto = d.teto; }
    if (d.recados !== undefined) a.recados = limpo(d.recados, 2000);
    return b.gravar('config', { ...loja, atendimento: a });
  } },
};
// Na lista vai só o resumo; as mensagens são lidas quando alguém abre a conversa.
const querGente = c => c.conferir || c.chamou || (c.estado === 'pessoa' && c.pendente);
export const verConversas = b => b.todos('conversas').sort((a, c) => c.em - a.em).filter((c, i) => i < 60 || querGente(c)).map(c => { const m = c.msgs.at(-1); return { id: c.id, em: c.em, nome: c.nome, telefone: c.telefone, loja: c.loja, estado: c.estado, chamou: c.chamou, pendente: c.pendente, por: c.por, conferir: c.conferir, depois: depoisDoSim(c), pedido: c.pedido && b.ler('pedidos', c.pedido)?.num, fim: m && { de: m.de, texto: m.texto.slice(0, 90) }, n: m?.id + (m?.envio ?? '') + (m?.texto.length ?? 0) }; });
export function lerConversa(b, u, id, agora = Date.now()) { if (!QUEM.includes(u?.funcao)) throw new Aviso('Só quem atende vê as conversas.', 'permissao'); const { fechado, cliente, idLoja, ...c } = conversa(b, id); return { ...c, msgs: c.msgs.map(m => m.ouvindo && agora - m.ouvindo < ESPERA_AUDIO ? { ...m, texto: 'Ouvindo o áudio…' } : m), depois: depoisDoSim(c), aberta: podeAvisar(c, agora) }; }
// Conversa some 24 h depois da última mensagem: o que precisa ficar já está no pedido.
export function faxinaConversas(b, agora) {
  for (const c of b.todos('conversas')) if (c.em < agora - 24 * H) b.apagar('conversas', c.id);
  for (const v of b.todos('vistas')) if (v.em < agora - 8 * 24 * H) b.apagar('vistas', v.id); // a Meta repete por até 7 dias
}

// ---------- quem faz a conversa andar ----------
const VALE = 10 * MIN; // depois disso a mensagem já não faz sentido para o cliente: uma pessoa decide
function venceu(b, c, m) {
  if (m.etapa && b.ler('pedidos', m.ped)?.situacao !== m.etapa) return { ...c, msgs: c.msgs.filter(x => x !== m && x.id !== m.id) };
  return { ...c, ...(m.resumo && { resumo: '' }), chamou: `Uma mensagem não saiu a tempo${m.porque ? ': ' + m.porque : ''}. Fale com o cliente.`, msgs: c.msgs.map(x => x.id === m.id ? { ...x, envio: 'falhou' } : x) };
}
const perdida = c => ({ ...c, chamou: 'Não sei se a última mensagem saiu. Confira.', msgs: c.msgs.map(m => m.envio === 'enviando' ? { ...m, envio: 'duvida' } : m) });
// pensar(contexto) -> { resposta, pedido, acao, motivo }; enviar(conversa, mensagem) -> { wa } ou erro com .certeza (não saiu) / .denovo (vale tentar outra vez)
export class Atendimento {
  constructor({ banco, pensar, enviar, digitando = () => {}, criar, avisar = () => {}, espera = () => null }) { Object.assign(this, { banco, pensar, enviar, digitando, criar, avisar, espera }); this.pensando = new Set(); this.enviando = new Set(); }
  iniciar(ms = 1000) { this.tique = setInterval(() => this.rodar(), ms); this.tique.unref?.(); }
  parar() { clearInterval(this.tique); this.parado = true; }
  // Falha de gravação (disco cheio) não pode derrubar o balcão nem gastar IA à toa: espera um minuto e tenta de novo.
  async rodar(agora = Date.now()) {
    if (this.parado || agora < this.espereAte) return;
    try { await this.#passo(agora); } catch (e) { console.error('Atendimento parado por 1 minuto:', e.code ?? e.name); this.espereAte = agora + MIN; }
  }
  #passo(agora) {
    const cfg = configAtendimento(this.banco), J = [];
    for (const c of this.banco.todos('conversas')) {
      if (c.msgs.some(m => m.envio === 'enviando') && !this.enviando.has(c.id)) { this.#muda(c.id, perdida); continue; }
      const velha = c.msgs.find(m => m.envio === 'aguardando' && agora - m.em > VALE); if (velha) { this.#muda(c.id, c => venceu(this.banco, c, velha)); continue; }
      const m = c.msgs.find(m => m.envio === 'aguardando' && !(m.etapa && m.proxima > agora)); if (m && m.proxima <= agora && !this.enviando.has(c.id)) J.push(this.#mandar(c.id, m, agora));
      if (c.estado !== 'ia' || !c.pendente || agora - c.ultima < ESPERA_FALA || this.pensando.has(c.id) || c.msgs.some(m => m.ouvindo && agora - m.ouvindo < ESPERA_AUDIO)) continue;
      const nao = !cfg.ligada || !this.pensar ? 'O cliente espera resposta' : c.msgs.filter(m => m.de === 'ia' && m.em > agora - H).length >= 30 ? 'Conversa longa demais para a IA' : '';
      if (nao) { this.#muda(c.id, c => ({ ...c, estado: 'pessoa', chamou: nao })); continue; }
      if (this.pensando.size < 4) J.push(this.#responder(c.id));
    }
    return Promise.all(J);
  }
  #muda(id, fn) { this.banco.transacao(() => { const c = this.banco.ler('conversas', id), n = c && fn(c); if (n) this.banco.gravar('conversas', n); }); this.avisar(); }
  async #responder(id) {
    this.pensando.add(id); const b = this.banco;
    try {
      let problemas = [];
      for (let volta = 0; volta < 2; volta++) {
        const c = b.ler('conversas', id); if (!c?.pendente || c.estado !== 'ia') return;
        this.digitando(c); const r = await this.pensar(contexto(b, c, Date.now(), { problemas, espera: this.espera() }));
        const x = b.ler('conversas', id); if (!x || x.vez !== c.vez) return; // o cliente escreveu enquanto a IA pensava: responde de novo, com tudo
        const f = aplicar(b, id, r, { ultimaChance: volta === 1, criar: this.criar }); if (!f.refazer) return; problemas = f.refazer;
      }
    } catch (e) {
      console.error('Atendimento:', e.status ?? '', e.name); const c = b.ler('conversas', id); // nunca o texto do cliente
      if (c?.estado === 'ia') b.transacao(() => passar(b, c, e.motivo ?? 'A IA não respondeu', 'Só um instante, já vai alguém da equipe te atender aqui.', Date.now()));
    } finally { this.pensando.delete(id); this.avisar(); }
  }
  async #mandar(id, m, agora) {
    this.enviando.add(id); const poe = x => this.#muda(id, c => ({ ...c, ...x.conversa, msgs: c.msgs.map(y => y.id === m.id ? { ...y, ...x.msg } : y) }));
    try { poe({ msg: { envio: 'enviando' } }); const r = await this.enviar(this.banco.ler('conversas', id), m); poe({ msg: { envio: 'enviado', wa: r?.wa } }); }
    catch (e) { const t = m.tentativas + 1; e.denovo ? poe({ msg: { envio: 'aguardando', tentativas: t, proxima: agora + Math.min(t, 6) * 5000, porque: e.message } }) : poe({ msg: { envio: e.certeza ? 'falhou' : 'duvida' }, conversa: { ...(m.resumo && e.certeza && { resumo: '' }), chamou: e.certeza ? e.message : 'Não sei se a última mensagem saiu. Confira.' } }); }
    finally { this.enviando.delete(id); }
  }
}
// Sistema fechado no meio de um envio: não manda de novo sozinho.
export const retomarConversas = b => b.transacao(() => { for (const c of b.todos('conversas')) if (c.msgs.some(m => m.envio === 'enviando')) b.gravar('conversas', perdida(c)); });
