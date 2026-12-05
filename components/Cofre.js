'use client';

import { useMemo, useState } from 'react';
import { CATEGORIES, GROUP_INFO, LIMIT_KEYS, PERIODS, brDate, caixinhaKind, caixinhas, cashSummary, limitsUsage, money, moneyInput, monthRange, parseMoney, parseStatement, periodRange, prevMonth, todaySP, uid, unmatchedIncomes } from '@/lib/model';
import { CountUp } from './Intro';
import { Field, Icon, Modal, MoneyInput } from './ui';
import StatementImport from './StatementImport';

const CAT_ICON = Object.fromEntries(CATEGORIES.map((c) => [c, GROUP_INFO[c].icon]));
const OPTS = PERIODS.filter(([k]) => k !== 'custom');
const VIEWS = [['resumo', '📊 Resumo'], ['caixinha', '🐷 Caixinha'], ['trafego', '📣 Tráfego'], ['ferramentas', '🧰 Ferramentas'], ['diadia', '🏠 Dia a dia']];
const GROUP_TEXT = {
  trafego: 'Anúncios no Facebook / Meta: dinheiro investido para trazer cliente.',
  ferramentas: 'Claude, ChatGPT, Google e outras assinaturas de trabalho.',
  diadia: 'Casa, ração dos bichos, mercado, posto e Pix para pessoas.',
  caixinha: 'Dinheiro guardado no cofrinho. Não conta como gasto.',
};

/** Cofre: o que entrou, para onde foi (caixinha, tráfego, ferramentas, dia a dia) e o que sobrou. */
export default function Cofre({ data, commit, readOnly, newSale }) {
  const [period, setPeriod] = useState('mes');
  const [view, setView] = useState('resumo');
  const [form, setForm] = useState(false);
  const [paste, setPaste] = useState(false);
  const [pdf, setPdf] = useState(false);
  const today = todaySP();
  const [a, b] = periodRange(period, data, today);
  const c = useMemo(() => cashSummary(data, a, b), [data, a, b]);
  const bal = (data.balances || []).find((x) => x.month <= b.slice(0, 7));
  const [limits, setLimits] = useState(false);
  const [goalFor, setGoalFor] = useState(null);
  // comparação e limites só fazem sentido olhando um mês inteiro
  const monthView = period === 'mes' || period === 'mesant' ? b.slice(0, 7) : null;
  const usage = useMemo(() => (monthView ? limitsUsage(data, monthView) : null), [data, monthView]);
  const cmp = useMemo(() => {
    if (!monthView) return null;
    const [pa, pb] = monthRange(prevMonth(monthView));
    const p = cashSummary(data, pa, pb);
    return p.entrou || p.gastos || p.guardou ? p : null;
  }, [data, monthView]);
  const pix = useMemo(() => (readOnly ? [] : unmatchedIncomes(data, a, b)), [data, a, b, readOnly]);
  const boxes = useMemo(() => caixinhas(data), [data]);
  // o que o Sam tem guardado: o valor informado no fim do mês ou, sem ele, a soma das caixinhas
  const boxTotal = bal?.invested != null ? bal.invested : boxes.reduce((s, x) => s + Math.max(0, x.total), 0);

  const remove = (x) => {
    if (!confirm(`Apagar ${money(x.amount)} (${x.category}) do dia ${brDate(x.date)}?`)) return;
    commit((d) => { d.expenses = d.expenses.filter((e) => e.id !== x.id); }, 'Lançamento apagado.');
  };

  const move = (x, category) => {
    if (category === x.category) return;
    commit((d) => {
      const e = d.expenses.find((y) => y.id === x.id);
      if (e) { e.category = category; e.kind = category === 'Caixinha' ? 'deposito' : undefined; }
    }, `Movido para ${GROUP_INFO[category].icon} ${category}.`);
  };

  const pct = (v) => (c.entrou ? Math.round((v / c.entrou) * 100) : 0);

  return (
    <>
      <section className="cofre-hero">
        <div className="seg cofre-periods">
          {OPTS.map(([k, l]) => (
            <button key={k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</button>
          ))}
        </div>
        <p className="cofre-label">Sobrou depois dos gastos</p>
        <p className={`cofre-value${c.entrou - c.gastos < 0 ? ' neg' : ''}`}><CountUp value={c.entrou - c.gastos} /></p>
        <p className="cofre-sub">{a === b ? brDate(a) : `${brDate(a)} a ${brDate(b)}`}{c.fromStatement ? ' · pelo extrato do banco' : ''}</p>
        {(c.guardou !== 0 || boxTotal > 0) && (
          <div className="cofre-box">
            <span className="cofre-box-ic">🐷</span>
            <div>
              <b>{c.guardou >= 0 ? <>Guardou <CountUp value={c.guardou} /> na caixinha</> : <>Tirou <CountUp value={-c.guardou} /> da caixinha</>}</b>
              {boxTotal > 0 && <span>Total guardado: {money(boxTotal)}</span>}
            </div>
          </div>
        )}
        <div className="cofre-stats">
          <div><span>💰 Entrou</span><b className="in"><CountUp value={c.entrou} /></b></div>
          <div><span>📤 Gastou</span><b className="out"><CountUp value={c.gastos} /></b></div>
          <div><span>🏦 Na conta</span><b>{bal?.account != null ? money(bal.account) : '—'}</b></div>
        </div>
      </section>

      {!readOnly && (
        <div className="cofre-actions">
          <button className="btn primary wide" onClick={() => setPdf(true)}><Icon name="subir" size={16} /> Subir extrato do Mercado Pago (PDF)</button>
          <button className="btn" onClick={() => setForm(true)}><Icon name="plus" size={16} /> Registrar</button>
          <button className="btn" onClick={() => setPaste(true)}><Icon name="ticket" size={16} /> Colar lista</button>
        </div>
      )}

      <div className="seg cofre-views">
        {VIEWS.map(([k, l]) => (
          <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>
        ))}
      </div>

      {view === 'resumo' ? (
        <>
          <div className="group-grid">
            {['caixinha', 'trafego', 'ferramentas', 'diadia'].map((k) => {
              const g = c.groups[k];
              const value = k === 'caixinha' ? c.guardou : g.total;
              return (
                <button key={k} className={`card group-tile g-${k}`} onClick={() => setView(k)}>
                  <span className="g-ic">{g.icon}</span>
                  <span className="g-name">{g.name}</span>
                  <b className="g-val"><CountUp value={value} /></b>
                  <span className="faint">{k === 'caixinha' ? (bal?.invested != null ? `tem ${money(bal.invested)} guardado` : 'guardado no período') : `${pct(value)}% do que entrou · ${g.list.length} lanç.`}</span>
                  {usage?.[k]?.limit > 0 && (
                    <span className={`lim${usage[k].pct >= 100 ? ' over' : usage[k].pct >= 80 ? ' warn' : ''}`}>
                      <i style={{ width: `${Math.min(100, usage[k].pct)}%` }} />
                      <em>{usage[k].pct}% do limite de {money(usage[k].limit)}</em>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {c.entrou > 0 && (
            <div className="card" style={{ marginTop: 14 }}>
              <div className="card-title"><h2>Para onde foi o que entrou</h2></div>
              <div className="stack-bar">
                {['trafego', 'ferramentas', 'diadia', 'caixinha'].map((k) => {
                  const v = k === 'caixinha' ? Math.max(0, c.guardou) : c.groups[k].total;
                  return v > 0 ? <i key={k} className={`g-${k}`} style={{ width: `${Math.min(100, pct(v))}%` }} title={c.groups[k].name} /> : null;
                })}
              </div>
              <div className="legend" style={{ marginTop: 10, flexWrap: 'wrap' }}>
                {['trafego', 'ferramentas', 'diadia', 'caixinha'].map((k) => <span key={k}><i className={`g-${k}`} />{c.groups[k].short}</span>)}
                <span><i style={{ background: 'var(--line-2)' }} />Sobrou</span>
              </div>
            </div>
          )}
          {c.incomes.length > 0 && (
            <div className="card" style={{ marginTop: 14 }}>
              <div className="card-title"><h2>Entradas do extrato</h2><span className="faint">{c.incomes.length} · {money(c.incomes.reduce((t, x) => t + x.amount, 0))}</span></div>
              <ul className="rank scroll">
                {c.incomes.map((x) => (
                  <li key={x.id}>
                    <span className="cat-ic">💰</span>
                    <div className="grow"><b>{x.note || 'Entrada'}</b><span className="faint">{brDate(x.date)}</span></div>
                    <span className="v in">+{money(x.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!readOnly && (
            <button className="btn ghost block" style={{ marginTop: 10 }} onClick={() => setLimits(true)}>🎚️ Limites de gasto do mês</button>
          )}
          {cmp && <Compare c={c} p={cmp} month={monthView} />}
          {pix.length > 0 && (
            <div className="card" style={{ marginTop: 14 }}>
              <div className="card-title">
                <div>
                  <h2>Pix sem venda no app</h2>
                  <p className="faint" style={{ marginTop: 2, fontSize: 13 }}>Entraram no banco, mas não têm venda cadastrada. Cadastre para não perder o histórico do cliente.</p>
                </div>
                <span className="chip warn">{pix.length}</span>
              </div>
              <ul className="rank scroll">
                {pix.map((x) => (
                  <li key={x.id}>
                    <span className="cat-ic">💸</span>
                    <div className="grow"><b>{x.who}</b><span className="faint">{brDate(x.date)} · {money(x.amount)}</span></div>
                    <button className="btn sm" onClick={() => newSale({ pix: { name: x.who, date: x.date, amount: x.amount } })}>Cadastrar</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {bal?.note && <div className="card" style={{ marginTop: 14 }}><div className="card-title"><h2>Observação do mês</h2></div><p className="muted" style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{bal.note}</p></div>}
        </>
      ) : (
        <>
          {view === 'caixinha' && <Boxes boxes={boxes} readOnly={readOnly} onEdit={setGoalFor} />}
          <GroupView g={c.groups[view]} k={view} c={c} bal={bal} pct={pct} readOnly={readOnly} remove={remove} move={move} />
        </>
      )}

      <p className="faint foot-note">“Entrou”: nos meses com extrato do banco, vale o extrato; nos outros, os pagamentos das vendas. “Sobrou depois dos gastos” = entrou − gastos. O que vai para a caixinha não é gasto: é o seu dinheiro guardado.</p>

      {limits && <LimitsForm data={data} commit={commit} onClose={() => setLimits(false)} />}
      {goalFor && <GoalForm data={data} box={goalFor} commit={commit} onClose={() => setGoalFor(null)} />}
      {form && <ExpenseForm commit={commit} onClose={() => setForm(false)} preset={view !== 'resumo' ? c.groups[view].name : 'Tráfego pago'} />}
      {pdf && <StatementImport data={data} commit={commit} onClose={() => setPdf(false)} onSaved={(m) => setPeriod(m === today.slice(0, 7) ? 'mes' : 'mesant')} />}
      {paste && <PasteForm data={data} commit={commit} onClose={() => setPaste(false)} />}
    </>
  );
}

function GroupView({ g, k, c, bal, pct, readOnly, remove, move }) {
  const caixinha = k === 'caixinha';
  return (
    <div className="card">
      <div className="card-title">
        <div>
          <h2>{g.icon} {g.name}</h2>
          <p className="faint" style={{ marginTop: 2, fontSize: 13 }}>{GROUP_TEXT[k]}</p>
        </div>
      </div>
      <div className="stmt-sum" style={{ marginBottom: 12 }}>
        {caixinha ? (
          <>
            <div><span>Guardou</span><b className="inv">{money(g.total)}</b></div>
            <div><span>Tirou</span><b className="out">{money(c.resgatou)}</b></div>
            <div><span>Tem na caixinha</span><b className="in">{bal?.invested != null ? money(bal.invested) : '—'}</b></div>
          </>
        ) : (
          <>
            <div><span>Total</span><b className="out">{money(g.total)}</b></div>
            <div><span>Do que entrou</span><b>{pct(g.total)}%</b></div>
            <div><span>Lançamentos</span><b>{g.list.length}</b></div>
          </>
        )}
      </div>
      {g.list.length ? (
        <ul className="rank scroll">
          {g.list.map((x) => {
            const back = caixinha && x.kind === 'resgate';
            return (
              <li key={x.id}>
                <span className="cat-ic">{back ? '↩️' : g.icon}</span>
                <div className="grow">
                  <b>{x.note || (back ? 'Tirou da caixinha' : g.name)}</b>
                  <span className="faint">{brDate(x.date)}{caixinha ? (back ? ' · tirou' : ' · guardou') : ''}</span>
                  {!readOnly && !back && (
                    <select className="move-sel" value={x.category} onChange={(e) => move(x, e.target.value)} aria-label="Mover para outro grupo">
                      {CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat === x.category ? `${GROUP_INFO[cat].icon} ${cat}` : `Mover para ${GROUP_INFO[cat].icon} ${cat}`}</option>)}
                    </select>
                  )}
                </div>
                <span className={`v ${back ? 'in' : caixinha ? 'inv' : 'out'}`}>{back ? '+' : caixinha ? '' : '−'}{money(x.amount)}</span>
                {!readOnly && <button className="x-mini" aria-label="Apagar" onClick={() => remove(x)}>×</button>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="faint">Nada neste período.</p>
      )}
    </div>
  );
}

function ExpenseForm({ commit, onClose, preset = 'Tráfego pago' }) {
  const [f, setF] = useState({ amount: '', category: preset, kind: 'deposito', date: todaySP(), note: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    const amount = parseMoney(f.amount);
    if (!amount || Number.isNaN(amount) || amount <= 0) return setError('Informe o valor. Ex.: 200 ou 150,50.');
    if (!f.date) return setError('Escolha a data.');
    const ok = await commit((d) => {
      d.expenses = [{ id: uid(), amount, category: f.category, kind: f.category === 'Caixinha' ? f.kind : undefined, date: f.date, note: f.note.trim() }, ...(d.expenses || [])];
    }, f.category === 'Caixinha' ? `Caixinha: ${f.kind === 'resgate' ? 'tirou' : 'guardou'} ${money(amount)}.` : `Saída de ${money(amount)} registrada.`);
    if (ok) onClose();
  }

  return (
    <Modal title="Registrar" sub="Gasto, anúncio, ferramenta ou caixinha" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Valor" required><MoneyInput value={f.amount} onChange={set('amount')} autoFocus /></Field>
        <div className="field">
          <span>Para quê</span>
          <div className="chips-pick">
            {CATEGORIES.map((k) => (
              <button type="button" key={k} className={f.category === k ? 'on' : ''} onClick={() => setF((x) => ({ ...x, category: k }))}>{CAT_ICON[k]} {k}</button>
            ))}
          </div>
        </div>
        {f.category === 'Caixinha' && (
          <div className="seg" style={{ alignSelf: 'flex-start' }}>
            <button type="button" className={f.kind === 'deposito' ? 'on' : ''} onClick={() => setF((x) => ({ ...x, kind: 'deposito' }))}>🐷 Guardei</button>
            <button type="button" className={f.kind === 'resgate' ? 'on' : ''} onClick={() => setF((x) => ({ ...x, kind: 'resgate' }))}>↩️ Tirei</button>
          </div>
        )}
        <div className="grid2">
          <Field label="Data" required><input type="date" value={f.date} onChange={set('date')} /></Field>
          <Field label="Observação"><input value={f.note} onChange={set('note')} placeholder="Ex.: campanha Instagram" /></Field>
        </div>
        {error && <p className="alert">{error}</p>}
        <button className="btn primary">Registrar</button>
      </form>
    </Modal>
  );
}

/** Fim do mês: cola a lista do banco, o app separa as linhas e sugere a categoria de cada uma. */
function PasteForm({ data, commit, onClose }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState([]);
  const [date, setDate] = useState(todaySP());
  const [error, setError] = useState('');

  const read = (value) => {
    setText(value);
    const seen = new Set((data.expenses || []).filter((x) => x.date.slice(0, 7) === date.slice(0, 7)).map((x) => `${x.note}|${x.amount}`));
    setRows(parseStatement(value).map((r) => {
      const dup = seen.has(`${r.name}|${r.amount}`);
      return { ...r, on: !dup, dup };
    }));
  };
  const upd = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const chosen = rows.filter((r) => r.on);
  const total = chosen.reduce((t, r) => t + r.amount, 0);

  async function save() {
    if (!chosen.length) return setError('Nenhuma linha marcada.');
    if (!date) return setError('Escolha a data.');
    const ok = await commit((d) => {
      d.expenses = [...chosen.map((r) => ({ id: uid(), amount: r.amount, category: r.category, kind: r.category === 'Caixinha' ? caixinhaKind(r.name) : undefined, date, note: r.name })), ...(d.expenses || [])];
    }, `${chosen.length} saída${chosen.length === 1 ? '' : 's'} lançada${chosen.length === 1 ? '' : 's'}: ${money(total)}.`);
    if (ok) onClose();
  }

  return (
    <Modal wide title="Colar lista" sub="Cole a lista de gastos do mês: uma linha por gasto, com o nome e o valor" onClose={onClose}>
      <div className="stack">
        <textarea rows={rows.length ? 3 : 8} value={text} onChange={(e) => read(e.target.value)} placeholder={'Facebook — R$ 339,22' + String.fromCharCode(10) + 'Claude AI — R$ 113,85' + String.fromCharCode(10) + 'Supermercado — R$ 20,00'} />
        {rows.length > 0 && (
          <>
            <div className="spread">
              <b>{rows.length} linha{rows.length === 1 ? '' : 's'} encontrada{rows.length === 1 ? '' : 's'}</b>
              <span className="faint">confira a categoria de cada uma</span>
            </div>
            <ul className="paste-list">
              {rows.map((r, i) => (
                <li key={i} className={r.on ? '' : 'off'}>
                  <input type="checkbox" checked={r.on} onChange={(e) => upd(i, { on: e.target.checked })} aria-label={`Lançar ${r.name}`} />
                  <div className="grow">
                    <b>{r.name}</b>
                    {r.dup && <span className="faint">já lançado neste mês</span>}
                    <select value={r.category} onChange={(e) => upd(i, { category: e.target.value })}>
                      {CATEGORIES.map((k) => <option key={k} value={k}>{CAT_ICON[k]} {k}</option>)}
                    </select>
                  </div>
                  <span className="v out">−{money(r.amount)}</span>
                </li>
              ))}
            </ul>
            <Field label="Data dos lançamentos" hint="O extrato não traz o dia de cada gasto: use uma data do mês (ex.: o último dia).">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </>
        )}
        {error && <p className="alert">{error}</p>}
        <button className="btn primary" onClick={save} disabled={!chosen.length}>
          {chosen.length ? `Lançar ${chosen.length} saída${chosen.length === 1 ? '' : 's'} · ${money(total)}` : 'Cole o extrato acima'}
        </button>
      </div>
    </Modal>
  );
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mName = (ym) => MESES[Number(ym.slice(5)) - 1];

/** Mês atual × mês anterior, grupo a grupo. */
function Compare({ c, p, month }) {
  const rows = [
    ['💰 Entrou', c.entrou, p.entrou, true],
    ['📣 Tráfego', c.groups.trafego.total, p.groups.trafego.total, false],
    ['🧰 Ferramentas', c.groups.ferramentas.total, p.groups.ferramentas.total, false],
    ['🏠 Dia a dia', c.groups.diadia.total, p.groups.diadia.total, false],
    ['🐷 Caixinha', c.guardou, p.guardou, true],
  ];
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="card-title"><h2>{mName(month)} × {mName(prevMonth(month))}</h2></div>
      <div className="cmp">
        {rows.map(([label, now, before, upGood]) => {
          const diff = before ? Math.round(((now - before) / Math.abs(before)) * 100) : null;
          const good = diff == null ? null : upGood ? diff >= 0 : diff <= 0;
          return (
            <div key={label}>
              <span>{label}</span>
              <b>{money(now)}</b>
              <em className={good == null ? '' : good ? 'good' : 'bad'}>{diff == null ? 'novo' : `${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)}%`}</em>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Caixinhas com meta e barra de progresso. */
function Boxes({ boxes, readOnly, onEdit }) {
  if (!boxes.length) return null;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="card-title"><h2>🐷 Suas caixinhas</h2></div>
      <div className="boxes">
        {boxes.map((x) => (
          <div key={x.name} className={`box${x.done ? ' done' : ''}`}>
            <div className="spread">
              <b>{x.name}</b>
              {!readOnly && <button className="link-btn" onClick={() => onEdit(x)}>{x.goal ? 'Editar meta' : 'Definir meta'}</button>}
            </div>
            <div className="spread" style={{ marginTop: 2 }}>
              <span className="faint">{x.goal ? `${money(x.total)} de ${money(x.goal)}` : `${money(x.total)} guardado`}</span>
              {x.goal > 0 && <span className="faint">{x.done ? '🎯 completa!' : `${x.pct}%`}</span>}
            </div>
            {x.goal > 0 && <div className="box-bar"><i style={{ width: `${x.pct}%` }} /></div>}
          </div>
        ))}
      </div>
      <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>O valor vem das movimentações lançadas (guardou − tirou). Se a caixinha já tinha dinheiro antes, informe em “Já tinha”.</p>
    </div>
  );
}

function GoalForm({ data, box, commit, onClose }) {
  const [goal, setGoal] = useState(box.goal ? moneyInput(box.goal) : '');
  const [start, setStart] = useState(box.start ? moneyInput(box.start) : '');
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    const g = goal.trim() ? parseMoney(goal) : 0;
    const s = start.trim() ? parseMoney(start) : 0;
    if (Number.isNaN(g) || Number.isNaN(s) || g < 0 || s < 0) return setError('Confira os valores (ex.: 2.500,00).');
    const ok = await commit((d) => {
      const list = (d.savings || []).filter((x) => x.name.toLowerCase() !== box.name.toLowerCase());
      d.savings = [...list, { id: uid(), name: box.name, goal: g, start: s }];
    }, `Meta da caixinha ${box.name} salva.`);
    if (ok) onClose();
  }
  return (
    <Modal title={`Caixinha ${box.name}`} sub="Meta e quanto já tinha antes de começar a lançar" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Meta" hint="Quando chegar nesse valor, chega um aviso de caixinha completa."><MoneyInput value={goal} onChange={(e) => setGoal(e.target.value)} autoFocus /></Field>
        <Field label="Já tinha" hint="Valor que já estava na caixinha antes dos lançamentos do app."><MoneyInput value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        {error && <p className="alert">{error}</p>}
        <button className="btn primary">Salvar meta</button>
      </form>
    </Modal>
  );
}

function LimitsForm({ data, commit, onClose }) {
  const cur = data.settings.limits || {};
  const [f, setF] = useState(Object.fromEntries(LIMIT_KEYS.map((k) => [k, cur[k] ? moneyInput(cur[k]) : ''])));
  const [error, setError] = useState('');
  const label = { trafego: '📣 Tráfego pago', ferramentas: '🧰 Ferramentas', diadia: '🏠 Dia a dia' };
  async function save(e) {
    e.preventDefault();
    const out = {};
    for (const k of LIMIT_KEYS) {
      const v = f[k].trim() ? parseMoney(f[k]) : 0;
      if (Number.isNaN(v) || v < 0) return setError('Confira os valores (ex.: 500 ou 1.200,00).');
      out[k] = v;
    }
    const ok = await commit((d) => { d.settings = { ...d.settings, limits: out }; }, 'Limites salvos.');
    if (ok) onClose();
  }
  return (
    <Modal title="Limites de gasto do mês" sub="Aviso no celular ao chegar em 80% e ao passar do limite" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        {LIMIT_KEYS.map((k) => (
          <Field key={k} label={label[k]} hint="Vazio = sem limite."><MoneyInput value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} /></Field>
        ))}
        {error && <p className="alert">{error}</p>}
        <button className="btn primary">Salvar limites</button>
      </form>
    </Modal>
  );
}
