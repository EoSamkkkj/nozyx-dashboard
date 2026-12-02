import { NextResponse } from 'next/server';
import { USER } from '@/lib/auth';
import { getKv, loadData, setKv } from '@/lib/db';
import { notify, outreachPush } from '@/lib/push';
import { OUTREACH_HOURS, outreachStats, todaySP } from '@/lib/model';

export const dynamic = 'force-dynamic';


// Chamado pela Vercel nos horários de lembrete (9h, 12h, 15h, 18h e 21h de Brasília).
// Só avisa se o Sam ligou aquele horário, tem meta e ainda faltam abordagens. Uma vez por horário por dia.
export async function GET(req) {
  const h = Number(new URL(req.url).searchParams.get('h'));
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization') || '';
  const hour = Number(new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' }).format(new Date()));
  const ok = OUTREACH_HOURS.includes(h) && (secret ? auth === `Bearer ${secret}` : /vercel-cron/i.test(req.headers.get('user-agent') || '') && hour >= h && hour <= h + 1);
  if (!ok) return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
  const today = todaySP();
  const flag = `abord:${today}:${h}`;
  if (await getKv(flag)) return NextResponse.json({ ok: true, skipped: 'já enviado' });
  await setKv(flag, true);
  const data = await loadData(USER);
  const o = data.outreach;
  if (!o?.goal || !o.times.includes(h)) return NextResponse.json({ ok: true, skipped: 'horário desligado ou sem meta' });
  const st = outreachStats(data, today);
  if (st.remaining <= 0) return NextResponse.json({ ok: true, skipped: 'meta batida' });
  const sent = await notify(USER, outreachPush(o.style, st.count, st.goal));
  return NextResponse.json({ ok: true, sent });
}
