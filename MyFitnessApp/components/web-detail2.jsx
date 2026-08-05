// More web detail pages: Training, Composition, Sleep, Heart, Goals

// All domain processing (sleep pivot, training volumes, focus totals,
// exercise normalization, gait/heart averages, macro goals in grams) is
// pre-computed in health_analyzer and read directly from window.APP_DATA.
// Any inline reductions below operate on the currently visible UI window
// (offset/chunk) — UI state, not domain logic.
const _sumK = (arr, k) => (arr || []).reduce((s, x) => s + (x?.[k] || 0), 0);
const _avgK = (arr, k) => { const a = arr || []; return a.length ? _sumK(a, k) / a.length : 0; };

// Stable colours per muscle group for the combined sessions/focus chart.
const FOCUS_COLOR = {
  Petto: '#8b2e2a', Gambe: '#3b5a3c', Dorsali: '#3f5867', Dorso: '#3f5867',
  Addominali: '#b8761f', Tricipiti: '#c97b3f', Bicipiti: '#5a7a9a',
  Spalle: '#7a9cb8', Avanbracci: '#b89968', Aerobico: '#9ab5c9',
};
const focusColor = (f) => FOCUS_COLOR[f] || 'var(--ink-4)';

function TrainingPage() {
  const [tf, setTf] = React.useState('W');
  const [trOff, setTrOff] = React.useState(0);
  // Hoisted here (not inside the JSX IIFE below) so the hook is always called
  // at the top level of the component — Rules of Hooks.
  const [selExercise, setSelExercise] = React.useState('');
  React.useEffect(() => { setTrOff(0); }, [tf]);
  const D = window.APP_DATA;
  const g = D.goals.training;

  const allSessions = D.training_sessions[tf] || [];
  const sessChunk = tf === 'D' ? 7 : tf === 'W' ? 8 : 8;
  const sessions = H.sliceAtOffset(allSessions, sessChunk, trOff, 1);
  const focusAgg = D.training_focus[tf] || [];
  const xLabel = (date) => tf === 'D' ? H.fmt.dayShort(date) : tf === 'W' ? H.fmt.weekLabel(date) : H.fmt.monthLabel(date);

  const trMinOff = -Math.max(0, allSessions.length - sessChunk);
  const trNavLabel = sessions.length
    ? H.fmt.dayShort(sessions[0].date) + ' → ' + H.fmt.dayShort(sessions[sessions.length-1].date)
    : '—';

  const [focusSel, setFocusSel] = React.useState(null);
  // Slice-based totals (window-dependent UI reductions)
  const totSessions = _sumK(sessions, 'n_sessions');
  const totTime     = _sumK(sessions, 'total_time_min');
  const totEx       = _sumK(sessions, 'total_exercises');
  const totSkip     = _sumK(sessions, 'total_skipped');

  // Focus tally over the currently selected timeframe (sum across periods).
  const focusTotal = {};
  focusAgg.forEach(f => {
    if (!focusTotal[f.focus]) focusTotal[f.focus] = { exercises: 0, sets: 0 };
    focusTotal[f.focus].exercises += f.n_exercises;
    focusTotal[f.focus].sets += f.n_sets;
  });
  const focusList = Object.entries(focusTotal).map(([k,v]) => ({ label: k, value: v.sets, sub: `${v.exercises} esercizi` }))
    .sort((a,b) => b.value - a.value);

  // Sessions grouped by focus are pre-computed server-side.
  const sessionsByFocus = D.training_sessions_by_focus || {};
  const exerciseAggs    = D.training_exercise_aggregates || {};
  const allFocuses = Object.keys(sessionsByFocus).sort();
  const defaultFocus = focusSel || allFocuses[0];

  // Attach raw `training_ex` rows for the chosen focus so the comparator can
  // still display per-set info (weight_raw, rest_raw, notes).  Lookup only —
  // all aggregations (volume, focuses-of-session) already live on the
  // pre-computed record.
  const focusSessions = (sessionsByFocus[defaultFocus] || []).map(s => ({
    ...s,
    ex: (D.training_ex || []).filter(e => e.date === s.date && e.focus === defaultFocus),
  }));
  const latestFocusSess = focusSessions[focusSessions.length - 1];
  const prevFocusSess   = focusSessions[focusSessions.length - 2];

  // Most-similar previous session: among all sessions before the latest, the one
  // whose exercise set overlaps most with the latest (Jaccard), ties → most recent.
  const simFocusSess = (() => {
    if (!latestFocusSess || focusSessions.length < 2) return null;
    const curSet = new Set((latestFocusSess.ex || []).map(e => e.exercise_norm));
    if (!curSet.size) return null;
    const cands = focusSessions.slice(0, -1);
    let best = null, bestScore = -1;
    for (let i = cands.length - 1; i >= 0; i--) {
      const cs = new Set((cands[i].ex || []).map(e => e.exercise_norm));
      const inter = [...curSet].filter(x => cs.has(x)).length;
      const uni = new Set([...curSet, ...cs]).size;
      const score = uni ? inter / uni : 0;
      if (score > bestScore) { bestScore = score; best = cands[i]; }
    }
    return best;
  })();

  const exLatest = latestFocusSess ? (exerciseAggs[defaultFocus]?.[latestFocusSess.date] || []) : [];
  const exPrev   = prevFocusSess   ? (exerciseAggs[defaultFocus]?.[prevFocusSess.date]   || []) : [];

  const sessionDates = [...new Set((D.training_ex||[]).map(e => e.date))].sort().reverse();

  return (
    <div>
      <PageHeader
        title="Allenamento"
        subtitle="Schede, focus muscolari, volumi. Il confronto esercizi mostra lo stesso focus muscolare: sessione più recente vs sessione precedente dello stesso tipo."
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <PeriodNav offset={trOff} setOffset={setTrOff} label={trNavLabel} minOffset={trMinOff} />
            <TfTabs value={tf} onChange={setTf} />
          </div>
        }
      />

      <div className="grid g-4" style={{ marginBottom: 20 }}>
        <div className="card card-tight"><div className="eyebrow">Sessioni</div><MetricNum sm value={totSessions} /><div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>ob. {g.sessioni_settimana}/sett</div></div>
        <div className="card card-tight"><div className="eyebrow">Tempo totale</div><MetricNum sm value={Math.round(totTime)} unit="min" /><div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>media {totSessions>0?Math.round(totTime/totSessions):0} min/sess</div></div>
        <div className="card card-tight"><div className="eyebrow">Esercizi totali</div><MetricNum sm value={totEx} /><div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>in tutte le sessioni</div></div>
        <div className="card card-tight"><div className="eyebrow">Esercizi saltati</div><MetricNum sm value={totSkip} /><div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>{totEx>0?Math.round(totSkip/totEx*100):0}% del totale</div></div>
      </div>

      <div className="grid g-12">
        <div className="card col-7">
          <div className="eyebrow">Sessioni e frequenza gruppi muscolari · {tf==='D'?'giorno':tf==='W'?'settimana':'mese'}</div>
          <div style={{ marginTop: 12 }}>
            <MuscleHeatmap
              records={(() => { const dset = new Set(sessions.map(s => s.date)); return focusAgg.filter(r => dset.has(r.date)); })()}
              sessions={sessions}
              w={640}
              h={(() => { const nf = [...new Set(focusAgg.map(r => r.focus))].length || 1; return nf * 34 + 30; })()}
            />
          </div>
          <div className="mono muted" style={{ fontSize: 11, marginTop: 10 }}>riga «Sessioni» = n. allenamenti nel periodo · celle = serie per gruppo (più scuro = più serie)</div>
        </div>

        <div className="card col-5">
          <div className="eyebrow">Focus muscolari · serie totali</div>
          <div style={{ marginTop: 14 }}>
            <HBarList items={focusList} w={380} unit=" serie" color="var(--c-exercise)" />
          </div>
        </div>

        {/* Same-focus comparator */}
        <div className="card col-12">
          <div className="row-between" style={{ marginBottom: 16 }}>
            <div>
              <div className="eyebrow">Confronto stesso focus muscolare</div>
              {focusSessions.length >= 2 && (
                <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>
                  {H.fmt.dayShort(prevFocusSess?.date)} → {H.fmt.dayShort(latestFocusSess?.date)}
                </div>
              )}
            </div>
            <select value={defaultFocus} onChange={e => setFocusSel(e.target.value)}
              style={{ fontFamily: 'inherit', fontSize: 12, padding: '6px 12px', borderRadius: 999,
                background: 'var(--bg-card)', border: '1px solid var(--rule-2)', color: 'var(--ink)' }}>
              {allFocuses.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          {focusSessions.length < 2 ? (
            <div className="mono muted" style={{ fontSize: 12 }}>Servono almeno 2 sessioni con il focus "{defaultFocus}" per il confronto.</div>
          ) : (
            <FocusComparisonBlock prevSess={prevFocusSess} currSess={latestFocusSess} simSess={simFocusSess} />
          )}
          {focusSessions.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <div className="eyebrow" style={{ marginBottom: 10 }}>Andamento volume · {defaultFocus}</div>
              <BarChart
                data={focusSessions.map(s=>({label:H.fmt.dayShort(s.date),v:Math.round(s.volume/1000*10)/10}))}
                w={1100} h={140} color="var(--c-exercise)" unit="t" />
            </div>
          )}
        </div>

        {/* Derived training metrics */}
        {(() => {
          const TC = D.training_computed || {};
          const tonnage = TC.tonnage || [];
          const density = TC.training_density || [];
          const fatigue = TC.fatigue_index || [];
          const trimp = TC.trimp || [];
          const tEffectHrv = TC.training_effect_hrv || [];
          const oneRm = TC.one_rm || {};
          const exercises = Object.keys(oneRm).slice(0, 6);
          // selExercise state is hoisted to the component top; fall back to the
          // first exercise until the user picks one.
          const selEx = selExercise || exercises[0] || '';
          const selOneRm = oneRm[selEx] || [];
          const relStr = (TC.relative_strength || {})[selEx] || [];
          const muscleQ = (TC.muscle_quality || {})[selEx] || [];
          const volPerKg = TC.volume_per_kg_muscle || [];
          return (
            <>
              {tonnage.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Tonnellaggio per sessione</div>
                  <div style={{ marginTop: 12 }}>
                    <BarChart data={tonnage.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))} w={520} h={200} color="var(--c-exercise)" unit="t" />
                  </div>
                </div>
              )}
              {density.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Densità allenamento (kg/min)</div>
                  <div style={{ marginTop: 12 }}>
                    <LineChart data={density.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))} w={520} h={200} color="var(--c-move)" unit=" kg/min" />
                  </div>
                </div>
              )}
              {exercises.length > 0 && (
                <div className="card col-12">
                  <div className="row-between" style={{ marginBottom: 12 }}>
                    <div className="eyebrow">1RM stimato — trend per esercizio (Epley)</div>
                    <select value={selEx} onChange={e => setSelExercise(e.target.value)}
                      style={{ fontFamily: 'inherit', fontSize: 12, padding: '6px 12px', borderRadius: 999,
                        background: 'var(--bg-card)', border: '1px solid var(--rule-2)', color: 'var(--ink)' }}>
                      {Object.keys(oneRm).map(ex => <option key={ex} value={ex}>{ex}</option>)}
                    </select>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
                    <div>
                      <div className="mono muted" style={{ fontSize: 10, marginBottom: 8 }}>1RM STIMATO</div>
                      {selOneRm.length > 0 ? (
                        <LineChart data={selOneRm.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))} w={340} h={160} color="var(--c-exercise)" unit=" kg" hideLabels />
                      ) : <div className="mono muted" style={{ fontSize: 11 }}>Nessun dato</div>}
                    </div>
                    <div>
                      <div className="mono muted" style={{ fontSize: 10, marginBottom: 8 }}>FORZA RELATIVA (1RM/peso)</div>
                      {relStr.length > 0 ? (
                        <LineChart data={relStr.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))} w={340} h={160} color="var(--c-move)" fmtY={v=>v.toFixed(2)} hideLabels />
                      ) : <div className="mono muted" style={{ fontSize: 11 }}>Nessun dato composizione</div>}
                    </div>
                    <div>
                      <div className="mono muted" style={{ fontSize: 10, marginBottom: 8 }}>MUSCLE QUALITY (1RM/massa musc.)</div>
                      {muscleQ.length > 0 ? (
                        <LineChart data={muscleQ.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))} w={340} h={160} color="var(--good)" fmtY={v=>v.toFixed(2)} hideLabels />
                      ) : <div className="mono muted" style={{ fontSize: 11 }}>Nessun dato composizione</div>}
                    </div>
                  </div>
                </div>
              )}
              {volPerKg.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Volume Load per kg muscolo</div>
                  <div style={{ marginTop: 12 }}>
                    <BarChart data={volPerKg.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))} w={520} h={200} color="var(--c-exercise)" unit=" kg/kg" />
                  </div>
                </div>
              )}
              {fatigue.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Indice fatica intra-sessione</div>
                  <div style={{ marginTop: 12 }}>
                    <BandedLineChart
                      data={fatigue.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))}
                      w={520} h={200} color="var(--warn)"
                      bands={[{ from: 0, to: 0.8, color: 'var(--bad)', label: 'fatica sign.' }]}
                      fmtY={v => v.toFixed(2)} />
                  </div>
                </div>
              )}
              {trimp.length > 0 && tonnage.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">TRIMP cardio + Volume muscolare</div>
                  <div style={{ marginTop: 12 }}>
                    <DualAxisLineChart
                      dataA={trimp.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))}
                      dataB={tonnage.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))}
                      w={520} h={200} colorA="var(--bad)" colorB="var(--c-exercise)"
                      labelA="TRIMP" labelB="Tonnellaggio" unitA="" unitB="t" />
                  </div>
                </div>
              )}
              {tEffectHrv.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Training Effect su HRV (ΔHRV)</div>
                  <div style={{ marginTop: 12 }}>
                    <CenteredBar
                      data={tEffectHrv.map(d=>({label:H.fmt.dayShort(d.date),v:d.value}))}
                      w={520} h={200} unit=" ms"
                      refLines={[
                        { value:  10, label: '+10ms', color: 'var(--good)' },
                        { value:   5, label: '+5ms',  color: 'var(--warn)' },
                        { value:  -5, label: '-5ms',  color: 'var(--warn)' },
                        { value: -10, label: '-10ms', color: 'var(--bad)'  },
                      ]} />
                  </div>
                  <div className="mono muted" style={{ fontSize: 11, marginTop: 6 }}>verde = HRV migliorato dopo allenamento · rosso = peggiorato</div>
                </div>
              )}
            </>
          );
        })()}

        {/* Recent sessions, broken down by muscle group */}
        <div className="card col-12">
          <div className="eyebrow">Sessioni recenti · dettaglio completo per gruppo muscolare</div>
          <div style={{ marginTop: 14 }}>
            {sessionDates.slice(0, 5).map(date => {
              const ex = D.training_ex.filter(e => e.date === date);
              const sessInfo = (D.training_sessions.D||[]).find(s => s.date === date);
              const focuses = [...new Set(ex.map(e => e.focus))];
              // `volume` is pre-computed per exercise row
              const volume = ex.reduce((s,e) => s + (e.volume || 0), 0);
              return (
                <div key={date} style={{ padding: '16px 0', borderBottom: '1px solid var(--rule)' }}>
                  <div className="row-between" style={{ marginBottom: 12 }}>
                    <div>
                      <div className="serif" style={{ fontSize: 22 }}>{focuses.join(' + ')}</div>
                      <div className="mono muted" style={{ fontSize: 11, marginTop: 2 }}>
                        {H.fmt.dayShort(date)} · scheda {ex[0]?.scheda} · {sessInfo?.total_time_min||'—'} min · {(volume/1000).toFixed(1)}t
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 16 }}>
                      <Stat label="Esercizi" v={ex.length} />
                      <Stat label="Serie" v={ex.reduce((s,e)=>s+(e.sets||0),0)} />
                      <Stat label="Skip" v={ex.filter(e=>e.skipped).length} />
                    </div>
                  </div>
                  {focuses.map(focus => {
                    const focusEx = ex.filter(e => e.focus === focus);
                    return (
                      <div key={focus} style={{ marginBottom: 12 }}>
                        <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6, color: 'var(--c-exercise)' }}>{focus}</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 6 }}>
                          {focusEx.map((e,i) => (
                            <div key={i} style={{ fontSize: 12, padding: '8px 12px', background: 'var(--bg)', borderRadius: 8, opacity: e.skipped?0.45:1 }}>
                              <div style={{ fontWeight: 500 }}>{e.exercise}</div>
                              <div className="mono muted" style={{ fontSize: 10, marginTop: 3, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                <SetsReps raw={e.sets_reps_raw} sets={e.sets} reps={e.reps} />
                                {H.kgOnly(e.weight_raw) && <span>· {H.kgOnly(e.weight_raw)}</span>}
                                {e.rest_raw && e.rest_raw !== '-' && <span>· rec. {e.rest_raw}</span>}
                              </div>
                              {e.notes && <div className="mono muted" style={{ fontSize: 9, marginTop: 2, fontStyle: 'italic' }}>{e.notes}</div>}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// Rep cell: structured sets×reps, highlighting super sets / pyramids.
function RepCell({ ex, dim }) {
  if (!ex) return <span className="mono muted" style={{ fontSize: 11 }}>—</span>;
  return (
    <span className="mono" style={{ fontSize: 11, opacity: dim ? 0.35 : 1 }}>
      <SetsReps raw={ex.sets_reps_raw} sets={ex.sets} reps={ex.reps} compact />
    </span>
  );
}

// Kg cell: per-set kg in the same "›" format as reps. "—" when bodyweight.
function KgCell({ ex, dim }) {
  const segs = ex ? H.kgSegments(ex.weight_raw) : [];
  if (!segs.length) return <span className="mono muted" style={{ fontSize: 11 }}>—</span>;
  const fmt = (n) => (Math.round(n * 10) / 10).toString();
  return (
    <span className="mono" style={{ fontSize: 11, opacity: dim ? 0.35 : 1 }}>
      {segs.map(fmt).join(' › ')}<span style={{ color: 'var(--ink-3)' }}> kg</span>
    </span>
  );
}

// Percentage delta (b vs a) with direction colour; positive is "good" (more load).
function DeltaPct({ a, b }) {
  if (a == null || b == null || a === 0) return <span className="mono muted" style={{ fontSize: 11 }}>—</span>;
  const pct = (b - a) / a * 100;
  const col = pct > 0.5 ? 'var(--good)' : pct < -0.5 ? 'var(--bad)' : 'var(--ink-3)';
  const arrow = pct > 0.5 ? '↑' : pct < -0.5 ? '↓' : '·';
  return <span className="mono" style={{ fontSize: 11, color: col }}>{arrow}{Math.abs(pct).toFixed(0)}%</span>;
}

function FocusComparisonBlock({ prevSess, currSess, simSess }) {
  const prevEx = prevSess?.ex || [];
  const currEx = currSess?.ex || [];
  // Show the "most similar" column only when it differs from the immediate previous.
  const showSim = !!(simSess && simSess.date && simSess.date !== prevSess?.date);
  const simEx = showSim ? (simSess.ex || []) : [];

  // `volume` is pre-computed per exercise row
  const totVolPrev = prevEx.reduce((s, e) => s + (e.volume || 0), 0);
  const totVolCurr = currEx.reduce((s, e) => s + (e.volume || 0), 0);
  const totVolSim  = simEx.reduce((s, e) => s + (e.volume || 0), 0);
  const volDelta = totVolPrev > 0 ? Math.round((totVolCurr - totVolPrev) / totVolPrev * 100) : 0;

  // Columns left→right: [most similar?], previous, current
  const cols = [];
  if (showSim) cols.push({ key: 'sim', ex: simEx, label: H.fmt.dayShort(simSess.date), tag: '+ simile' });
  cols.push({ key: 'prev', ex: prevEx, label: H.fmt.dayShort(prevSess?.date), tag: 'precedente' });
  cols.push({ key: 'curr', ex: currEx, label: H.fmt.dayShort(currSess?.date), tag: 'attuale' });
  const prevIdx = cols.findIndex(c => c.key === 'prev');
  const currIdx = cols.findIndex(c => c.key === 'curr');
  const simIdx  = cols.findIndex(c => c.key === 'sim');
  // Each session = 2 columns (rep, kg); then ΔKG and Δ1RM (curr vs baseline).
  const gridCols = `1.7fr ${cols.map(() => '0.95fr 1.15fr').join(' ')} 0.8fr 0.85fr`;

  const allFocuses = [...new Set([...prevEx, ...currEx, ...simEx].map(e => e.focus))].sort();
  const hdr = { fontSize: 9, paddingBottom: 6, borderBottom: '1px solid var(--rule)' };

  return (
    <div>
      <div style={{ display: 'flex', gap: 28, marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid var(--rule)' }}>
        {showSim && <div><div className="mono muted" style={{ fontSize: 10 }}>VOL. + SIMILE</div><div className="serif" style={{ fontSize: 22 }}>{(totVolSim/1000).toFixed(1)}<span className="mono muted" style={{ fontSize: 11, marginLeft: 4 }}>t</span></div><div className="mono muted" style={{ fontSize: 9 }}>{H.fmt.dayShort(simSess.date)}</div></div>}
        <div><div className="mono muted" style={{ fontSize: 10 }}>VOLUME PREC.</div><div className="serif" style={{ fontSize: 22 }}>{(totVolPrev/1000).toFixed(1)}<span className="mono muted" style={{ fontSize: 11, marginLeft: 4 }}>t</span></div></div>
        <div><div className="mono muted" style={{ fontSize: 10 }}>VOLUME ATT.</div><div className="serif" style={{ fontSize: 22 }}>{(totVolCurr/1000).toFixed(1)}<span className="mono muted" style={{ fontSize: 11, marginLeft: 4 }}>t</span></div></div>
        <div style={{ alignSelf: 'flex-end', paddingBottom: 4 }}><Delta value={volDelta} /></div>
      </div>
      {allFocuses.map(focus => {
        const exByCol = cols.map(c => c.ex.filter(e => e.focus === focus));
        // `exercise_norm` is pre-computed per exercise row in health_analyzer
        const allNorms = [...new Set(exByCol.flat().map(e => e.exercise_norm))];
        return (
          <div key={focus} style={{ marginBottom: 20, overflowX: 'auto' }}>
            <div className="eyebrow" style={{ fontSize: 10, marginBottom: 8, color: 'var(--c-exercise)' }}>{focus}</div>
            <div style={{ display: 'grid', gridTemplateColumns: gridCols, gap: '2px 10px', alignItems: 'center', minWidth: 220 + cols.length * 190 }}>
              <div className="mono muted" style={hdr}>ESERCIZIO</div>
              {cols.map(c => (
                <React.Fragment key={c.key}>
                  <div className="mono muted" style={{ ...hdr, textAlign: 'right' }}>
                    {c.label}<div style={{ fontSize: 8, color: c.key === 'sim' ? 'var(--c-exercise)' : 'var(--ink-4)' }}>{c.tag} · rep</div>
                  </div>
                  <div className="mono muted" style={{ ...hdr, textAlign: 'right' }}>kg</div>
                </React.Fragment>
              ))}
              <div className="mono muted" style={{ ...hdr, textAlign: 'right' }}>Δ kg</div>
              <div className="mono muted" style={{ ...hdr, textAlign: 'right' }}>Δ 1RM</div>
              {allNorms.map(norm => {
                const found = exByCol.map(arr => arr.find(e => e.exercise_norm === norm));
                const ep = found[prevIdx];
                const ec = found[currIdx];
                const name = (found.find(Boolean) || {}).exercise;
                const isNew = !ep && !!ec;
                const isDropped = !!ep && !ec;
                const cell = { padding: '5px 0', borderBottom: '1px solid var(--rule)', textAlign: 'right' };
                return (
                  <React.Fragment key={norm}>
                    <div style={{ fontSize: 12, padding: '5px 0', borderBottom: '1px solid var(--rule)', opacity: isDropped ? 0.4 : 1 }}>
                      {name}
                      {isNew     && <span className="mono" style={{ fontSize: 9, color: 'var(--good)',   marginLeft: 6 }}>nuovo</span>}
                      {isDropped && <span className="mono" style={{ fontSize: 9, color: 'var(--ink-4)', marginLeft: 6 }}>rimosso</span>}
                    </div>
                    {found.map((e, i) => {
                      const dim = (i === currIdx && isDropped) || (i === prevIdx && isNew);
                      return (
                        <React.Fragment key={cols[i].key}>
                          <div style={cell}><RepCell ex={e} dim={dim} /></div>
                          <div style={cell}><KgCell ex={e} dim={dim} /></div>
                        </React.Fragment>
                      );
                    })}
                    {(() => {
                      // Baseline = previous exercise if present, else the most-similar.
                      const base = ep || (simIdx >= 0 ? found[simIdx] : null);
                      return (
                        <>
                          <div style={cell}><DeltaPct a={H.topKg(base)} b={H.topKg(ec)} /></div>
                          <div style={cell}><DeltaPct a={H.best1RM(base)} b={H.best1RM(ec)} /></div>
                        </>
                      );
                    })()}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
function Stat({ label, v }) {
  return (
    <div>
      <div className="serif" style={{ fontSize: 22, lineHeight: 1 }}>{v}</div>
      <div className="mono muted" style={{ fontSize: 10, textTransform: 'uppercase', marginTop: 2, letterSpacing: 0.1 }}>{label}</div>
    </div>
  );
}

// --- Composition -----------------------------------------------------------
function CompositionPage() {
  const [tf, setTf] = React.useState('W');
  const [compOff, setCompOff] = React.useState(0);
  React.useEffect(() => { setCompOff(0); }, [tf]);
  const D = window.APP_DATA;
  const allData = D.composizione[tf] || [];
  const ob   = D.composizione.obiettivi || {};
  const CHUNK = { D: 7, W: 8, M: 8 };
  const n = CHUNK[tf] || 8;
  const data = H.sliceAtOffset(allData, n, compOff, 1);
  const latest = data[data.length-1] || {};
  const first  = data[0] || {};
  const xLabel = (date) => tf==='M' ? H.fmt.monthLabel(date) : tf==='W' ? H.fmt.weekLabel(date) : H.fmt.dayShort(date);

  const compMinOff = -Math.max(0, allData.length - n);
  const compNavLabel = data.length
    ? H.fmt.dayShort(data[0].date) + ' \u2192 ' + H.fmt.dayShort(data[data.length-1].date)
    : '\u2014';

  const metrics = [
    { key: 'peso',                label: 'Peso',                 unit: 'kg', color: 'var(--ink)',        goal: ob.peso,             invert: true },
    { key: 'grasso',              label: 'Massa grassa',          unit: '%',  color: 'var(--c-move)',     goal: ob.grasso,           invert: true },
    { key: 'muscolo',             label: 'Massa muscolare',       unit: '%',  color: 'var(--c-exercise)', goal: ob.muscolo },
    { key: 'acqua',               label: 'Acqua corporea',        unit: '%',  color: 'var(--c-stand)',    goal: ob.acqua },
    { key: 'massa_ossea',         label: 'Massa ossea',           unit: 'kg', color: 'var(--ink-2)' },
    { key: 'grasso_viscerale',    label: 'Grasso viscerale',      unit: '',   color: 'var(--warn)',       goal: ob.grasso_viscerale, invert: true },
    { key: 'grasso_sottocutaneo', label: 'Grasso sottocutaneo',   unit: '%',  color: 'var(--c-fat)',      invert: true },
    { key: 'proteine',            label: 'Proteine corporee',     unit: '%',  color: 'var(--c-prot)' },
  ];

  return (
    <div>
      <PageHeader
        title="Composizione corporea"
        subtitle="Peso, massa grassa, massa muscolare e altri indicatori dalla bilancia smart."
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <PeriodNav offset={compOff} setOffset={setCompOff} label={compNavLabel} minOffset={compMinOff} />
            <Tabs options={[{value:'D',label:'Giorno'},{value:'W',label:'Settimana'},{value:'M',label:'Mese'}]} value={tf} onChange={setTf} />
          </div>
        }
      />

      {data.length === 0 ? (
        <div className="card" style={{ padding: 40, textAlign: 'center' }}>
          <div className="mono muted" style={{ fontSize: 14 }}>Nessun dato di composizione corporea disponibile.<br/>Aggiungi file xlsx nella cartella INPUT_COMPOSITION e rigenera i dati.</div>
        </div>
      ) : (
        <>
          <div className="grid g-4" style={{ marginBottom: 20 }}>
            {metrics.filter(m => latest[m.key] != null).map(m => {
              const delta = first[m.key] ? ((latest[m.key]-first[m.key])/first[m.key]*100) : 0;
              return (
                <div key={m.key} className="card">
                  <div className="eyebrow">{m.label}</div>
                  <div style={{ marginTop: 10, display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span className="serif" style={{ fontSize: 44, lineHeight: 1, color: m.color }}>{H.fmt.dec1(latest[m.key])}</span>
                    <span className="mono muted" style={{ fontSize: 12 }}>{m.unit}</span>
                  </div>
                  <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Delta value={delta.toFixed(1)} invert={m.invert} />
                    {m.goal != null && <span className="mono muted" style={{ fontSize: 11 }}>ob. {m.goal}{m.unit}</span>}
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <Sparkline data={data.map(d=>d[m.key]).filter(v=>v!=null)} w={260} h={40} color={m.color} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid g-12">
            <div className="card col-6">
              <div className="eyebrow">Peso · andamento</div>
              <div style={{ marginTop: 12 }}>
                <LineChart data={data.map(d=>({label:xLabel(d.date),v:d.peso}))} w={520} h={240} color="var(--ink)" goal={ob.peso} unit=" kg" />
              </div>
            </div>
            {(() => {
              const metRisk = (() => { const a = D.scores?.metabolic_risk; return Array.isArray(a) ? (a.slice(-1)[0]?.value ?? null) : H.latestScore('metabolic_risk'); })();
              const metAgeDelta = (() => { const a = D.scores?.metabolic_age_delta; return Array.isArray(a) ? (a.slice(-1)[0]?.value ?? null) : H.latestScore('metabolic_age_delta'); })();
              return (
                <div className="col-3" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="card" style={{ flex: 1 }}>
                    <div className="eyebrow">Rischio metabolico</div>
                    <div style={{ marginTop: 10, textAlign: 'center' }}>
                      <ProgressArc value={(metRisk || 0) / 100} size={90} stroke={8}
                        color={metRisk < 30 ? 'var(--good)' : metRisk < 60 ? 'var(--warn)' : 'var(--bad)'}
                        label={Math.round(metRisk || 0)} sublabel="/100" />
                    </div>
                  </div>
                  <div className="card" style={{ flex: 1 }}>
                    <div className="eyebrow">Età metabolica</div>
                    <div style={{ marginTop: 10, textAlign: 'center' }}>
                      <div className="serif" style={{ fontSize: 36, color: metAgeDelta <= 0 ? 'var(--good)' : 'var(--bad)' }}>
                        {metAgeDelta > 0 ? '+' : ''}{Math.round(metAgeDelta || 0)}
                      </div>
                      <div className="mono muted" style={{ fontSize: 11 }}>anni delta</div>
                    </div>
                  </div>
                </div>
              );
            })()}
            <div className="card col-3">
              <div className="eyebrow">Ripartizione attuale</div>
              <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <CompositionBar label="Massa grassa"    value={latest.grasso}  goal={ob.grasso}  color="var(--c-move)" />
                <CompositionBar label="Massa muscolare" value={latest.muscolo} goal={ob.muscolo} color="var(--c-exercise)" />
                <CompositionBar label="Acqua"           value={latest.acqua}   goal={ob.acqua}   color="var(--c-stand)" />
              </div>
            </div>
            <div className="card col-6">
              <div className="eyebrow">Grasso vs muscolare</div>
              <div style={{ marginTop: 12 }}>
                <DualLineChart
                  current={data.map(d=>({label:xLabel(d.date),v:d.muscolo}))}
                  previous={data.map(d=>({label:xLabel(d.date),v:d.grasso}))}
                  w={520} h={220} currentColor="var(--c-exercise)" previousColor="var(--c-move)" unit="%" />
              </div>
              <div className="mono muted" style={{ fontSize: 11, marginTop: 6 }}>linea piena: muscolare · tratteggiata: grassa</div>
            </div>
            <div className="card col-6">
              <div className="eyebrow">Acqua corporea</div>
              <div style={{ marginTop: 12 }}>
                <LineChart data={data.map(d=>({label:xLabel(d.date),v:d.acqua}))} w={520} h={220} color="var(--c-stand)" goal={ob.acqua} unit="%" />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Derived composition scores */}
      {(() => {
        const S = D.scores || {};
        const ffmi = (S.ffmi || {}).M || (S.ffmi || {}).W || [];
        const mfRatio = (S.muscle_fat_ratio || {}).M || (S.muscle_fat_ratio || {}).W || [];
        const hydration = (S.hydration_index || {}).M || (S.hydration_index || {}).W || [];
        const boneMass = (S.bone_mass_ratio || {}).M || (S.bone_mass_ratio || {}).W || [];
        return (
          <div className="grid g-12" style={{ marginTop: 24 }}>
            {ffmi.length > 0 && (
              <FlipCard className="col-6"
                front={<>
                  <div className="eyebrow">FFMI trend</div>
                  <div style={{ marginTop: 12 }}>
                    <BandedLineChart
                      data={ffmi.map(d => ({ label: H.fmt.monthLabel(d.date), v: d.value }))}
                      w={520} h={200} color="var(--c-exercise)"
                      bands={[
                        { from: 18, to: 20, color: 'var(--warn)', label: 'normale' },
                        { from: 20, to: 22, color: 'var(--good)', label: 'buono' },
                        { from: 22, to: 25, color: 'var(--c-exercise)', label: 'eccellente' },
                      ]}
                      unit="" fmtY={v => v.toFixed(1)} />
                  </div>
                </>}
                back={<FlipDesc title="FFMI — Fat-Free Mass Index" sections={[
                  { label: 'Formula', text: 'FFM = peso_kg × (1 − grasso% / 100)   [massa magra]\nFFMI = FFM / altezza_m²                 [kg/m²]' },
                  { label: 'Zone (maschi)', text: '< 18: sotto la media\n18–20: normale\n20–22: buono (allenato)\n22–25: eccellente (atleta naturale)\n> 25: limite fisiologico naturale' },
                  { label: 'Perché usarlo', text: 'Permette di comparare la massa muscolare indipendentemente da altezza e peso totale. Un BMI elevato può essere fuorviante; l\'FFMI distingue massa grassa da massa magra.' },
                ]} />}
              />
            )}
            {mfRatio.length > 0 && (
              <FlipCard className="col-6"
                front={<>
                  <div className="eyebrow">Rapporto muscolo/grasso</div>
                  <div style={{ marginTop: 12 }}>
                    <LineChart data={mfRatio.map(d => ({ label: H.fmt.monthLabel(d.date), v: d.value }))}
                      w={520} h={200} color="var(--c-exercise)" fmtY={v => v.toFixed(1)} />
                  </div>
                </>}
                back={<FlipDesc title="Rapporto Muscolo / Grasso" sections={[
                  { label: 'Formula', text: 'Ratio = muscolo% / grasso%' },
                  { label: 'Valori di riferimento (maschi adulti)', text: '> 2.0: ottimale (atleta)\n1.5–2.0: buono\n1.0–1.5: nella norma\n< 1.0: eccesso relativo di massa grassa' },
                  { label: 'Interpretazione', text: 'Un valore crescente indica miglioramento della composizione corporea. Due persone con lo stesso peso e BMI possono avere ratio molto diversi.\nTarget progressivo: aumento di 0.1/mese con protocollo combinato allenamento + dieta.' },
                ]} />}
              />
            )}
            {hydration.length > 0 && (
              <FlipCard className="col-6"
                front={<>
                  <div className="eyebrow">Hydration Index</div>
                  <div style={{ marginTop: 12 }}>
                    <BandedLineChart
                      data={hydration.map(d => ({ label: H.fmt.monthLabel(d.date), v: d.value }))}
                      w={520} h={200} color="var(--c-stand)"
                      bands={[{ from: 70, to: 75, color: 'var(--good)', label: 'target 70-75%' }]}
                      unit="%" fmtY={v => v.toFixed(1)} />
                  </div>
                </>}
                back={<FlipDesc title="Hydration Index" sections={[
                  { label: 'Formula', text: 'HI = acqua% / (1 − grasso% / 100) × 100\n\nRappresenta il contenuto idrico relativo alla massa magra.' },
                  { label: 'Target', text: '70–75%: idratazione ottimale della massa magra\n< 70%: possibile disidratazione relativa o ritenzione idrica (grasso elevato)\n> 75%: sovra-idratazione o misura imprecisa dalla bilancia' },
                  { label: 'Fonte dati', text: 'Derivato dalla bioimpedenzometria della bilancia smart. I valori possono variare in base all\'orario della misurazione, all\'idratazione della sera prima e all\'attività fisica recente.' },
                ]} />}
              />
            )}
            {boneMass.length > 0 && (
              <FlipCard className="col-6"
                front={<>
                  <div className="eyebrow">Massa ossea / peso</div>
                  <div style={{ marginTop: 12 }}>
                    <LineChart data={boneMass.map(d => ({ label: H.fmt.monthLabel(d.date), v: d.value }))}
                      w={520} h={200} color="var(--ink-3)" unit="%" fmtY={v => v.toFixed(1)} />
                  </div>
                </>}
                back={<FlipDesc title="Massa ossea relativa al peso" sections={[
                  { label: 'Formula', text: 'Bone_ratio = massa_ossea_kg / peso_totale_kg × 100 (%)' },
                  { label: 'Valori di riferimento', text: 'Maschi: ~3–5% del peso corporeo\nFemmine: ~2–4% del peso corporeo\n\nValori bassi in relazione al peso possono indicare ridotta densità ossea.' },
                  { label: 'Limite', text: 'La bilancia misura la massa ossea con bioimpedenza (BIA), che ha margine d\'errore del 10-15% rispetto a DEXA scan. Usare come indicatore di trend, non di valore assoluto.' },
                ]} />}
              />
            )}
          </div>
        );
      })()}
    </div>
  );
}

function CompositionBar({ label, value, goal, color }) {
  const pct = Math.min((value / Math.max(goal, value||1)) * 100, 100);
  return (
    <div>
      <div className="row-between" style={{ marginBottom: 4 }}>
        <span style={{ fontSize: 13 }}>{label}</span>
        <span className="mono muted" style={{ fontSize: 11 }}>{H.fmt.dec1(value)}% / {goal}%</span>
      </div>
      <div style={{ height: 8, borderRadius: 4, background: 'var(--rule)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: color, transition: 'width 0.5s' }} />
      </div>
    </div>
  );
}

// --- Sleep -----------------------------------------------------------------
function SleepPage() {
  const [tf, setTf] = React.useState('W');
  const [sleepOff, setSleepOff] = React.useState(0);
  React.useEffect(() => { setSleepOff(0); }, [tf]);
  const D = window.APP_DATA;
  const g = D.goals.sonno;
  const start = D.user.inizio_tracking || '2000-01-01';

  const sleepDaily   = (D.sleep_by_date.D || []).filter(d => d.date >= start);
  const sleepWeekly  = (D.sleep_by_date.W || []).filter(d => d.date >= start);
  const SLCHUNK = { D: 7, W: 8, M: 8 };
  const slChunk = SLCHUNK[tf];
  const sleepAgg = tf === 'D'
    ? H.sliceAtOffset(sleepDaily, slChunk, sleepOff, 1)
    : H.sliceAtOffset(sleepWeekly, slChunk, sleepOff, 1);

  const xLabel = (date) => tf === 'D' ? H.fmt.dayShort(date) : H.fmt.weekLabel(date);
  const periodLabel = tf === 'D' ? '7 notti' : tf === 'W' ? '8 settimane' : '8 mesi';

  const sleepArr = tf === 'D' ? sleepDaily : sleepWeekly;
  const sleepMinOff = -Math.max(0, sleepArr.length - slChunk);
  const sleepNavLabel = sleepAgg.length
    ? H.fmt.dayShort(sleepAgg[0].date) + ' → ' + H.fmt.dayShort(sleepAgg[sleepAgg.length-1].date)
    : '—';

  // Averages are taken over the currently-visible window (UI slice), so they
  // are summed inline rather than read from the full-period pre-aggregation
  // (D.sleep_averages).  When the window aligns with the full series, the two
  // values agree.
  const avgAsleep = _avgK(sleepAgg, 'asleep');
  const avgDeep   = _avgK(sleepAgg, 'deep');
  const avgRem    = _avgK(sleepAgg, 'rem');
  const avgCore   = _avgK(sleepAgg, 'core');
  const avgAwake  = _avgK(sleepAgg, 'awake');
  const avgTotal  = avgDeep + avgCore + avgRem + avgAwake || 1;
  const latestSQ  = H.latestScore('sleep_quality');

  return (
    <div>
      <PageHeader title="Sonno" subtitle="Durata, fasi e qualità del sonno."
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <PeriodNav offset={sleepOff} setOffset={setSleepOff} label={sleepNavLabel} minOffset={sleepMinOff} />
            <TfTabs value={tf} onChange={setTf} />
          </div>
        }
      />

      <div className="grid g-4" style={{ marginBottom: 20, gridTemplateColumns: 'repeat(5, 1fr)' }}>
        <div className="card">
          <div className="eyebrow">Sonno medio</div>
          <MetricNum value={H.fmt.dec1(avgAsleep)} unit="ore" sm />
          <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>ob. {g.ore}h · {avgAsleep>=g.ore?'✓':`${((g.ore-avgAsleep)*60).toFixed(0)} min sotto`}</div>
        </div>
        <div className="card">
          <div className="eyebrow">Profondo</div>
          <MetricNum value={H.fmt.dec1(avgDeep)} unit="ore" sm />
          <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>ob. {g.deep_h}h · {Math.round(avgDeep/avgAsleep*100)||0}% totale</div>
        </div>
        <div className="card">
          <div className="eyebrow">REM</div>
          <MetricNum value={H.fmt.dec1(avgRem)} unit="ore" sm />
          <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>ob. {g.rem_h}h · {Math.round(avgRem/avgAsleep*100)||0}% totale</div>
        </div>
        <div className="card">
          <div className="eyebrow">Sveglio</div>
          <MetricNum value={H.fmt.dec1(avgAwake)} unit="ore" sm />
          <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>risvegli a letto</div>
        </div>
        <div className="card">
          <div className="eyebrow">Sleep Quality</div>
          <div style={{ marginTop: 8, display: 'flex', justifyContent: 'center' }}>
            <ProgressArc value={(latestSQ || 0) / 100} size={80} stroke={8}
              color={latestSQ >= 75 ? 'var(--good)' : latestSQ >= 50 ? 'var(--warn)' : 'var(--bad)'}
              label={Math.round(latestSQ || 0)} sublabel="/100" />
          </div>
        </div>
      </div>

      <div className="grid g-12">
        <div className="card col-12">
          <div className="eyebrow">Fasi per notte · {periodLabel}</div>
          <div style={{ marginTop: 12 }}>
            <SleepStack data={sleepAgg.map(d=>({...d,label:xLabel(d.date)}))} w={1100} h={260} />
          </div>
        </div>

        <div className="card col-6">
          <div className="eyebrow">Durata totale · {periodLabel}</div>
          <div style={{ marginTop: 12 }}>
            <LineChart data={sleepAgg.map(d=>({label:xLabel(d.date),v:d.asleep}))} w={520} h={220} color="#5a7a9a" goal={g.ore} unit="h" fmtY={v=>v.toFixed(1)} />
          </div>
        </div>

        <div className="card col-6">
          <div className="eyebrow">Ripartizione media · fasi</div>
          <div style={{ marginTop: 18, display: 'flex', gap: 24, alignItems: 'center' }}>
            {/* Sleep donut */}
            <SleepDonut deep={avgDeep} core={avgCore} rem={avgRem} awake={avgAwake} size={160} />
            <div style={{ flex: 1 }}>
              <SleepLegend color="#3a4a6a" label="Profondo" v={avgDeep} pct={Math.round(avgDeep/avgAsleep*100)||0} />
              <SleepLegend color="#9ab5c9" label="REM"      v={avgRem}  pct={Math.round(avgRem/avgAsleep*100)||0} />
              <SleepLegend color="#5a7a9a" label="Core"     v={avgCore} pct={Math.round(avgCore/avgAsleep*100)||0} />
              <SleepLegend color="#c9bfa8" label="Sveglio"  v={avgAwake} pct={Math.round(avgAwake/avgTotal*100)||0} />
              <div className="mono muted" style={{ fontSize: 11, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--rule)' }}>
                Media su {sleepAgg.length} {tf==='M'?'settimane':'notti'}.
              </div>
            </div>
          </div>
        </div>

        {/* Derived sleep scores */}
        {(() => {
          const S = D.scores || {};
          const sqScore = (S.sleep_quality || {})[tf] || [];
          const sleepDebtArr = (S.sleep_debt || {})[tf] || [];
          const hrDip = (S.hr_dip || {})[tf] || [];
          const consistency = (S.sleep_consistency || {})[tf] || [];
          const restorative = (S.restorative_sleep_pct || {})[tf] || [];
          const latestSQ = H.latestScore('sleep_quality');
          const n = { D: 7, W: 8, M: 8 }[tf];
          return (
            <>
              {sleepDebtArr.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Sleep Debt · {tf==='D'?'giorni':tf==='W'?'settimane':'mesi'}</div>
                  <div style={{ marginTop: 12 }}>
                    <LineChart data={sleepDebtArr.slice(-n).map(d=>({label:actXLabel(d.date,tf),v:d.value}))}
                      w={520} h={200} color="var(--bad)" goal={0} unit=" h" area />
                  </div>
                  <div className="mono muted" style={{ fontSize: 11, marginTop: 6 }}>obiettivo: 0 (nessun debito)</div>
                </div>
              )}
              {hrDip.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">HR Dip % (notturno)</div>
                  <div style={{ marginTop: 12 }}>
                    <BandedLineChart
                      data={hrDip.slice(-n).map(d=>({label:actXLabel(d.date,tf),v:d.value}))}
                      w={520} h={200} color="var(--c-stand)"
                      bands={[{ from: 10, to: 25, color: 'var(--good)', label: '≥10% target' }]}
                      unit="%" fmtY={v => v.toFixed(1)} />
                  </div>
                </div>
              )}
              {consistency.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Sleep Consistency (σ orario)</div>
                  <div style={{ marginTop: 12 }}>
                    <BarChart data={consistency.slice(-n).map(d=>({label:actXLabel(d.date,tf),v:d.value}))}
                      w={520} h={200} color="var(--c-stand)" unit=" min" />
                  </div>
                  <div className="mono muted" style={{ fontSize: 11, marginTop: 6 }}>obiettivo: ≤ 30 min</div>
                </div>
              )}
              {restorative.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Restorative Sleep % (profondo+REM)</div>
                  <div style={{ marginTop: 12 }}>
                    <LineChart data={restorative.slice(-n).map(d=>({label:actXLabel(d.date,tf),v:d.value}))}
                      w={520} h={200} color="var(--c-stand)" goal={40} unit="%" />
                  </div>
                </div>
              )}
            </>
          );
        })()}
      </div>
    </div>
  );
}

function SleepDonut({ deep, core, rem, awake, size = 140 }) {
  const cx = size / 2, cy = size / 2, r = cx - 14;
  const total = deep + core + rem + awake || 1;
  const segments = [
    { v: deep,  color: '#3a4a6a' },
    { v: core,  color: '#5a7a9a' },
    { v: rem,   color: '#9ab5c9' },
    { v: awake, color: '#c9bfa8' },
  ];
  let angle = -Math.PI / 2;
  const arcs = segments.map(s => {
    const sweep = (s.v / total) * 2 * Math.PI;
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    angle += sweep;
    const x2 = cx + r * Math.cos(angle);
    const y2 = cy + r * Math.sin(angle);
    const large = sweep > Math.PI ? 1 : 0;
    return { d: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`, color: s.color };
  });
  const asleep = (deep + core + rem).toFixed(1);
  return (
    <svg width={size} height={size}>
      {arcs.map((a, i) => <path key={i} d={a.d} fill={a.color} stroke="var(--bg-card)" strokeWidth="1.5" />)}
      <circle cx={cx} cy={cy} r={r * 0.55} fill="var(--bg-card)" />
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="18" fontFamily="Instrument Serif, serif" fill="var(--ink)">{asleep}</text>
      <text x={cx} y={cy + 12} textAnchor="middle" fontSize="9" fontFamily="JetBrains Mono" fill="var(--ink-3)">ore</text>
    </svg>
  );
}

function SleepLegend({ color, label, v, pct }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
      <div style={{ width: 10, height: 10, borderRadius: 2, background: color, flexShrink: 0 }} />
      <span style={{ fontSize: 13, flex: 1 }}>{label}</span>
      <span className="serif" style={{ fontSize: 18, lineHeight: 1 }}>{H.fmt.dec1(v)}<span className="mono muted" style={{ fontSize: 10, marginLeft: 3 }}>h</span></span>
      <span className="mono muted" style={{ fontSize: 10, width: 32, textAlign: 'right' }}>{pct}%</span>
    </div>
  );
}

// --- Heart -----------------------------------------------------------------
function HeartPage() {
  const [tf, setTf] = React.useState('W');
  const [heartOff, setHeartOff] = React.useState(0);
  React.useEffect(() => { setHeartOff(0); }, [tf]);
  const D = window.APP_DATA;
  const g = D.goals.cuore;
  const start = D.user.inizio_tracking || '2000-01-01';

  const fcDaily  = (D.metrics.fc?.D || []).filter(r => r.date >= start);
  const fcWeekly = (D.metrics.fc?.W || []).filter(r => r.date >= start);
  const HCHUNK = { D: 7, W: 8, M: 8 };
  const hChunk = HCHUNK[tf];

  const fcSeries = tf === 'D' ? fcDaily : fcWeekly;
  const fcForChart = H.sliceAtOffset(fcSeries, hChunk, heartOff, 1);

  const heartTf = tf === 'D' ? 'D' : 'W';
  const heartSlice = { D: 7, W: 8, M: 8 }[tf];
  const fcRip  = H.sliceAtOffset(D.metrics.fc_riposo?.[heartTf]||[], heartSlice, heartOff, 1);
  const hrv    = H.sliceAtOffset(D.metrics.hrv?.[heartTf]||[], heartSlice, heartOff, 1);
  const rec    = H.sliceAtOffset(D.metrics.fc_recupero?.[heartTf]||[], heartSlice, heartOff, 1);
  const vo2    = H.sliceAtOffset(D.metrics.vo2max?.[heartTf]||[], heartSlice, heartOff, 1);
  const spo2   = H.sliceAtOffset(D.metrics.spo2?.[heartTf]||[], heartSlice, heartOff, 1);
  const resp   = H.sliceAtOffset(D.metrics.resp?.[heartTf]||[], heartSlice, heartOff, 1);
  const fcCammH = H.sliceAtOffset(D.metrics.fc_camminata?.[heartTf]||[], heartSlice, heartOff, 1);
  const sforzoH = H.sliceAtOffset(D.metrics.sforzo?.[heartTf]||[], heartSlice, heartOff, 1);
  const temp   = H.sliceAtOffset(D.metrics.temp_polso?.D||[], heartSlice, heartOff, 1);
  const audAmb = H.sliceAtOffset(D.metrics.audio_amb?.D||[], heartSlice, heartOff, 1);
  const audCuf = H.sliceAtOffset(D.metrics.audio_cuffie?.D||[], heartSlice, heartOff, 1);

  const xLabel = (date) => tf === 'D' ? H.fmt.dayShort(date) : H.fmt.weekLabel(date);
  const sparkXLabel = (date) => tf === 'D' ? H.fmt.dayShort(date) : H.fmt.weekLabel(date);
  const periodLabel = tf === 'D' ? '7 giorni' : tf === 'W' ? '8 settimane' : '8 mesi';

  const heartMinOff = -Math.max(0, fcSeries.length - hChunk);
  const heartNavLabel = fcForChart.length
    ? H.fmt.dayShort(fcForChart[0].date) + ' → ' + H.fmt.dayShort(fcForChart[fcForChart.length-1].date)
    : '—';

  // Window-dependent inline reductions (full-period averages would be in
  // D.heart_averages.D/W/M but they can diverge from what the user sees).
  const avgRip  = _avgK(fcRip, 'value');
  const avgHrv  = _avgK(hrv,  'value');
  const latestVo2 = vo2[vo2.length-1]?.value;
  const avgSpo2 = _avgK(spo2, 'value');

  return (
    <div>
      <PageHeader title="Salute" subtitle="Frequenza cardiaca, HRV, VO₂ max, SpO₂, frequenza respiratoria, temperatura del polso e livelli sonori."
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <PeriodNav offset={heartOff} setOffset={setHeartOff} label={heartNavLabel} minOffset={heartMinOff} />
            <TfTabs value={tf} onChange={setTf} />
          </div>
        }
      />

      <div className="grid g-4" style={{ marginBottom: 20 }}>
        <div className="card"><div className="eyebrow">FC a riposo</div><MetricNum value={Math.round(avgRip)} unit="bpm" sm /><div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>ob. ≤ {g.fc_riposo_max} · {avgRip<=g.fc_riposo_max?'✓':'sopra'}</div></div>
        <div className="card"><div className="eyebrow">HRV (SDNN)</div><MetricNum value={Math.round(avgHrv)} unit="ms" sm /><div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>ob. ≥ {g.hrv_min} · {avgHrv>=g.hrv_min?'✓':'sotto'}</div></div>
        <div className="card"><div className="eyebrow">VO₂ max</div><MetricNum value={H.fmt.dec1(latestVo2)} unit="mL/kg·min" sm /><div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>ob. ≥ {g.vo2max_min}</div></div>
        <div className="card"><div className="eyebrow">SpO₂ media</div><MetricNum value={Math.round(avgSpo2*100)} unit="%" sm /><div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>saturazione</div></div>
      </div>

      <div className="grid g-12">
        <div className="card col-12">
          <div className="row-between">
            <div className="eyebrow">FC · range min/media/max · {periodLabel}</div>
            <div className="mono muted" style={{ fontSize: 11 }}>{fcForChart.length ? `min ${Math.round(Math.min(...fcForChart.map(d=>d.min||999)))} · max ${Math.round(Math.max(...fcForChart.map(d=>d.max||0)))}` : '—'}</div>
          </div>
          <div style={{ marginTop: 12 }}>
            <RangeBand data={fcForChart.map(d=>({label:xLabel(d.date),min:d.min,max:d.max,mean:d.mean}))} w={1100} h={220} unit=" bpm" />
          </div>
        </div>

        <div className="card col-6"><div className="eyebrow">FC a riposo · {periodLabel}</div><div style={{ marginTop: 12 }}><LineChart data={fcRip.map(d=>({label:sparkXLabel(d.date),v:d.value}))} w={520} h={200} color="var(--bad)" goal={g.fc_riposo_max} unit=" bpm" /></div></div>
        <div className="card col-6"><div className="eyebrow">HRV (variabilità) · {periodLabel}</div><div style={{ marginTop: 12 }}><LineChart data={hrv.map(d=>({label:sparkXLabel(d.date),v:d.value}))} w={520} h={200} color="var(--c-exercise)" goal={g.hrv_min} unit=" ms" /></div></div>

        <div className="card col-4"><div className="eyebrow">FC di recupero</div><div style={{ marginTop: 12 }}><LineChart data={rec.map(d=>({label:sparkXLabel(d.date),v:d.value}))} w={340} h={180} color="var(--good)" unit=" bpm" hideLabels /></div><div className="mono muted" style={{ fontSize: 11, marginTop: 8 }}>media {Math.round(_avgK(rec,'value'))} bpm a 1 min</div></div>
        <div className="card col-4"><div className="eyebrow">VO₂ max · trend</div><div style={{ marginTop: 12 }}><LineChart data={vo2.map(d=>({label:sparkXLabel(d.date),v:d.value}))} w={340} h={180} color="var(--c-exercise)" goal={g.vo2max_min} hideLabels /></div><div className="mono muted" style={{ fontSize: 11, marginTop: 8 }}>attuale {H.fmt.dec1(latestVo2)} mL/kg·min</div></div>
        <div className="card col-4"><div className="eyebrow">Respirazione · atti/min</div><div style={{ marginTop: 12 }}><LineChart data={resp.map(d=>({label:sparkXLabel(d.date),v:d.value}))} w={340} h={180} color="var(--info)" hideLabels /></div><div className="mono muted" style={{ fontSize: 11, marginTop: 8 }}>media {H.fmt.dec1(_avgK(resp,'value'))} atti/min</div></div>

        <div className="card col-4"><div className="eyebrow">Temperatura polso · Δ notte</div><MetricNum sm value={H.fmt.dec1(_avgK(temp,'value'))} unit="°C" /><div style={{ marginTop: 10 }}><Sparkline data={temp.map(d=>d.value)} w={280} h={40} color="var(--warn)" /></div></div>
        <div className="card col-4"><div className="eyebrow">Audio ambiente</div><MetricNum sm value={Math.round(_avgK(audAmb,'value'))} unit="dB" /><div style={{ marginTop: 10 }}><Sparkline data={audAmb.map(d=>d.value)} w={280} h={40} color="var(--c-stand)" /></div></div>
        <div className="card col-4"><div className="eyebrow">Audio cuffie</div><MetricNum sm value={Math.round(_avgK(audCuf,'value'))} unit="dB" /><div style={{ marginTop: 10 }}><Sparkline data={audCuf.map(d=>d.value)} w={280} h={40} color="var(--c-carb)" /></div></div>

        {fcCammH.length > 0 && (
          <div className="card col-6"><div className="eyebrow">FC camminata · {periodLabel}</div><div style={{ marginTop: 12 }}><LineChart data={fcCammH.map(d=>({label:sparkXLabel(d.date),v:d.value}))} w={520} h={180} color="var(--warn)" unit=" bpm" /></div></div>
        )}
        {sforzoH.length > 0 && (
          <div className="card col-6"><div className="eyebrow">Sforzo fisico (APE) · {periodLabel}</div><div style={{ marginTop: 12 }}><LineChart data={sforzoH.map(d=>({label:sparkXLabel(d.date),v:d.value}))} w={520} h={180} color="var(--c-move)" unit=" APE" /></div></div>
        )}

        {D.ecg && D.ecg.length > 0 && (
          <div className="card col-12">
            <div className="row-between">
              <div className="eyebrow">ECG · {D.ecg[0].data} {D.ecg[0].ora}</div>
              <span className="mono muted" style={{ fontSize: 11 }}>{D.ecg[0].classificazione} · {D.ecg[0].durata_s}s</span>
            </div>
            <div style={{ marginTop: 14 }}><ECGTrace w={1100} h={140} bpm={D.ecg[0].fc ?? 68} samples={D.ecg[0].samples || null} /></div>
          </div>
        )}

        {/* Derived heart scores */}
        {(() => {
          const S = D.scores || {};
          const recovery = (S.recovery || {})[tf] || [];
          const ansBalance = (S.ans_balance || {})[tf] || [];
          const corrHrvFat = (D.correlations || {}).hrv_vs_fat || [];
          const corrHrvHydra = (D.correlations || {}).hrv_vs_hydration || [];
          const n = { D: 7, W: 8, M: 8 }[tf];
          return (
            <>
              {recovery.length > 0 && (
                <FlipCard className="col-6"
                  front={<>
                    <div className="eyebrow">Recovery Score trend</div>
                    <div style={{ marginTop: 12 }}>
                      <BandedLineChart
                        data={recovery.slice(-n).map(d=>({label:actXLabel(d.date,tf),v:d.value}))}
                        w={520} h={200} color="var(--good)"
                        bands={[
                          { from: 0, to: 33, color: 'var(--bad)', label: 'scarso' },
                          { from: 33, to: 67, color: 'var(--warn)', label: 'medio' },
                          { from: 67, to: 100, color: 'var(--good)', label: 'buono' },
                        ]}
                        unit="" fmtY={v => Math.round(v)} />
                    </div>
                  </>}
                  back={<FlipDesc title="Recovery Score (0–100)" sections={[
                    { label: 'Formula', text: 'RS = 0.40 × HRV_score\n   + 0.35 × Sleep_score\n   + 0.25 × FCrip_score' },
                    { label: 'Sub-score', text: 'HRV_score   = min(HRV / HRV_baseline_90gg, 1.2) × 100\nSleep_score = min(ore_sonno / obiettivo_sonno, 1) × 100\nFCrip_score = max(0, 1 − (FCrip − FCmin) / (FCmax − FCmin)) × 100' },
                    { label: 'Zone', text: '67–100: buono → allenamento intenso supportato\n33–67: medio → carico moderato\n0–33: scarso → recupero attivo o riposo' },
                    { label: 'Note', text: 'La baseline HRV viene calcolata come media mobile a 90 giorni. Un RS ≥ 70 indica prontezza ottimale per sessioni ad alta intensità.' },
                  ]} />}
                />
              )}
              {ansBalance.length > 0 && (
                <FlipCard className="col-6"
                  front={<>
                    <div className="eyebrow">ANS Balance stimato</div>
                    <div style={{ marginTop: 12 }}>
                      <CenteredBar
                        data={ansBalance.slice(-n).map(d=>({label:actXLabel(d.date,tf),v:d.value}))}
                        w={520} h={200} unit=""
                        refLines={[
                          { value:  2, label: '+2σ', color: 'var(--good)' },
                          { value:  1, label: '+1σ', color: 'var(--warn)' },
                          { value: -1, label: '-1σ', color: 'var(--warn)' },
                          { value: -2, label: '-2σ', color: 'var(--bad)'  },
                        ]} />
                    </div>
                    <div className="mono muted" style={{ fontSize: 11, marginTop: 18 }}>positivo = parasimpatico dominante · negativo = simpatico dominante</div>
                  </>}
                  back={<FlipDesc title="ANS Balance — Sistema Nervoso Autonomo" sections={[
                    { label: 'Formula', text: 'Balance = Z(RMSSD) − Z(SDNN)\n\ndove Z(x) = (x − media_30gg) / dev_std_30gg\n(z-score personalizzato sulla finestra 30 giorni)' },
                    { label: 'Interpretazione', text: 'Positivo → parasimpatico dominante\n   (riposo, recupero, sonno ristoratore)\nNegativo → simpatico dominante\n   (stress, fatica, fight-or-flight)\n\nIntervallo tipico: −2 a +2 σ dalla media personale.' },
                    { label: 'RMSSD vs SDNN', text: 'RMSSD: variabilità a breve termine → tono vagale (parasimpatico)\nSDNN: variabilità totale → bilanciamento globale SNA\n\nRMSSD/SDNN ratio crescente → maggiore dominanza parasimpatica.' },
                  ]} />}
                />
              )}
              {corrHrvFat.length > 0 && (
                <FlipCard className="col-6"
                  front={<>
                    <div className="eyebrow">Correlazione HRV vs % Grasso</div>
                    <div style={{ marginTop: 12 }}>
                      <CorrelationScatter
                        data={corrHrvFat.map(d=>({x:d.label_b,y:d.label_a,label:H.fmt.dayShort(d.date)}))}
                        w={520} h={300} labelX="% grasso" labelY="HRV (ms)" color="var(--c-move)" />
                    </div>
                  </>}
                  back={<FlipDesc title="Correlazione HRV vs % Grasso" sections={[
                    { label: 'Descrizione', text: 'Ogni punto = una misurazione congiunta:\n  x = grasso% (bilancia smart, settimanale)\n  y = HRV SDNN (Apple Watch, giornaliero)\n\nIl punto usa la misura grasso della settimana più vicina alla data HRV.' },
                    { label: 'Formula correlazione', text: 'r = Σ[(xi − x̄)(yi − ȳ)] / [(n−1) × σx × σy]\n\nCorrelazione di Pearson. Valori attesi:\nr < −0.3: correlazione negativa moderata\nr < −0.5: correlazione negativa forte' },
                    { label: 'Interpretazione', text: 'Correlazione negativa attesa: al diminuire del grasso%, l\'HRV tende ad aumentare.\nUn r < −0.4 indica che la composizione corporea ha impatto misurabile sulla variabilità cardiaca.' },
                  ]} />}
                />
              )}
              {corrHrvHydra.length > 0 && (
                <FlipCard className="col-6"
                  front={<>
                    <div className="eyebrow">Correlazione Idratazione vs HRV</div>
                    <div style={{ marginTop: 12 }}>
                      <CorrelationScatter
                        data={corrHrvHydra.map(d=>({x:d.label_b,y:d.label_a,label:H.fmt.dayShort(d.date)}))}
                        w={520} h={300} labelX="% acqua" labelY="HRV (ms)" color="var(--c-stand)" />
                    </div>
                  </>}
                  back={<FlipDesc title="Correlazione Idratazione vs HRV" sections={[
                    { label: 'Descrizione', text: 'Ogni punto = una misurazione congiunta:\n  x = acqua% corporea (bilancia smart)\n  y = HRV SDNN (Apple Watch)\n\nVerifica se l\'idratazione corporea si correla con la variabilità cardiaca.' },
                    { label: 'Formula', text: 'r = Σ[(xi − x̄)(yi − ȳ)] / [(n−1) × σx × σy]\n\nCorrelazione di Pearson.' },
                    { label: 'Interpretazione', text: 'Correlazione positiva attesa: maggiore idratazione → HRV più alta.\nUn r > 0.3 indica che lo stato di idratazione influenza il sistema nervoso autonomo.' },
                  ]} />}
                />
              )}
            </>
          );
        })()}
      </div>
    </div>
  );
}

// --- Goals -----------------------------------------------------------------
function GoalsPage({ monitorStart, setMonitorStart }) {
  const D = window.APP_DATA;
  const t = D.today;
  const g = D.goals;
  const ob = D.composizione.obiettivi || {};
  const latestComp = (D.composizione.W || []).slice(-1)[0] || (D.composizione.D || []).slice(-1)[0] || {};

  // Goals page uses the pre-computed last-7-day summary exposed in data.js.
  const last7       = D.last_7_days_summary || {};
  const last7Sleep  = D.sleep_last_7_avg || {};
  const passiW      = last7.passi_sum || 0;
  const esercizioW  = last7.esercizio_sum || 0;
  const sleepAvg    = last7Sleep.avg_asleep || 0;
  const sleepDeep   = last7Sleep.avg_deep || 0;
  const sleepRem    = last7Sleep.avg_rem || 0;
  const fcRipAvg    = last7.fc_riposo_avg || 0;
  const hrvAvg      = last7.hrv_avg || 0;
  const vo2Latest   = last7.vo2max_latest;
  const weeklySess  = (D.training_sessions.W||[]).slice(-1)[0]?.n_sessions || 0;

  const S = D.scores || {};
  const TC = D.training_computed || {};

  const [editing, setEditing] = React.useState(false);
  const [editGoals, setEditGoals] = React.useState(() => JSON.parse(JSON.stringify(g)));
  const [editComp, setEditComp] = React.useState(() => JSON.parse(JSON.stringify(ob)));

  const setGoalVal = (path, val) => {
    const next = JSON.parse(JSON.stringify(editGoals));
    const keys = path.split('.');
    let obj = next;
    for (let i = 0; i < keys.length - 1; i++) obj = obj[keys[i]];
    obj[keys[keys.length - 1]] = val;
    setEditGoals(next);
  };
  const setCompVal = (key, val) => {
    setEditComp(prev => ({ ...prev, [key]: val }));
  };

  const saveGoals = () => {
    const payload = { goals: editGoals, composizione_obiettivi: editComp, inizio_monitoraggio: monitorStart || '', saved_at: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'goals.json';
    a.click();
    URL.revokeObjectURL(url);
    // Update live data
    Object.assign(D.goals, editGoals);
    Object.assign(D.composizione.obiettivi, editComp);
    setEditing(false);
  };

  const eg = editing ? editGoals : g;
  const ec = editing ? editComp : ob;

  const categories = [
    {
      title: 'Attività',
      items: [
        { label: 'Passi/giorno (media 7gg)',  value: Math.round(passiW/7),  goal: eg.attivita.passi,        unit: '', gp: 'attivita.passi' },
        { label: 'Calorie attive oggi',        value: Math.round(t.cal_attive), goal: eg.attivita.cal_attive, unit: ' kcal', gp: 'attivita.cal_attive' },
        { label: 'Esercizio oggi',             value: t.esercizio_min,       goal: eg.attivita.esercizio_min, unit: ' min', gp: 'attivita.esercizio_min' },
        { label: 'Ore in piedi oggi',          value: Math.round((t.in_piedi_ore||0)/60*10)/10, goal: eg.attivita.in_piedi_ore,  unit: 'h', gp: 'attivita.in_piedi_ore' },
        { label: 'Piani saliti oggi',          value: Math.round(t.piani||0),               goal: eg.attivita.piani,         unit: '', gp: 'attivita.piani' },
      ],
    },
    {
      title: 'Recovery',
      items: [
        { label: 'Recovery Score',  value: Math.round(H.latestScore('recovery') || 0),  goal: 67,  unit: '%' },
        { label: 'Stress medio',    value: Math.round(H.latestScore('stress') || 0),    goal: 40,  unit: '', invert: true },
      ],
    },
    {
      title: 'Nutrizione',
      items: [
        { label: 'Kcal giornaliere',  value: (D.nutr_cal.D||[]).slice(-1)[0]?.alimenti_kcal||0, goal: eg.nutrizione.kcal,      unit: ' kcal', gp: 'nutrizione.kcal' },
        { label: 'Carboidrati %',     value: Math.round((D.nutr_macros.D||[]).slice(-1)[0]?.carb_pct_actual||0),     goal: eg.nutrizione.carb_pct,  unit: '%', gp: 'nutrizione.carb_pct' },
        { label: 'Grassi %',          value: Math.round((D.nutr_macros.D||[]).slice(-1)[0]?.fat_pct_actual||0),      goal: eg.nutrizione.fat_pct,   unit: '%', gp: 'nutrizione.fat_pct' },
        { label: 'Proteine %',        value: Math.round((D.nutr_macros.D||[]).slice(-1)[0]?.protein_pct_actual||0),  goal: eg.nutrizione.protein_pct, unit: '%', gp: 'nutrizione.protein_pct' },
        { label: 'Proteine/kg lean',  value: H.fmt.dec1(H.latestScore('protein_per_lean_kg') || 0), goal: 1.6, unit: ' g/kg' },
      ],
    },
    {
      title: 'Allenamento',
      items: [
        { label: 'Sessioni settimana',    value: weeklySess, goal: eg.training.sessioni_settimana, unit: '', gp: 'training.sessioni_settimana' },
        { label: 'Training Load Ratio',   value: H.fmt.dec1(H.latestScore('training_load_ratio') || 0), goal: 1.3, unit: '', invert: true },
      ],
    },
    {
      title: 'Sonno',
      items: [
        { label: 'Ore per notte',      value: H.fmt.dec1(sleepAvg),   goal: eg.sonno.ore,    unit: 'h', gp: 'sonno.ore' },
        { label: 'Profondo',           value: H.fmt.dec1(sleepDeep),  goal: eg.sonno.deep_h, unit: 'h', gp: 'sonno.deep_h' },
        { label: 'REM',                value: H.fmt.dec1(sleepRem),   goal: eg.sonno.rem_h,  unit: 'h', gp: 'sonno.rem_h' },
        { label: 'Sleep Quality',      value: Math.round(H.latestScore('sleep_quality') || 0), goal: 75, unit: '%' },
        { label: 'Sleep Debt',         value: H.fmt.dec1(H.latestScore('sleep_debt') || 0),    goal: 0,  unit: 'h', invert: true },
        { label: 'HR Dip',             value: H.fmt.dec1(H.latestScore('hr_dip') || 0),        goal: 10, unit: '%' },
        { label: 'Consistency (σ)',     value: Math.round(H.latestScore('sleep_consistency') || 0), goal: 30, unit: ' min', invert: true },
      ],
    },
    {
      title: 'Cuore',
      items: [
        { label: 'FC a riposo',  value: Math.round(fcRipAvg),  goal: eg.cuore.fc_riposo_max, unit: ' bpm', invert: true, gp: 'cuore.fc_riposo_max' },
        { label: 'HRV media',    value: Math.round(hrvAvg),    goal: eg.cuore.hrv_min,       unit: ' ms', gp: 'cuore.hrv_min' },
        { label: 'VO₂ max',      value: H.fmt.dec1(vo2Latest), goal: eg.cuore.vo2max_min,    unit: '', gp: 'cuore.vo2max_min' },
      ],
    },
    {
      title: 'Composizione',
      items: ec.peso ? [
        { label: 'Peso',             value: H.fmt.dec1(latestComp.peso),    goal: ec.peso,    unit: ' kg', invert: true, cp: 'peso' },
        { label: 'Massa grassa',     value: H.fmt.dec1(latestComp.grasso),  goal: ec.grasso,  unit: '%',   invert: true, cp: 'grasso' },
        { label: 'Massa muscolare',  value: H.fmt.dec1(latestComp.muscolo), goal: ec.muscolo, unit: '%', cp: 'muscolo' },
        { label: 'Acqua',            value: H.fmt.dec1(latestComp.acqua),   goal: ec.acqua,   unit: '%', cp: 'acqua' },
        { label: 'FFMI',             value: H.fmt.dec1(H.latestScore('ffmi') || 0), goal: 20, unit: '' },
        { label: 'Hydration Index',  value: H.fmt.dec1(H.latestScore('hydration_index') || 0), goal: 70, unit: '%' },
      ] : [{ label: 'Nessun dato composizione', value: 0, goal: 1, unit: '' }],
    },
  ];

  const downloadAllData = async () => {
    const D = window.APP_DATA;
    const start = D.user?.inizio_tracking || '2000-01-01';
    const today = D.today?.data || new Date().toISOString().slice(0, 10);

    // Recursive deep filter:
    //  - arrays: keep items whose date/data >= start (or no date); recurse into each object
    //  - dicts: recurse into every value
    //  - primitives: pass through
    const deepFilter = (v) => {
      if (v === null || v === undefined) return v;
      if (Array.isArray(v)) {
        return v
          .filter(r => {
            if (typeof r !== 'object' || r === null) return true;
            const d = r.date || r.data;
            return !d || String(d).slice(0, 10) >= start;
          })
          .map(r => (typeof r === 'object' && r !== null && !Array.isArray(r))
            ? Object.fromEntries(Object.entries(r).map(([k, vv]) => [k, deepFilter(vv)]))
            : r
          );
      }
      if (typeof v === 'object') {
        return Object.fromEntries(Object.entries(v).map(([k, vv]) => [k, deepFilter(vv)]));
      }
      return v;
    };

    const meta = { utente: D.user, export_date: today, periodo_inizio: start };

    // Activity: metrics and workouts at every granularity, plus today's snapshot.
    // Weight is removed here because it belongs with the body-composition data.
    const metriche = deepFilter(D.metrics);
    delete metriche.peso;
    const attivita = {
      ...meta,
      oggi: D.today,
      metriche,
      workouts: deepFilter(D.workouts),
      workouts_per_tipo: deepFilter(D.workouts_by_type),
      date_disponibili: (D.all_daily_dates || []).filter(d => d >= start),
      riepilogo_7_giorni: D.last_7_days_summary || {},
    };

    // Nutrition, training and body composition are deliberately left out of
    // this export; see the files{} map below.

    // Health: sleep at every granularity, heart rate, gait and ECG recordings.
    const salute = {
      ...meta,
      sonno: {
        serie: deepFilter(D.sleep),
        per_data: deepFilter(D.sleep_by_date),
        medie: deepFilter(D.sleep_averages),
        media_7_giorni: D.sleep_last_7_avg || {},
      },
      frequenza_cardiaca: {
        medie: deepFilter(D.heart_averages),
        range: deepFilter(D.hr_range),
      },
      andatura: deepFilter(D.gait_averages),
      ecg: (D.ecg || []).filter(e => !e.data || String(e.data).slice(0, 10) >= start),
    };

    // Analytics: derived scores and their cross-correlations. training_computed
    // is excluded because it is training data.
    const analytics = {
      ...meta,
      punteggi: deepFilter(D.scores),
      correlazioni: D.correlations || {},
    };

    // Bundle the JSON files into a single zip and hand it to the browser.
    const files = {
      'attivita.json':     attivita,
      'salute.json':       salute,
      'analytics.json':    analytics,
    };

    const zip = new JSZip();
    const folder = zip.folder(`myFitness_${today}`);
    for (const [name, obj] of Object.entries(files)) {
      folder.file(name, JSON.stringify(obj, null, 2));
    }

    // Apple Watch workout data goes in its own CSV rather than into the JSON.
    const sw = D.strength_workouts || [];
    if (sw.length) {
      const cols = ['allenamento_n','data','focus','durata_dichiarata_min','durata_apple_min',
        'diff_durata_min','tipo_apple','inizio','fine','distanza_km','calorie_kcal',
        'fc_media_bpm','fc_min_bpm','fc_max_bpm','n_campioni_fc','sorgente','note'];
      const labels = {
        allenamento_n:'Allenamento N°', data:'Data', focus:'Focus muscolari',
        durata_dichiarata_min:'Durata dichiarata (min)', durata_apple_min:'Durata Apple Watch (min)',
        diff_durata_min:'Delta durata (min)', tipo_apple:'Tipo allenamento Apple', inizio:'Inizio',
        fine:'Fine', distanza_km:'Distanza (km)', calorie_kcal:'Calorie attive (kcal)',
        fc_media_bpm:'FC media (bpm)', fc_min_bpm:'FC min (bpm)', fc_max_bpm:'FC max (bpm)',
        n_campioni_fc:'Campioni FC', sorgente:'Sorgente', note:'Note',
      };
      const esc = (v) => { if (v == null) return ''; const s = String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const lines = [cols.map(c => esc(labels[c])).join(',')];
      sw.forEach(r => lines.push(cols.map(c => esc(r[c])).join(',')));
      // Leading BOM so Excel opens the file as UTF-8.
      folder.file('allenamenti_forza_applewatch.csv', '\ufeff' + lines.join('\r\n'));
    }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `myFitness_${today}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader title="Obiettivi"
        right={
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {editing ? (
              <>
                <button onClick={() => { setEditing(false); setEditGoals(JSON.parse(JSON.stringify(g))); setEditComp(JSON.parse(JSON.stringify(ob))); }}
                  style={{ background: 'var(--rule)', color: 'var(--ink)', border: 'none', borderRadius: 8,
                    padding: '10px 20px', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer' }}>
                  ✕ Annulla
                </button>
                <button onClick={saveGoals}
                  style={{ background: 'var(--good)', color: '#fff', border: 'none', borderRadius: 8,
                    padding: '10px 20px', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer' }}>
                  ✓ Salva JSON
                </button>
              </>
            ) : (
              <>
                <button onClick={() => setEditing(true)}
                  style={{ background: 'var(--ink)', color: 'var(--bg)', border: 'none', borderRadius: 8,
                    padding: '10px 20px', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer' }}>
                  ✎ Modifica obiettivi
                </button>
                <button onClick={downloadAllData}
                  style={{ background: 'var(--ink)', color: 'var(--bg)', border: 'none', borderRadius: 8,
                    padding: '10px 20px', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 8 }}>
                  ↓ Scarica dati (.zip)
                </button>
              </>
            )}
          </div>
        }
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 20 }}>
        {categories.map(c => (
          <div key={c.title} className="card">
            <div className="serif" style={{ fontSize: 28, letterSpacing: -0.3, marginBottom: 18 }}>{c.title}</div>
            {c.items.map((it, i) => (
              editing && (it.gp || it.cp) ? (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div className="row-between" style={{ marginBottom: 5 }}>
                    <span style={{ fontSize: 13 }}>{it.label}</span>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                      {it.value}{it.unit} /
                      <input type="number" step="any"
                        value={it.goal}
                        onChange={e => {
                          const v = parseFloat(e.target.value) || 0;
                          if (it.gp) setGoalVal(it.gp, v);
                          else if (it.cp) setCompVal(it.cp, v);
                        }}
                        style={{ width: 64, marginLeft: 4, padding: '2px 4px', border: '1px solid var(--rule)',
                          borderRadius: 4, fontSize: 12, fontFamily: 'JetBrains Mono', background: 'var(--bg)',
                          color: 'var(--ink)', textAlign: 'right' }}
                      />{it.unit}
                    </span>
                  </div>
                  <div style={{ height: 6, borderRadius: 3, background: 'var(--rule)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: '0%', background: 'var(--rule-2)' }} />
                  </div>
                </div>
              ) : (
                <HBar key={i} label={it.label} value={it.value} goal={it.goal} unit={it.unit} invert={it.invert} />
              )
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

Object.assign(window, { TrainingPage, CompositionPage, SleepPage, HeartPage, GoalsPage,
  FocusPill: ()=>null, FocusColumn: ()=>null, CompositionBar, SleepLegend, SleepDonut, Stat });
