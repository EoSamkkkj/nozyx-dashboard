'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { OUTREACH_HOURS, brDate, outreachMessage, outreachStats, todaySP } from '@/lib/model';
import { CountUp } from './Intro';
import { Field, Icon } from './ui';
import { success } from './sfx';

const STYLE_NAME = { a: 'Minimalista', b: 'Motivacional', c: 'Barra de progresso' };

/** Abordagens: meta diária de clientes abordados, +1 rápido, gráfico e lembretes. */
export default function Abordagens({ data, commit, readOnly, notify }) {
  const today = todaySP();
  const [span, setSpan] = useState(14);
  const st = useMemo(() => outreachStats(data, today, span), [data, today, span]);
  const o = data.outreach;
  const [pending, setPending] = useState(0);
  const timer = useRef(null);
  const count = Math.max(0, st.count + pending);
  const pct = st.goal ? Math.min(100, Math.round((count / st.goal) * 100)) : 0;
  const done = st.goal > 0 && count >= st.goal;

  // vários toques seguidos viram um só salvamento (evita conflito no banco)
  useEffect(() => {
    if (!pending) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const delta = pending;
      setPending(0);
      await commit((d) => {
        const cur = d.outreach.days[today] || 0;
        const next = Math.max(0, cur + delta);
        if (next) d.outreach.days[today] = next; else delete d.outreach.days[today];
      });
    }, 700);
    return () => clearTimeout(timer.current);
  }, [pending, commit, today]);

  const add = (n) => {
    if (readOnly) return;
    if (n < 0 && count === 0) return;
    const before = count;
    setPending((p) => p + n);
    if (n > 0 && st.goal && before < st.goal && before + n >= st.goal) {
      success();
      notify?.('Meta de abordagens batida! 🎯');
    }
  };

  return (
    <>
      <section className={`meta-hero${done ? ' done' : ''}`}>
        <p className="meta-label">Abordagens de hoje</p>
        <div className="meta-main">
          <div className="meta-ring" style={{ '--p': pct }}>
            <div>
              <b><CountUp value={count} format={String} /></b>
              <span>{st.goal ? `de ${st.goal}` : 'sem meta'}</span>
            </div>
          </div>
          <div className="meta-side">
            <p className="meta-left">
              {!st.goal ? 'Defina a meta diária lá embaixo.' : done ? 'Meta batida! 🎯' : `Falta${st.goal - count === 1 ? '' : 'm'} ${st.goal - count} cliente${st.goal - count === 1 ? '' : 's'}`}
            </p>
            {!readOnly && (
              <div className="meta-btns">
                <button className="meta-plus" onClick={() => add(1)} aria-label="Marcar uma abordagem">+1</button>
                <button className="btn sm ghost" onClick={() => add(-1)} disabled={count === 0}>Desfazer</button>
              </div>
            )}
          </div>
        </div>
        <div className="meta-stats">
          <div><span>🔥 Sequência</span><b>{st.streak} dia{st.streak === 1 ? '' : 's'}</b></div>
          <div><span>Semana</span><b>{st.week + pending}</b></div>
          <div><span>Mês</span><b>{st.month + pending}</b></div>
        </div>
      </section>

      <div className="card">
        <div className="card-title meta-chart-head">
          <h2>Abordagens por dia</h2>
          <div className="seg">
            {[7, 14, 30].map((n) => <button key={n} className={span === n ? 'on' : ''} onClick={() => setSpan(n)}>{n} dias</button>)}
          </div>
        </div>
        <OutreachChart series={st.series.map((s) => (s.date === today ? { ...s, value: count } : s))} goal={st.goal} />
        <p className="faint" style={{ marginTop: 8, fontSize: 12.5 }}>
          {st.goal ? `Meta batida em ${st.hit} de ${span} dias · ` : ''}melhor dia: {st.best} abordage{st.best === 1 ? 'm' : 'ns'}
        </p>
      </div>

      {!readOnly && <OutreachSettings o={o} commit={commit} notify={notify} />}
    </>
  );
}

/** Gráfico que sobe e desce: abordagens de cada dia e a linha da meta. */
function OutreachChart({ series, goal }) {
  const [tip, setTip] = useState(null);
  const W = 600, H = 190, P = 24;
  const max = Math.max(goal || 0, ...series.map((s) => s.value), 1) * 1.15;
  const x = (i) => P + (i / Math.max(1, series.length - 1)) * (W - P * 2);
  const y = (v) => H - P - (v / max) * (H - P * 2);
  const pts = series.map((s, i) => [x(i), y(s.value)]);
  const line = pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join(' ');
  return (
    <div className="meta-chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onMouseLeave={() => setTip(null)}>
        <defs>
          <linearGradient id="meta-g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#A98BFF" stopOpacity=".45" />
            <stop offset="1" stopColor="#A98BFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        {goal > 0 && <line x1={P} x2={W - P} y1={y(goal)} y2={y(goal)} className="meta-goal" />}
        <path d={`${line} L${x(series.length - 1)} ${H - P} L${P} ${H - P} Z`} fill="url(#meta-g)" />
        <path d={line} fill="none" stroke="#C9B6FF" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {pts.map(([a, b], i) => (
          <circle key={i} cx={a} cy={b} r={tip === i ? 6 : 4} className={goal && series[i].value >= goal ? 'hit' : ''}
            onMouseEnter={() => setTip(i)} onClick={() => setTip(i)} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {tip != null && <div className="meta-tip">{brDate(series[tip].date).slice(0, 5)} · <b>{series[tip].value}</b>{goal ? ` / ${goal}` : ''}</div>}
      <div className="meta-axis"><span>{brDate(series[0].date).slice(0, 5)}</span>{goal > 0 && <span className="g">— meta {goal}</span>}<span>hoje</span></div>
    </div>
  );
}

function OutreachSettings({ o, commit, notify }) {
  const [goal, setGoal] = useState(o.goal ? String(o.goal) : '');
  const [busy, setBusy] = useState('');

  const save = (mutate, msg) => commit((d) => { mutate(d.outreach); }, msg);
  const saveGoal = (e) => {
    e.preventDefault();
    const n = Math.round(Number(goal));
    if (!Number.isFinite(n) || n < 0 || n > 500) return notify?.('Meta inválida: use um número de 0 a 500.');
    save((x) => { x.goal = n; }, n ? `Meta diária: ${n} abordagens.` : 'Meta desligada.');
  };
  const toggleHour = (h) => save((x) => { x.times = x.times.includes(h) ? x.times.filter((t) => t !== h) : [...x.times, h].sort((p, q) => p - q); });
  const pick = (s) => save((x) => { x.style = s; }, `Modelo “${STYLE_NAME[s]}” escolhido.`);
  async function test(s) {
    setBusy(s);
    const r = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'test-abordagem', style: s }) }).then((x) => x.json()).catch(() => ({}));
    setBusy('');
    notify?.(r.sent ? 'Exemplo enviado para o seu celular.' : 'Nenhum aparelho recebeu. Ative as notificações em Ajustes.');
  }

  return (
    <div className="card stack" style={{ marginTop: 14 }}>
      <h2>Meta e lembretes</h2>
      <form className="row" onSubmit={saveGoal} style={{ alignItems: 'flex-end' }}>
        <Field label="Meta diária de abordagens" style={{ flex: 1 }}>
          <input inputMode="numeric" value={goal} onChange={(e) => setGoal(e.target.value.replace(/\D/g, ''))} placeholder="Ex.: 10" />
        </Field>
        <button className="btn primary">Salvar</button>
      </form>

      <div className="field">
        <span>Horários do lembrete <small className="faint">(só se ainda faltar abordagem)</small></span>
        <div className="chips-pick">
          {OUTREACH_HOURS.map((h) => (
            <button type="button" key={h} className={o.times.includes(h) ? 'on' : ''} onClick={() => toggleHour(h)}>{h}h</button>
          ))}
        </div>
        <span className="hint">Os lembretes vão só para os seus aparelhos, nunca para o acesso só visualizar.</span>
      </div>

      <div className="field">
        <span>Modelo da notificação</span>
        <div className="notif-models">
          {['a', 'b', 'c'].map((s) => {
            const m = outreachMessage(s, 1, 5);
            return (
              <div key={s} className={`notif-model${o.style === s ? ' on' : ''}`}>
                <div className="notif-card">
                  <span className="notif-ic"><Icon name="alvo" size={14} /></span>
                  <div>
                    <p className="notif-app">Nozyx · agora</p>
                    <b>{m.title}</b>
                    <p>{m.body}</p>
                  </div>
                </div>
                <div className="spread" style={{ marginTop: 8 }}>
                  <span className="faint" style={{ fontSize: 12.5 }}>{STYLE_NAME[s]}</span>
                  <div className="row" style={{ gap: 6 }}>
                    <button type="button" className="btn sm ghost" onClick={() => test(s)} disabled={busy === s}>{busy === s ? 'Enviando…' : 'Testar'}</button>
                    <button type="button" className={`btn sm${o.style === s ? ' primary' : ''}`} onClick={() => pick(s)}>{o.style === s ? 'Escolhido' : 'Usar este'}</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
