// Cozinha e loja: ingrediente que acabou, tempo de espera, dados da loja e lista de abrir e fechar. Só regras, como o nucleo.js.
import { Aviso, diaDeTrabalho, chave } from './util.js';
import { ingredientes, nomeEstoque, itensDeEstoque } from './receita.js';

const H = 3600e3, MIN = 60e3, TODOS = ['dono', 'atendente', 'chapa'];
const texto = (v, max, nome, obrigatorio) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (obrigatorio && !s) throw new Aviso(obrigatorio);
  if (s.length > max) throw new Aviso(`${nome}: use até ${max} letras.`);
  return s;
};
const inteiro = (v, min, max, erro) => { if (!Number.isInteger(v) || v < min || v > max) throw new Aviso(erro); return v; };

// ---------- loja ----------
// Mesas em 0: a pessoa digita a mesa. Banco antigo não tem estes campos, por isso eles são completados na leitura.
export const PADRAO_DA_LOJA = { mesas: 0, frase: '', esperaPadrao: 20, amarelo: 15, vermelho: 25 };
export const lojaDe = b => ({ ...PADRAO_DA_LOJA, ...b.ler('config', 'loja') });

// ---------- acabou o ingrediente ----------
// A falta fica guardada à parte, com o dia. Nada é escrito nos lanches: desmarcar não mexe no que alguém esgotou à mão.
const idDe = nome => chave(nomeEstoque(nome));
const usa = p => p.bebida ? [{ id: idDe(p.nome), nome: p.nome }] : ingredientes(p.descricao).map(i => ({ id: idDe(i.nome), nome: i.nome }));
export const faltasDeHoje = (b, agora) => { const dia = diaDeTrabalho(agora); return new Map(b.todos('faltas').filter(f => f.dia === dia).map(f => [f.id, f])); };
// O que a falta faz com um lanche: "faltou" esgota; "semHoje" vende sem. O primeiro ingrediente (o pão) nunca pode ser tirado.
export function efeito(p, faltas) {
  const r = { faltou: [], semHoje: [] };
  if (faltas.size) usa(p).forEach((i, n) => { const f = faltas.get(i.id); if (f) f.modo === 'sem' && n && !p.bebida ? r.semHoje.push(i.nome) : r.faltou.push(f.nome); });
  return r;
}
const adicionalFaltou = (a, faltas) => faltas.has(idDe(a.nome));
// Confere um item do pedido antes de gravar. Quem anotou precisa saber que o ingrediente acabou: por isso recusa em vez de tirar calado.
export function conferirFalta(b, p, item, agora) {
  const faltas = faltasDeHoje(b, agora); if (!faltas.size) return;
  const { faltou, semHoje } = efeito(p, faltas), falta = semHoje.filter(n => !(item.sem ?? []).includes(n));
  if (faltou.length) throw new Aviso(`${p.nome} está esgotado: acabou ${faltou.join(', ')}. Tire do pedido para mandar.`, 'esgotado');
  if (falta.length) throw new Aviso(`Acabou ${falta.join(', ')}. ${p.nome} hoje só vai sem ${falta.join(', sem ')}. Confirme com o cliente e mande de novo.`, 'semingrediente');
  for (const id of item.mais ?? []) { const a = b.ler('adicionais', String(id)); if (a && adicionalFaltou(a, faltas)) throw new Aviso(`O adicional ${a.nome} está esgotado. Tire do pedido para mandar.`, 'esgotado'); }
}
export function porqueEsgotado(b, x, adicional, agora) { // para não deixar "Tem" em algo que o ingrediente em falta segura
  const faltas = faltasDeHoje(b, agora);
  return adicional ? (adicionalFaltou(x, faltas) ? [faltas.get(idDe(x.nome)).nome] : []) : efeito(x, faltas).faltou;
}
function listaDeIngredientes(b, faltas, agora) {
  const produtos = b.todos('produtos').filter(p => p.ativo), uso = {}, naFila = {}, lanches = {}, podeSem = new Set(), bebidas = new Set();
  for (const p of b.todos('pedidos')) {
    if (p.situacao === 'cancelado' || p.em < agora - 7 * 24 * H) continue;
    for (const [k, n] of Object.entries(p.gasto ?? {})) { uso[k] = (uso[k] ?? 0) + n; if (p.situacao === 'novo') (naFila[k] ??= []).push(p.num); }
  }
  for (const p of produtos) usa(p).forEach((i, n) => { (lanches[i.id] ??= new Set()).add(p.id); if (p.bebida) bebidas.add(i.id); else if (n) podeSem.add(i.id); });
  return itensDeEstoque(produtos, b.todos('adicionais').filter(a => a.ativo !== false)).map(({ id, nome }) => {
    const f = faltas.get(id);
    return { id, nome, uso: uso[id] ?? 0, lanches: lanches[id]?.size ?? 0, bebida: bebidas.has(id), podeSem: podeSem.has(id), naFila: naFila[id] ?? [], modo: f?.modo ?? '', quem: f?.quem ?? '', em: f?.em ?? null };
  }).sort((a, c) => c.uso - a.uso || c.lanches - a.lanches || a.nome.localeCompare(c.nome, 'pt-BR'));
}

// ---------- tempo de espera ----------
const mediana = l => { const s = [...l].sort((a, c) => a - c), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const prontoEm = p => { const h = p.historico ?? []; return h.slice(h.findLastIndex(x => x.situacao === 'novo') + 1).find(x => x.situacao === 'pronto')?.em ?? null; };
const POUCOS = 3;
// Quanto espera quem pedir agora. Olha os 8 últimos pedidos que ficaram prontos nas últimas 3 horas e compara a fila de agora com a que eles pegaram.
// Conta lanches, não pedidos, e bebida não conta. Metade do tempo é tratada como preparo e metade como fila.
export function espera(b, agora = Date.now()) {
  const loja = lojaDe(b), m = b.ler('config', 'espera'), mais = m?.dia === diaDeTrabalho(agora) ? m.mais : 0;
  const bebida = new Set(b.todos('produtos').filter(p => p.bebida).map(p => p.id));
  const L = b.todos('pedidos').filter(p => p.em > agora - 6 * H && p.situacao !== 'cancelado')
    .map(p => ({ em: p.em, novo: p.situacao === 'novo', ate: prontoEm(p), n: p.itens.reduce((s, i) => s + (bebida.has(i.produto) ? 0 : i.qtd), 0) })).filter(p => p.n);
  const fila = L.filter(p => p.novo && p.em > agora - 3 * H); // mais velho que isso alguém esqueceu de tocar em Pronto
  // Menos de 1 minuto ou mais de 2 horas é toque errado ou esquecido.
  const feitos = L.filter(p => p.ate > agora - 3 * H && p.ate - p.em >= MIN && p.ate - p.em <= 120 * MIN).sort((a, c) => c.ate - a.ate).slice(0, 8);
  if (feitos.length < POUCOS) return { minutos: loja.esperaPadrao + mais, base: 'padrao', fila: fila.length, mais };
  const pegou = p => p.n + L.reduce((s, q) => s + (q.em < p.em && (q.ate ?? Infinity) > p.em ? q.n : 0), 0);
  const carga = mediana(feitos.map(p => p.n)) + fila.reduce((s, p) => s + p.n, 0);
  const min = mediana(feitos.map(p => (p.ate - p.em) / MIN)) * (.5 + .5 * carga / mediana(feitos.map(pegou)));
  return { minutos: Math.min(120, Math.max(5, Math.round(min / 5) * 5)) + mais, base: 'medido', fila: fila.length, mais };
}

// ---------- abrir e fechar ----------
const ROTINA = { id: 'rotina', abrir: [['a1', 'Abrir o gás'], ['a2', 'Papel na impressora'], ['a3', 'Troco na gaveta'], ['a4', 'Notebook na tomada']], fechar: [['f1', 'Fechar o gás'], ['f2', 'Limpar a chapa'], ['f3', 'Guardar o que vai na geladeira'], ['f4', 'Contar o dinheiro da gaveta'], ['f5', 'Tirar o lixo']] };
const inicial = l => l.map(([id, texto]) => ({ id, texto }));
const rotinaDe = b => b.ler('config', 'rotina') ?? { id: 'rotina', abrir: inicial(ROTINA.abrir), fechar: inicial(ROTINA.fechar) };
function rotinaDeHoje(b, agora) {
  const r = rotinaDe(b), feitos = b.ler('rotinas', diaDeTrabalho(agora))?.feitos ?? {}, com = l => l.map(i => ({ ...i, feito: feitos[i.id] ?? null }));
  return { abrir: com(r.abrir), fechar: com(r.fechar) };
}

// ---------- comandos: entram na mesma lista do nucleo.js, com a função conferida em executar() ----------
export const COZINHA = {
  // modo: 'esgotar' (os lanches saem), 'sem' (vende sem ele) ou '' (voltou).
  acabouIngrediente: { quem: TODOS, faz(b, d, u, agora) {
    const item = listaDeIngredientes(b, new Map(), agora).find(i => i.id === d.id), ja = faltasDeHoje(b, agora).get(d.id);
    if (!d.modo) { if (ja) b.apagar('faltas', ja.id); return ja; }
    if (!item) throw new Aviso('Ingrediente não encontrado.');
    if (!['esgotar', 'sem'].includes(d.modo)) throw new Aviso('Escolha esgotar os lanches ou vender sem ele.');
    if (d.modo === 'sem' && !item.podeSem) throw new Aviso(`Não dá para vender sem ${item.nome}.`);
    return ja?.modo === d.modo ? ja : b.gravar('faltas', { id: item.id, nome: item.nome, modo: d.modo, dia: diaDeTrabalho(agora), quem: u.nome, em: agora });
  } },
  somarEspera: { quem: ['dono', 'atendente'], faz(b, d, u, agora) {
    return b.gravar('config', { id: 'espera', mais: inteiro(d.mais, 0, 60, 'Some de 0 a 60 minutos.'), dia: diaDeTrabalho(agora), quem: u.nome });
  } },
  configurarLoja: { quem: ['dono'], faz(b, d) {
    const n = lojaDe(b);
    if (d.nome !== undefined) n.nome = texto(d.nome, 40, 'Nome da loja', 'Diga o nome da loja.');
    if (d.frase !== undefined) n.frase = texto(d.frase, 90, 'Frase');
    if (d.mesas !== undefined) n.mesas = inteiro(d.mesas, 0, 60, 'Quantidade de mesas: de 0 a 60.');
    if (d.esperaPadrao !== undefined) n.esperaPadrao = inteiro(d.esperaPadrao, 5, 120, 'Espera: de 5 a 120 minutos.');
    if (d.amarelo !== undefined) n.amarelo = inteiro(d.amarelo, 1, 120, 'Amarelo: de 1 a 120 minutos.');
    if (d.vermelho !== undefined) n.vermelho = inteiro(d.vermelho, 2, 180, 'Vermelho: de 2 a 180 minutos.');
    if (n.vermelho <= n.amarelo) throw new Aviso('O vermelho precisa vir depois do amarelo.');
    return b.gravar('config', n);
  } },
  marcarRotina: { quem: TODOS, faz(b, d, u, agora) {
    const dia = diaDeTrabalho(agora), r = rotinaDe(b), id = String(d.id), hoje = b.ler('rotinas', dia) ?? { id: dia, feitos: {} };
    if (![...r.abrir, ...r.fechar].some(i => i.id === id)) throw new Aviso('Esse item saiu da lista.');
    if (!!hoje.feitos[id] === !!d.feito) return hoje; // dois celulares marcando juntos: vale quem marcou primeiro
    const { [id]: _, ...resto } = hoje.feitos;
    return b.gravar('rotinas', { ...hoje, feitos: d.feito ? { ...resto, [id]: { quem: u.nome, em: agora } } : resto });
  } },
  // Item novo traz um id do celular em "novo": tocar duas vezes em Salvar não cria dois.
  salvarItemRotina: { quem: ['dono'], faz(b, d) {
    if (!['abrir', 'fechar'].includes(d.quando)) throw new Aviso('Escolha se é para abrir ou para fechar.');
    const r = rotinaDe(b), id = String(d.id || 'n-' + d.novo), t = texto(d.texto, 60, 'Item', 'Diga o que é para fazer.'), onde = ['abrir', 'fechar'].find(q => r[q].some(i => i.id === id));
    if (d.id ? !onde : !/^n-[\w-]{6,64}$/.test(id)) throw new Aviso(d.id ? 'Esse item saiu da lista.' : 'Item sem identificação. Atualize a página.');
    if (!onde && r[d.quando].length >= 20) throw new Aviso('A lista já tem 20 itens. Apague um antes.');
    const n = { ...r }; for (const q of ['abrir', 'fechar']) n[q] = onde === q && q === d.quando ? r[q].map(i => i.id === id ? { id, texto: t } : i) : [...r[q].filter(i => i.id !== id), ...(q === d.quando ? [{ id, texto: t }] : [])];
    return b.gravar('config', n);
  } },
  apagarItemRotina: { quem: ['dono'], faz(b, d) { const r = rotinaDe(b), fora = l => l.filter(i => i.id !== d.id); return b.gravar('config', { ...r, abrir: fora(r.abrir), fechar: fora(r.fechar) }); } },
};

// Acrescenta ao que visao() montou. Nada daqui leva valor, endereço, telefone ou pagamento: a chapa também recebe.
export function visaoCozinha(b, v, agora) {
  const { mesas, frase, esperaPadrao, amarelo, vermelho } = lojaDe(b), faltas = faltasDeHoje(b, agora);
  Object.assign(v.loja, { mesas, frase, esperaPadrao, amarelo, vermelho });
  for (const p of v.produtos) { Object.assign(p, efeito(p, faltas)); p.esgotado ||= p.faltou.length > 0; }
  for (const a of v.adicionais) { a.faltou = adicionalFaltou(a, faltas); a.esgotado ||= a.faltou; }
  for (const p of v.pedidos) p.desde = b.ler('pedidos', p.id).historico?.at(-1)?.em ?? p.em; // desde quando está nesta etapa
  return Object.assign(v, { espera: espera(b, agora), ingredientes: listaDeIngredientes(b, faltas, agora), rotina: rotinaDeHoje(b, agora) });
}
export function faxinaCozinha(b, agora) {
  const dia = diaDeTrabalho(agora), velho = diaDeTrabalho(agora - 7 * 24 * H);
  for (const f of b.todos('faltas')) if (f.dia !== dia) b.apagar('faltas', f.id);
  for (const r of b.todos('rotinas')) if (r.id < velho) b.apagar('rotinas', r.id);
}
