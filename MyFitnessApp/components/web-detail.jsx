// Detail pages: Activity, Nutrition

// Small inline reductions over the currently visible window (UI state).
// Domain aggregations live in health_analyzer — see data.js top-level keys.
const _sumV  = (arr, k = 'v') => (arr || []).reduce((s, x) => s + (x?.[k] || 0), 0);
const _avgV  = (arr, k = 'v') => { const a = arr || []; return a.length ? _sumV(a, k) / a.length : 0; };

// Get a metric series filtered to dates >= inizio_tracking
function filteredSeries(key, tf) {
  const start = window.APP_DATA.user.inizio_tracking || '2000-01-01';
  return H.series(key, tf).filter(d => d.date >= start);
}

// Get series with period offset (smooth sliding, step=1):
//   D tab → last 7 daily records, sliding by 1
//   W tab → last 8 weeks of weekly data, sliding by 1
//   M tab → last 8 months of monthly data, sliding by 1
function actSeries(key, tf, offset) {
  const off = offset || 0;
  const n = { D: 7, W: 8, M: 8 }[tf] || 7;
  return H.sliceAtOffset(filteredSeries(key, tf === 'D' ? 'D' : tf === 'W' ? 'W' : 'M'), n, off, 1);
}

function actXLabel(date, tf) {
  if (tf === 'D') return H.fmt.dayShort(date);
  if (tf === 'W') return H.fmt.weekLabel(date);
  return H.fmt.monthLabel(date);
}

function ActivityPage() {
  const [tf, setTf] = React.useState('W');
  const [offset, setOffset] = React.useState(0);
  React.useEffect(() => { setOffset(0); }, [tf]);
  const D = window.APP_DATA;
  const g = D.goals.attivita;
  const start = D.user.inizio_tracking || '2000-01-01';

  const passi     = actSeries('passi', tf, offset);
  const cal       = actSeries('cal_attive', tf, offset);
  const esercizio = actSeries('esercizio', tf, offset);
  const distanza  = actSeries('distanza', tf, offset);
  const inPiedi   = actSeries('in_piedi', tf, offset);
  const piani     = actSeries('piani', tf, offset);
  const luce      = actSeries('luce', tf, offset);
  const sforzo    = actSeries('sforzo', tf, offset);
  const fcCamm    = actSeries('fc_camminata', tf, offset);

  const xLabel = (date) => actXLabel(date, tf);

  const periodLabel = tf === 'D' ? '7 giorni' : tf === 'W' ? '8 settimane' : '8 mesi';
  const totalSteps  = _sumV(passi);
  const avgSteps    = _avgV(passi);
  const reachedDays = passi.filter(d => d.v >= g.passi).length;

  // Nav label & min offset (smooth sliding, step=1)
  const actAll = filteredSeries('passi', tf === 'D' ? 'D' : tf === 'W' ? 'W' : 'M');
  const actChunk = { D: 7, W: 8, M: 8 }[tf] || 7;
  const actNavLabel = passi.length
    ? H.fmt.dayShort(passi[0].date) + ' \u2192 ' + H.fmt.dayShort(passi[passi.length-1].date)
    : '\u2014';
  const actMinOffset = -Math.max(0, actAll.length - actChunk);

  // Workouts by activity type — always use weekly for summary
  const byType = D.workouts_by_type.W || [];
  const typeItems = byType.map(t => ({
    label: H.ACT_LABEL[t.type] || t.type,
    value: t.duration,
    sub: `${t.sessions} sess · ${Math.round(t.calories)} kcal${t.distance>0?` · ${t.distance.toFixed(1)} km`:''}`,
  })).sort((a, b) => b.value - a.value);

  return (
    <div>
      <PageHeader
        title="Attività"
        subtitle={`Dati dal ${start}. Movimento, calorie, esercizio, distanze e statistiche dell'andatura.`}
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <PeriodNav offset={offset} setOffset={setOffset} label={actNavLabel} minOffset={actMinOffset} />
            <TfTabs value={tf} onChange={setTf} />
          </div>
        }
      />

      <div className="grid g-4" style={{ marginBottom: 16 }}>
        <div className="card card-tight">
          <div className="eyebrow">Passi totali</div>
          <MetricNum sm value={H.fmt.int(totalSteps)} />
          <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>{periodLabel} · media {H.fmt.int(avgSteps)}</div>
        </div>
        {reachedDays > 0 && (
          <div className="card card-tight">
            <div className="eyebrow">Giorni obiettivo</div>
            <MetricNum sm value={reachedDays} unit={`/ ${passi.length}`} />
            <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>passi ≥ {H.fmt.int(g.passi)}</div>
          </div>
        )}
        <div className="card card-tight">
          <div className="eyebrow">Distanza totale</div>
          <MetricNum sm value={H.fmt.dec1(_sumV(distanza))} unit="km" />
          <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>{periodLabel}</div>
        </div>
        <div className="card card-tight">
          <div className="eyebrow">Calorie attive</div>
          <MetricNum sm value={H.fmt.int(_sumV(cal))} unit="kcal" />
          <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>{periodLabel}</div>
        </div>
      </div>

      <div className="grid g-12">
        <div className="card col-8">
          <div className="eyebrow">Passi · {periodLabel}</div>
          <div style={{ marginTop: 12 }}>
            <BarChart data={passi.map(d=>({label:xLabel(d.date),v:d.v}))} w={720} h={240} color="var(--c-stand)" goal={g.passi} />
          </div>
        </div>
        <div className="card col-4">
          <div className="eyebrow">Workout per tipo · settimana</div>
          <div style={{ marginTop: 14 }}>
            {typeItems.length>0 ? <HBarList items={typeItems} w={260} unit=" min" color="var(--c-exercise)" gap={20} /> : <div className="mono muted" style={{ fontSize: 12 }}>nessuna sessione</div>}
          </div>
        </div>

        <div className="card col-6">
          <div className="eyebrow">Calorie attive · {periodLabel}</div>
          <div style={{ marginTop: 12 }}>
            <LineChart data={cal.map(d=>({label:xLabel(d.date),v:d.v}))} w={520} h={200} color="var(--c-move)" goal={g.cal_attive} unit=" kcal" />
          </div>
        </div>
        <div className="card col-6">
          <div className="eyebrow">Minuti di esercizio \u00b7 {periodLabel}</div>
          <div style={{ marginTop: 12 }}>
            <BarChart data={esercizio.map(d=>({label:xLabel(d.date),v:d.v}))} w={520} h={200} color="var(--c-exercise)" goal={g.esercizio_min} />
          </div>
        </div>

        <div className="card col-4" style={{ alignSelf: 'start' }}>
          <div className="eyebrow">Ore in piedi</div>
          <MetricNum sm value={H.fmt.dec1(_avgV(inPiedi))} unit="ore" />
          <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>media · ob. {g.in_piedi_ore}h</div>
          <div style={{ marginTop: 14 }}><Sparkline data={inPiedi.map(d=>d.v)} w={280} h={50} color="var(--c-stand)" /></div>
        </div>
        <div className="card col-4" style={{ alignSelf: 'start' }}>
          <div className="eyebrow">Piani saliti</div>
          <MetricNum sm value={H.fmt.int(_avgV(piani))} unit="piani" />
          <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>media · ob. {g.piani}</div>
          <div style={{ marginTop: 14 }}><Sparkline data={piani.map(d=>d.v)} w={280} h={50} color="var(--c-exercise)" /></div>
        </div>
        {luce.length > 0 && (
          <div className="card col-4" style={{ alignSelf: 'start' }}>
            <div className="eyebrow">Minuti luce solare</div>
            <MetricNum sm value={H.fmt.int(_avgV(luce))} unit="min" />
            <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>media · ob. {g.luce_min} min</div>
            <div style={{ marginTop: 14 }}><Sparkline data={luce.map(d=>d.v)} w={280} h={50} color="var(--warn)" /></div>
          </div>
        )}
        {sforzo.length > 0 && (
          <div className="card col-4" style={{ alignSelf: 'start' }}>
            <div className="eyebrow">Sforzo fisico</div>
            <MetricNum sm value={H.fmt.dec1(_avgV(sforzo))} unit="APE" />
            <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>media periodo</div>
            <div style={{ marginTop: 14 }}><Sparkline data={sforzo.map(d=>d.v)} w={280} h={50} color="var(--c-move)" /></div>
          </div>
        )}
        {fcCamm.length > 0 && (
          <div className="card col-4" style={{ alignSelf: 'start' }}>
            <div className="eyebrow">FC camminata</div>
            <MetricNum sm value={Math.round(_avgV(fcCamm))} unit="bpm" />
            <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>media periodo</div>
            <div style={{ marginTop: 14 }}><Sparkline data={fcCamm.map(d=>d.v)} w={280} h={50} color="var(--bad)" /></div>
          </div>
        )}

        <div className="card col-12">
          <div className="eyebrow">Andatura · dati altimetro + cammino</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 24, marginTop: 20 }}>
            <GaitStat label="Velocità cammino" value={H.fmt.dec1(_avgV(actSeries('vel_camm',tf,offset)))} unit="km/h" />
            <GaitStat label="Lunghezza passo" value={H.fmt.int(_avgV(actSeries('lung_passo',tf,offset)))} unit="cm" />
            <GaitStat label="Stabilità" value={H.fmt.pct(_avgV(actSeries('stabilita',tf,offset)))} />
            <GaitStat label="Asimmetria" value={H.fmt.pct(_avgV(actSeries('asimmetria',tf,offset)))} invert />
            <GaitStat label="Vel. salita scale" value={H.fmt.dec2(_avgV(actSeries('vel_salita',tf,offset)))} unit="m/s" />
            <GaitStat label="Vel. discesa scale" value={H.fmt.dec2(_avgV(actSeries('vel_discesa',tf,offset)))} unit="m/s" />
            <GaitStat label="Doppio appoggio" value={H.fmt.pct(_avgV(actSeries('doppio_app',tf,offset)))} />
            <GaitStat label="Test 6 minuti" value={H.fmt.int(_avgV(actSeries('test6min',tf,offset)))} unit="m" />
          </div>
        </div>

        {/* Derived scores: exertion, recovery vs exertion, training load, stress */}
        {(() => {
          const exertion  = H.sliceAtOffset(H.scoreSeries('exertion', tf === 'D' ? 'D' : tf === 'W' ? 'W' : 'M'), { D: 7, W: 8, M: 8 }[tf], offset, 1);
          const recovery  = H.sliceAtOffset(H.scoreSeries('recovery', tf === 'D' ? 'D' : tf === 'W' ? 'W' : 'M'), { D: 7, W: 8, M: 8 }[tf], offset, 1);
          const stressSer = H.sliceAtOffset(H.scoreSeries('stress', tf === 'D' ? 'D' : tf === 'W' ? 'W' : 'M'), { D: 7, W: 8, M: 8 }[tf], offset, 1);
          const ctl = H.sliceAtOffset(H.trainingSeries('ctl', tf === 'D' ? 'D' : tf === 'W' ? 'W' : 'M'), { D: 7, W: 8, M: 8 }[tf], offset, 1);
          const atl = H.sliceAtOffset(H.trainingSeries('atl', tf === 'D' ? 'D' : tf === 'W' ? 'W' : 'M'), { D: 7, W: 8, M: 8 }[tf], offset, 1);
          const tlr = H.sliceAtOffset(H.trainingSeries('training_load_ratio', tf === 'D' ? 'D' : tf === 'W' ? 'W' : 'M'), { D: 7, W: 8, M: 8 }[tf], offset, 1);
          const targetEx = D.scores?.target_exertion || [];
          return (
            <>
              {exertion.length > 0 && (
                <FlipCard className="col-6"
                  front={<>
                    <div className="eyebrow">Exertion giornaliero · {periodLabel}</div>
                    <div style={{ marginTop: 12 }}>
                      <BarChart data={exertion.map(d=>({label:xLabel(d.date),v:d.v}))} w={520} h={200} color="var(--c-move)" goal={targetEx.length > 0 ? targetEx[targetEx.length-1].mid : undefined} unit="" />
                    </div>
                  </>}
                  back={<FlipDesc title="Exertion giornaliero" sections={[
                    { label: 'Definizione', text: 'Carico cardiaco cumulativo della giornata, calcolato sommando il contributo di ogni minuto di attività pesato per la zona cardiaca.' },
                    { label: 'Formula', text: 'Exertion = Σ (durata_zona × peso_zona)\n\nPesi per zona FC:\n  Z1 (50-60% FCmax) → ×1\n  Z2 (60-70%) → ×2\n  Z3 (70-80%) → ×3\n  Z4 (80-90%) → ×4\n  Z5 (>90%) → ×5\n\nNormalizzato 0-10. Target ottimale: 3-6.' },
                    { label: 'Interpretazione', text: '< 2: giornata sedentaria\n2-4: attività leggera\n4-6: allenamento moderato\n6-8: allenamento intenso\n> 8: very hard / potenziale overreaching' },
                  ]} />}
                />
              )}
              {recovery.length > 0 && exertion.length > 0 && (
                <FlipCard className="col-6"
                  front={<>
                    <div className="eyebrow">Recovery vs Exertion · {periodLabel}</div>
                    <div style={{ marginTop: 12 }}>
                      <DualAxisLineChart
                        dataA={recovery.map(d=>({label:xLabel(d.date),v:d.v}))}
                        dataB={exertion.map(d=>({label:xLabel(d.date),v:d.v}))}
                        w={520} h={200} colorA="var(--good)" colorB="var(--c-move)"
                        labelA="Recovery" labelB="Exertion" unitA="%" unitB="/10" />
                    </div>
                  </>}
                  back={<FlipDesc title="Recovery vs Exertion" sections={[
                    { label: 'Recovery (0–100%)', text: 'Indice composito di recupero giornaliero:\n\nRecovery = 0.40 × HRV_norm + 0.35 × Sleep_norm + 0.25 × FCrip_norm\n\nDove _norm = valore / media_7gg × 100.\nHRV_norm: HRV rispetto alla baseline dei 7gg.\nSleep_norm: ore sonno / obiettivo.\nFCrip_norm: inversamente proporzionale alla FC a riposo.' },
                    { label: 'Exertion (0–10)', text: 'Carico cardiaco normalizzato (vedi scheda Exertion). Scala destra, linea tratteggiata.' },
                    { label: 'Lettura', text: 'Ideale: Recovery ≥ 60% con Exertion ≤ 6.\nSe Exertion alta e Recovery bassa → rischio overtraining.\nSe entrambe basse → inattività prolungata.' },
                  ]} />}
                />
              )}
              {ctl.length > 0 && (
                <FlipCard className="col-6"
                  front={<>
                    <div className="eyebrow">Training Load · CTL vs ATL · {periodLabel}</div>
                    <div style={{ marginTop: 12 }}>
                      <DualAxisLineChart
                        dataA={ctl.map(d=>({label:xLabel(d.date),v:d.v}))}
                        dataB={atl.map(d=>({label:xLabel(d.date),v:d.v}))}
                        w={520} h={200} colorA="var(--c-exercise)" colorB="var(--bad)"
                        labelA="Fitness (CTL 42gg)" labelB="Fatica (ATL 7gg)" />
                    </div>
                  </>}
                  back={<FlipDesc title="Training Load: CTL vs ATL" sections={[
                    { label: 'CTL — Chronic Training Load (Fitness)', text: 'Media esponenziale del carico su 42 giorni:\n\nCTL_n = CTL_{n-1} × e^(−1/42) + TRIMP_n × (1 − e^(−1/42))\n\nRappresenta il livello di fitness cronica (capacità di carico accumulata).' },
                    { label: 'ATL — Acute Training Load (Fatica)', text: 'Media esponenziale del carico su 7 giorni:\n\nATL_n = ATL_{n-1} × e^(−1/7) + TRIMP_n × (1 − e^(−1/7))\n\nRappresenta la fatica accumulata di recente.' },
                    { label: 'TRIMP', text: 'Training Impulse = durata_min × FC_media_sessione × fattore_zona\n\nUtilizzato come unità di carico per ogni sessione.' },
                    { label: 'Interpretazione', text: 'CTL crescente → atleta più allenato nel tempo.\nATL > CTL → accumulo di fatica recente (possibile affaticamento).\nATL < CTL → fase di scarico / detraining.' },
                  ]} />}
                />
              )}
              {tlr.length > 0 && (
                <FlipCard className="col-6"
                  front={<>
                    <div className="eyebrow">Training Load Ratio (ATL/CTL) · {periodLabel}</div>
                    <div style={{ marginTop: 12 }}>
                      <BandedLineChart
                        data={tlr.map(d=>({label:xLabel(d.date),v:d.v}))}
                        w={520} h={200} color="var(--ink)"
                        bands={[
                          { from: 0.8, to: 1.3, color: 'var(--good)', label: 'zona ottimale' },
                          { from: 1.3, to: 2.0, color: 'var(--bad)', label: 'overtraining' },
                        ]}
                        fmtY={v => v.toFixed(1)} />
                    </div>
                  </>}
                  back={<FlipDesc title="Training Load Ratio (ATL/CTL)" sections={[
                    { label: 'Formula', text: 'TLR = ATL / CTL\n\nRapporto tra carico acuto (fatica recente) e cronico (fitness accumulata).\nNoto anche come TSB (Training Stress Balance).' },
                    { label: 'Zone', text: '< 0.8 → Detraining (stimolo insufficiente)\n0.8 – 1.3 → Zona ottimale (carico sostenibile e progressivo)\n1.3 – 1.5 → Overreaching funzionale (recuperabile)\n> 1.5 → Overtraining (rischio infortuni/burnout)' },
                    { label: 'Utilizzo', text: 'Usato in periodizzazione per pianificare settimane di carico e scarico. Un TLR oscillante tra 0.9 e 1.2 indica progressione ottimale.' },
                  ]} />}
                />
              )}
              {stressSer.length > 0 && (
                <FlipCard className="col-12"
                  front={<>
                    <div className="eyebrow">Stress — trend · {periodLabel}</div>
                    <div style={{ marginTop: 12 }}>
                      <BandedLineChart
                        data={stressSer.map(d=>({label:xLabel(d.date),v:d.v}))}
                        w={1100} h={200} color="var(--warn)"
                        bands={[
                          { from: 0, to: 25, color: 'var(--good)', label: 'basso' },
                          { from: 25, to: 50, color: 'var(--warn)', label: 'moderato' },
                          { from: 50, to: 75, color: 'var(--c-move)', label: 'elevato' },
                          { from: 75, to: 100, color: 'var(--bad)', label: 'alto' },
                        ]} />
                    </div>
                  </>}
                  back={<FlipDesc title="Stress Score (0–100)" sections={[
                    { label: 'Calcolo', text: 'Stress = 100 − Recovery_score\n\nDerivato dall\'indice di Recovery composito (HRV + sonno + FC riposo).\nValori alti indicano stato di stress fisiologico elevato.' },
                    { label: 'Zone', text: '0–25: basso (corpo in recupero ottimale)\n25–50: moderato (attività normale)\n50–75: elevato (limitare nuovo carico allenante)\n75–100: alto (riposo attivo raccomandato)' },
                    { label: 'Nota', text: 'Lo stress fisiologico misurato qui è distinto dallo stress psicologico. Un atleta può avere Stress alto dopo un allenamento molto intenso anche in assenza di stress emotivo.' },
                  ]} />}
                />
              )}
              {(() => {
                const focusData = D.training_computed?.training_load_focus?.[tf === 'D' ? 'W' : tf === 'W' ? 'W' : 'M'] || [];
                return focusData.length > 0 ? (
                  <FlipCard className="col-12"
                    front={<>
                      <div className="eyebrow">Training Load Focus · zone cardiache</div>
                      <div style={{ marginTop: 12 }}>
                        <StackedBarChart
                          data={focusData.map(d => ({
                            label: tf === 'M' ? H.fmt.monthLabel(d.date) : H.fmt.weekLabel(d.date),
                            segments: [
                              { v: d.low_aerobic || 0, color: 'var(--c-stand)', label: 'Low Aer. (Z1-3)' },
                              { v: d.high_aerobic || 0, color: 'var(--c-exercise)', label: 'High Aer. (Z4)' },
                              { v: d.anaerobic || 0, color: 'var(--c-move)', label: 'Anaerobico (Z5)' },
                            ],
                          }))}
                          w={1100} h={200} />
                      </div>
                      <div style={{ display: 'flex', gap: 20, marginTop: 10 }}>
                        {[['var(--c-stand)','Low Aerobic (Z1-3)'],['var(--c-exercise)','High Aerobic (Z4)'],['var(--c-move)','Anaerobico (Z5)']].map(([c,l]) => (
                          <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div style={{ width: 10, height: 10, borderRadius: 2, background: c }} />
                            <span className="mono muted" style={{ fontSize: 11 }}>{l}</span>
                          </div>
                        ))}
                      </div>
                    </>}
                    back={<FlipDesc title="Training Load Focus — Zone Cardiache" sections={[
                      { label: 'Zone FC', text: 'Z1-3 (Low Aerobic): 50-80% FCmax\n  Sviluppo capacità aerobica di base, recupero attivo.\nZ4 (High Aerobic): 80-90% FCmax\n  Soglia anaerobica, miglioramento VO₂ max.\nZ5 (Anaerobico): >90% FCmax\n  Velocità massimale, potenza anaerobica.' },
                      { label: 'Calcolo per zona', text: 'Minuti_zona × FC_media_zona / FCmax × 100\n\nSommato settimanalmente/mensilmente per costruire il profilo di distribuzione del carico.' },
                      { label: 'Bilanciamento ottimale', text: 'Per la maggior parte degli atleti di endurance:\n~80% Low Aerobic + ~15% High Aerobic + ~5% Anaerobico\n(Principio dell\'80/20 di Seiler)' },
                    ]} />}
                  />
                ) : null;
              })()}
            </>
          );
        })()}
      </div>
    </div>
  );
}

function GaitStat({ label, value, unit, invert }) {
  return (
    <div>
      <div className="eyebrow" style={{ fontSize: 10 }}>{label}</div>
      <div style={{ marginTop: 6, display: 'flex', alignItems: 'baseline', gap: 4 }}>
        <span className="serif" style={{ fontSize: 28, lineHeight: 1 }}>{value}</span>
        {unit && <span className="mono muted" style={{ fontSize: 11 }}>{unit}</span>}
      </div>
    </div>
  );
}

// FlipDesc is defined in charts.jsx and exported to window.

// --- Nutrition -------------------------------------------------------------
function NutritionPage() {
  const [tf, setTf] = React.useState('D');
  const [nutrOff, setNutrOff] = React.useState(0);
  React.useEffect(() => { setNutrOff(0); }, [tf]);
  const D = window.APP_DATA;
  const g = D.goals.nutrizione;
  const start = D.user.inizio_tracking || '2000-01-01';

  const CHUNK = { D: 7, W: 8, M: 8 };
  const n = CHUNK[tf];
  const calAll    = (D.nutr_cal[tf] || []).filter(r => r.date >= start);
  const macrosAll = (D.nutr_macros[tf] || []).filter(r => r.date >= start);
  const cal    = H.sliceAtOffset(calAll, n, nutrOff, 1);
  const macros = H.sliceAtOffset(macrosAll, n, nutrOff, 1);
  const xLabel = (date) => tf==='D' ? H.fmt.dayShort(date) : tf==='W' ? H.fmt.weekLabel(date) : H.fmt.monthLabel(date);

  const latestCal = cal[cal.length-1] || {};
  const latestMac = macros[macros.length-1] || {};
  const avgKcal   = _avgV(cal, 'alimenti_kcal');
  const daysOver  = cal.filter(d => d.rimanenti_kcal < 0).length;

  const nutrMinOff = -Math.max(0, calAll.length - n);
  const nutrNavLabel = cal.length
    ? H.fmt.dayShort(cal[0].date) + ' → ' + H.fmt.dayShort(cal[cal.length-1].date)
    : '—';

  // Macro goals in grams per day (pre-computed server-side)
  const carbGoalG = g.carb_goal_g;
  const protGoalG = g.protein_goal_g;
  const fatGoalG  = g.fat_goal_g;

  const lastDate  = D.nutr_diario[D.nutr_diario.length-1]?.date;
  const diaryLast = D.nutr_diario.filter(x => x.date === (latestCal.date || lastDate));
  const byMeal = {};
  diaryLast.forEach(e => { if(!byMeal[e.meal]) byMeal[e.meal]=[]; byMeal[e.meal].push(e); });

  return (
    <div>
      <PageHeader title="Nutrizione" subtitle="Calorie, macronutrienti, ripartizione dei pasti e diario alimentare."
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <PeriodNav offset={nutrOff} setOffset={setNutrOff} label={nutrNavLabel} minOffset={nutrMinOff} />
            <TfTabs value={tf} onChange={setTf} />
          </div>
        }
      />

      <div className="grid g-12" style={{ marginBottom: 20 }}>
        <div className="card col-4">
          <div className="eyebrow">{tf==='D'?'Calorie oggi':tf==='W'?'Calorie · settimana':'Calorie · mese'}</div>
          <div style={{ marginTop: 14, display: 'flex', gap: 18, alignItems: 'center' }}>
            <ProgressArc
              value={(latestCal.alimenti_kcal||0) / (tf==='D'?g.kcal:g.kcal*(tf==='W'?7:30))}
              size={130} stroke={12} color="var(--c-move)"
              label={H.fmt.int(latestCal.alimenti_kcal||0)} sublabel="kcal" />
            <div>
              <div className="mono muted" style={{ fontSize: 11 }}>obiettivo</div>
              <div className="serif" style={{ fontSize: 22 }}>{H.fmt.int(tf==='D'?g.kcal:g.kcal*(tf==='W'?7:30))}</div>
              <div className="mono muted" style={{ fontSize: 11, marginTop: 8 }}>rimanenti</div>
              <div className="serif" style={{ fontSize: 22 }}>{H.fmt.int(latestCal.rimanenti_kcal)}</div>
            </div>
          </div>
        </div>

        <div className="card col-4">
          <div className="eyebrow">Macronutrienti · attuale</div>
          <div style={{ marginTop: 14 }}>
            <MacroBar carb={latestMac.carb_g} fat={latestMac.fat_g} protein={latestMac.protein_g} height={14} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 16 }}>
              <MacroStat label="Carb" v={latestMac.carb_g} actual={latestMac.carb_pct_actual} goal={g.carb_pct} color="var(--c-carb)" />
              <MacroStat label="Grassi" v={latestMac.fat_g} actual={latestMac.fat_pct_actual} goal={g.fat_pct} color="var(--c-fat)" />
              <MacroStat label="Prot" v={latestMac.protein_g} actual={latestMac.protein_pct_actual} goal={g.protein_pct} color="var(--c-prot)" />
            </div>
          </div>
        </div>

        <div className="card col-4">
          <div className="eyebrow">Indicatori</div>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div className="mono muted" style={{ fontSize: 10 }}>MEDIA PERIODO</div>
              <div className="serif" style={{ fontSize: 28 }}>{H.fmt.int(avgKcal)}<span className="mono muted" style={{ fontSize: 11, marginLeft: 6 }}>kcal</span></div>
            </div>
            <div>
              <div className="mono muted" style={{ fontSize: 10 }}>GIORNI SOPRA OBIETTIVO</div>
              <div className="serif" style={{ fontSize: 28 }}>{daysOver}<span className="mono muted" style={{ fontSize: 11, marginLeft: 6 }}>/ {cal.length}</span></div>
            </div>
          </div>
        </div>


        {cal.length > 0 && cal[0].colazione_kcal != null && (
          <div className="card col-12">
            <div className="eyebrow">Ripartizione per pasto · {tf==='D'?'per giorno':tf==='W'?'per settimana':'per mese'}</div>
            <div style={{ marginTop: 12 }}>
              <StackedBarChart
                data={cal.map(d => ({
                  label: xLabel(d.date),
                  segments: [
                    { v: d.colazione_kcal||0, color: 'var(--c-carb)',     label: 'Colazione' },
                    { v: d.pranzo_kcal||0,    color: 'var(--c-exercise)', label: 'Pranzo' },
                    { v: d.cena_kcal||0,      color: 'var(--c-move)',     label: 'Cena' },
                    { v: d.snack_kcal||0,     color: 'var(--c-stand)',    label: 'Snack' },
                  ],
                }))}
                goalLines={[{ value: g.kcal, color: 'var(--good)', label: 'ob. kcal' }]}
              />
            </div>
            <div style={{ display: 'flex', gap: 20, marginTop: 10 }}>
              {[['var(--c-carb)','Colazione'],['var(--c-exercise)','Pranzo'],['var(--c-move)','Cena'],['var(--c-stand)','Snack']].map(([c,l]) => (
                <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 10, height: 10, borderRadius: 2, background: c }} />
                  <span className="mono muted" style={{ fontSize: 11 }}>{l}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid g-12">
        <div className="card col-12">
          <div className="eyebrow">Evoluzione macro · {tf==='D'?'giorni':tf==='W'?'settimane':'mesi'}</div>
          <div style={{ marginTop: 12 }}>
            <GroupedBarChart
              data={macros.map(d => ({
                label: xLabel(d.date),
                bars: [
                  { v: d.carb_g||0,    color: 'var(--c-carb)',  label: 'Carb' },
                  { v: d.protein_g||0, color: 'var(--c-prot)',  label: 'Prot' },
                  { v: d.fat_g||0,     color: 'var(--c-fat)',   label: 'Grassi' },
                ],
              }))}
              w={1100} h={240}
              unit="g"
              goalLines={[
                { value: carbGoalG,    color: 'var(--c-carb)', label: `ob. Carb ${Math.round(carbGoalG)}g` },
                { value: protGoalG,    color: 'var(--c-prot)', label: `ob. Prot ${Math.round(protGoalG)}g` },
                { value: fatGoalG,     color: 'var(--c-fat)',  label: `ob. Grassi ${Math.round(fatGoalG)}g` },
              ]}
            />
          </div>
          <div style={{ display: 'flex', gap: 20, marginTop: 10 }}>
            {[['var(--c-carb)','Carboidrati'],['var(--c-prot)','Proteine'],['var(--c-fat)','Grassi']].map(([c,l]) => (
              <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ width: 10, height: 10, borderRadius: 2, background: c }} />
                <span className="mono muted" style={{ fontSize: 11 }}>{l}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Derived scores: protein per kg lean, deficit/surplus, net energy, BMR comparison */}
        {(() => {
          const protLean = H.sliceAtOffset((D.scores?.protein_per_lean_kg?.[tf] || []).map(r => ({ date: r.date, v: r.value })), n, nutrOff, 1);
          const deficit  = H.sliceAtOffset((D.scores?.effective_deficit?.[tf] || []).map(r => ({ date: r.date, v: r.value })), n, nutrOff, 1);
          const cumNetE  = (D.scores?.cumulative_net_energy || []).map(r => ({ date: r.date, v: r.value }));
          const bmrComp  = D.scores?.bmr_comparison || [];
          return (
            <>
              {protLean.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Proteine per kg massa magra · {tf==='D'?'giorni':tf==='W'?'settimane':'mesi'}</div>
                  <div style={{ marginTop: 12 }}>
                    <BandedLineChart
                      data={protLean.map(d => ({ label: xLabel(d.date), v: d.v }))}
                      w={520} h={200} color="var(--c-prot)"
                      bands={[{ from: 1.6, to: 2.2, color: 'var(--good)', label: 'target 1.6-2.2 g/kg' }]}
                      unit=" g/kg" fmtY={v => v.toFixed(1)} />
                  </div>
                </div>
              )}
              {deficit.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Deficit/surplus effettivo · {tf==='D'?'giorni':tf==='W'?'settimane':'mesi'}</div>
                  <div style={{ marginTop: 12 }}>
                    <CenteredBar
                      data={deficit.map(d => ({ label: xLabel(d.date), v: d.v }))}
                      w={520} h={440} unit=" kcal"
                      refLines={[
                        { value: 500,  label: '+500 kcal', color: 'var(--good)' },
                        { value: 200,  label: '+200',      color: 'var(--warn)' },
                        { value: -200, label: '−200',      color: 'var(--warn)' },
                        { value: -500, label: '−500 kcal', color: 'var(--bad)'  },
                      ]} />
                  </div>
                  <div className="mono muted" style={{ fontSize: 11, marginTop: 6 }}>verde = surplus · rosso = deficit</div>
                </div>
              )}
              {cumNetE.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">Net Energy cumulativo</div>
                  <div style={{ marginTop: 12 }}>
                    <LineChart
                      data={cumNetE.slice(-30).map(d => ({ label: H.fmt.dayShort(d.date), v: d.v }))}
                      w={520} h={200} color="var(--c-move)" unit=" kcal" area />
                  </div>
                  <div className="mono muted" style={{ fontSize: 11, marginTop: 6 }}>somma progressiva deficit/surplus</div>
                </div>
              )}
              {bmrComp.length > 0 && (
                <div className="card col-6">
                  <div className="eyebrow">BMR reale vs calcolato (Harris-Benedict)</div>
                  <div style={{ marginTop: 12 }}>
                    <DualAxisLineChart
                      dataA={bmrComp.map(d => ({ label: H.fmt.monthLabel(d.date), v: d.bmr_real }))}
                      dataB={bmrComp.map(d => ({ label: H.fmt.monthLabel(d.date), v: d.bmr_calc }))}
                      w={520} h={200} colorA="var(--c-exercise)" colorB="var(--ink-4)"
                      labelA="BMR reale" labelB="BMR calcolato" unitA="kcal" />
                  </div>
                </div>
              )}
            </>
          );
        })()}

        <div className="card col-12">
          <div className="eyebrow">Diario · {H.fmt.dayShort(latestCal.date||lastDate)}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginTop: 18 }}>
            {['Colazione','Pranzo','Cena','Snack'].map(meal => (
              <div key={meal}>
                <div className="row-between" style={{ marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid var(--rule)' }}>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{meal}</span>
                  <span className="mono muted" style={{ fontSize: 11 }}>{H.fmt.int((byMeal[meal]||[]).reduce((s,e)=>s+e.kcal,0))} kcal</span>
                </div>
                {(byMeal[meal]||[]).length===0 && <div className="mono muted" style={{ fontSize: 11 }}>— non registrato</div>}
                {(byMeal[meal]||[]).map((e,i) => (
                  <div key={i} style={{ fontSize: 12, padding: '5px 0' }}>
                    <div>{e.nome}</div>
                    <div className="mono muted" style={{ fontSize: 10 }}>{e.porzione} · {e.kcal} kcal</div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function MacroStat({ label, v, actual, goal, color }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
        <div style={{ width: 6, height: 6, borderRadius: 2, background: color }} />
        <span style={{ fontSize: 11, color: 'var(--ink-2)' }}>{label}</span>
      </div>
      <div className="serif" style={{ fontSize: 20, lineHeight: 1 }}>{v||0}<span className="mono muted" style={{ fontSize: 10 }}>g</span></div>
      <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>{Math.round(actual||0)}% · ob. {goal}%</div>
    </div>
  );
}

Object.assign(window, { ActivityPage, NutritionPage, GaitStat, MacroStat, filteredSeries, actSeries, actXLabel });
