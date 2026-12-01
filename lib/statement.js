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

/**
 * Recebe as linhas do extrato e devolve os lançamentos.
 * type: 'in' (entrou), 'out' (saiu) ou '?' quando não deu para saber (o Sam escolhe na revisão).
 */
export function parseBankLines(lines, fallbackYear = new Date().getFullYear()) {
  const year = guessYear(lines, fallbackYear);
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
    rows.push({ date: current, amount, type: type === '?' ? 'out' : type, unsure: type === '?', desc: desc.slice(0, 140), category });
  }
  return { rows, saldoFinal, year };
}
