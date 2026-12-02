'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { logout } from '@/app/actions';
import Logo from './Logo';
import { Icon } from './ui';
import Overview from './Overview';
import Sales from './Sales';
import Cofre from './Cofre';
import Abordagens from './Abordagens';
import Clients from './Clients';
import Plans from './Plans';
import Settings from './Settings';
import SaleForm from './SaleForm';
import SaleDetail from './SaleDetail';
import { useAppShell } from './AppSetup';
import LockScreen, { useLock } from './Lock';
import PullRefresh from './PullRefresh';
import { IntroContext } from './Intro';
import Splash from './Splash';
import { success } from './sfx';

const TABS = [
  ['geral', 'Visão geral', 'Visão geral'],
  ['vendas', 'Vendas', 'Vendas'],
  ['meta', 'Abordagens', 'Metas'],
  ['cofre', 'Cofre', 'Cofre'],
  ['clientes', 'Clientes', 'Clientes'],
  ['planos', 'Planos e preços', 'Planos'],
  ['config', 'Configurações', 'Ajustes'],
];

const VIEW_TABS = ['geral', 'vendas', 'meta', 'cofre', 'config'];

export default function App({ initial, storage, role = 'admin' }) {
  const readOnly = role === 'viewer';
  const tabs = readOnly ? TABS.filter(([k]) => VIEW_TABS.includes(k)) : TABS;
  const [data, setData] = useState(initial);
  const dataRef = useRef(initial);
  const [tab, setTab] = useState('geral');
  const [form, setForm] = useState(null); // { sale?, clientId? }
  const [detailId, setDetailId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [hidden, setHidden] = useState(false);
  useAppShell();
  const [locked, unlock] = useLock();
  const [ready, setReady] = useState(false);
  const [intro, setIntro] = useState(true);
  const [splash, setSplash] = useState(true);
  const endSplash = useCallback(() => setSplash(false), []);
  useEffect(() => setReady(true), []);
  const play = ready && !locked && !splash;
  useEffect(() => {
    // janelas abrem fora do painel (no <body>), então a cor e o "esconder valores" valem lá também
    document.documentElement.style.setProperty('--accent', data.settings.accent);
    document.body.classList.toggle('hide-values', hidden);
  }, [data.settings.accent, hidden]);
  useEffect(() => {
    if (!play) return;
    const t = setTimeout(() => setIntro(false), 2200); // animação de entrada só na abertura
    return () => clearTimeout(t);
  }, [play]);

  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1);
      if (tabs.some(([k]) => k === h)) setTab(h);
    };
    read();
    window.addEventListener('hashchange', read); // toque na notificação abre a aba certa
    return () => window.removeEventListener('hashchange', read);
  }, []);

  useEffect(() => {
    try { setHidden(localStorage.getItem('nz_hide') === '1'); } catch {}
  }, []);
  const toggleHide = () => setHidden((h) => {
    try { localStorage.setItem('nz_hide', h ? '0' : '1'); } catch {}
    return !h;
  });

  useEffect(() => {
    const onToast = (e) => setToast(e.detail);
    window.addEventListener('nz-toast', onToast); // notificação que chega com o app aberto
    return () => window.removeEventListener('nz-toast', onToast);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  const go = (k) => {
    setTab(k);
    history.replaceState(null, '', `#${k}`);
    window.scrollTo(0, 0);
  };

  const apply = (next) => {
    dataRef.current = next;
    setData(next);
  };

  /** Aplica a mudança na tela na hora e salva no banco; desfaz se falhar. */
  const commit = useCallback(async (mutate, msg) => {
    if (readOnly) {
      setToast('Este acesso é só para visualizar.');
      return false;
    }
    const prev = dataRef.current;
    const next = structuredClone(prev);
    mutate(next);
    apply(next);
    setSaving(true);
    try {
      const r = await fetch('/api/data', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rev: prev.rev, data: next }),
      });
      if (r.status === 401) {
        window.location.href = '/login';
        return false;
      }
      const j = await r.json();
      if (!r.ok) {
        if (r.status === 409 && j.data) {
          apply(j.data);
          setToast('Os dados foram alterados em outro aparelho. Carreguei a versão mais nova: refaça a última ação.');
        } else {
          apply(prev);
          setToast(j.error || 'Não consegui salvar. Tente de novo.');
        }
        return false;
      }
      apply(j.data);
      if (msg) { setToast(msg); success(); }
      return true;
    } catch {
      apply(prev);
      setToast('Sem conexão: nada foi salvo. Tente de novo.');
      return false;
    } finally {
      setSaving(false);
    }
  }, [readOnly]);

  /** Busca os dados mais novos do servidor (puxar para atualizar). */
  const reload = useCallback(async () => {
    try {
      const r = await fetch('/api/data', { cache: 'no-store' });
      if (r.status === 401) { window.location.href = '/login'; return; }
      const j = await r.json();
      if (j.data) apply(j.data);
    } catch {
      setToast('Sem conexão: não deu para atualizar.');
    }
  }, []);

  // números sempre frescos: ao voltar para o app, a cada minuto e quando chega um aviso de venda
  useEffect(() => {
    const onVis = () => { if (!document.hidden) reload(); };
    const t = setInterval(() => { if (!document.hidden) reload(); }, 60000);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('nz-refresh', reload);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('nz-refresh', reload);
    };
  }, [reload]);

  const ctx = {
    data,
    commit,
    notify: setToast,
    go,
    newSale: (preset = {}) => setForm(preset),
    editSale: (sale) => setForm({ sale }),
    openSale: (id) => setDetailId(id),
    hidden,
    toggleHide,
    reload,
    readOnly,
  };

  const detail = detailId && data.sales.find((s) => s.id === detailId);
  const name = data.settings.name;
  const title = (tabs.find(([k]) => k === tab) || TABS[0])[1];

  return (
    <IntroContext.Provider value={play}>
    <div className={`${hidden ? 'hide-values' : ''}${play && intro ? ' intro' : ''}${play ? '' : ' pre-intro'}`} style={{ '--accent': data.settings.accent }}>
      <PullRefresh onRefresh={reload} />
      <div className="mobile-bar">
        <div className="brand" style={{ padding: 0 }}>
          <Logo size={24} /> {name}
        </div>
        {saving && <span className="saving">Salvando…</span>}
      </div>

      <div className="shell">
        <aside className="side">
          <div className="brand">
            <Logo size={30} />
            <div>
              {name}
              <small>Painel financeiro</small>
            </div>
          </div>
          {!readOnly && (
            <button className="btn primary block" style={{ marginBottom: 12 }} onClick={() => ctx.newSale()}>
              <Icon name="plus" size={16} /> Nova venda
            </button>
          )}
          {tabs.map(([k, label]) => (
            <button key={k} className={`nav-btn${tab === k ? ' on' : ''}`} onClick={() => go(k)}>
              <Icon name={k} /> {label}
            </button>
          ))}
          <div className="side-foot">
            {storage === 'memoria' && <p className="alert warn" style={{ fontSize: 12 }}>Modo de teste: sem banco configurado, os dados somem ao reiniciar.</p>}
            <span className="saving" style={{ padding: '0 12px', minHeight: 18 }}>{saving ? 'Salvando…' : ''}</span>
            <form action={logout}>
              <button className="nav-btn"><Icon name="sair" /> Sair</button>
            </form>
          </div>
        </aside>

        <main className="main">
          <div className="top">
            <div>
              <h1>{title}</h1>
            </div>
            {readOnly ? <span className="chip">👀 Só visualizar</span> : (
              <button className="btn primary new-sale" onClick={() => ctx.newSale()}>
                <Icon name="plus" size={16} /> Nova venda
              </button>
            )}
          </div>
          <div key={tab} className="tab-view">
          {tab === 'geral' && <Overview {...ctx} />}
          {tab === 'vendas' && <Sales {...ctx} />}
          {tab === 'cofre' && <Cofre {...ctx} />}
          {tab === 'meta' && <Abordagens {...ctx} />}
          {tab === 'clientes' && <Clients {...ctx} />}
          {tab === 'planos' && <Plans {...ctx} />}
          {tab === 'config' && <Settings {...ctx} storage={storage} />}
          </div>
        </main>
      </div>

      <nav className="tabbar" style={{ gridTemplateColumns: `repeat(${tabs.filter(([k]) => k !== 'planos').length}, 1fr)` }}>
        {tabs.filter(([k]) => k !== 'planos').map(([k, , short]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>
            <Icon name={k} size={20} />
            {short}
          </button>
        ))}
      </nav>
      {!readOnly && (
        <button className="fab" aria-label="Nova venda" onClick={() => ctx.newSale()}>
          <Icon name="plus" size={24} />
        </button>
      )}

      {form && !readOnly && <SaleForm {...ctx} preset={form} onClose={() => setForm(null)} />}
      {detail && <SaleDetail {...ctx} sale={detail} onClose={() => setDetailId(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
      {locked && !splash && <LockScreen name={name} onUnlock={unlock} />}
      <Splash onDone={endSplash} />
    </div>
    </IntroContext.Provider>
  );
}
