'use client';

import { useMemo, useState } from 'react';
import { CATEGORIES, brDate, money, moneyInput, parseMoney, uid } from '@/lib/model';
import { parseBankLines } from '@/lib/statement';
import { Field, Icon, Modal, MoneyInput } from './ui';

const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthLabel = (m) => `${MONTH_NAMES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;

/** Lê o texto do PDF no próprio aparelho (nada é enviado) e remonta as linhas pela posição. */
async function readPdf(file, password) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password: password || undefined }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str?.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) rows.push((row = { y, parts: [] }));
      row.parts.push({ x, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    // guarda página e altura: o leitor usa isso para juntar descrições quebradas em várias linhas
    for (const r of rows) lines.push({ page: p, y: r.y, text: r.parts.sort((a, b) => a.x - b.x).map((q) => q.s).join(' ') });
  }
  return lines;
}

export default function StatementImport({ data, commit, onClose, onSaved }) {
  const [step, setStep] = useState('file'); // file | senha | review
  const [file, setFile] = useState(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState([]);
  const [month, setMonth] = useState('');
  const [replace, setReplace] = useState(true);
  const [account, setAccount] = useState('');
  const [invested, setInvested] = useState('');
  const [note, setNote] = useState('');
  const [tab, setTab] = useState('out');

  async function read(f, pass) {
    setBusy(true);
    setError('');
    try {
      const lines = await readPdf(f, pass);
      const res = parseBankLines(lines);
      if (!res.rows.length) {
        setError('Não encontrei lançamentos neste PDF. Ele precisa ser o extrato com texto (não uma foto escaneada).');
        setStep('file');
        return;
      }
      // mês principal = o que mais aparece
      const count = {};
      for (const r of res.rows) count[r.date.slice(0, 7)] = (count[r.date.slice(0, 7)] || 0) + 1;
      const main = Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
      setMonth(main);
      setRows(res.rows.map((r, i) => ({ ...r, key: i, on: r.date.slice(0, 7) === main && !r.self })));
      if (res.saldoFinal?.value != null) setAccount(moneyInput(res.saldoFinal.value));
      setStep('review');
    } catch (e) {
      if (e?.name === 'PasswordException') {
        setStep('senha');
        if (pass) setError('Senha do PDF incorreta.');
      } else {
        setError('Não consegui abrir este PDF. Tente baixar o extrato de novo no app do banco.');
      }
    } finally {
      setBusy(false);
    }
  }

  const pick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setFile(f);
    read(f, '');
  };

  const upd = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const on = rows.filter((r) => r.on);
  const ins = on.filter((r) => r.type === 'in');
  const outs = on.filter((r) => r.type === 'out');
  const cxs = on.filter((r) => r.type === 'cx');
  const sum = (l) => l.reduce((t, r) => t + r.amount, 0);
  const existing = useMemo(() => ({
    exp: (data.expenses || []).filter((x) => x.date.slice(0, 7) === month).length,
    inc: (data.incomes || []).filter((x) => x.date.slice(0, 7) === month).length,
  }), [data, month]);

  async function save() {
    const acc = account.trim() ? parseMoney(account) : null;
    const inv = invested.trim() ? parseMoney(invested) : null;
    if ((acc != null && Number.isNaN(acc)) || (inv != null && (Number.isNaN(inv) || inv < 0))) return setError('Confira o saldo e o valor investido (ex.: 1.500,00).');
    if (!on.length && acc == null && inv == null) return setError('Nada marcado para lançar.');
    const ok = await commit((d) => {
      const months = new Set(on.map((r) => r.date.slice(0, 7)));
      if (replace) {
        d.expenses = (d.expenses || []).filter((x) => !months.has(x.date.slice(0, 7)));
        d.incomes = (d.incomes || []).filter((x) => !months.has(x.date.slice(0, 7)));
      }
      d.expenses = [
        ...outs.map((r) => ({ id: uid(), date: r.date, amount: r.amount, category: r.category, note: r.desc })),
        ...cxs.map((r) => ({ id: uid(), date: r.date, amount: r.amount, category: 'Caixinha', kind: r.kind, note: r.desc })),
        ...(d.expenses || []),
      ];
      d.incomes = [...ins.map((r) => ({ id: uid(), date: r.date, amount: r.amount, note: r.desc })), ...(d.incomes || [])];
      if (acc != null || inv != null || note.trim()) {
        d.balances = [{ id: uid(), month, account: acc, invested: inv, note: note.trim(), savedAt: new Date().toISOString() }, ...(d.balances || []).filter((x) => x.month !== month)];
      }
    }, `Extrato de ${monthLabel(month)} lançado: ${ins.length} entradas, ${outs.length} saídas e ${cxs.length} da caixinha.`);
    if (ok) { onSaved?.(month); onClose(); }
  }

  if (step !== 'review') {
    return (
      <Modal title="Subir extrato (PDF)" sub="O PDF é lido aqui no aparelho; o arquivo não é enviado para lugar nenhum" onClose={onClose}>
        <div className="stack">
          {step === 'senha' ? (
            <>
              <p className="muted" style={{ fontSize: 14 }}>Este PDF tem senha (alguns bancos usam os números do CPF). Digite para abrir:</p>
              <Field label="Senha do PDF"><input className="secret" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
              <button className="btn primary" disabled={busy || !password} onClick={() => read(file, password)}>{busy ? 'Abrindo…' : 'Abrir extrato'}</button>
            </>
          ) : (
            <label className="pdf-drop">
              <input type="file" accept="application/pdf,.pdf" onChange={pick} hidden />
              <span className="pdf-ic"><Icon name="subir" size={26} /></span>
              <b>{busy ? 'Lendo o extrato…' : 'Escolher o PDF do extrato'}</b>
              <span className="faint">Baixe no app do banco o extrato do mês em PDF</span>
            </label>
          )}
          {error && <p className="alert">{error}</p>}
        </div>
      </Modal>
    );
  }

  const shown = rows.filter((r) => r.type === tab);
  return (
    <Modal wide title={`Extrato de ${monthLabel(month)}`} sub="Confira antes de lançar: marque, desmarque e troque o que precisar" onClose={onClose}>
      <div className="stack">
        <div className="stmt-sum">
          <div><span>⬇ Entrou</span><b className="in">{money(sum(ins))}</b><small>{ins.length} lançamentos</small></div>
          <div><span>⬆ Saiu</span><b className="out">{money(sum(outs))}</b><small>{outs.length} lançamentos</small></div>
          <div><span>Sobrou</span><b>{money(sum(ins) - sum(outs) - sum(cxs.filter((r) => r.kind !== 'resgate')) + sum(cxs.filter((r) => r.kind === 'resgate')))}</b><small>{cxs.length ? 'já tirando a caixinha' : ''}</small></div>
        </div>

        <div className="seg" role="tablist">
          <button className={tab === 'in' ? 'on' : ''} onClick={() => setTab('in')}>Entradas ({rows.filter((r) => r.type === 'in').length})</button>
          <button className={tab === 'out' ? 'on' : ''} onClick={() => setTab('out')}>Saídas ({rows.filter((r) => r.type === 'out').length})</button>
          <button className={tab === 'cx' ? 'on' : ''} onClick={() => setTab('cx')}>🐷 Caixinha ({rows.filter((r) => r.type === 'cx').length})</button>
        </div>

        <ul className="paste-list">
          {shown.map((r) => (
            <li key={r.key} className={r.on ? '' : 'off'}>
              <input type="checkbox" checked={r.on} onChange={(e) => upd(r.key, { on: e.target.checked })} aria-label={`Lançar ${r.desc}`} />
              <div className="grow">
                <b>{r.desc}</b>
                <span className="faint">{brDate(r.date)}{r.self ? ' · Pix entre as suas contas (não conta)' : r.unsure ? ' · confira se é saída' : ''}</span>
                <div className="row" style={{ gap: 6 }}>
                  {r.type === 'out' && (
                    <select value={r.category} onChange={(e) => upd(r.key, e.target.value === 'Caixinha' ? { type: 'cx', kind: 'deposito', category: 'Caixinha' } : { category: e.target.value })}>
                      {CATEGORIES.map((k) => <option key={k} value={k}>{k}</option>)}
                    </select>
                  )}
                  {r.type === 'cx' ? (
                    <button type="button" className="btn sm ghost" onClick={() => upd(r.key, { kind: r.kind === 'resgate' ? 'deposito' : 'resgate' })}>
                      {r.kind === 'resgate' ? '↩️ Tirou (trocar)' : '🐷 Guardou (trocar)'}
                    </button>
                  ) : (
                    <button type="button" className="btn sm ghost" onClick={() => upd(r.key, { type: r.type === 'in' ? 'out' : 'in', unsure: false })}>
                      {r.type === 'in' ? 'É saída' : 'É entrada'}
                    </button>
                  )}
                </div>
              </div>
              <span className={`v ${r.type === 'in' ? 'in' : r.type === 'cx' ? 'inv' : 'out'}`}>{r.type === 'in' ? '+' : r.type === 'cx' ? '' : '−'}{money(r.amount)}</span>
            </li>
          ))}
          {!shown.length && <li className="faint">Nada aqui.</li>}
        </ul>

        <div className="card flat stack" style={{ padding: 14 }}>
          <h3>Patrimônio no fim do mês (opcional)</h3>
          <div className="grid2">
            <Field label="Saldo em conta" hint="Preenchido com o saldo final do extrato, se achei."><MoneyInput value={account} onChange={(e) => setAccount(e.target.value)} /></Field>
            <Field label="Quanto tem na caixinha" hint="O total guardado no fim do mês."><MoneyInput value={invested} onChange={(e) => setInvested(e.target.value)} /></Field>
          </div>
          <Field label="Observação"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: além da conta, tenho R$ 2.000 em outra caixinha" /></Field>
        </div>

        {(existing.exp > 0 || existing.inc > 0) && (
          <label className="check-line">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            <span>Substituir os {existing.exp + existing.inc} lançamentos que já existem em {monthLabel(month)} (evita contar duas vezes)</span>
          </label>
        )}
        {error && <p className="alert">{error}</p>}
        <button className="btn primary" onClick={save}>Lançar {ins.length} entradas, {outs.length} saídas e {cxs.length} da caixinha</button>
      </div>
    </Modal>
  );
}
