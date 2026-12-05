import { brDate, computeSale, diffDays, money, summary, weekSummary } from './model';

export const CHARGE_DAYS = 7;

/** Mensagens do fim do dia: resumo das vendas e, se houver, cobranças atrasadas. */
export function dailyMessages(data, today) {
  const s = summary(data, today, today);
  const msgs = [];
  const head = s.received || s.count
    ? `Entrou ${money(s.received)}${s.count ? ` · fechou ${s.count} venda${s.count === 1 ? '' : 's'} (${money(s.sold)})` : ''}`
    : 'Nada entrou hoje';
  msgs.push({
    title: 'Resumo de hoje 📊',
    body: `${head}\nA receber: ${money(s.openTotal)}`,
    url: '/#geral',
    tag: 'resumo',
  });
  const late = data.sales.filter((x) => {
    const c = computeSale(x);
    return !c.cancelled && c.balance > 0 && diffDays(x.date, today) >= CHARGE_DAYS;
  });
  if (late.length) {
    const total = late.reduce((t, x) => t + computeSale(x).balance, 0);
    const names = late
      .slice(0, 3)
      .map((x) => data.clients.find((c) => c.id === x.clientId)?.name)
      .filter(Boolean)
      .join(', ');
    msgs.push({
      title: 'Cobrança pendente ⏰',
      body: `${late.length} venda${late.length === 1 ? '' : 's'} há mais de ${CHARGE_DAYS} dias sem pagar tudo: ${money(total)}\n${names}${late.length > 3 ? ' e outros' : ''}`,
      url: '/#vendas',
      tag: 'cobranca',
    });
  }
  // dia 1: lembrete de fechar o mês passado no Cofre
  if (today.slice(8) === '01') {
    const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const m = Number(today.slice(5, 7)) - 2;
    msgs.push({ title: 'Novo mês! 📅', body: `Hora de fechar ${MESES[(m + 12) % 12]}: suba o extrato do Mercado Pago no Cofre para ver entradas, gastos e caixinha.`, url: '/#cofre', tag: 'fechar-mes' });
  }
  // domingo: resumo da semana
  if (new Date(`${today}T12:00:00Z`).getUTCDay() === 0) {
    const w = weekSummary(data, today);
    msgs.push({
      title: 'Sua semana na Nozyx 🗓️',
      body: w.count
        ? `${money(w.sold)} em ${w.count} venda${w.count === 1 ? '' : 's'} · recebido ${money(w.received)}
Melhor dia: ${brDate(w.bestDay.date).slice(0, 5)} (${money(w.bestDay.value)}) · Melhor cliente: ${w.bestClient.name}`
        : 'Semana sem vendas. Bora virar o jogo na próxima! 💪',
      url: '/#geral',
      tag: 'semana',
    });
  }
  return msgs;
}
