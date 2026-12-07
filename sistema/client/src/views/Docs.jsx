import { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import { fDT } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';

const useDoc = key => {
  const [text, setText] = useState(null);
  useEffect(() => { api.doc(key).then(setText).catch(() => setText('')); }, [key]);
  return text;
};

const copy = (txt, notify) => navigator.clipboard.writeText(txt).then(() => notify('Copiado'), () => notify('Não foi possível copiar.', { error: true }));

/** Ata: resumo + relatório completo renderizado, com os tempos [mm:ss] levando à transcrição. */
export function Ata() {
  const { notify } = useApp();
  const md = useDoc('ata');
  const html = useMemo(() => {
    if (!md) return '';
    return marked.parse(md).replace(/\[(\d\d:\d\d)((?:[^\]<]{0,40}))\]/g,
      (_m, t, rest) => `<a class="ts" href="#transcricao/${t}">[${t}${rest}]</a>`);
  }, [md]);
  return (
    <div className="doc">
      <div className="grid2" style={{ marginTop: 0 }}>
        <div>
          <h2 style={{ marginTop: 4 }}>Resumo executivo</h2>
          <p className="muted">Reunião de 04/12/2026, 17:03 às 17:34 (Google Meet, 31 min). Naila (validação e produto) e Vinícius Casagrande (desenvolvimento).</p>
          <ol>
            <li>A tela <b>Descobrir Talentos</b> fica só com os filtros e a lista de artistas encontrados. A Ficha 360° sai dali e abre em outra tela ao clicar no artista.</li>
            <li>O <b>filtro por faixa de seguidores está incorreto</b>: "+100 mil" puxa todos e mascara as outras faixas. Falta definir qual rede define a faixa.</li>
            <li>Os <b>números dos cards do topo não fecham</b> e a tela de coletas está confusa. Redefinir o fluxo Coletados → Perfis confirmados → Monitorados.</li>
            <li><b>Foco total nesses ajustes.</b> Ranking e Crescimento e Mapa de Oportunidades só depois da validação.</li>
            <li><b>Entregas por etapa</b>, cada uma validada pela Naila antes da próxima, a partir de segunda, 07/12/2026.</li>
          </ol>
        </div>
        <div>
          <h2 style={{ marginTop: 4 }}>Regra de negócio central</h2>
          <div className="flow">
            <div className="fbox a"><b>Coletados (2.776)</b>Tudo o que entrou na base por algum critério. Ao clicar, aparecem todos.</div>
            <div className="farrow">aplica filtros: faixa de seguidores + categoria + período</div>
            <div className="fbox b"><b>Perfis confirmados</b>Os coletados que atendem ao filtro atual. Sem filtro, o total bate com os coletados.</div>
            <div className="farrow">análise humana: abre o Instagram, avalia e clica em "Monitorar"</div>
            <div className="fbox c"><b>Talentos monitorados</b>Só quem o usuário marcou. Filtrável por categoria.</div>
          </div>
          <p><i>"É isso que você tem que fazer. Não tem segredo mais nenhum."</i> <a className="ts" href="#transcricao/25:10">[25:10]</a></p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '24px 0 4px' }}>
        <h2 style={{ margin: 0, flex: 1 }}>Relatório completo</h2>
        <button className="btn sm" onClick={() => md && copy(md, notify)}>Copiar relatório</button>
      </div>
      <p className="note">Clique em qualquer tempo entre colchetes para ir ao trecho da reunião.</p>
      {md == null ? <p className="muted">Carregando…</p> : <article className="md" dangerouslySetInnerHTML={{ __html: html }} />}
    </div>
  );
}

export function Transcricao({ at }) {
  const { notify } = useApp();
  const raw = useDoc('transcricao');
  const [q, setQ] = useState('');
  const box = useRef(null);
  const lines = useMemo(() => (raw || '').trim().split('\n').map(l => {
    const m = l.match(/^\[(\d\d:\d\d)\]\s?(.*)$/);
    return m ? { t: m[1], x: m[2] } : null;
  }).filter(Boolean), [raw]);
  const ql = q.trim().toLowerCase();
  const shown = ql ? lines.filter(r => r.x.toLowerCase().includes(ql)) : lines;

  // Ir para um tempo: a última fala que começa antes ou no tempo pedido.
  const target = useMemo(() => {
    if (!at || !lines.length) return null;
    const [a, b] = at.split(':').map(Number), sec = a * 60 + b;
    let best = lines[0];
    for (const r of lines) { const [x, y] = r.t.split(':').map(Number); if (x * 60 + y <= sec) best = r; }
    return best.t;
  }, [at, lines]);
  useEffect(() => {
    if (!target || ql) return;
    const el = box.current?.querySelector(`[data-t="${target}"]`);
    if (el) el.scrollIntoView({ block: 'center' });
  }, [target, ql, lines]);

  const hl = s => {
    if (!ql) return s;
    const parts = s.split(new RegExp('(' + ql.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'));
    return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p));
  };

  return (
    <>
      <div className="filters">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar na transcrição (ex.: Camila, coletados, +100 mil)" data-search />
        <span className="muted">{shown.length} de {lines.length} falas</span>
        <button className="btn sm" onClick={() => raw && copy(raw, notify)}>Copiar transcrição</button>
      </div>
      <div ref={box}>
        {raw == null ? <p className="muted">Carregando…</p> : shown.map((r, i) => (
          <div key={i} className={'tr ' + (r.t === target && !ql ? 'hl' : '')} data-t={r.t}><time>{r.t}</time><span>{hl(r.x)}</span></div>
        ))}
      </div>
    </>
  );
}

const KIND = { status: 'Status', create: 'Nova', delete: 'Exclusão', comment: 'Comentário', etapa: 'Etapa', aceite: 'Aceite', pendencia: 'Pendência', sla: 'SLA', undo: 'Desfazer', import: 'Backup', edit: 'Edição' };

/** Feed de tudo o que aconteceu, de todos os usuários. */
export function Feed({ open }) {
  const { feed, S } = useApp();
  const [who, setWho] = useState('');
  const people = [...new Set(feed.map(e => e.author || 'Sem nome'))];
  const list = who ? feed.filter(e => (e.author || 'Sem nome') === who) : feed;
  const byDay = list.reduce((m, e) => {
    const d = new Date(e.at).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    (m[d] ||= []).push(e);
    return m;
  }, {});
  return (
    <>
      <div className="filters">
        <select value={who} onChange={e => setWho(e.target.value)} aria-label="Pessoa">
          <option value="">Todas as pessoas</option>
          {people.map(p => <option key={p}>{p}</option>)}
        </select>
        <span className="muted">{list.length} registros · atualiza em tempo real</span>
      </div>
      {!list.length && <div className="empty">Nada registrado ainda. Cada mudança feita no painel aparece aqui, com quem fez e quando.</div>}
      {Object.entries(byDay).map(([d, evs]) => (
        <div key={d} className="feed-day">
          <h3>{d}</h3>
          {evs.map(e => (
            <div key={e.id} className="feed-item">
              <span className="feed-av" title={e.author || 'Sem nome'}>{(e.author || '?').slice(0, 2).toUpperCase()}</span>
              <div>
                <div><b>{e.author || 'Sem nome'}</b> <span className={'chip kind-' + e.kind}>{KIND[e.kind] || e.kind}</span></div>
                <div className="feed-txt">{e.txt}</div>
                <time className="note">{fDT(e.at)}</time>
                {e.task_id && S.tasks.some(t => t.id === e.task_id) && <> · <button className="lk" onClick={() => open(e.task_id)}>abrir {e.task_id}</button></>}
              </div>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
