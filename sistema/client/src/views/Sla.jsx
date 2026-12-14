// SLA ITIL da lista: política editável, matriz impacto × urgência e relógio por tarefa.
import { LV, LVU, PN, fDT, prioOf, sla } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import { SlaChip, PrioFlag, Meter } from '../ui.jsx';
import { tasksOfList } from '../model.js';

const EX = { P1: 'Filtro errado, critério da faixa', P2: 'Botões quebrados, telas a remover', P3: 'Ajustes de visual e destaque', P4: 'Sugestões e melhorias futuras' };

export default function Sla({ l, open, guest }) {
  const { S, now, act } = useApp();
  const c = S.cfg;
  const tasks = tasksOfList(S, l.id, { subtasks: true });
  const rows = tasks.filter(t => t.openedAt).map(t => ({ t, s: sla(t, c, now) })).sort((a, b) => b.s.pct - a.s.pct);
  const cnt = k => rows.filter(r => r.s.st === k).length;
  const admin = S.me?.role === 'admin';
  const setSla = (p, k, v) => { v = parseFloat(v); if (v > 0) act(() => api.updateCfg({ sla: { [p]: { [k]: v } } }), 'SLA ' + p + ' alterado'); };
  const setH = (k, v) => { v = parseInt(v, 10); if (v >= 0 && v <= 24) act(() => api.updateCfg({ [k]: v }), 'Horário comercial alterado'); };
  return (
    <div className="content">
      <div className="pad page-w dash">
        <div className="kpis">
          <div className="kpi" style={{ '--c': 'var(--grn)' }}><div className="k"><i />No prazo ou cumpridos</div><div className="v">{cnt('ok') + cnt('met')}</div></div>
          <div className="kpi" style={{ '--c': 'var(--amb)' }}><div className="k"><i />Em risco</div><div className="v">{cnt('risk')}</div><div className="s">≥ 75% do tempo</div></div>
          <div className="kpi" style={{ '--c': 'var(--red)' }} title="Em aberto: passaram do prazo e não foram concluídas. Histórico: concluídas depois do prazo de resolução."><div className="k"><i />Violados em aberto</div><div className="v">{cnt('breach')}</div><div className="s">+ {cnt('late')} resolvido{cnt('late') === 1 ? '' : 's'} fora do SLA (histórico)</div></div>
          <div className="kpi" style={{ '--c': 'var(--grn)' }} title="Concluídas dentro do prazo ÷ todas as concluídas com relógio de SLA."><div className="k"><i />Cumprimento</div><div className="v">{cnt('met') + cnt('late') ? String(Math.round(cnt('met') / (cnt('met') + cnt('late')) * 1000) / 10).replace('.', ',') + '%' : '—'}</div><div className="s">{cnt('met')} de {cnt('met') + cnt('late')} concluídas no prazo · resposta: {rows.filter(r => r.s.resp && r.s.rOk).length}/{rows.filter(r => r.s.resp).length}</div></div>
          <div className="kpi" style={{ '--c': 'var(--blue)' }}><div className="k"><i />Pausados</div><div className="v">{cnt('wait')}</div><div className="s">aguardando validação ou bloqueio</div></div>
          <div className="kpi"><div className="k"><i />Relógio parado</div><div className="v">{tasks.filter(t => !t.openedAt).length}</div><div className="s">no backlog</div></div>
        </div>
        <div className="grid2">
          <div className="card">
            <div className="card-h"><h3>Política de SLA (horas úteis)</h3>{!admin && <span className="r note">só administradores editam</span>}</div>
            <table className="tbl" style={{ width: '100%' }}>
              <thead><tr><th>Prioridade</th><th className="num">Resposta</th><th className="num">Resolução</th><th>Exemplo</th></tr></thead>
              <tbody>
                {Object.keys(PN).map(p => (
                  <tr key={p}>
                    <td><PrioFlag t={{ imp: { P1: 1, P2: 1, P3: 2, P4: 3 }[p], urg: { P1: 1, P2: 2, P3: 2, P4: 3 }[p] }} /></td>
                    <td className="num"><input className="numin" type="number" min="0.5" step="0.5" disabled={!admin} defaultValue={c.sla[p].r} key={'r' + c.sla[p].r} onBlur={e => +e.target.value !== c.sla[p].r && setSla(p, 'r', e.target.value)} aria-label={'Resposta ' + p} /> h</td>
                    <td className="num"><input className="numin" type="number" min="1" step="1" disabled={!admin} defaultValue={c.sla[p].s} key={'s' + c.sla[p].s} onBlur={e => +e.target.value !== c.sla[p].s && setSla(p, 's', e.target.value)} aria-label={'Resolução ' + p} /> h</td>
                    <td className="muted" style={{ whiteSpace: 'normal' }}>{EX[p]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note">
              Horário comercial: <input className="numin" type="number" min="0" max="23" disabled={!admin} defaultValue={c.h0} key={'h0' + c.h0} onBlur={e => +e.target.value !== c.h0 && setH('h0', e.target.value)} aria-label="Início" /> às{' '}
              <input className="numin" type="number" min="1" max="24" disabled={!admin} defaultValue={c.h1} key={'h1' + c.h1} onBlur={e => +e.target.value !== c.h1 && setH('h1', e.target.value)} aria-label="Fim" /> h, de segunda a sexta.
              Resposta = primeira vez em andamento. Resolução = concluída. O relógio pausa nos status do tipo “Pausa o SLA”.
            </p>
          </div>
          <div className="card">
            <div className="card-h"><h3>Matriz de prioridade ITIL</h3></div>
            <div className="mx">
              <div className="h" />
              {[1, 2, 3].map(u => <div key={u} className="h">Urgência {LVU[u].toLowerCase()}</div>)}
              {[1, 2, 3].map(i => [
                <div key={'i' + i} className="h" style={{ textAlign: 'left' }}>Impacto {LV[i].toLowerCase()}</div>,
                ...[1, 2, 3].map(u => <div key={i + '-' + u} className={prioOf(i, u)}>{prioOf(i, u)}</div>),
              ])}
            </div>
            <p className="note">
              <b>Incidente</b>: algo quebrado. <b>Problema</b>: causa raiz a investigar. <b>Requisição de mudança</b>: alteração de tela ou regra. <b>Requisição de serviço</b>: sessões, envio de ata, melhorias.
            </p>
          </div>
        </div>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="card-h" style={{ padding: '14px 18px 0' }}><h3>Relógio de SLA por tarefa</h3><span className="r note">{rows.length} com relógio iniciado</span></div>
          {rows.length ? (
            <div style={{ overflow: 'auto', padding: '10px 0 0' }}>
              <table className="tbl" style={{ width: '100%', border: 0, borderRadius: 0 }}>
                <thead><tr><th>ID</th><th>Tarefa</th><th>Prioridade</th><th>Tipo</th><th>Aberta</th><th>Resposta</th><th>Consumo</th><th>Estado</th></tr></thead>
                <tbody>
                  {rows.map(({ t, s }) => (
                    <tr key={t.id} onClick={() => open(t.id)} style={{ cursor: 'pointer' }}>
                      <td><b>{t.id}</b></td><td style={{ maxWidth: 320 }}>{t.t}</td><td><PrioFlag t={t} /></td><td className="muted">{t.tipo}</td>
                      <td className="num">{fDT(t.openedAt)}</td>
                      <td className="num">{s.st === 'na' ? '—' : s.resp ? (s.rOk ? <span style={{ color: 'var(--grn)' }}>cumprida</span> : <span style={{ color: 'var(--red)' }}>fora</span>) : 'meta ' + s.rt + ' h'}</td>
                      <td style={{ minWidth: 170 }}><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Meter v={Math.min(100, s.pct * 100)} c={s.pct >= 1 ? 'var(--red)' : s.pct >= 0.75 ? 'var(--amb)' : 'var(--grn)'} style={{ flex: 1 }} /><span className="note">{Math.round(s.pct * 100)}% de {s.tgt} h</span></div></td>
                      <td><SlaChip s={s} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="note" style={{ padding: 18 }}>Nenhuma tarefa com relógio iniciado.</p>}
        </div>
        {guest && <p className="note">Você está como convidado: pode ver e comentar.</p>}
      </div>
    </div>
  );
}
