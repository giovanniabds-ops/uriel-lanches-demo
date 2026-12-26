// Lê um pedido escrito do jeito que o cliente fala, só com regras. É a reserva da IA: funciona sem internet e sem chave.
// Quem atende sempre confere: o que não deu para entender volta em `duvidas` e `sobrou`, nunca some em silêncio.
import { centavos, semAcento } from './util.js';
import { ingredientes } from './receita.js';

// ---------- palavras ----------
const SINONIMOS = { refri: 'refrigerante', para: 'pra', ketchup: 'catchup', mozarela: 'mussarela', mozzarella: 'mussarela', mozarella: 'mussarela', beicon: 'bacon', baicon: 'bacon', burgue: 'burger', cheeseburguer: 'xburguer', artesanais: 'artesanal', caseira: 'caseiro' };
const dobra = p => { p = SINONIMOS[p] ?? p; p = p.replace(/gu(?=[ei])/g, 'g').replace(/ck|k/g, 'c').replace(/z/g, 's').replace(/y/g, 'i').replace(/(.)\1+/g, '$1').replace(/m$/, 'n'); return p.length > 3 ? p.replace(/s$/, '') : p; };
function longe(a, b) { // quantas letras mudam (Levenshtein)
  let L = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const M = [i]; for (let j = 1; j <= b.length; j++) M[j] = Math.min(M[j - 1] + 1, L[j] + 1, L[j - 1] + (a[i - 1] !== b[j - 1])); L = M; }
  return L[b.length];
}
// 0 = igual, 1 = um erro de digitação, 9 = outra palavra. As duas primeiras letras têm de bater: "molho" não é "milho".
const parecida = (a, b) => a === b ? 0 : Math.min(a.length, b.length) > 4 && a.slice(0, 2) === b.slice(0, 2) && longe(a, b) === 1 ? 1 : 9;

const LIGA = new Set(['de', 'da', 'do', 'com', 'c', 'o', 'a', 'no', 'na', 'e']);
const QTD = { um: 1, uma: 1, hum: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const SEM = new Set(['sem', 'tira', 'tirar', 'tire', 'retira', 'retire', 'nao']), MAIS = new Set(['mais', 'adicional', 'adiciona', 'adicionar', 'acrescenta', 'acrescentar', 'extra', '+']);
const ENCHE = new Set(('oi ola opa eai boa bom noite tarde dia tudo bem blz beleza quero queria gostaria vou querer me ve manda mandar mande pode por favor pfv pf ai aqui eu nos a o os as e de da do das dos no na em um uma pra p meu minha seu seus ' +
  'pedido pedir fazer faz lanche lanches completo ser sera seria so tambem tbm tb obrigado obrigada obg valeu vlw amigo amiga moco moca ok certo isso entao ta esta entrega entregar levar trazer para favor porfavor cada total valor quanto fica deu coloca colocar bota poe com c x ' +
  'numero n que gente vcs voce voces vc tem ter hoje agora pessoal irmao mano querida querido grande dois').split(' '));

// Uma letra continua uma letra, para a posição na mensagem original não mudar.
const achata = s => Array.from({ length: s.length }, (_, i) => (s[i].normalize('NFD')[0] ?? ' ').toLowerCase()).join('');
const PECA = /\n|(?:1[.,]5(?: ?(?:lts?|litros?|l))?|litro e meio)(?![a-z\d])|\d+ ?(?:lts?|litros?|l|ml)(?![a-z])|(?:numero|num|nro|n[º°o.]?|lanche|#) ?\d{1,2}(?![\d,.]\d|x|[a-z])|\d+[.,]\d{2}(?!\d)|\d+ ?x(?![a-z-])|\d+|[a-z]+|\+/g;
// Preparo que vai como observação para a chapa. Outra palavra solta não vai: pode ser um item que não existe ("e uma cerveja").
const PREPARO = /^(passad|assad|tostad|cort|meio|separad|caprich|quent|frio|fria|gelad|prensad|embrulh|embal|viagem|pouc|muit|bastante|crocante|molho|parte|lado|dobrad|partid|divid)/;
function pecas(texto, comX) {
  const T = []; let linha = 0;
  for (const m of achata(texto).matchAll(PECA)) {
    const s = m[0], t = { s, i: m.index, f: m.index + s.length, linha }; let n;
    if (s === '\n') { linha++; T.push({ ...t, tipo: 'linha' }); continue; }
    if (/^1[.,]5|^litro e/.test(s)) t.p = '1l5';
    else if ((n = /^(\d+) ?(ml|l)/.exec(s))) t.p = n[1] + n[2];
    else if ((n = /^(?:numero|num|nro|n|lanche|#)\D*(\d+)$/.exec(s))) { t.tipo = 'numero'; t.n = +n[1]; }
    else if (/^\d+[.,]\d/.test(s)) t.p = s;
    else if ((n = /^(\d+) ?x?$/.exec(s))) { t.tipo = 'qtd'; t.n = +n[1]; t.vezes = /x$/.test(s); t.zero = /^0\d/.test(s); }
    else if (QTD[s]) { t.tipo = 'qtd'; t.n = QTD[s]; t.palavra = true; t.p = s; }
    else t.p = s;
    if (t.p) t.d = /\d/.test(t.p) ? t.p : dobra(t.p);
    T.push(t);
  }
  // "x bacon", "x-bacon", "xis bacon" e "xbacon" viram a mesma palavra; "2x bacon" também quer dizer 2 X-Bacon.
  const R = [];
  for (let i = 0; i < T.length; i++) {
    const t = T[i], v = T[i + 1];
    if (['x', 'xis', 'cheese', 'chis'].includes(t.p) && v?.p && (!comX || comX.has('x' + v.d))) { R.push({ ...v, i: t.i, d: 'x' + v.d, p: 'x' + v.p, s: t.s + v.s }); i++; }
    else if (t.vezes && v?.p && comX?.has('x' + v.d)) { R.push({ ...t }, { ...v, d: 'x' + v.d, p: 'x' + v.p }); i++; }
    else if (comX && t.p === 'x' && v?.p && v.d.length > 2 && /^[\s-]?$/.test(texto.slice(t.f, v.i))) { R.push({ ...v, i: t.i, d: 'x' + v.d, p: 'x' + v.p, xis: true }); i++; } // "x-tudo": parece lanche e não está no cardápio
    else R.push(t);
  }
  return R;
}

// ---------- apelidos de cada lanche ----------
function apelidos(produtos, adicionais) {
  const L = new Map(), ativos = produtos.filter(p => p.ativo !== false); // apelido -> [produtos]
  const poe = (ds, p, fraco) => { if (!ds.length) return; const k = ds.join(' '), x = L.get(k) ?? L.set(k, { ds, P: [], fraco }).get(k); if (!x.P.includes(p)) x.P.push(p); x.fraco &&= fraco; };
  const palavras = s => pecas(s).filter(t => t.d && !LIGA.has(t.p)).map(t => t.d), comida = new Set([...adicionais.flatMap(a => palavras(a.nome)), ...ativos.flatMap(p => ingredientes(p.descricao).flatMap(i => palavras(i.nome)))]);
  const donos = {}; for (const p of ativos) for (const d of new Set(palavras(p.nome))) (donos[d] ??= []).push(p);
  for (const p of ativos) {
    const [, base, par] = /^([^(]*)(?:\(([^)]*)\))?/.exec(p.nome), b = palavras(base), inteiro = palavras(p.nome);
    if (p.bebida) { for (let m = 0; m < 1 << (b.length - 1); m++) poe([b[0], ...b.slice(1).filter((_, i) => m >> i & 1)], p); continue; }
    poe(inteiro, p); if (par && !/^sem /i.test(par)) poe(palavras(par), p);
    const seco = b.filter(d => d !== 'caseiro'); poe(par && !/^sem /i.test(par) && donos[b[0]].length > 1 ? inteiro : seco, p, p.artesanal);
    if (p.artesanal) for (const c of ['caseiro', 'artesanal']) { poe([...seco, c], p); poe([c, ...seco], p); poe([...b, c], p); poe([c, ...b], p); }
    for (const d of b) for (const curto of [d, d.replace(/^x(?=..)/, '')]) if (curto.length > 1 && donos[d].length === 1 && !comida.has(curto) && !LIGA.has(curto) && (curto.length > 3 || d !== curto) && d !== 'caseiro') poe([curto], p);
  }
  return [...L.values()];
}
// A sequência mais comprida que casa a partir de T[i]; no empate, a escrita mais fiel.
function acha(T, i, lista) {
  let melhor = null;
  for (const a of lista) {
    let j = i, erro = 0, k = 0;
    for (; k < a.ds.length; k++) { if (k) while (T[j] && T[j].tipo !== 'linha' && LIGA.has(T[j].p) && T[j].d !== a.ds[k]) j++; const q = T[j]?.d ? parecida(T[j].d, a.ds[k]) : 9; if (q > 1) break; erro += q; j++; }
    if (k === a.ds.length && (!melhor || k > melhor.a.ds.length || (k === melhor.a.ds.length && erro < melhor.erro))) melhor = { a, erro, fim: j };
  }
  return melhor;
}

// ---------- dados do cliente ----------
const LANCHE = '[,;]\\s*\\d{1,2}\\s*x?\\s*(?:x[- ]?[a-z]{3}|coca|guaran|fanta|sprite|refri|suco|[aá]gua|lanche|artesana|hamb|hot|dog|cachorro|prensad|misto|bauru|kids|mega|bagun)'; // "rua tal 25, 1 x-bacon": ali o endereço acabou
const CORTE = '(?=\\s*(?:' + LANCHE + '|[,;.]?\\s*(?:pag(?:o|ar|amento)|pix|dinheiro|cart[aã]o|troco|(?:meu )?nome|telefone|obs|quero)\\b|\\n|$))';
function dados(texto) {
  const r = { quem: '', telefone: '', tipo: '', endereco: '', pagamento: '', troco: '', total: null }; let t = texto;
  const tira = (re, fn) => { t = t.replace(re, (...m) => { const ok = fn?.(...m); return ok === false ? m[0] : ' '.repeat(m[0].length); }); };
  tira(/(?:(?:^|\s)(?:[aà]s\s+)?)\d{1,2}(?::\d{2}(?:\s*h(?:oras)?)?|\s?h(?:\d{2}|oras)?)(?![\wà-ú])/gi); // hora não é quantidade
  tira(/(?:\bvalor\s+)?\btotal\b[^\n\d]*(?:R\$)?\s*([\d.,]+)(?:\s*reais)?/i, (_, v) => { r.total = centavos(v.replace(/[.,]$/, '')); });
  tira(/\btroco\s*(?:para|pra|p\/|de|pr[ao])?\s*(?:R\$\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s*reais)?/i, (_, v) => { r.troco = v; r.pagamento = 'Dinheiro'; });
  tira(/(?:n[aã]o precisa (?:de )?|sem )troco/i);
  const paga = { pix: 'Pix', dinheiro: 'Dinheiro', cart: 'Cartão', cred: 'Cartão', deb: 'Cartão', vale: 'Vale-refeição', alel: 'Vale-refeição', sode: 'Vale-refeição' };
  tira(/(?:\b(?:vai|vou|quer|v[aã]o)\s+)?(?:(?:forma de )?pag(?:o|ar|amento|ando)\b\s*:?\s*)?(?:\b(?:em|no|na|via|com|vai ser|é)\s+)?\b(pix|dinheiro|cart[aã]o(?:\s+de)?(?:\s+(?:cr[eé]dito|d[eé]bito))?|cr[eé]dito|d[eé]bito|vale[\s-]?(?:refei[cç][aã]o|alimenta[cç][aã]o)|alelo|sodexo)(?![a-zà-ú])/gi, (_, q) => { q = semAcento(q).toLowerCase(); r.pagamento ||= paga[Object.keys(paga).find(x => q.startsWith(x))]; });
  tira(/(?:\+?55\s*)?\(?\b\d{2}\)?\s*9?\s?\d{4}[-.\s]?\d{4}\b|\b9?\d{4}-\d{4}\b|\b9\d{8}\b/, m => { r.telefone = m.trim(); });
  tira(/\bmesa\s*(?:n[ºo°.]?\s*|n[uú]mero\s*)?(\d{1,3})\b/i, (_, n) => { r.tipo = 'mesa'; r.quem = 'Mesa ' + +n; });
  tira(/\b(?:telefone|tel|fone|celular|whats(?:app)?)\s*:?/i, () => !!r.telefone);
  tira(/\b(?:meu nome [eé]|(?:em|no) nome d[eao]|nome\s*:|cliente\s*:|aqui [eé] [oa]|sou [oa])\s*([^\n,;.]{2,60}?)(?=\s*(?:[,;.\n]|$| e (?:quero|queria)| quero| gostaria| vou))/i, (_, q) => { r.quem = q.trim(); });
  tira(new RegExp('\\b(?:entreg(?:a|ar|ue)|endere[cç]o)\\s*(?::|(?:para|pra|em|na|no|é)\\b)\\s*:?\\s*([^\\n]{6,160}?)(?=\\s*(?:' + LANCHE + '|\\n|$|[,;.]\\s*(?:pag|pix|troco|nome|obs)))', 'i'), (_, q) => { if (!/\d|rua|av|bairro|quadra|casa|n[ºo]/i.test(q)) return false; r.endereco = q.trim(); });
  if (!r.endereco) tira(new RegExp('(?:\\b(?:na|no|pra|para|em)\\s+)?\\b((?:rua|av\\.?|avenida|travessa|alameda|estrada|rodovia|quadra|qd|condom[ií]nio|residencial|edif[ií]cio)\\s[^\\n]{3,150}?)' + CORTE, 'i'), (_, q) => { r.endereco = q.trim().replace(/[,;.]$/, ''); });
  tira(/\b(?:(?:vou|vamos|irei|para|pra|passo|a[ií])\s+(?:a[ií]\s+)?)?(?:retirada|retirar|buscar|busco|pegar|pego)\b(?:\s+(?:a[ií]|no (?:local|carrinho|balc[aã]o)))?/i, () => { r.tipo ||= 'retirada'; });
  if (!r.tipo && (r.endereco || /\bentreg(a|ar|uem?|am)\b/i.test(texto))) r.tipo = 'entrega';
  if (r.tipo === 'mesa') r.endereco = ''; r.endereco = r.endereco.replace(/[\s,;.]+$/, '');
  return { ...r, resto: t };
}

// "[26/12 19:32] Patrícia: 2 x-bacon": é assim que o WhatsApp copia quando se seleciona mais de uma mensagem.
function falas(texto) {
  const F = []; let achou = false;
  for (const l of texto.split('\n')) { const m = /^\[[^\]\n]*\d{1,2}:\d{2}[^\]\n]*\]\s*([^:\n]{1,60}):\s?(.*)$/.exec(l); if (m) { achou = true; F.push({ de: m[1].trim(), t: [m[2]] }); } else if (F.length) F.at(-1).t.push(l); else F.push({ de: '', t: [l] }); }
  if (!achou) return [{ de: '', t: texto }];
  const G = new Map(); for (const f of F) G.set(f.de, [...(G.get(f.de) ?? []), ...f.t]); return [...G].map(([de, t]) => ({ de, t: t.join('\n') }));
}

// ---------- leitura ----------
export function lerMensagem(texto, produtos, adicionais) {
  texto = String(texto ?? '').replace(/\r\n?/g, '\n').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ').slice(0, 4000);
  const F = falas(texto).map(f => ({ de: f.de, ...livre(f.t, produtos, adicionais) }));
  const r = F.reduce((a, c) => c.itens.length > a.itens.length ? c : a); // na conversa copiada, o cliente é quem pediu
  if (r.de) { if (/^\+?[\d\s()-]{8,}$/.test(r.de)) r.telefone ||= r.de; else r.quem ||= r.de.replace(/^~\s*/, ''); }
  delete r.de; return { ...r, quem: r.quem.slice(0, 60), endereco: r.endereco.slice(0, 160), telefone: r.telefone.slice(0, 20) };
}
function livre(texto, produtos, adicionais) {
  // Pergunta não é pedido: "quanto custa o x-bacon?" vai para quem atende responder.
  // Frase por frase: numa linha só muito longa, uma busca única travava o sistema.
  const perguntas = []; texto = texto.split(/(?<=[?.!\n])/).map(f => (f.endsWith('?') || /\bquanto (?:custa|é|e|sai|ta|tá)\b/i.test(f)) && /\b(quanto|qual|quais|tem|v(?:o)?c[eê]?s|que horas|ainda|aceitam?|abertos?)\b/i.test(f) && !/\b(quero|queria|manda|mande|me v[eê]|gostaria|vou querer|pode ser|anota)\b/i.test(f) ? (perguntas.push(f.trim()), f.replace(/[^\n]/g, ' ')) : f).join('');
  const { resto, ...d } = dados(texto), r = { ...d, itens: [], duvidas: perguntas.map(p => `O cliente perguntou: "${p.slice(0, 120)}"`), sobrou: [] }, vivos = produtos.filter(p => p.ativo !== false), nomeP = p => p.nome + (p.artesanal ? ' (artesanal)' : '');
  const nomes = apelidos(vivos, adicionais), comX = new Set(nomes.flatMap(a => a.ds).filter(x => /^x./.test(x))), T = pecas(resto, comX), duvida = m => { if (!r.duvidas.includes(m)) r.duvidas.push(m); };
  const palavras = s => pecas(s).filter(t => t.d && !LIGA.has(t.p)).map(t => t.d);
  const contaAd = {}; for (const a of adicionais) for (const x of new Set(palavras(a.nome))) contaAd[x] = (contaAd[x] ?? 0) + 1;
  const extras = adicionais.filter(a => a.ativo !== false).flatMap(a => { const w = palavras(a.nome); return [{ ds: w, a }, ...w.filter(x => w.length > 1 && x !== 'carne' && (contaAd[x] === 1 || x === w[0])).map(x => ({ ds: [x], a, vago: contaAd[x] > 1 })), ...(w[0] === 'musarela' ? [{ ds: ['queijo'], a }] : [])]; });
  const sabores = ['coca', 'guarana', 'fanta', 'sprite'];
  let it = null, qtd = 0, modo = '', modoPos = 0, usado = false, soltas = null, naLinha = false, base = null, fimNome = 0;
  const P = () => vivos.find(p => p.id === it.produto);
  const fecha = () => { // palavras que não casaram com nada: na linha do lanche viram observação dele; soltas, aparecem para quem atende
    if (!soltas) return; const s = soltas; soltas = null; if (!s.serve) return; const t = ((s.pre ?? '') + resto.slice(s.i, s.f)).replace(/\s+/g, ' ').trim(); if (!t) return;
    if (it && naLinha && (s.pre || PREPARO.test(s.nome ?? ''))) it.obs = [it.obs, t].filter(Boolean).join(', ').slice(0, 120); else r.sobrou.push(t);
  };
  const solta = t => { const serve = !ENCHE.has(t.p ?? t.s) && (/[a-z]{3}/.test(t.s) || t.tipo === 'qtd'); if (!soltas) { if (!serve) return; soltas = { i: modo && !usado ? modoPos : t.i, pre: modo === 'sem' ? (usado ? 'sem ' : ' ') : '', nome: t.p, serve }; } if (serve) soltas.f = t.f; };
  const novo = (p, extra = {}) => { fecha(); it = { produto: p.id, qtd: Math.max(1, Math.min(50, qtd || 1)), sem: [], mais: [], obs: '', ...extra }; r.itens.push(it); qtd = 0; modo = ''; naLinha = true; };
  const porNumero = (n, t, i) => {
    const L = vivos.filter(p => p.numero && +p.numero === n); if (!L.length) { duvida(`Não há lanche com o número ${n}.`); return i + 1; }
    const v = acha(T, i + 1, nomes), certo = v && L.find(p => v.a.P.includes(p)); if (certo) { qtd ||= 1; novo(certo); return v.fim; } // "06 x-bacon"
    const art = T.slice(Math.max(0, i - 2), i + 3).some(x => ['artesanal', 'caseiro'].includes(x.d)); novo(L.find(p => p.artesanal === art) ?? L[0]);
    if (L.length > 1 && !art) duvida(`O número ${n} pode ser ${L.map(nomeP).join(' ou ')}. Pus ${nomeP(P())}.`); return i + 1;
  };
  for (let i = 0; i < T.length;) {
    const t = T[i];
    if (t.tipo === 'linha') { fecha(); modo = ''; naLinha = false; qtd = 0; i++; continue; }
    // "bem passado", "mal passado": observação, mesmo logo depois de um "sem"
    if (it && /^(bem|mal|muito|pouco)$/.test(t.p ?? '') && PREPARO.test(T[i + 1]?.p ?? '')) { fecha(); modo = ''; it.obs = [it.obs, `${t.s} ${T[i + 1].s}`].filter(Boolean).join(', ').slice(0, 120); i += 2; continue; }
    // "2 x-bacon, um sem tomate e outro sem alface": o outro é o que sobrou dos dois
    if (/^outr[oa]$/.test(t.p ?? '') && base && it?.produto === base.produto) { fecha(); modo = ''; if (base.qtd > 1) { base.qtd--; qtd = 1; novo(P()); } else it = base; base = null; i++; continue; }
    if (t.tipo === 'numero') { i = porNumero(t.n, t, i); continue; }
    if (/^obs/.test(t.p ?? '') && it) { fecha(); const f = resto.indexOf('\n', t.f), x = resto.slice(t.f, f < 0 ? undefined : f).replace(/^\w*\s*[:.-]?\s*/, '').trim(); it.obs = [it.obs, x].filter(Boolean).join(', ').slice(0, 120); while (T[i] && T[i].tipo !== 'linha') i++; continue; }
    // refrigerante mini ou de 500 ml com o sabor: "coca mini"
    const sab = sabores.find(s => s === t.d), tam = sab && [T[i + 1], T[i + 2]].find(x => x?.d === 'mini' || x?.d === '500ml' || x?.d === '600ml'), refri = tam && vivos.find(p => p.bebida && palavras(p.nome)[0] === 'refrigerante' && palavras(p.nome).includes(tam.d));
    if (refri) { novo(refri, { obs: t.s[0].toUpperCase() + t.s.slice(1) }); i = T.indexOf(tam) + 1; continue; }
    if (t.tipo === 'qtd') {
      let j = i + 1; while (T[j] && T[j].tipo !== 'linha' && (LIGA.has(T[j].p) || T[j].p === 'x')) j++;
      const e = v => v && /[,;]|\be\b/i.test(resto.slice(t.f, v.i)), v = T[j], depois = v && v.tipo !== 'linha' ? acha(T, j, nomes) : null, fim = !v || v.tipo === 'linha';
      if (it && naLinha && !t.palavra && !t.zero && !qtd && !modo && it.qtd === 1 && t.n > 1 && t.n <= 20 && (fim || e(v)) && !resto.slice(fimNome, t.i).trim()) { it.qtd = t.n; duvida(`"${P().nome} ${t.n}": pus ${t.n} unidades.`); i++; continue; } // "x-bacon 2"
      if (t.zero && !depois?.a.P.every(p => +p.numero !== t.n)) { i = porNumero(t.n, t, i); continue; }
      if (qtd && !t.palavra) { i = porNumero(t.n, t, i); continue; } // "dois 13", "1 do 13"
      if (!t.palavra && !qtd && (e(v) || !v) && vivos.some(p => p.numero && +p.numero === t.n) && !(it && modo)) { i = porNumero(t.n, t, i); continue; } // "o 13 e o 20"
      if (depois) { qtd = t.n; if (t.n > 1 && depois.a.P.some(p => +p.numero === t.n)) { duvida(`"${t.s.trim()} ${depois.a.P[0].nome}": é a quantidade ou o número do cardápio?`); if (t.n > 3) qtd = 1; } i++; continue; }
      if (v?.tipo === 'qtd' || v?.tipo === 'numero') { qtd = t.n; i++; continue; }
      if (it && naLinha && v && (SEM.has(v.p) || (T[i + 1].p === 'com')) && t.n < it.qtd) { fecha(); it.qtd -= t.n; const resta = it; qtd = t.n; novo(P()); base = resta; i++; continue; } // "2 x-bacon, 1 sem tomate"
      if (!t.palavra && !(it && modo) && (fim || SEM.has(v.p) || T[i + 1]?.p === 'com' || T[i + 1]?.p === 'e' || ENCHE.has(v.p))) { i = porNumero(t.n, t, i); continue; } // "quero o 13"
      if (!t.palavra) solta(t); else if (!fim) qtd = t.n; i++; continue;
    }
    if (it && (modo || t.d)) { // tirar e adicionar
      const dentro = ingredientes(P().descricao).slice(1).flatMap(g => { const w = palavras(g.nome); return [{ ds: w, g }, ...(w.length > 1 ? [{ ds: [w[0]], g }] : []), ...(w[0] === 'musarela' ? [{ ds: ['queijo'], g }] : []), ...(w[0] === 'queijo' ? [{ ds: ['musarela'], g }] : [])]; });
      if (modo === 'sem') {
        const v = acha(T, i, dentro); if (v) { fecha(); if (!it.sem.includes(v.a.g.nome)) it.sem.push(v.a.g.nome); usado = true; i = v.fim; continue; }
        if (['salada', 'verdura', 'folha'].includes(t.d)) { const s = dentro.filter(x => ['alface', 'tomate'].includes(x.ds[0])).map(x => x.g.nome); if (s.length) { it.sem = [...new Set([...it.sem, ...s])]; usado = true; i++; continue; } }
      }
      const pos = !modo && T[i + 1] && ['extra', 'adicional'].includes(T[i + 1].p);
      if (modo === 'mais' || modo === 'com' || pos) {
        const v = acha(T, i, extras);
        if (v && !(modo === 'com' && acha(T, i, nomes)?.a.ds.length > v.a.ds.length)) { fecha(); const { a, vago } = v.a, ja = acha(T, i, dentro);
          if (modo === 'com' && ja) duvida(`${nomeP(P())} já vem com ${ja.a.g.nome}: não cobrei adicional.`); else if (!it.mais.includes(a.id)) it.mais.push(a.id); if (vago) duvida(`"${t.s}" extra: pus ${a.nome}.`);
          usado = true; qtd = 0; i = v.fim + (pos ? 1 : 0); continue; }
      }
    }
    const v = t.d && acha(T, i, nomes);
    if (!v && t.xis) { fecha(); duvida(`Não achei "${resto.slice(t.i, t.f).trim()}" no cardápio.`); qtd = 0; modo = ''; i++; continue; }
    // "cunhado o mala": os dois nomes são do mesmo lanche
    if (v && it && !qtd && !modo && !soltas && v.a.P.includes(P()) && !/[,;+]|\be\b/i.test(resto.slice(fimNome, t.i))) { i = v.fim; fimNome = T[i - 1].f; continue; }
    if (v && !(modo && !usado && modo !== 'com' && v.a.ds.length < 2 && !/^x/.test(t.d))) {
      const L = v.a.P, p = L.find(x => !x.artesanal && palavras(x.nome).includes('lata')) ?? L.find(x => /sem g/i.test(x.nome)) ?? L.find(x => !x.artesanal) ?? L[0]; novo(p);
      if (L.length > 1) duvida(`"${resto.slice(t.i, T[v.fim - 1].f).trim()}" pode ser ${L.map(nomeP).join(' ou ')}. Pus ${nomeP(p)}.`); else if (v.erro) duvida(`Li "${resto.slice(t.i, T[v.fim - 1].f).trim()}" como ${nomeP(p)}.`);
      i = v.fim; fimNome = T[i - 1].f; continue;
    }
    if (SEM.has(t.p)) { fecha(); modo = 'sem'; modoPos = t.i; usado = false; if (it && !naLinha) naLinha = true; i++; continue; }
    if (MAIS.has(t.p) || (t.p === 'com' && it)) { fecha(); if (!(t.p !== 'com' && qtd)) { modo = t.p === 'com' ? 'com' : 'mais'; modoPos = t.i; usado = false; if (it && !naLinha && t.p !== 'com') naLinha = true; } i++; continue; }
    solta(t); i++;
  }
  fecha(); return r;
}
