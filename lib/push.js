import * as webpush from 'web-push';
import { getKv, setKv } from './db';
import { LIMIT_KEYS, itemWord, caixinhas, computeSale, limitsUsage, money, outreachMessage, outreachStats, records, todaySP } from './model';

/** Lembrete de abordagens: canal próprio (som padrão, sem "ka-ching"), cor lilás e só para o dono. */
export const outreachPush = (style, count, goal, tag = 'abordagem') => ({
  ...outreachMessage(style, count, goal),
  url: '/#meta',
  tag,
  channel: 'metas',
  color: '#A98BFF',
  adminOnly: true,
});
import { fcmCount, fcmNotify } from './fcm';

// As chaves das notificações são criadas na primeira vez e guardadas no banco,
// então não é preciso configurar nada na Vercel.
async function vapid() {
  let keys = await getKv('vapid');
  if (!keys) {
    keys = webpush.generateVAPIDKeys();
    await setKv('vapid', keys);
  }
  return keys;
}

export async function publicKey() {
  return (await vapid()).publicKey;
}

const subsKey = (user) => `push:${user}`;
const list = async (user) => (await getKv(subsKey(user))) || [];

export async function subscribe(user, sub, device, role = 'admin') {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) throw new Error('Inscrição inválida.');
  const subs = (await list(user)).filter((s) => s.endpoint !== sub.endpoint);
  subs.push({ endpoint: sub.endpoint, keys: sub.keys, device: String(device || '').slice(0, 80), role: role === 'viewer' ? 'viewer' : 'admin', since: new Date().toISOString() });
  await setKv(subsKey(user), subs.slice(-20));
  return subs.length;
}

export async function unsubscribe(user, endpoint) {
  await setKv(subsKey(user), (await list(user)).filter((s) => s.endpoint !== endpoint));
}

export async function deviceCount(user) {
  return (await list(user)).length + (await fcmCount(user));
}

/** Envia para todos os aparelhos inscritos; remove os que não existem mais. */
export async function notify(user, payload) {
  const native = await fcmNotify(user, payload).catch((e) => { console.error('[fcm]', e.message); return 0; });
  return native + (await webNotify(user, payload));
}

async function webNotify(user, payload) {
  const all = await list(user);
  const subs = payload.adminOnly ? all.filter((s) => s.role !== 'viewer') : all;
  if (!subs.length) return 0;
  const keys = await vapid();
  webpush.setVapidDetails('https://nozyx-dashboard.vercel.app', keys.publicKey, keys.privateKey);
  const dead = new Set();
  let sent = 0;
  await Promise.all(
    subs.map((s) =>
      webpush
        .sendNotification(s, JSON.stringify(payload), { TTL: 60 * 60 * 24 })
        .then(() => { sent += 1; })
        .catch((e) => {
          if (e.statusCode === 404 || e.statusCode === 410) dead.add(s.endpoint);
          else console.error('[push] falha ao enviar:', e.statusCode || e.message);
        })
    )
  );
  if (dead.size) await setKv(subsKey(user), all.filter((s) => !dead.has(s.endpoint)));
  return sent;
}

/** Compara antes × depois e avisa vendas e recebimentos novos. */
export function changes(before, after) {
  const clients = new Map(after.clients.map((c) => [c.id, c.name]));
  const oldSales = new Map(before.sales.map((s) => [s.id, s]));
  const msgs = [];
  for (const s of after.sales) {
    const old = oldSales.get(s.id);
    const who = clients.get(s.clientId) || 'Cliente';
    if (!old) {
      if (s.status === 'cancelado') continue;
      const total = computeSale(s).total;
      msgs.push({
        title: 'Venda aprovada! 🎉',
        body: `Valor: ${money(total)}
${who} · ${s.planName}${s.qty > 1 || s.kind === 'arte' ? ` · ${itemWord(s.kind, s.qty)}` : ''}`,
        tag: `venda-${s.id}`,
        url: '/#vendas',
      });
      continue;
    }
    const known = new Set(old.payments.map((p) => p.id));
    for (const p of s.payments) {
      if (known.has(p.id)) continue;
      const left = computeSale(s).balance;
      msgs.push({
        title: /pix/i.test(p.method) ? 'Pix recebido! 💸' : 'Pagamento recebido! 💸',
        body: `Valor: ${money(p.amount)}
${who} · ${left ? `falta ${money(left)}` : 'venda quitada ✅'}`,
        tag: `pagamento-${p.id}`,
        url: '/#vendas',
      });
    }
  }
  // restaurar um backup não dispara uma avalanche de avisos
  if (msgs.length > 5) return [{ title: 'Nozyx · novidades 🚀', body: `${msgs.length} lançamentos novos no painel.`, tag: 'lote' }];
  // recorde: só quando esta mudança fez passar a melhor marca de antes
  const today = todaySP();
  const was = records(before, today);
  const now = records(after, today);
  if (now.bestMonth > 0 && now.monthSold > now.bestMonth && was.monthSold <= now.bestMonth) {
    msgs.push({ title: 'Novo recorde! 🏆', body: `Melhor mês da Nozyx: ${money(now.monthSold)} (antes: ${money(now.bestMonth)})`, tag: 'recorde-mes', url: '/#geral', sound: 'recorde' });
  } else if (now.bestDay > 0 && now.todaySold > now.bestDay && was.todaySold <= now.bestDay) {
    msgs.push({ title: 'Novo recorde! 🏆', body: `Melhor dia da Nozyx: ${money(now.todaySold)} hoje (antes: ${money(now.bestDay)})`, tag: 'recorde-dia', url: '/#geral', sound: 'recorde' });
  }
  // limites do mês: avisa ao passar de 80% e de 100%
  const ym = today.slice(0, 7);
  const ub = limitsUsage(before, ym);
  const ua = limitsUsage(after, ym);
  for (const k of LIMIT_KEYS) {
    const { limit, used, name, icon } = ua[k];
    if (!limit) continue;
    const old = ub[k].used;
    if (used > limit && old <= limit) {
      msgs.push({ title: `Limite estourado ${icon}`, body: `${name}: ${money(used)} de ${money(limit)} neste mês (passou ${money(used - limit)})`, tag: `limite-${k}`, url: '/#cofre' });
    } else if (used >= limit * 0.8 && old < limit * 0.8) {
      msgs.push({ title: `Atenção ao limite ${icon}`, body: `${name}: já foi ${Math.round((used / limit) * 100)}% do limite (${money(used)} de ${money(limit)})`, tag: `limite-${k}`, url: '/#cofre' });
    }
  }
  // meta de abordagens do dia batida
  const ob = outreachStats(before, today, 1);
  const oa = outreachStats(after, today, 1);
  if (oa.goal && oa.count >= oa.goal && ob.count < oa.goal) {
    msgs.push({ title: 'Meta de abordagens batida ✅', body: `${oa.count} cliente${oa.count === 1 ? '' : 's'} abordado${oa.count === 1 ? '' : 's'} hoje${oa.streak > 1 ? ` · ${oa.streak} dias seguidos 🔥` : ''}`, url: '/#meta', tag: 'abordagem', channel: 'metas', color: '#A98BFF', adminOnly: true });
  }
  // caixinha que bateu a meta
  const cb = new Map(caixinhas(before).map((c) => [c.name.toLowerCase(), c]));
  for (const c of caixinhas(after)) {
    if (c.done && !cb.get(c.name.toLowerCase())?.done) {
      msgs.push({ title: 'Caixinha completa! 🎯', body: `${c.name}: ${money(c.total)} guardados, meta de ${money(c.goal)} batida 🐷`, tag: `caixinha-${c.name}`, url: '/#cofre', sound: 'recorde' });
    }
  }
  return msgs;
}
