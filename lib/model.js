// Regras de negócio do painel: formato dos dados, cálculos e períodos.
// Usado no navegador e no servidor. Valores em centavos (inteiros).

export const TZ = 'America/Sao_Paulo';

export const STATUS = { iniciar: 'A iniciar', producao: 'Em produção', entregue: 'Entregue', cancelado: 'Cancelado' };
export const FIN = { nao: 'Não pago', parcial: 'Parcialmente pago', pago: 'Pago' };
export const METHODS = ['Pix', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Boleto', 'Outro'];
export const CUSTOM = 'Personalizado';

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);

export function emptyData() {
  return {
    version: 1,
    rev: 0,
    settings: { name: 'Nozyx', accent: '#4A98FF', monthlyGoal: 0, dailyGoal: 0 },
    // os nomes vêm prontos, mas o preço fica em branco até o Sam definir
    plans: ['Express', 'Essencial', 'Intermediário', 'Exclusivo'].map((name, i) => ({
      id: `plano${i + 1}`, name, description: '', price: null,
    })),
    clients: [],
    sales: [],
    expenses: [],
    outreach: { goal: 0, times: [12, 18, 21], style: 'b', days: {} },
  };
}

const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v, min = 0) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min ? n : min;
};
const id = (v) => (typeof v === 'string' && v ? v.slice(0, 40) : uid());
export const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** Garante o formato esperado (dados salvos, backup restaurado) e descarta o resto. */
export function normalize(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = emptyData();
  const s = r.settings || {};
  d.settings = {
    name: str(s.name, 60).trim() || 'Nozyx',
    accent: /^#[0-9a-fA-F]{6}$/.test(s.accent) ? s.accent : '#4A98FF',
    monthlyGoal: int(s.monthlyGoal),
    dailyGoal: int(s.dailyGoal),
    limits: { trafego: int(s.limits?.trafego), ferramentas: int(s.limits?.ferramentas), diadia: int(s.limits?.diadia) },
  };
  if (Array.isArray(r.plans)) {
    d.plans = r.plans
      .filter((p) => p && str(p.name).trim())
      .map((p) => ({
        id: id(p.id),
        name: str(p.name, 80).trim(),
        description: str(p.description, 400),
        price: p.price == null || p.price === '' ? null : int(p.price),
        kind: p.kind === 'arte' ? 'arte' : 'video',
      }));
  }
  d.clients = arr(r.clients)
    .filter((c) => c && str(c.name).trim())
    .map((c) => ({ id: id(c.id), name: str(c.name, 120).trim(), contact: str(c.contact, 120), notes: str(c.notes, 1000) }));
  const clientIds = new Set(d.clients.map((c) => c.id));
  d.sales = arr(r.sales)
    .filter((x) => x && isDate(x.date) && clientIds.has(x.clientId))
    .map((x) => ({
      id: id(x.id),
      clientId: x.clientId,
      description: str(x.description, 200),
      date: x.date,
      planId: typeof x.planId === 'string' && x.planId ? x.planId : null,
      planName: str(x.planName, 80) || CUSTOM,
      qty: int(x.qty, 1),
      kind: x.kind === 'arte' ? 'arte' : 'video',
      mode: x.mode === 'package' ? 'package' : 'unit',
      unitPrice: int(x.unitPrice),
      packageTotal: int(x.packageTotal),
      addition: int(x.addition),
      additionReason: str(x.additionReason, 200),
      discount: int(x.discount),
      discountReason: str(x.discountReason, 200),
      status: STATUS[x.status] ? x.status : 'iniciar',
      notes: str(x.notes, 2000),
      origin: ORIGINS.includes(x.origin) ? x.origin : '',
      payments: arr(x.payments)
        .filter((p) => p && isDate(p.date) && int(p.amount) > 0)
        .map((p) => ({ id: id(p.id), amount: int(p.amount), date: p.date, method: str(p.method, 40) || 'Pix', note: str(p.note, 300) })),
      createdAt: str(x.createdAt, 40),
    }));
  d.expenses = arr(r.expenses)
    .filter((x) => x && isDate(x.date) && int(x.amount) > 0)
    .map((x) => ({
      id: id(x.id),
      date: x.date,
      amount: int(x.amount),
      category: normalizeCategory(x.category),
      kind: normalizeCategory(x.category) === 'Caixinha' ? (x.kind === 'resgate' ? 'resgate' : 'deposito') : undefined,
      note: str(x.note, 200),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  d.incomes = arr(r.incomes)
    .filter((x) => x && isDate(x.date) && int(x.amount) > 0)
    .map((x) => ({ id: id(x.id), date: x.date, amount: int(x.amount), note: str(x.note, 200) }))
    .sort((a, b) => b.date.localeCompare(a.date));
  d.balances = arr(r.balances)
    .filter((x) => x && /^\d{4}-\d{2}$/.test(x.month))
    .map((x) => ({ id: id(x.id), month: x.month, account: Number.isFinite(Number(x.account)) ? Math.round(Number(x.account)) : null, invested: x.invested == null || x.invested === '' ? null : int(x.invested), note: str(x.note, 1000), savedAt: str(x.savedAt, 40) }))
    .sort((a, b) => b.month.localeCompare(a.month));
  d.outreach = normalizeOutreach(r.outreach);
  d.savings = arr(r.savings)
    .filter((x) => x && str(x.name).trim())
    .map((x) => ({ id: id(x.id), name: str(x.name, 60).trim(), goal: int(x.goal), start: int(x.start) }));
  d.rev = int(r.rev);
  return d;
}

/* ---------- valores ---------- */

/** Pacote: o total negociado vale para todos os vídeos, sem multiplicar. */
export const saleBase = (s) => (s.mode === 'package' ? s.packageTotal : s.qty * s.unitPrice);

export function computeSale(s) {
  const base = saleBase(s);
  const total = Math.max(0, base + s.addition - s.discount);
  const received = s.payments.reduce((t, p) => t + p.amount, 0);
  const cancelled = s.status === 'cancelado';
  const balance = cancelled ? 0 : Math.max(0, total - received);
  const fin = received <= 0 ? 'nao' : received >= total ? 'pago' : 'parcial';
  return { base, total, received, balance, fin, cancelled, review: cancelled && received > 0 };
}

/** Retorna a mensagem de erro, ou '' se a venda está ok. */
export function validateSale(s) {
  if (!s.clientId) return 'Escolha ou cadastre o cliente.';
  if (!isDate(s.date)) return 'Informe a data da venda.';
  if (!(s.qty >= 1)) return 'A quantidade precisa ser pelo menos 1.';
  for (const v of [s.unitPrice, s.packageTotal, s.addition, s.discount]) {
    if (Number.isNaN(v)) return 'Algum valor está em formato inválido. Use, por exemplo, 250 ou 250,50.';
    if (v < 0) return 'Os valores não podem ser negativos.';
  }
  const base = saleBase(s);
  if (s.discount > base + s.addition) return `O desconto (${money(s.discount)}) é maior que o valor da venda (${money(base + s.addition)}).`;
  const { total, received } = computeSale(s);
  if (s.status !== 'cancelado' && received > total) {
    return `Esta venda já tem ${money(received)} recebidos, mais que o novo total de ${money(total)}. Ajuste o valor ou apague um recebimento antes.`;
  }
  return '';
}

/** Retorna a mensagem de erro do recebimento, ou ''. */
export function validatePayment(sale, amount, date) {
  if (Number.isNaN(amount)) return 'Valor inválido. Use, por exemplo, 125 ou 125,50.';
  if (!(amount > 0)) return 'O valor recebido precisa ser maior que zero.';
  if (!isDate(date)) return 'Informe a data em que o dinheiro entrou.';
  const c = computeSale(sale);
  if (c.cancelled) return 'Esta venda está cancelada. Reative a venda antes de registrar um recebimento.';
  if (c.balance === 0) return 'Esta venda já está paga. Se o cliente pagou um extra, adicione um acréscimo na venda primeiro.';
  if (amount > c.balance) {
    return `O saldo desta venda é ${money(c.balance)}, e você informou ${money(amount)}. Se o valor combinado aumentou, edite a venda e adicione um acréscimo.`;
  }
  return '';
}

/* ---------- formatos ---------- */

export const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "1.234,56", "250", "250.5", "R$ 99" → centavos. Vazio vira 0; texto inválido vira NaN. */
export function parseMoney(v) {
  let s = String(v ?? '').trim().replace(/R\$|\s/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}

/** Centavos → texto para o campo ("250" ou "250,50"). */
export const moneyInput = (c) => (c == null ? '' : c % 100 ? (c / 100).toFixed(2).replace('.', ',') : String(c / 100));

export const brDate = (s) => (s ? s.split('-').reverse().join('/') : '');

/* ---------- datas (sempre no fuso de São Paulo) ---------- */

export function todaySP(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

const noon = (s) => Date.parse(`${s}T12:00:00Z`);
export function addDays(s, n) {
  const d = new Date(noon(s));
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const diffDays = (a, b) => Math.round((noon(b) - noon(a)) / 864e5);

export const PERIODS = [
  ['hoje', 'Hoje'],
  ['ontem', 'Ontem'],
  ['mes', 'Este mês'],
  ['mesant', 'Mês passado'],
  ['7', '7 dias'],
  ['30', '30 dias'],
  ['60', '60 dias'],
  ['tudo', 'Tudo'],
  ['custom', 'Datas'],
];

/** Períodos móveis incluem hoje: "últimos 7 dias" = hoje e os 6 anteriores. */
export function periodRange(key, data, today = todaySP(), custom = {}) {
  if (key === 'hoje') return [today, today];
  if (key === 'ontem') { const y = addDays(today, -1); return [y, y]; }
  if (key === 'mes') return [`${today.slice(0, 7)}-01`, today];
  if (key === 'mesant') {
    const end = addDays(`${today.slice(0, 7)}-01`, -1);
    return [`${end.slice(0, 7)}-01`, end];
  }
  if (['7', '30', '60'].includes(key)) return [addDays(today, -(Number(key) - 1)), today];
  if (key === 'custom') {
    const a = isDate(custom.from) ? custom.from : today;
    const b = isDate(custom.to) ? custom.to : today;
    return a <= b ? [a, b] : [b, a];
  }
  let first = today;
  let last = today;
  for (const s of data.sales) {
    if (s.date < first) first = s.date;
    if (s.date > last) last = s.date;
    for (const p of s.payments) {
      if (p.date < first) first = p.date;
      if (p.date > last) last = p.date;
    }
  }
  return [first, last];
}

const within = (d, a, b) => d >= a && d <= b;

/* ---------- indicadores ---------- */

export function summary(data, a, b) {
  let sold = 0, received = 0, pending = 0, count = 0, videos = 0, artes = 0, openTotal = 0;
  const byPlan = new Map();
  for (const s of data.sales) {
    const c = computeSale(s);
    openTotal += c.balance;
    for (const p of s.payments) if (within(p.date, a, b)) received += p.amount;
    if (c.cancelled || !within(s.date, a, b)) continue;
    sold += c.total;
    pending += c.balance;
    count += 1;
    if (s.kind === 'arte') artes += s.qty; else videos += s.qty;
    const k = s.planName || CUSTOM;
    const row = byPlan.get(k) || { name: k, value: 0, count: 0 };
    row.value += c.total;
    row.count += 1;
    byPlan.set(k, row);
  }
  return {
    sold, received, pending, count, videos, artes, openTotal,
    ticket: count ? Math.round(sold / count) : 0,
    byPlan: [...byPlan.values()].sort((x, y) => y.value - x.value),
    review: data.sales.filter((s) => computeSale(s).review),
  };
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Vendido × recebido ao longo do período; dias sem movimento ficam com zero. */
export function series(data, a, b) {
  const span = diffDays(a, b) + 1;
  const unit = span <= 62 ? 'dia' : span <= 210 ? 'semana' : 'mês';
  const [y0, m0] = a.split('-').map(Number);
  const buckets = [];
  if (unit === 'mês') {
    const [y1, m1] = b.split('-').map(Number);
    for (let i = 0; i <= (y1 - y0) * 12 + (m1 - m0); i++) {
      const m = (m0 - 1 + i) % 12;
      const y = y0 + Math.floor((m0 - 1 + i) / 12);
      buckets.push({ label: `${MONTHS[m]}/${String(y).slice(2)}`, sold: 0, received: 0 });
    }
  } else {
    const step = unit === 'dia' ? 1 : 7;
    for (let i = 0; i < span; i += step) {
      const d = addDays(a, i);
      buckets.push({ label: `${d.slice(8)}/${d.slice(5, 7)}`, from: d, sold: 0, received: 0 });
    }
  }
  const index = (d) => {
    if (unit === 'mês') {
      const [y, m] = d.split('-').map(Number);
      return (y - y0) * 12 + (m - m0);
    }
    return Math.floor(diffDays(a, d) / (unit === 'dia' ? 1 : 7));
  };
  for (const s of data.sales) {
    const c = computeSale(s);
    if (!c.cancelled && within(s.date, a, b)) buckets[index(s.date)].sold += c.total;
    for (const p of s.payments) if (within(p.date, a, b)) buckets[index(p.date)].received += p.amount;
  }
  return { unit, buckets };
}

/** Meta do mês atual, pela data da venda. */
export function goalProgress(data, today = todaySP()) {
  const goal = data.settings.monthlyGoal;
  // a meta conta o que entrou de verdade (recebido), não o valor fechado das vendas
  const { received: sold } = summary(data, `${today.slice(0, 7)}-01`, today);
  return {
    goal, sold,
    missing: Math.max(0, goal - sold),
    extra: Math.max(0, sold - goal),
    pct: goal ? Math.round((sold / goal) * 100) : 0,
  };
}

/**
 * Vendido acumulado dia a dia no mês atual, ao lado do mês anterior,
 * para ver se o mês está à frente ou atrás.
 */
export function monthRace(data, today = todaySP()) {
  const [y, m] = today.split('-').map(Number);
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const days = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const pad = (n) => String(n).padStart(2, '0');
  const cumulative = (yy, mm, upTo) => {
    const prefix = `${yy}-${pad(mm)}-`;
    const perDay = new Array(days(yy, mm)).fill(0);
    // o que entrou em cada dia (pagamentos), não o valor fechado da venda
    for (const s of data.sales) for (const p of s.payments) {
      if (p.date.startsWith(prefix)) perDay[Number(p.date.slice(8)) - 1] += p.amount;
    }
    let acc = 0;
    return perDay.slice(0, upTo).map((v) => (acc += v));
  };
  const day = Number(today.slice(8));
  return {
    days: days(y, m),
    today: day,
    current: cumulative(y, m, day),
    previous: cumulative(prevY, prevM, days(prevY, prevM)),
    prevLabel: MONTHS[prevM - 1],
    label: MONTHS[m - 1],
    goal: data.settings.monthlyGoal,
  };
}

export function clientTotals(data, clientId) {
  let sold = 0, received = 0, pending = 0, count = 0;
  for (const s of data.sales) {
    if (s.clientId !== clientId) continue;
    const c = computeSale(s);
    received += c.received;
    if (c.cancelled) continue;
    sold += c.total;
    pending += c.balance;
    count += 1;
  }
  return { sold, received, pending, count };
}

/* ---------- exportação ---------- */

const cell = (v) => {
  const t = String(v ?? '');
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const num = (c) => (c / 100).toFixed(2).replace('.', ',');
// ";" e vírgula decimal: abre direto no Excel em português
const csv = (rows) => '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');

export function salesCsv(data) {
  const client = new Map(data.clients.map((c) => [c.id, c.name]));
  const rows = [['Data', 'Cliente', 'Serviço', 'Plano', 'Vídeos', 'Tipo de preço', 'Preço unitário', 'Total do pacote', 'Acréscimo', 'Motivo do acréscimo', 'Desconto', 'Motivo do desconto', 'Valor final', 'Recebido', 'Saldo', 'Situação financeira', 'Status do trabalho', 'Observações']];
  for (const s of [...data.sales].sort((x, y) => x.date.localeCompare(y.date))) {
    const c = computeSale(s);
    rows.push([brDate(s.date), client.get(s.clientId), s.description, s.planName, s.qty, s.mode === 'package' ? 'Pacote' : s.kind === 'arte' ? 'Por arte' : 'Por vídeo', num(s.unitPrice), s.mode === 'package' ? num(s.packageTotal) : '', num(s.addition), s.additionReason, num(s.discount), s.discountReason, num(c.total), num(c.received), num(c.balance), FIN[c.fin], STATUS[s.status], s.notes]);
  }
  return csv(rows);
}

export function paymentsCsv(data) {
  const client = new Map(data.clients.map((c) => [c.id, c.name]));
  const rows = [['Data do recebimento', 'Valor', 'Forma de pagamento', 'Cliente', 'Serviço', 'Data da venda', 'Observação']];
  const all = data.sales.flatMap((s) => s.payments.map((p) => ({ p, s })));
  for (const { p, s } of all.sort((x, y) => x.p.date.localeCompare(y.p.date))) {
    rows.push([brDate(p.date), num(p.amount), p.method, client.get(s.clientId), s.description || s.planName, brDate(s.date), p.note]);
  }
  return csv(rows);
}

/** Melhor dia e melhor mês da história, sem contar hoje / o mês atual. */
export function records(data, today = todaySP()) {
  const byDay = new Map();
  const byMonth = new Map();
  // recordes pelo que entrou (pagamentos recebidos em cada dia/mês)
  for (const s of data.sales) for (const p of s.payments) {
    byDay.set(p.date, (byDay.get(p.date) || 0) + p.amount);
    const m = p.date.slice(0, 7);
    byMonth.set(m, (byMonth.get(m) || 0) + p.amount);
  }
  const month = today.slice(0, 7);
  let bestDay = 0, bestMonth = 0;
  for (const [d, v] of byDay) if (d !== today && v > bestDay) bestDay = v;
  for (const [m, v] of byMonth) if (m !== month && v > bestMonth) bestMonth = v;
  return { bestDay, bestMonth, todaySold: byDay.get(today) || 0, monthSold: byMonth.get(month) || 0 };
}

const FULL_MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Previsão simples: média por dia do mês até hoje × dias do mês. */
export function forecast(data, today = todaySP()) {
  const race = monthRace(data, today);
  const sold = race.current[race.current.length - 1] || 0;
  return { sold, value: race.today ? Math.round((sold / race.today) * race.days) : 0, label: FULL_MONTHS[Number(today.slice(5, 7)) - 1], daysLeft: race.days - race.today };
}

/** Ranking: quem mais comprou e quem está sumido há mais de `gap` dias. */
export function clientRanking(data, today = todaySP(), gap = 30) {
  const rows = new Map();
  for (const s of data.sales) {
    const c = computeSale(s);
    if (c.cancelled) continue;
    const r = rows.get(s.clientId) || { id: s.clientId, total: 0, count: 0, last: '' };
    r.total += c.total;
    r.count += 1;
    if (s.date > r.last) r.last = s.date;
    rows.set(s.clientId, r);
  }
  const names = new Map(data.clients.map((c) => [c.id, c]));
  const list = [...rows.values()]
    .filter((r) => names.has(r.id))
    .map((r) => ({ ...r, name: names.get(r.id).name, contact: names.get(r.id).contact, days: diffDays(r.last, today) }));
  return {
    top: [...list].sort((a, b) => b.total - a.total).slice(0, 5),
    gone: list.filter((r) => r.days > gap).sort((a, b) => b.total - a.total).slice(0, 5),
  };
}

/** De onde veio o cliente da venda. */
export const ORIGINS = ['Instagram', 'TikTok', 'WhatsApp', 'Indicação', 'YouTube', 'Cliente antigo', 'Outro'];

/** Dias seguidos com venda, contando até hoje (ou até ontem, se hoje ainda não vendeu). */
export function streak(data, today = todaySP()) {
  const days = new Set(data.sales.filter((s) => s.status !== 'cancelado').map((s) => s.date));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) { n += 1; d = addDays(d, -1); }
  return { days: n, today: days.has(today) };
}

/** Vendido por origem no período. */
export function byOrigin(data, a, b) {
  const m = new Map();
  for (const s of data.sales) {
    if (s.date < a || s.date > b) continue;
    const c = computeSale(s);
    if (c.cancelled) continue;
    const k = s.origin || 'Não informado';
    const r = m.get(k) || { name: k, value: 0, count: 0 };
    r.value += c.total;
    r.count += 1;
    m.set(k, r);
  }
  return [...m.values()].sort((x, y) => y.value - x.value);
}

/** Resumo da semana (7 dias até hoje): total, melhor dia e melhor cliente. */
export function weekSummary(data, today = todaySP()) {
  const a = addDays(today, -6);
  const s = summary(data, a, today);
  const perDay = new Map(), perClient = new Map();
  for (const x of data.sales) {
    if (x.date < a || x.date > today) continue;
    const c = computeSale(x);
    if (c.cancelled) continue;
    perDay.set(x.date, (perDay.get(x.date) || 0) + c.total);
    perClient.set(x.clientId, (perClient.get(x.clientId) || 0) + c.total);
  }
  const top = (m) => [...m.entries()].sort((p, q) => q[1] - p[1])[0];
  const bd = top(perDay), bc = top(perClient);
  return { ...s, from: a, bestDay: bd ? { date: bd[0], value: bd[1] } : null, bestClient: bc ? { name: data.clients.find((c) => c.id === bc[0])?.name || 'Cliente', value: bc[1] } : null };
}

/* ---------- Cofre: 4 grupos de saída ---------- */
// Caixinha = dinheiro guardado (não é gasto). Tráfego pago = anúncios (Facebook/Meta).
// Ferramentas = Claude, ChatGPT, Google... Dia a dia = casa, ração, mercado, Pix para pessoas.
export const CATEGORIES = ['Tráfego pago', 'Ferramentas', 'Dia a dia', 'Caixinha'];
export const GROUP_INFO = {
  'Tráfego pago': { icon: '📣', key: 'trafego', short: 'Tráfego' },
  Ferramentas: { icon: '🧰', key: 'ferramentas', short: 'Ferramentas' },
  'Dia a dia': { icon: '🏠', key: 'diadia', short: 'Dia a dia' },
  Caixinha: { icon: '🐷', key: 'caixinha', short: 'Caixinha' },
};

/** Categorias antigas (antes dos 4 grupos) caem no grupo certo. */
export function normalizeCategory(c) {
  if (CATEGORIES.includes(c)) return c;
  if (c === 'Investimento' || c === 'Reserva') return 'Caixinha';
  return 'Dia a dia';
}

const CAIXINHA = /caixinha|cofrinho|dinheiro reservado|reservad[oa]|\breserva\b|aplica[cç][aã]o|resgate|dinheiro retirado|\bcdb\b|tesouro|poupan[cç]a|investiment/i;
const RESGATE = /resgate|dinheiro retirado|retirad[oa] d[aeo]|devolvid[oa] d[aeo] (caixinha|reserva)/i;
const TRAFEGO = /facebook|facebk|\bfb\b|meta platforms|meta ads|\bmeta\b|instagram|ads manager/i;
const FERRAMENTAS = /claude|anthropic|openai|chat ?gpt|google|youtube|adobe|capcut|canva|envato|notion|figma|spotify|freepik|elevenlabs|midjourney|hostinger|vercel|dom[ií]nio|apple\.com|microsoft|netflix|dropbox/i;

/** Sugere o grupo pelo texto do lançamento (o Sam pode trocar antes de salvar). Pix para pessoa cai em Dia a dia. */
export function guessCategory(name) {
  const n = String(name || '');
  if (CAIXINHA.test(n)) return 'Caixinha';
  if (TRAFEGO.test(n)) return 'Tráfego pago';
  if (FERRAMENTAS.test(n)) return 'Ferramentas';
  return 'Dia a dia';
}

/** Movimento de caixinha: guardou (deposito) ou tirou de volta (resgate). */
export const caixinhaKind = (text, type) => (RESGATE.test(String(text || '')) || type === 'in' ? 'resgate' : 'deposito');

/** Lê uma lista colada: uma linha por gasto, "Nome — R$ 12,34" (aceita -, –, : ou tab no meio). */
export function parseStatement(text) {
  const rows = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/^[\s•*·\-–—]+/, '').trim();
    const m = line.match(/^(.*?)[\s:—–-]*(?:R\$\s*)?(-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+(?:,\d{1,2})?)\s*$/);
    if (!m) continue;
    const name = m[1].replace(/[\s:—–-]+$/, '').trim();
    const amount = Math.abs(parseMoney(m[2]));
    if (!name || !amount || Number.isNaN(amount)) continue;
    rows.push({ name: name.slice(0, 120), amount, category: guessCategory(name) });
  }
  return rows;
}

/**
 * Resumo do Cofre no período.
 * "Entrou": nos meses com extrato do banco importado, vale o extrato (data.incomes);
 * nos outros meses, os pagamentos registrados nas vendas. Assim nada conta duas vezes.
 * Caixinha não é gasto: entra como "guardou" (depósitos − resgates).
 */
export function cashSummary(data, a, b) {
  const incomes = data.incomes || [];
  const withStatement = new Set(incomes.map((x) => x.date.slice(0, 7)));
  let entrou = 0, fromStatement = 0;
  for (const x of incomes) if (x.date >= a && x.date <= b) { entrou += x.amount; fromStatement += x.amount; }
  for (const s of data.sales) for (const p of s.payments) {
    if (p.date >= a && p.date <= b && !withStatement.has(p.date.slice(0, 7))) entrou += p.amount;
  }
  const list = (data.expenses || []).filter((x) => x.date >= a && x.date <= b);
  const groups = {};
  for (const c of CATEGORIES) groups[GROUP_INFO[c].key] = { name: c, ...GROUP_INFO[c], total: 0, list: [] };
  let resgatou = 0;
  for (const x of list) {
    const g = groups[GROUP_INFO[x.category]?.key || 'diadia'];
    g.list.push(x);
    if (x.category === 'Caixinha' && x.kind === 'resgate') resgatou += x.amount;
    else g.total += x.amount;
  }
  const guardou = groups.caixinha.total - resgatou;
  const gastos = groups.trafego.total + groups.ferramentas.total + groups.diadia.total;
  return {
    entrou, gastos, guardou, resgatou, sobrou: entrou - gastos - guardou, fromStatement, groups, list,
    incomes: incomes.filter((x) => x.date >= a && x.date <= b),
  };
}

/* ---------- Lucro, limites, caixinhas com meta e Pix sem venda ---------- */
const monthEnd = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
export const monthRange = (ym) => [`${ym}-01`, monthEnd(ym)];
export const prevMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/** Lucro do período: entrou − tráfego − ferramentas. ROI: quanto entrou para cada R$ 1 de anúncio. */
export function profit(data, a, b) {
  const c = cashSummary(data, a, b);
  const trafego = c.groups.trafego.total;
  const ferramentas = c.groups.ferramentas.total;
  return { entrou: c.entrou, trafego, ferramentas, lucro: c.entrou - trafego - ferramentas, roi: trafego ? c.entrou / trafego : null };
}

export const LIMIT_KEYS = ['trafego', 'ferramentas', 'diadia'];

/** Quanto de cada limite mensal já foi usado no mês. */
export function limitsUsage(data, ym) {
  const [a, b] = monthRange(ym);
  const c = cashSummary(data, a, b);
  const lim = data.settings.limits || {};
  const out = {};
  for (const k of LIMIT_KEYS) {
    const limit = lim[k] || 0;
    const used = c.groups[k].total;
    out[k] = { name: c.groups[k].name, icon: c.groups[k].icon, limit, used, pct: limit ? Math.round((used / limit) * 100) : 0 };
  }
  return out;
}

/** Nome da caixinha a partir da descrição do extrato ("Dinheiro reservado Casa do futuro" → "Casa do futuro"). */
export function caixinhaName(note) {
  const n = String(note || '').replace(/^(dinheiro\s+(reservado|retirado)|aplica[cç][aã]o|resgate)\s*/i, '').trim();
  return n || 'Caixinha';
}

/** Cada caixinha: quanto foi guardado (líquido), meta e progresso. */
export function caixinhas(data) {
  const map = new Map();
  for (const s of data.savings || []) map.set(s.name.toLowerCase(), { name: s.name, goal: s.goal, start: s.start, net: 0, moves: 0 });
  for (const x of data.expenses || []) {
    if (x.category !== 'Caixinha') continue;
    const name = caixinhaName(x.note);
    const k = name.toLowerCase();
    const r = map.get(k) || { name, goal: 0, start: 0, net: 0, moves: 0 };
    r.net += x.kind === 'resgate' ? -x.amount : x.amount;
    r.moves += 1;
    map.set(k, r);
  }
  return [...map.values()]
    .map((r) => {
      const total = r.start + r.net;
      return { ...r, total, pct: r.goal ? Math.min(100, Math.round((total / r.goal) * 100)) : 0, done: r.goal > 0 && total >= r.goal };
    })
    .sort((p, q) => q.total - p.total);
}

const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Nome de quem mandou o Pix ("Pix recebido Fulano de Tal" → "Fulano de Tal"). */
export const pixName = (note) => String(note || '').replace(/^(transfer[eê]ncia\s+)?pix\s+recebid[oa]\s*(pelo pix)?\s*/i, '').replace(/^transfer[eê]ncia recebida( pelo pix)?\s*/i, '').trim();

/**
 * Pix recebidos (do extrato) que não batem com nenhuma venda do app:
 * nem um recebimento de mesmo valor até 3 dias antes/depois, nem uma venda do mesmo cliente na semana.
 */
export function unmatchedIncomes(data, a, b) {
  const pays = [];
  for (const s of data.sales) for (const p of s.payments) pays.push({ date: p.date, amount: p.amount, used: false });
  const names = new Map(data.clients.map((c) => [c.id, plain(c.name)]));
  const near = (d1, d2, n) => Math.abs(diffDays(d1, d2)) <= n;
  return (data.incomes || [])
    .filter((x) => x.date >= a && x.date <= b && !/rendimento/i.test(x.note))
    .filter((x) => {
      const p = pays.find((q) => !q.used && q.amount === x.amount && near(q.date, x.date, 3));
      if (p) { p.used = true; return false; }
      const who = plain(pixName(x.note));
      return !(who && data.sales.some((s) => near(s.date, x.date, 7) && (names.get(s.clientId) || '').includes(who.split(' ').slice(0, 2).join(' '))));
    })
    .map((x) => ({ ...x, who: pixName(x.note) || 'Cliente' }));
}

/* ---------- Abordagens: meta diária de clientes abordados ---------- */
export const OUTREACH_HOURS = [9, 12, 15, 18, 21];
export const OUTREACH_STYLES = ['a', 'b', 'c'];

export function normalizeOutreach(o) {
  const r = o && typeof o === 'object' ? o : {};
  const days = {};
  const keys = Object.keys(r.days || {}).filter(isDate).sort().slice(-400);
  for (const k of keys) {
    const n = int(r.days[k]);
    if (n > 0) days[k] = Math.min(n, 500);
  }
  return {
    goal: Math.min(int(r.goal), 500),
    times: Array.isArray(r.times) ? OUTREACH_HOURS.filter((h) => r.times.includes(h)) : [12, 18, 21],
    style: OUTREACH_STYLES.includes(r.style) ? r.style : 'b',
    days,
  };
}

/** Hoje, sequência de dias batidos, semana, mês e a série para o gráfico. */
export function outreachStats(data, today = todaySP(), span = 14) {
  const o = data.outreach || normalizeOutreach();
  const n = (d) => o.days[d] || 0;
  const count = n(today);
  let streak = 0;
  if (o.goal) {
    let d = count >= o.goal ? today : addDays(today, -1);
    while (n(d) >= o.goal) { streak += 1; d = addDays(d, -1); }
  }
  let week = 0;
  for (let i = 0; i < 7; i++) week += n(addDays(today, -i));
  let month = 0;
  for (const [d, v] of Object.entries(o.days)) if (d.startsWith(today.slice(0, 7))) month += v;
  const series = [];
  for (let i = span - 1; i >= 0; i--) { const d = addDays(today, -i); series.push({ date: d, value: n(d) }); }
  const hit = series.filter((s) => o.goal && s.value >= o.goal).length;
  return { goal: o.goal, count, remaining: Math.max(0, o.goal - count), streak, week, month, series, hit, best: Math.max(0, ...Object.values(o.days)) };
}

/** Texto do lembrete em cada modelo (o Sam escolhe em Abordagens). */
export function outreachMessage(style, count, goal) {
  const left = Math.max(0, goal - count);
  const pct = goal ? Math.min(100, Math.round((count / goal) * 100)) : 0;
  const bar = '▰'.repeat(Math.round(pct / 20)) + '▱'.repeat(5 - Math.round(pct / 20));
  const s = left === 1 ? '' : 's';
  if (style === 'a') return { title: `Abordagens · ${count} de ${goal}`, body: `Falta${left === 1 ? '' : 'm'} ${left} para a meta de hoje.` };
  if (style === 'c') return { title: `Meta do dia ${bar} ${pct}%`, body: `${count}/${goal} abordagens · falta${left === 1 ? '' : 'm'} ${left}` };
  return { title: `🎯 Falta${left === 1 ? '' : 'm'} ${left} abordagem${left === 1 ? '' : 'ens'}`, body: count ? `Você já falou com ${count} cliente${count === 1 ? '' : 's'} hoje. Bora completar a meta!` : `Ainda não teve abordagem hoje. Bora puxar conversa com ${goal} cliente${goal === 1 ? '' : 's'}!` };
}

/* ---------- vídeo ou arte ---------- */
export const KINDS = { video: { icon: '🎬', one: 'vídeo', many: 'vídeos' }, arte: { icon: '🎨', one: 'arte', many: 'artes' } };
/** "1 vídeo", "3 artes"… */
export const itemWord = (kind, qty) => { const k = KINDS[kind] || KINDS.video; return `${qty} ${qty === 1 ? k.one : k.many}`; };
