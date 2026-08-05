// Home page: today, this week and this month combined into a single overview.
const { useState: useS, useMemo: useM } = React;

function HomePage({ monitorStart, setMonitorStart }) {
  const D = window.APP_DATA;
  const goals = D.goals;

  // Derive all available daily dates from metrics
  const allDates = useM(() => {
    const dates = new Set();
    (D.metrics.passi?.D || []).forEach(r => dates.add(r.date));
    (D.metrics.cal_attive?.D || []).forEach(r => dates.add(r.date));
    return [...dates].sort();
  }, []);

  const latestDate = allDates[allDates.length - 1] || D.today.data;
  const [selDate, setSelDate] = useS(latestDate);
  const selIdx = allDates.indexOf(selDate);
  const [wOff, setWOff] = useS(0);
  const [mOff, setMOff] = useS(0);

  const goPrev = () => { if (selIdx > 0) setSelDate(allDates[selIdx - 1]); };
  const goNext = () => { if (selIdx < allDates.length - 1) setSelDate(allDates[selIdx + 1]); };

  // Delta vs previous available day for a metric series
  const dayDelta = (seriesKey, field = 'value') => {
    const arr = D.metrics[seriesKey]?.D || [];
    const cur = arr.find(r => r.date === selDate)?.[field];
    const prevDate = selIdx > 0 ? allDates[selIdx - 1] : null;
    const prev = prevDate ? arr.find(r => r.date === prevDate)?.[field] : null;
    if (cur == null || !prev) return null;
    return Math.round((cur - prev) / prev * 100);
  };

  // Score series ending at selDate (7 values)
  const scoreSlice = (key, tf = 'D') => {
    const arr = H.scoreSeries(key, tf);
    const idx = arr.findIndex(d => d.date === selDate);
    if (idx < 0) return arr.slice(-7);
    return arr.slice(Math.max(0, idx - 6), idx + 1);
  };
  const scoreVal = (key, tf = 'D') => {
    const arr = D.scores?.[key]?.[tf] || [];
    return arr.find(r => r.date === selDate)?.value ?? null;
  };

  // --- Day snapshot --------------------------------------------------------
  const findVal = (key, field = 'value') => (D.metrics[key]?.D || []).find(r => r.date === selDate)?.[field] || 0;
  const passi        = findVal('passi');
  const distanza     = findVal('distanza');
  const cal_attive   = findVal('cal_attive');
  const esercizio    = findVal('esercizio');
  const in_piedi_raw = findVal('in_piedi');
  const in_piedi_ore = Math.round(in_piedi_raw / 60 * 10) / 10;
  const piani        = findVal('piani');
  const fc_riposo    = findVal('fc_riposo');

  const nutrCal = (D.nutr_cal.D || []).find(r => r.date === selDate) || {};
  const nutrMac = (D.nutr_macros.D || []).find(r => r.date === selDate) || {};

  const sleep = (D.sleep_by_date.D || []).find(r => r.date === selDate)
    || { deep: 0, core: 0, rem: 0, awake: 0, asleep: 0 };

  // --- Weekly / monthly aggregates -----------------------------------------
  // Period windows are UI state (offset-dependent), so the totals are summed
  // in-place over the selected slice — not "domain" processing.
  const sumV = (arr) => arr.reduce((s, x) => s + (x.v || 0), 0);
  const passiAll = H.series('passi', 'D');
  const passiRecent = H.sliceAtOffset(passiAll, 7, wOff);
  const passiPrev   = H.sliceAtOffset(passiAll, 7, wOff - 1);
  const passiSumW = sumV(passiRecent);
  const passiSumPrevW = sumV(passiPrev) || 1;
  const passiDelta = Math.round((passiSumW - passiSumPrevW) / passiSumPrevW * 100);
  const calAttiveAllD = H.series('cal_attive', 'D');
  const calAttiveD = H.sliceAtOffset(calAttiveAllD, 7, wOff);
  const calAttiveSum = sumV(calAttiveD);
  const calBasaliAllD = H.series('cal_basali', 'D');
  const calBasaliD = H.sliceAtOffset(calBasaliAllD, 7, wOff);
  const calBasaliSum = sumV(calBasaliD);
  const esercizioD = H.sliceAtOffset(H.series('esercizio', 'D'), 7, wOff);
  const esercizioSum = sumV(esercizioD);
  // Navigation labels
  const wMinOff = -Math.max(0, Math.ceil(passiAll.length / 7) - 1);
  const wNavLabel = passiRecent.length
    ? H.fmt.dayShort(passiRecent[0].date) + ' → ' + H.fmt.dayShort(passiRecent[passiRecent.length-1].date)
    : '—';
  const calMonthAllD = D.nutr_cal.D || [];
  const calMonthData = H.sliceAtOffset(calMonthAllD, 30, mOff);
  const mMinOff = -Math.max(0, Math.ceil(calAttiveAllD.length / 30) - 1);
  const mNavLabel = calMonthData.length
    ? H.fmt.dayShort(calMonthData[0].date) + ' → ' + H.fmt.dayShort(calMonthData[calMonthData.length-1].date)
    : '—';

  const compW = D.composizione.W || [];
  const latestComp = compW[compW.length - 1] || {};
  // Baseline = first measurement in view, so composition rings track progress
  // toward the goal (empty at the start value, full when the goal is reached).
  const firstComp = compW[0] || (D.composizione.D || [])[0] || {};

  return (
    <div>
      <PageHeader
        title={`Ciao, ${D.user.nome}.`}
        subtitle="Panoramica completa: giorno, settimana, mese."
        right={setMonitorStart && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end' }}>
            <span className="mono muted" style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.12em' }}>Inizio monitoraggio</span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="date" value={monitorStart || ''}
                onChange={e => setMonitorStart(e.target.value)}
                style={{ fontFamily: 'JetBrains Mono', fontSize: 12, padding: '7px 10px', borderRadius: 8,
                  background: 'var(--bg-card)', border: '1px solid var(--rule-2)', color: 'var(--ink)' }} />
              {monitorStart && (
                <button onClick={() => setMonitorStart('')} title="Mostra tutti i dati"
                  style={{ background: 'none', border: '1px solid var(--rule-2)', borderRadius: 8,
                    padding: '6px 9px', fontSize: 11, cursor: 'pointer', color: 'var(--ink-3)' }}>✕</button>
              )}
            </div>
            {monitorStart && (
              <span className="mono muted" style={{ fontSize: 10 }}>
                dal {monitorStart.split('-').reverse().join('/')}
              </span>
            )}
          </div>
        )}
      />

      {/* ═══ BLOCK 1 — GIORNO ═══ */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '32px 0 20px', paddingBottom: 10, borderBottom: '1px solid var(--rule)' }}>
        <h2 className="serif" style={{ margin: 0, fontSize: 32, letterSpacing: -0.4, lineHeight: 1 }}>Giorno</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button onClick={goPrev} disabled={selIdx <= 0}
            style={{ background: 'none', border: '1px solid var(--rule-2)', borderRadius: 6, padding: '4px 10px', cursor: selIdx <= 0 ? 'default' : 'pointer', opacity: selIdx <= 0 ? 0.3 : 1, fontSize: 14 }}>‹</button>
          <span className="mono" style={{ fontSize: 12, color: 'var(--ink-2)', minWidth: 130, textAlign: 'center' }}>{H.fmt.dayShort(selDate)} · {selDate?.slice(0,7)}</span>
          <button onClick={goNext} disabled={selIdx >= allDates.length - 1}
            style={{ background: 'none', border: '1px solid var(--rule-2)', borderRadius: 6, padding: '4px 10px', cursor: selIdx >= allDates.length - 1 ? 'default' : 'pointer', opacity: selIdx >= allDates.length - 1 ? 0.3 : 1, fontSize: 14 }}>›</button>
        </div>
      </div>

      <div className="grid g-12" style={{ marginBottom: 40 }}>
        {/* ROW 0: Recovery / Exertion / Sleep Quality arcs */}
        {(() => {
          const recoveryVal = scoreVal('recovery');
          const exertionVal = scoreVal('exertion');
          const sleepQVal   = scoreVal('sleep_quality');
          const targetExertion = (D.scores?.target_exertion || []).find(r => r.date === selDate);
          const recColor = H.recoveryColor(recoveryVal);
          return (
            <>
              <FlipCard className="col-4"
                front={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                    <ProgressArc value={(recoveryVal || 0) / 100} size={120} stroke={10}
                      color={recColor}
                      label={recoveryVal != null ? Math.round(recoveryVal) : '—'} sublabel="Recovery" />
                    <div style={{ flex: 1 }}>
                      <div className="eyebrow">Recovery Score</div>
                      <div className="mono muted" style={{ fontSize: 11, marginTop: 6 }}>
                        {recoveryVal >= 67 ? 'Ottimo' : recoveryVal >= 34 ? 'Moderato' : recoveryVal != null ? 'Basso' : 'N/D'}
                      </div>
                      <div style={{ marginTop: 8 }}><Sparkline data={scoreSlice('recovery').map(d=>d.v)} w={180} h={44} color={recColor} /></div>
                    </div>
                  </div>
                }
                back={<FlipDesc title="Recovery Score (0–100)" sections={[
                  { label: 'Formula', text: 'RS = 0.40 × HRV_norm\n   + 0.35 × Sleep_norm\n   + 0.25 × FCrip_norm' },
                  { label: 'Sub-score', text: 'HRV_norm   = min(HRV / HRV_baseline_90gg, 1.2) × 100\nSleep_norm = min(ore_sonno / obiettivo, 1) × 100\nFCrip_norm = max(0, 1 − (FCrip−FCmin)/(FCmax−FCmin)) × 100' },
                  { label: 'Zone', text: '67–100: ottimo → allenamento intenso OK\n34–67: moderato → carico medio\n0–33: basso → recupero attivo/riposo' },
                ]} />
                }
              />
              <FlipCard className="col-4"
                front={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                    <ProgressArc value={(exertionVal || 0) / 10} size={120} stroke={10}
                      color="var(--c-move)"
                      label={exertionVal != null ? exertionVal.toFixed(1) : '—'} sublabel="Exertion" />
                    <div style={{ flex: 1 }}>
                      <div className="eyebrow">Exertion Score</div>
                      <div className="mono muted" style={{ fontSize: 11, marginTop: 6 }}>
                        Target: {targetExertion ? `${targetExertion.low}-${targetExertion.high}` : '—'}
                      </div>
                      <div style={{ marginTop: 8 }}><Sparkline data={scoreSlice('exertion').map(d=>d.v)} w={180} h={44} color="var(--c-move)" /></div>
                    </div>
                  </div>
                }
                back={<FlipDesc title="Exertion Score (0–10)" sections={[
                  { label: 'Formula', text: 'Exertion = Σ(durata_zona × peso_zona)\n\nPesi per zona FC:\n  Z1 (50-60% FCmax) → ×1\n  Z2 (60-70%)       → ×2\n  Z3 (70-80%)       → ×3\n  Z4 (80-90%)       → ×4\n  Z5 (>90%)         → ×5\n\nNormalizzato 0–10.' },
                  { label: 'Zone', text: '< 2: sedentario\n2–4: leggero\n4–6: moderato\n6–8: intenso\n> 8: very hard / overreaching' },
                ]} />
                }
              />
              <FlipCard className="col-4"
                front={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                    <ProgressArc value={(sleepQVal || 0) / 100} size={120} stroke={10}
                      color="#5a7a9a"
                      label={sleepQVal != null ? Math.round(sleepQVal) : '—'} sublabel="Sleep Quality" />
                    <div style={{ flex: 1 }}>
                      <div className="eyebrow">Sleep Quality Score</div>
                      <div className="mono muted" style={{ fontSize: 11, marginTop: 6 }}>ob. ≥ 75%</div>
                      <div style={{ marginTop: 8 }}><Sparkline data={scoreSlice('sleep_quality').map(d=>d.v)} w={180} h={44} color="#5a7a9a" /></div>
                    </div>
                  </div>
                }
                back={<FlipDesc title="Sleep Quality Score (0–100)" sections={[
                  { label: 'Formula', text: 'SQS = 0.30 × deep_norm\n    + 0.25 × rem_norm\n    + 0.20 × total_norm\n    + 0.15 × consistency_norm\n    + 0.10 × (1 − awake_norm)' },
                  { label: 'Sub-score', text: 'deep_norm        = min(h_profondo / 1.5h, 1) × 100\nrem_norm         = min(h_rem / 1.5h, 1) × 100\ntotal_norm       = min(h_totale / ob_ore, 1) × 100\nconsistency_norm = max(0, 1 − |Δorario| / 60min)\nawake_norm       = min(h_sveglio / 1h, 1) × 100' },
                  { label: 'Target', text: '≥ 75: sonno ristoratore\n50–75: nella norma\n< 50: qualità scarsa → rivalutare orari e igiene del sonno' },
                ]} />
                }
              />
            </>
          );
        })()}

        {/* ROW 1: Activity rings + Composition rings + [Passi, Distanza] */}
        <div className="card col-4" style={{ padding: 22, alignSelf: 'start' }}>
          <div className="eyebrow" style={{ marginBottom: 12 }}>Attività</div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <MultiRingChart size={150} stroke={13} gap={4} rings={[
              { color: 'var(--c-move)',     value: cal_attive,   goal: goals.attivita.cal_attive },
              { color: 'var(--c-exercise)', value: esercizio,    goal: goals.attivita.esercizio_min },
              { color: 'var(--c-stand)',    value: in_piedi_ore, goal: goals.attivita.in_piedi_ore },
            ]} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}>
              <RingLine color="var(--c-move)"     label="Movimento" v={Math.round(cal_attive)} g={goals.attivita.cal_attive} unit="kcal" />
              <RingLine color="var(--c-exercise)" label="Esercizio" v={Math.round(esercizio)}  g={goals.attivita.esercizio_min} unit="min" />
              <RingLine color="var(--c-stand)"    label="In piedi"  v={in_piedi_ore}            g={goals.attivita.in_piedi_ore} unit="h" />
            </div>
          </div>
        </div>

        <div className="card col-4" style={{ padding: 22, alignSelf: 'start' }}>
          <div className="eyebrow" style={{ marginBottom: 12 }}>Composizione corporea</div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <MultiRingChart size={150} stroke={13} gap={4} rings={[
              { color: 'var(--ink)',        value: latestComp.peso    || 0, goal: D.composizione.obiettivi?.peso    || 80, start: firstComp.peso,    invert: true },
              { color: 'var(--c-move)',     value: latestComp.grasso  || 0, goal: D.composizione.obiettivi?.grasso  || 20, start: firstComp.grasso,  invert: true },
              { color: 'var(--c-exercise)', value: latestComp.muscolo || 0, goal: D.composizione.obiettivi?.muscolo || 40, start: firstComp.muscolo },
            ]} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}>
              <RingLine color="var(--ink)"        label="Peso"    v={H.fmt.dec1(latestComp.peso)}    g={D.composizione.obiettivi?.peso||80}    unit="kg" />
              <RingLine color="var(--c-move)"     label="Grasso"  v={H.fmt.dec1(latestComp.grasso)}  g={D.composizione.obiettivi?.grasso||20}  unit="%" />
              <RingLine color="var(--c-exercise)" label="Muscolo" v={H.fmt.dec1(latestComp.muscolo)} g={D.composizione.obiettivi?.muscolo||40} unit="%" />
            </div>
          </div>
        </div>

        <div className="col-4" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignSelf: 'start' }}>
          <StatCard label="Passi" value={H.fmt.int(passi)} layout="h"
            sub={`ob. ${H.fmt.int(goals.attivita.passi)}`}
            spark={(() => { const a = H.series('passi','D'); const i = a.findIndex(d=>d.date===selDate); return i<0 ? a.slice(-7).map(d=>d.v) : a.slice(Math.max(0,i-6),i+1).map(d=>d.v); })()}
            sparkColor="var(--c-stand)"
            delta={dayDelta('passi')} />
          <StatCard label="Distanza" value={H.fmt.dec1(distanza)} unit="km" layout="h"
            sub="cammino + hiking"
            spark={(() => { const a = H.series('distanza','D'); const i = a.findIndex(d=>d.date===selDate); return i<0 ? a.slice(-7).map(d=>d.v) : a.slice(Math.max(0,i-6),i+1).map(d=>d.v); })()}
            sparkColor="var(--c-stand)"
            delta={dayDelta('distanza')} />
        </div>

        {/* ROW 2: Sleep rings + Nutrition rings + [Piani, FC riposo] */}
        <div className="card col-4" style={{ padding: 22, alignSelf: 'start' }}>
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div className="eyebrow">Sonno · {H.fmt.dayShort(selDate)}</div>
            <span className="mono muted" style={{ fontSize: 11 }}>{sleep.asleep.toFixed(1)}h / {goals.sonno.ore}h</span>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <MultiRingChart size={150} stroke={13} gap={4} rings={[
              { color: '#3a4a6a', value: sleep.deep, goal: goals.sonno.deep_h },
              { color: '#7a9cb8', value: sleep.core, goal: Math.max(0, goals.sonno.ore - goals.sonno.deep_h - goals.sonno.rem_h) },
              { color: '#9ab5c9', value: sleep.rem,  goal: goals.sonno.rem_h },
            ]} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}>
              <RingLine color="#3a4a6a" label="Profondo"   v={sleep.deep.toFixed(1)} g={goals.sonno.deep_h}                                                          unit="h" />
              <RingLine color="#7a9cb8" label="Principale" v={sleep.core.toFixed(1)} g={Math.max(0, goals.sonno.ore - goals.sonno.deep_h - goals.sonno.rem_h)}        unit="h" />
              <RingLine color="#9ab5c9" label="REM"        v={sleep.rem.toFixed(1)}  g={goals.sonno.rem_h}                                                             unit="h" />
            </div>
          </div>
        </div>

        <div className="card col-4" style={{ padding: 22, alignSelf: 'start' }}>
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div className="eyebrow">Nutrizione · {H.fmt.dayShort(selDate)}</div>
            <span className="mono muted" style={{ fontSize: 11 }}>{nutrCal.alimenti_kcal||0} / {goals.nutrizione.kcal} kcal</span>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <MultiRingChart size={150} stroke={13} gap={4} rings={[
              { color: 'var(--c-carb)', value: nutrMac.carb_g||0,    goal: goals.nutrizione.carb_goal_g },
              { color: 'var(--c-fat)',  value: nutrMac.fat_g||0,     goal: goals.nutrizione.fat_goal_g },
              { color: 'var(--c-prot)', value: nutrMac.protein_g||0, goal: goals.nutrizione.protein_goal_g },
            ]} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}>
              <RingLine color="var(--c-carb)" label="Carb"   v={nutrMac.carb_g||0}    g={goals.nutrizione.carb_goal_g}    unit="g" />
              <RingLine color="var(--c-fat)"  label="Grassi" v={nutrMac.fat_g||0}     g={goals.nutrizione.fat_goal_g}     unit="g" />
              <RingLine color="var(--c-prot)" label="Prot"   v={nutrMac.protein_g||0} g={goals.nutrizione.protein_goal_g} unit="g" />
            </div>
          </div>
        </div>

        <div className="col-4" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignSelf: 'start' }}>
          <StatCard label="Piani saliti" value={piani} unit="piani" layout="h"
            sub={`ob. ${goals.attivita.piani}`}
            spark={(() => { const a = H.series('piani','D'); const i = a.findIndex(d=>d.date===selDate); return i<0 ? a.slice(-7).map(d=>d.v) : a.slice(Math.max(0,i-6),i+1).map(d=>d.v); })()}
            delta={dayDelta('piani')} />
          <StatCard label="FC riposo" value={fc_riposo || '—'} unit="bpm" layout="h"
            sub={`ob. ≤ ${goals.cuore.fc_riposo_max}`}
            spark={(() => { const a = (D.metrics.fc_riposo?.D||[]).map(r=>({date:r.date,v:r.value})); const i = a.findIndex(d=>d.date===selDate); return i<0 ? a.slice(-7).map(d=>d.v) : a.slice(Math.max(0,i-6),i+1).map(d=>d.v); })()}
            sparkColor="var(--bad)"
            delta={dayDelta('fc_riposo')} invert />
        </div>

        {/* ROW 3: Stress, Sleep Debt, Target Sleep, Net Energy, FFMI */}
        {(() => {
          const stressVal   = scoreVal('stress');
          const netEnergyVal = scoreVal('net_energy');
          const sleepDebtVal = scoreVal('sleep_debt');
          const targetSleep = (D.scores?.target_sleep || []).find(r => r.date === selDate)?.value;
          const ffmiVal = scoreVal('ffmi', 'W') ?? scoreVal('ffmi');
          return (
            <div className="col-12" style={{ display: 'flex', gap: 12 }}>
              <FlipCard style={{ flex: 1, minWidth: 0 }}
                front={<>
                  <div className="eyebrow">Stress</div>
                  <div style={{ marginTop: 8 }}><MetricNum sm value={stressVal != null ? Math.round(stressVal) : '—'} /></div>
                  <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>{stressVal != null ? (stressVal <= 25 ? 'Basso' : stressVal <= 50 ? 'Moderato' : stressVal <= 74 ? 'Elevato' : 'Alto') : ''}</div>
                  <div style={{ marginTop: 8 }}><Sparkline data={scoreSlice('stress').map(d=>d.v)} w={160} h={28} color="var(--warn)" /></div>
                </>}
                back={<FlipDesc title="Stress Score (0–100)" sections={[
                  { label: 'Formula', text: 'Stress = 100 − Recovery_score\n\nDerivato dall\u2019indice Recovery composito:\nRS = 0.40×HRV + 0.35×Sonno + 0.25×FCrip' },
                  { label: 'Zone', text: '0–25: basso\n25–50: moderato\n50–75: elevato\n75–100: alto → recupero raccomandato' },
                ]} />
                }
              />
              <FlipCard style={{ flex: 1, minWidth: 0 }}
                front={<>
                  <div className="eyebrow">Sleep Debt</div>
                  <div style={{ marginTop: 8 }}><MetricNum sm value={sleepDebtVal != null ? H.fmt.dec1(sleepDebtVal) : '—'} unit="h" /></div>
                  <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>deficit rolling 14gg</div>
                  <div style={{ marginTop: 8 }}><Sparkline data={scoreSlice('sleep_debt').map(d=>d.v)} w={160} h={28} color="#5a7a9a" /></div>
                </>}
                back={<FlipDesc title="Sleep Debt (ore)" sections={[
                  { label: 'Formula', text: 'Debt_n = max(0, Debt_{n-1} + ob_ore − ore_dormite_n)\n       × decay_factor\n\ndecay_factor = e^(-1/14): il debito decade\nsu 14 giorni con media esponenziale.' },
                  { label: 'Interpretazione', text: '< 1h: nella norma\n1–2h: lieve debito\n2–5h: debito moderato (compromette cognitivo)\n> 5h: debito cronico → recupero prioritario' },
                ]} />
                }
              />
              <FlipCard style={{ flex: 1, minWidth: 0 }}
                front={<>
                  <div className="eyebrow">Target Sleep</div>
                  <div style={{ marginTop: 8 }}><MetricNum sm value={targetSleep != null ? H.fmt.dec1(targetSleep) : '—'} unit="h" /></div>
                  <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>raccomandato stasera</div>
                  <div style={{ marginTop: 8 }}><Sparkline data={scoreSlice('sleep_debt').map(d=>d.v)} w={160} h={28} color="#5a7a9a" fill={false} /></div>
                </>}
                back={<FlipDesc title="Target Sleep (ore)" sections={[
                  { label: 'Formula', text: 'Target = ob_ore + Debt_corrente × 0.5\n\nSi raccomanda di recuperare il 50% del\ndebito accumulato ogni notte, non tutto\nin una sola notte (rischio overshooting).' },
                  { label: 'Limite', text: 'Target = min(calculato, ob_ore + 2h)\n\nNon si raccomanda di dormire più di\n2 ore extra rispetto all\u2019obiettivo per\nevitare di alterare il ritmo circadiano.' },
                ]} />
                }
              />
              <FlipCard style={{ flex: 1, minWidth: 0 }}
                front={<>
                  <div className="eyebrow">Net Energy</div>
                  <div style={{ marginTop: 8 }}><MetricNum sm value={netEnergyVal != null ? H.fmt.int(netEnergyVal) : '—'} unit="kcal" /></div>
                  <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>{(netEnergyVal||0) >= 0 ? 'surplus' : 'deficit'}</div>
                  <div style={{ marginTop: 8 }}><Sparkline data={scoreSlice('net_energy').map(d=>d.v)} w={160} h={28} color="var(--c-move)" /></div>
                </>}
                back={<FlipDesc title="Net Energy (kcal)" sections={[
                  { label: 'Formula', text: 'NetE = Cal_ingerite − (Cal_basali + Cal_attive)\n\nPositivo = surplus calorico\nNegativo = deficit calorico' },
                  { label: 'Interpretazione', text: 'Per perdita di massa grassa: −50 / −500 kcal/giorno\nPer mantenimento: ±100 kcal/giorno\nPer aumento massa muscolare: +100 / +400 kcal/giorno\n\nValori estremi > ±1000 kcal/giorno indicano\nerrori di tracciamento o digiuno prolungato.' },
                ]} />
                }
              />
              <FlipCard style={{ flex: 1, minWidth: 0 }}
                front={<>
                  <div className="eyebrow">FFMI</div>
                  <div style={{ marginTop: 8 }}><MetricNum sm value={ffmiVal != null ? H.fmt.dec1(ffmiVal) : '—'} /></div>
                  <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>massa magra / h²</div>
                  <div style={{ marginTop: 8 }}><Sparkline data={scoreSlice('ffmi','W').map(d=>d.v)} w={160} h={28} color="var(--c-exercise)" /></div>
                </>}
                back={<FlipDesc title="FFMI — Fat-Free Mass Index" sections={[
                  { label: 'Formula', text: 'FFM  = peso_kg × (1 − grasso% / 100)\nFFMI = FFM / altezza_m²' },
                  { label: 'Zone (maschi)', text: '< 18: sotto la media\n18–20: normale\n20–22: buono (allenato)\n22–25: eccellente (atleta naturale)\n> 25: limite fisiologico naturale' },
                ]} />
                }
              />
            </div>
          );
        })()}
      </div>

      {/* ═══ BLOCK 2 — QUESTA SETTIMANA ═══ */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '32px 0 20px', paddingBottom: 10, borderBottom: '1px solid var(--rule)' }}>
        <h2 className="serif" style={{ margin: 0, fontSize: 32, letterSpacing: -0.4, lineHeight: 1 }}>Questa settimana</h2>
        <PeriodNav offset={wOff} setOffset={setWOff} label={wNavLabel} minOffset={wMinOff} />
      </div>

      <div className="grid g-12" style={{ marginBottom: 40 }}>
        <div className="card col-8">
          <div className="row-between">
            <div className="eyebrow">Passi · corrente vs settimana precedente</div>
            <Delta value={passiDelta} />
          </div>
          <div style={{ marginTop: 12 }}>
            <DualLineChart
              current={passiRecent.map(d=>({label:H.fmt.dayShort(d.date),v:d.v}))}
              previous={passiPrev.map(d=>({label:H.fmt.dayShort(d.date),v:d.v}))}
              w={700} h={150} unit="" />
          </div>
        </div>

        <div className="col-4" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="card card-tight">
            <div className="eyebrow">Totale passi</div>
            <MetricNum sm value={H.fmt.int(passiSumW)} sub={<Delta value={passiDelta} />} />
            <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>vs {H.fmt.int(passiSumPrevW)} settimana scorsa</div>
          </div>
          <div className="card card-tight">
            <div className="eyebrow">Cal. attive</div>
            <MetricNum sm value={H.fmt.int(calAttiveSum)} unit="kcal" />
            <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>media {H.fmt.int(calAttiveSum/7)} kcal/giorno</div>
          </div>
          <div className="card card-tight">
            <div className="eyebrow">Cal. basali</div>
            <MetricNum sm value={H.fmt.int(calBasaliSum)} unit="kcal" />
            <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>media {H.fmt.int(calBasaliSum/7)} kcal/giorno</div>
          </div>
          <div className="card card-tight">
            <div className="eyebrow">Esercizio</div>
            <MetricNum sm value={Math.round(esercizioSum)} unit="min" />
            <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>{Math.round(esercizioSum/7)} min/giorno · ob. {goals.attivita.esercizio_min}</div>
          </div>
        </div>

        <div className="card col-6">
          <div className="eyebrow">Calorie bruciate vs ingerite per giorno</div>
          <div style={{ marginTop: 12 }}>
            <StackedDualBarChart
              data={calAttiveD.map(d => {
                const nutr = (D.nutr_cal.D||[]).find(n => n.date === d.date);
                const bas  = calBasaliD.find(b => b.date === d.date);
                return { label: H.fmt.dayInitial(d.date), v_bottom: bas?.v || 0, v_top: d.v, v2: nutr?.alimenti_kcal || 0 };
              })}
              w={520} h={200}
              colors3={['var(--c-stand)', 'var(--c-move)', 'var(--c-carb)']}
              labels={['Basali', 'Attive', 'Ingerite']}
              goalLines={[
                { value: goals.nutrizione.kcal, color: 'var(--c-carb)', label: 'ob. ing.' },
              ]}
            />
          </div>
        </div>

        <div className="card col-6">
          <div className="eyebrow">Sonno · fasi ultima settimana</div>
          <div style={{ marginTop: 12 }}>
            <SleepStack data={H.sliceAtOffset(D.sleep_by_date.D || [], 7, wOff).map(d=>({...d,label:H.fmt.dayInitial(d.date)}))} w={520} h={200} />
          </div>
        </div>
      </div>

      {/* ═══ BLOCK 3 — IL MESE ═══ */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '32px 0 20px', paddingBottom: 10, borderBottom: '1px solid var(--rule)' }}>
        <h2 className="serif" style={{ margin: 0, fontSize: 32, letterSpacing: -0.4, lineHeight: 1 }}>Questo mese</h2>
        <PeriodNav offset={mOff} setOffset={setMOff} label={mNavLabel} minOffset={mMinOff} />
      </div>

      <div className="grid g-12">
        <div className="card col-6">
          <div className="eyebrow">Sessioni palestra per settimana</div>
          <div style={{ marginTop: 12 }}>
            <BarChart data={(() => {
              const ms = calMonthData[0]?.date, me = calMonthData[calMonthData.length-1]?.date;
              return (D.training_sessions.W||[])
                .filter(d => (!ms || d.date >= ms) && (!me || d.date <= me))
                .map(d => ({ label: H.fmt.weekLabel(d.date), v: d.n_sessions }));
            })()} w={520} h={180} color="var(--c-exercise)" goal={goals.training.sessioni_settimana} />
          </div>
        </div>
        <div className="card col-6">
          <div className="eyebrow">Calorie bruciate vs ingerite · 30 giorni</div>
          <div style={{ marginTop: 12 }}>
            <StackedDualBarChart
              data={calMonthData.map(d => {
                const act = (D.metrics.cal_attive?.D||[]).find(r => r.date === d.date);
                const bas = (D.metrics.cal_basali?.D||[]).find(r => r.date === d.date);
                return { label: H.fmt.dayInitial(d.date), v_bottom: bas?.value||0, v_top: act?.value||0, v2: d.alimenti_kcal || 0 };
              })}
              w={520} h={180}
              colors3={['var(--c-stand)', 'var(--c-move)', 'var(--c-carb)']}
              labels={['Basali', 'Attive', 'Ingerite']}
              goalLines={[
                { value: goals.nutrizione.kcal, color: 'var(--c-carb)', label: 'ob. ing.' },
              ]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Helpers ---------------------------------------------------------------
function CompMini({ label, v, unit }) {
  return (
    <div>
      <div className="mono muted" style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.3 }}>{label}</div>
      <div className="serif" style={{ fontSize: 18, lineHeight: 1.2, marginTop: 2 }}>
        {v != null ? Number(v).toFixed(1) : '—'}<span className="mono muted" style={{ fontSize: 10, marginLeft: 2 }}>{unit}</span>
      </div>
    </div>
  );
}
function SectionLabel({ title, date }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, margin: '32px 0 20px', paddingBottom: 10, borderBottom: '1px solid var(--rule)' }}>
      <h2 className="serif" style={{ margin: 0, fontSize: 32, letterSpacing: -0.4, lineHeight: 1 }}>{title}</h2>
      <span className="mono muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.1 }}>{date}</span>
    </div>
  );
}
function RingLine({ color, label, v, g, unit }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <div style={{ width: 8, height: 8, borderRadius: 2, background: color }} />
        <span style={{ fontSize: 12, color: 'var(--ink-2)' }}>{label}</span>
      </div>
      <div className="serif" style={{ fontSize: 26, lineHeight: 1 }}>
        {v}<span className="mono muted" style={{ fontSize: 11, marginLeft: 6 }}>/ {g} {unit}</span>
      </div>
    </div>
  );
}
function MacroLine({ label, v, g, color, unit }) {
  const pct = Math.min((v||0)/(g||1),1);
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="row-between" style={{ marginBottom: 4 }}>
        <span style={{ fontSize: 12 }}>{label}</span>
        <span className="mono muted" style={{ fontSize: 11 }}>{v||0}{unit} / {g}{unit}</span>
      </div>
      <div style={{ height: 4, borderRadius: 2, background: 'var(--rule)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct*100}%`, background: color, transition: 'width 0.5s' }} />
      </div>
    </div>
  );
}
function SleepRow({ label, v, color, max }) {
  const pct = Math.min((v||0)/max,1);
  return (
    <div style={{ marginBottom: 8 }}>
      <div className="row-between" style={{ marginBottom: 4 }}>
        <span style={{ fontSize: 12 }}>{label}</span>
        <span className="mono muted" style={{ fontSize: 11 }}>{(v||0).toFixed(1)}h</span>
      </div>
      <div style={{ height: 4, borderRadius: 2, background: 'var(--rule)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct*100}%`, background: color, transition: 'width 0.5s' }} />
      </div>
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
Object.assign(window, { HomePage, SectionLabel, RingLine, MacroLine, SleepRow, Stat, CompMini });
