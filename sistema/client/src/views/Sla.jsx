import { LV, LVU, PN, fDT, prioOf, sla } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import { ChipP, ChipSla } from '../ui.jsx';

const EX = { P1: 'Filtro errado, critério da faixa', P2: 'Botões quebrados, telas a remover', P3: 'Ajustes de visual e destaque', P4: 'Sugestões e melhorias futuras' };

export default function Sla({ open }) {
  const { S, now, act } = useApp();
  const c = S.cfg;
  const rows = S.tasks.filter(t => t.openedAt).map(t => ({ t, s: sla(t, c, now) })).sort((a, b) => b.s.pct - a.s.pct);
  const cnt = k => rows.filter(r => r.s.st === k).length;
  const setSla = (p, k, v) => { v = parseFloat(v); if (v > 0) act(() => api.updateCfg({ sla: { [p]: { [k]: v } } }), 'SLA ' + p + ' alterado'); };
  const setH = (k, v) => { v = parseInt(v, 10); if (v >= 0 && v <= 24) act(() => api.updateCfg({ [k]: v }), 'Horário comercial alterado'); };

  return (
    <>
      <div className="kpis">
        <div className="kpi grn"><b>{cnt('ok') + cnt('met')}</b><span>no prazo ou cumpridos</span></div>
        <div className="kpi amb"><b>{cnt('risk')}</b><span>em risco (≥ 75% do tempo)</span></div>
        <div className="kpi red"><b>{cnt('breach') + cnt('late')}</b><span>violados</span></div>
        <div className="kpi"><b>{cnt('wait')}</b><span>pausados (aguardando validação ou bloqueio)</span></div>
        <div className="kpi"><b>{S.tasks.filter(t => !t.openedAt).length}</b><span>no backlog, relógio parado</span></div>
      </div>
      <div className="grid2">
        <div className="panel pol">
          <h3>Política de SLA (horas úteis)</h3>
          <div className="scroll">
            <table>
              <thead><tr><th>Prioridade</th><th className="num">Resposta</th><th className="num">Resolução</th><th>Exemplo de uso</th></tr></thead>
              <tbody>
                {Object.keys(PN).map(p => (
                  <tr key={p}>
                    <td><ChipP p={p} /> {PN[p].slice(3)}</td>
                    <td className="num"><input type="number" min="0.5" step="0.5" defaultValue={c.sla[p].r} key={'r' + c.sla[p].r} onBlur={e => +e.target.value !== c.sla[p].r && setSla(p, 'r', e.target.value)} aria-label={'Resposta ' + p} /> h</td>
                    <td className="num"><input type="number" min="1" step="1" defaultValue={c.sla[p].s} key={'s' + c.sla[p].s} onBlur={e => +e.target.value !== c.sla[p].s && setSla(p, 's', e.target.value)} aria-label={'Resolução ' + p} /> h</td>
                    <td className="muted">{EX[p]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">
            Horário comercial: <input type="number" min="0" max="23" defaultValue={c.h0} key={'h0' + c.h0} onBlur={e => +e.target.value !== c.h0 && setH('h0', e.target.value)} aria-label="Início" /> às{' '}
            <input type="number" min="1" max="24" defaultValue={c.h1} key={'h1' + c.h1} onBlur={e => +e.target.value !== c.h1 && setH('h1', e.target.value)} aria-label="Fim" /> h, de segunda a sexta.
            Resposta = primeira vez em "Em andamento". Resolução = "Concluído". O relógio pausa em "Aguardando validação" e "Bloqueado".
          </p>
        </div>
        <div className="panel">
          <h3>Matriz de prioridade ITIL: impacto × urgência</h3>
          <div className="mx">
            <div className="h" />
            {[1, 2, 3].map(u => <div key={u} className="h">Urgência {LVU[u].toLowerCase()}</div>)}
            {[1, 2, 3].map(i => [
              <div key={'i' + i} className="h" style={{ textAlign: 'left' }}>Impacto {LV[i].toLowerCase()}</div>,
              ...[1, 2, 3].map(u => <div key={i + '-' + u} className={prioOf(i, u)}>{prioOf(i, u)}</div>),
            ])}
          </div>
          <p className="note">
            Tipos de registro: <b>Incidente</b> (algo quebrado: botão travado, filtro errado), <b>Problema</b> (causa raiz a investigar: critério da faixa, termo "geia"),
            {' '}<b>Requisição de mudança</b> (alteração de tela ou regra) e <b>Requisição de serviço</b> (sessões, envio de ata, melhorias).
          </p>
        </div>
      </div>
      <h2>Relógio de SLA por atividade</h2>
      {rows.length ? (
        <div className="panel scroll">
          <table>
            <thead><tr><th>ID</th><th>Atividade</th><th>P</th><th>Tipo</th><th>Aberta</th><th>Resposta</th><th>Consumo da resolução</th><th>Estado</th></tr></thead>
            <tbody>
              {rows.map(({ t, s }) => (
                <tr key={t.id} onClick={() => open(t.id)} style={{ cursor: 'pointer' }}>
                  <td><b>{t.id}</b></td><td>{t.t}</td><td><ChipP p={s.p} /></td><td className="muted">{t.tipo}</td>
                  <td className="num">{fDT(t.openedAt)}</td>
                  <td className="num">{s.st === 'na' ? '—' : s.resp ? (s.rOk ? <span style={{ color: 'var(--grn)' }}>cumprida</span> : <span style={{ color: 'var(--red)' }}>fora</span>) : 'meta ' + s.rt + ' h'}</td>
                  <td className="num">
                    <span className="meter"><i style={{ width: Math.min(100, s.pct * 100) + '%', background: s.pct >= 1 ? 'var(--red)' : s.pct >= 0.75 ? 'var(--amb)' : 'var(--grn)' }} /></span>
                    {Math.round(s.pct * 100)}% de {s.tgt || '—'} h
                  </td>
                  <td><ChipSla s={s} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="empty">Nenhuma atividade com relógio iniciado.</div>}
    </>
  );
}
