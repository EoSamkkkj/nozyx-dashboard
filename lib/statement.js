// Leitor de extrato bancário (texto tirado do PDF). Funciona com o formato da maioria dos bancos:
// cada lançamento numa linha com data (ou abaixo de um cabeçalho de data), descrição e valor.
import { caixinhaKind, guessCategory } from './model.js';

const MONTHS = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const MONEY = /(?:([+-])\s*)?(?:R\$\s*)?(-)?\s*(\d{1,3}(?:\.\d{3})*,\d{2})(?!\d)/g;
const pad = (n) => String(n).padStart(2, '0');

const IN_WORDS = /recebid|recebiment|entrada|cr[eé]dito|estorno|devolu[cç]|dep[oó]sito|rendimento|reembolso|cashback/i;
const OUT_WORDS = /enviad|pagamento|pagto|compra|d[eé]bito|sa[ií]da|tarifa|aplica[cç]|saque|boleto|fatura|transfer[eê]ncia enviada|pix enviado|recarga|assinatura/i;
const SKIP = /^(entradas|sa[ií]das|rendimentos do per[ií]odo|data descri)\b|saldo|total de|^total|resumo|per[ií]odo|extrato|ag[eê]ncia|conta corrente|p[aá]gina|cpf|cnpj:|ouvidoria|sac\b|limite/i;

function findDate(line, year) {
  let m = line.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return { date: `${y}-${pad(m[2])}-${pad(m[1])}`, text: m[0] };
  }
  m = line.match(/\b(\d{1,2})\s*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?(?:\s*(?:de\s+)?(\d{4}))?\b/i);
  if (m) {
    const y = m[3] ? Number(m[3]) : year;
    return { date: `${y}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}`, text: m[0] };
  }
  m = line.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?=\s|$)/);
  if (m && Number(m[2]) <= 12) return { date: `${year}-${pad(m[2])}-${pad(m[1])}`, text: m[0].trim() };
  return null;
}

const toCents = (s) => Math.round(Number(s.replace(/\./g, '').replace(',', '.')) * 100);

/** Ano mais citado no texto (para datas sem ano, tipo "05/11"). */
function guessYear(lines, fallback) {
  const count = {};
  for (const l of lines) for (const m of l.matchAll(/\b(20\d{2})\b/g)) count[m[1]] = (count[m[1]] || 0) + 1;
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return best ? Number(best[0]) : fallback;
}

const HAS_MONEY = /\d{1,3}(?:\.\d{3})*,\d{2}/;
const HAS_DATE = /\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b/;

/**
 * Bancos como o Mercado Pago quebram a descrição em linhas acima e abaixo da linha do valor.
 * Com a posição (y) de cada linha, junta cada pedaço solto ao lançamento mais próximo da mesma página.
 */
function mergeWrapped(lines) {
  if (!lines.length || typeof lines[0] === 'string') return lines.map(String);
  // número de página ("10/11") não é data nem descrição
  lines = lines.filter((l) => !/^\d{1,3}\s*\/\s*\d{1,3}$/.test(l.text.trim()));
  const isValue = (l) => HAS_MONEY.test(l.text) && HAS_DATE.test(l.text);
  const values = lines.filter(isValue);
  const extra = new Map(values.map((v) => [v, { prev: [], above: [], below: [] }]));
  const loose = new Set();
  const lowest = {}; // y do último lançamento de cada página
  for (const v of values) lowest[v.page] = Math.min(lowest[v.page] ?? Infinity, v.y);
  for (const l of lines) {
    if (isValue(l) || HAS_MONEY.test(l.text) || SKIP.test(l.text)) continue;
    let best = null;
    for (const v of values) {
      if (v.page !== l.page) continue;
      const dist = Math.abs(v.y - l.y);
      if (dist <= 16 && (!best || dist < best.dist)) best = { v, dist };
    }
    if (best) {
      extra.get(best.v)[l.y > best.v.y ? 'above' : 'below'].push(l);
      loose.add(l);
      continue;
    }
    // descrição no pé da página cujo valor ficou no topo da página seguinte
    if (l.y < (lowest[l.page] ?? -Infinity)) {
      const next = values.find((v) => v.page === l.page + 1);
      if (next) { extra.get(next).prev.push(l); loose.add(l); }
    }
  }
  const out = [];
  for (const l of lines) {
    if (loose.has(l)) continue;
    const e = extra.get(l);
    if (!e) { out.push(l.text); continue; }
    const d = l.text.match(HAS_DATE);
    const before = [...e.prev.map((x) => x.text), ...e.above.sort((a, b) => b.y - a.y).map((x) => x.text)].join(' ');
    const after = e.below.sort((a, b) => b.y - a.y).map((x) => x.text).join(' ');
    // data primeiro, depois a descrição na ordem de leitura (acima, mesma linha, abaixo)
    out.push(`${d[0]} ${before} ${l.text.replace(d[0], ' ')} ${after}`);
  }
  return out;
}

/** Nome do dono da conta (2ª linha do extrato, logo abaixo do título), para achar Pix entre contas dele. */
function ownerName(lines) {
  const i = lines.findIndex((l) => /extrato/i.test(l));
  const cand = lines[i + 1] || '';
  return i >= 0 && /^[A-Za-zÀ-ÿ ]{6,60}$/.test(cand.trim()) && cand.trim().split(/\s+/).length >= 2 ? cand.trim() : '';
}
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');

/**
 * Recebe as linhas do extrato e devolve os lançamentos.
 * type: 'in' (entrou), 'out' (saiu) ou '?' quando não deu para saber (o Sam escolhe na revisão).
 */
export function parseBankLines(input, fallbackYear = new Date().getFullYear()) {
  const lines = mergeWrapped(input);
  const year = guessYear(lines, fallbackYear);
  const owner = norm(ownerName(lines));
  const rows = [];
  let current = null;
  let saldoFinal = null;
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const d = findDate(line, year);
    // linhas de cabeçalho/resumo ("Período: 01-11 a 30-11", "Saldo inicial") não mudam a data corrente
    if (d && !/per[ií]odo|extrato|\d\s+(a|at[eé])\s+\d/i.test(line)) current = d.date;
    const amounts = [...line.matchAll(MONEY)];
    if (/saldo (final|atual|em)|saldo dispon[ií]vel|saldo do dia/i.test(line) && amounts.length) {
      const last = amounts[amounts.length - 1];
      saldoFinal = { date: current, value: toCents(last[3]) * (last[1] === '-' || last[2] ? -1 : 1) };
    }
    if (!amounts.length || !current || SKIP.test(line)) continue;
    const a = amounts[0]; // a 1ª quantia é o valor; a 2ª (se houver) costuma ser o saldo
    const amount = toCents(a[3]);
    if (!amount) continue;
    let desc = line;
    if (d) desc = desc.replace(d.text, ' ');
    for (const m of amounts) desc = desc.replace(m[0], ' ');
    desc = desc.replace(/\b\d{8,}\b/g, ' ') // "ID da operação" do Mercado Pago
      .replace(/R\$/g, ' ').replace(/[|•·]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s:—–-]+|[\s:—–-]+$/g, '').trim();
    if (desc.length < 3) continue;
    const neg = a[1] === '-' || Boolean(a[2]);
    const pos = a[1] === '+';
    const type = neg ? 'out' : pos ? 'in' : IN_WORDS.test(desc) && !/enviad/i.test(desc) ? 'in' : OUT_WORDS.test(desc) ? 'out' : '?';
    // sem sinal e sem palavra-chave: quase sempre é gasto, mas fica marcado para o Sam conferir
    const category = guessCategory(desc);
    if (category === 'Caixinha') {
      // guardar/tirar da caixinha não é entrada nem gasto: vai para o grupo Caixinha
      rows.push({ date: current, amount, type: 'cx', kind: caixinhaKind(desc, neg ? 'out' : pos ? 'in' : type), desc: desc.slice(0, 140), category });
      continue;
    }
    // Pix do dono para ele mesmo (entre as contas dele) não é cliente nem gasto: vem desmarcado
    const self = Boolean(owner) && norm(desc).includes(owner);
    rows.push({ date: current, amount, type: type === '?' ? 'out' : type, unsure: type === '?', self, desc: desc.slice(0, 140), category });
  }
  return { rows, saldoFinal, year };
}
