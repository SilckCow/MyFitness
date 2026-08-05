// Mobile (iOS) app — single component with internal navigation
//
// All domain processing (sleep pivot, workouts-by-type, training focus totals,
// exercise volumes, macro goals in grams, gait/heart averages, last-7-day
// summary) is pre-computed in health_analyzer and consumed directly from
// window.APP_DATA.  Inline reductions below only sum/average the
// currently-visible slice of an already-aggregated series.

const { useState: useMS } = React;

const _sumM = (arr, k) => (arr || []).reduce((s, x) => s + (x?.[k] || 0), 0);
const _avgM = (arr, k) => { const a = arr || []; return a.length ? _sumM(a, k) / a.length : 0; };

function MobileApp({ dark = false }) {
  const [screen, setScreen] = useMS('home');
  const D = window.APP_DATA;

  const screens = {
    home:        <MobHome D={D} go={setScreen} dark={dark} />,
    activity:    <MobActivity D={D} go={setScreen} dark={dark} />,
    nutrition:   <MobNutrition D={D} go={setScreen} dark={dark} />,
    training:    <MobTraining D={D} go={setScreen} dark={dark} />,
    composition: <MobComposition D={D} go={setScreen} dark={dark} />,
    sleep:       <MobSleep D={D} go={setScreen} dark={dark} />,
    heart:       <MobHeart D={D} go={setScreen} dark={dark} />,
    goals:       <MobGoals D={D} go={setScreen} dark={dark} />,
  };

  const tabs = [
    { id: 'home', label: 'Home', icon: '◐' },
    { id: 'activity', label: 'Attività', icon: '◇' },
    { id: 'training', label: 'Palestra', icon: '▤' },
    { id: 'heart', label: 'Cuore', icon: '♡' },
    { id: 'goals', label: 'Obiettivi', icon: '◎' },
  ];
  const detailScreens = ['nutrition','composition','sleep'];

  const bg = dark ? '#0e0d0b' : '#f5f1e8';
  const ink = dark ? '#f5f1e8' : '#1a1a1a';
  const ink3 = dark ? '#8a8478' : '#807a72';

  return (
    <div style={{ height: '100%', background: bg, color: ink, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, overflow: 'auto', paddingBottom: 80 }}>{screens[screen] || screens.home}</div>
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 50,
        padding: '8px 8px 28px',
        background: dark ? 'rgba(14,13,11,0.85)' : 'rgba(245,241,232,0.85)',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        borderTop: `0.5px solid ${dark ? '#2a2722' : '#d4cdb9'}`,
        display: 'flex', justifyContent: 'space-around',
      }}>
        {tabs.map(t => {
          const active = screen === t.id || (t.id === 'home' && detailScreens.includes(screen));
          return (
            <button key={t.id} onClick={() => setScreen(t.id)} style={{
              border: 'none', background: 'transparent', cursor: 'pointer',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
              color: active ? ink : ink3, padding: '4px 6px',
              fontFamily: 'Inter, system-ui',
            }}>
              <div style={{ fontSize: 16 }}>{t.icon}</div>
              <div style={{ fontSize: 9, fontWeight: 500 }}>{t.label}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// --- Mobile Home -----------------------------------------------------------
function MobHome({ D, go, dark }) {
  const t = D.today;
  const g = D.goals.attivita;
  const ink = dark ? '#f5f1e8' : '#1a1a1a';
  const cardBg = dark ? '#1a1815' : '#fbf8f0';
  const rule = dark ? '#2a2722' : '#e8e2d3';
  const muted = dark ? '#8a8478' : '#807a72';

  const nutrToday = D.nutr_cal.D[D.nutr_cal.D.length - 1] || {};
  const sleepByDay = D.sleep_by_date.D || [];
  const lastSleep = sleepByDay[sleepByDay.length - 1] || { asleep: 0, deep: 0, rem: 0, core: 0, awake: 0 };
  // Last training session is pre-computed server-side.
  const lastSession = D.last_training_session || {};
  const lastSessionDate  = lastSession.date;
  const lastSessionFocus = (lastSession.focuses || []).join(' + ');
  const lastSessionExN   = lastSession.n_exercises || 0;

  return (
    <div>
      <div style={{ padding: '60px 20px 12px' }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase', letterSpacing: 0.1 }}>
          Lun 20 apr
        </div>
        <div className="serif" style={{ fontSize: 34, lineHeight: 1.05, letterSpacing: -0.5, marginTop: 4 }}>
          Ciao, {D.user.nome}.
        </div>
      </div>

      {/* Rings hero */}
      <div style={{ margin: '12px 20px', padding: 18, background: cardBg, border: `1px solid ${rule}`, borderRadius: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <ActivityRings
            move={t.cal_attive / g.cal_attive}
            exercise={t.esercizio_min / g.esercizio_min}
            stand={t.in_piedi_ore / g.in_piedi_ore}
            size={118} stroke={12} gap={3} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <MobRing color="#c97b3f" label="Movimento" v={Math.round(t.cal_attive)} g={g.cal_attive} unit="kcal" />
            <MobRing color="#4a7c59" label="Esercizio" v={t.esercizio_min} g={g.esercizio_min} unit="min" />
            <MobRing color="#5a7a9a" label="In piedi" v={t.in_piedi_ore} g={g.in_piedi_ore} unit="ore" />
          </div>
        </div>
      </div>

      {/* Stat grid */}
      <div style={{ margin: '0 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <MobStat dark={dark} label="Passi" value={H.fmt.int(t.passi)} unit="" sub={`/ ${H.fmt.int(g.passi)}`} />
        <MobStat dark={dark} label="Distanza" value={H.fmt.dec1(t.distanza_km)} unit="km" sub="oggi" />
        <MobStat dark={dark} label="FC riposo" value={t.fc_riposo} unit="bpm" sub={`HRV ${Math.round(t.hrv)}`} />
        <MobStat dark={dark} label="VO₂ max" value={H.fmt.dec1(t.vo2max)} unit="" sub="mL/kg·min" />
      </div>

      {/* Sleep */}
      <div onClick={() => go('sleep')} style={{ margin: '12px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 18, cursor: 'pointer' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase', letterSpacing: 0.1 }}>Sonno · scorsa notte</div>
            <div className="serif" style={{ fontSize: 28, lineHeight: 1, marginTop: 4 }}>
              {H.fmt.dec1(lastSleep.asleep)}<span className="mono" style={{ fontSize: 11, color: muted, marginLeft: 4 }}>ore</span>
            </div>
          </div>
          <div style={{ color: muted, fontSize: 16 }}>›</div>
        </div>
        <div style={{ marginTop: 10, display: 'flex', gap: 3, height: 6, borderRadius: 3, overflow: 'hidden' }}>
          <div style={{ background: '#3a4a6a', flex: lastSleep.deep }} />
          <div style={{ background: '#9ab5c9', flex: lastSleep.rem }} />
          <div style={{ background: '#5a7a9a', flex: lastSleep.core }} />
          <div style={{ background: '#c9bfa8', flex: lastSleep.awake }} />
        </div>
      </div>

      {/* Nutrition */}
      <div onClick={() => go('nutrition')} style={{ margin: '0 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 18, cursor: 'pointer' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase', letterSpacing: 0.1 }}>Nutrizione · oggi</div>
            <div className="serif" style={{ fontSize: 28, lineHeight: 1, marginTop: 4 }}>
              {nutrToday.alimenti_kcal || 0}<span className="mono" style={{ fontSize: 11, color: muted, marginLeft: 4 }}>/ {D.goals.nutrizione.kcal} kcal</span>
            </div>
          </div>
          <div style={{ color: muted, fontSize: 16 }}>›</div>
        </div>
        <div style={{ marginTop: 10, height: 4, background: rule, borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${Math.min((nutrToday.alimenti_kcal || 0) / D.goals.nutrizione.kcal, 1) * 100}%`, background: '#c97b3f' }} />
        </div>
      </div>

      {/* Last workout */}
      <div onClick={() => go('training')} style={{ margin: '12px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 18, cursor: 'pointer' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase', letterSpacing: 0.1 }}>Ultimo allenamento</div>
            <div className="serif" style={{ fontSize: 22, lineHeight: 1.1, marginTop: 4 }}>{lastSessionFocus}</div>
            <div className="mono" style={{ fontSize: 10, color: muted, marginTop: 4 }}>
              {H.fmt.dayShort(lastSessionDate)} · {lastSessionExN} esercizi
            </div>
          </div>
          <div style={{ color: muted, fontSize: 16 }}>›</div>
        </div>
      </div>

      {/* Composition */}
      <div onClick={() => go('composition')} style={{ margin: '0 20px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 18, cursor: 'pointer' }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase', letterSpacing: 0.1 }}>Composizione</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 8 }}>
          <div>
            <div className="serif" style={{ fontSize: 20, lineHeight: 1 }}>{H.fmt.dec1(D.composizione.W[D.composizione.W.length-1].peso)}<span style={{ fontSize: 10, color: muted, marginLeft: 3 }}>kg</span></div>
            <div className="mono" style={{ fontSize: 9, color: muted }}>peso</div>
          </div>
          <div>
            <div className="serif" style={{ fontSize: 20, lineHeight: 1 }}>{H.fmt.dec1(D.composizione.W[D.composizione.W.length-1].grasso)}<span style={{ fontSize: 10, color: muted, marginLeft: 3 }}>%</span></div>
            <div className="mono" style={{ fontSize: 9, color: muted }}>grasso</div>
          </div>
          <div>
            <div className="serif" style={{ fontSize: 20, lineHeight: 1 }}>{H.fmt.dec1(D.composizione.W[D.composizione.W.length-1].muscolo)}<span style={{ fontSize: 10, color: muted, marginLeft: 3 }}>%</span></div>
            <div className="mono" style={{ fontSize: 9, color: muted }}>muscolo</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MobRing({ color, label, v, g, unit }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <div style={{ width: 5, height: 5, borderRadius: 1, background: color }} />
        <span style={{ fontSize: 10, opacity: 0.6 }}>{label}</span>
      </div>
      <div className="serif" style={{ fontSize: 16, lineHeight: 1 }}>
        {v}<span className="mono" style={{ fontSize: 9, opacity: 0.5, marginLeft: 3 }}>/{g} {unit}</span>
      </div>
    </div>
  );
}

function MobStat({ dark, label, value, unit, sub }) {
  const cardBg = dark ? '#1a1815' : '#fbf8f0';
  const rule = dark ? '#2a2722' : '#e8e2d3';
  const muted = dark ? '#8a8478' : '#807a72';
  return (
    <div style={{ padding: 12, background: cardBg, border: `1px solid ${rule}`, borderRadius: 14 }}>
      <div className="mono" style={{ fontSize: 9, color: muted, textTransform: 'uppercase', letterSpacing: 0.1 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 4 }}>
        <span className="serif" style={{ fontSize: 22, lineHeight: 1 }}>{value}</span>
        {unit && <span className="mono" style={{ fontSize: 10, color: muted }}>{unit}</span>}
      </div>
      {sub && <div className="mono" style={{ fontSize: 9, color: muted, marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

function MobHeader({ title, sub, dark }) {
  const muted = dark ? '#8a8478' : '#807a72';
  return (
    <div style={{ padding: '60px 20px 12px' }}>
      <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase', letterSpacing: 0.1 }}>{sub}</div>
      <div className="serif" style={{ fontSize: 32, lineHeight: 1.05, letterSpacing: -0.5, marginTop: 4 }}>{title}</div>
    </div>
  );
}

// --- Activity --------------------------------------------------------------
function MobActivity({ D, go, dark }) {
  const cardBg = dark ? '#1a1815' : '#fbf8f0';
  const rule = dark ? '#2a2722' : '#e8e2d3';
  const muted = dark ? '#8a8478' : '#807a72';
  const passi = D.metrics.passi.D.slice(-7);
  const cal = D.metrics.cal_attive.D.slice(-7);
  const byType = D.workouts_by_type.W || [];

  return (
    <div>
      <MobHeader title="Attività" sub="ultimi 7 giorni" dark={dark} />

      <div style={{ margin: '0 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <MobStat dark={dark} label="Passi totali" value={H.fmt.int((D.last_7_days_summary || {}).passi_sum)} />
        <MobStat dark={dark} label="Media" value={H.fmt.int((D.last_7_days_summary || {}).passi_avg)} unit="/g" />
        <MobStat dark={dark} label="Cal. attive" value={H.fmt.int((D.last_7_days_summary || {}).cal_attive_sum)} unit="kcal" />
        <MobStat dark={dark} label="Distanza" value={H.fmt.dec1(_sumM(D.metrics.distanza.D.slice(-7), 'value'))} unit="km" />
      </div>

      <div style={{ margin: '14px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Passi · 7gg</div>
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'flex-end', gap: 4, height: 80 }}>
          {passi.map((d, i) => {
            const max = Math.max(...passi.map(x => x.value));
            const h = (d.value / max) * 80;
            return (
              <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                <div style={{ width: '100%', height: h, background: '#5a7a9a', borderRadius: 3 }} />
                <div className="mono" style={{ fontSize: 8, color: muted }}>{H.fmt.dayInitial(d.date)}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ margin: '0 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Workout per tipo</div>
        <div style={{ marginTop: 10 }}>
          {byType.sort((a,b) => b.duration - a.duration).map((t, i) => {
            const max = Math.max(...byType.map(x => x.duration), 1);
            return (
              <div key={i} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                  <span style={{ fontSize: 12 }}>{H.ACT_LABEL[t.type] || t.type}</span>
                  <span className="mono" style={{ fontSize: 10, color: muted }}>{Math.round(t.duration)} min · {t.sessions}</span>
                </div>
                <div style={{ height: 5, background: rule, borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${(t.duration / max) * 100}%`, background: '#4a7c59' }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Gait mini — uses pre-aggregated daily gait averages */}
      <div style={{ margin: '14px 20px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Andatura</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
          <MobGait label="Velocità" v={H.fmt.dec1(D.gait_averages.D?.vel_camm)} u="km/h" />
          <MobGait label="Passo" v={H.fmt.int(D.gait_averages.D?.lung_passo)} u="cm" />
          <MobGait label="Stabilità" v={H.fmt.pct(D.gait_averages.D?.stabilita)} u="" />
          <MobGait label="Test 6 min" v={H.fmt.int(D.gait_averages.D?.test6min)} u="m" />
        </div>
      </div>
    </div>
  );
}

function MobGait({ label, v, u }) {
  return (
    <div>
      <div className="mono" style={{ fontSize: 9, opacity: 0.5, textTransform: 'uppercase' }}>{label}</div>
      <div className="serif" style={{ fontSize: 18, marginTop: 2 }}>
        {v}<span className="mono" style={{ fontSize: 9, opacity: 0.5, marginLeft: 3 }}>{u}</span>
      </div>
    </div>
  );
}

// --- Nutrition -------------------------------------------------------------
function MobNutrition({ D, go, dark }) {
  const cardBg = dark ? '#1a1815' : '#fbf8f0';
  const rule = dark ? '#2a2722' : '#e8e2d3';
  const muted = dark ? '#8a8478' : '#807a72';
  const today = D.nutr_cal.D[D.nutr_cal.D.length - 1] || {};
  const macros = D.nutr_macros.D[D.nutr_macros.D.length - 1] || {};
  const g = D.goals.nutrizione;
  const diaryLast = D.nutr_diario.filter(x => x.date === today.date);
  const byMeal = {};
  diaryLast.forEach(e => { (byMeal[e.meal] = byMeal[e.meal] || []).push(e); });

  return (
    <div>
      <MobHeader title="Nutrizione" sub="oggi" dark={dark} />

      <div style={{ margin: '0 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Consumate</div>
            <div className="serif" style={{ fontSize: 40, lineHeight: 1 }}>
              {today.alimenti_kcal || 0}<span className="mono" style={{ fontSize: 12, color: muted, marginLeft: 4 }}>kcal</span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Rimanenti</div>
            <div className="serif" style={{ fontSize: 22 }}>{today.rimanenti_kcal}</div>
          </div>
        </div>
        <div style={{ marginTop: 12, height: 5, background: rule, borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${Math.min((today.alimenti_kcal || 0) / g.kcal, 1) * 100}%`, background: '#c97b3f' }} />
        </div>
      </div>

      <div style={{ margin: '12px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Macronutrienti</div>
        <div style={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 10, background: rule }}>
          <div style={{ background: '#b89968', flex: macros.carb_g || 0 }} />
          <div style={{ background: '#c97b3f', flex: macros.fat_g || 0 }} />
          <div style={{ background: '#4a7c59', flex: macros.protein_g || 0 }} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginTop: 10 }}>
          <MacroMini color="#b89968" label="Carb" v={macros.carb_g} pct={macros.carb_pct_actual} />
          <MacroMini color="#c97b3f" label="Grassi" v={macros.fat_g} pct={macros.fat_pct_actual} />
          <MacroMini color="#4a7c59" label="Prot" v={macros.protein_g} pct={macros.protein_pct_actual} />
        </div>
      </div>

      <div style={{ margin: '0 20px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Diario</div>
        {['Colazione','Pranzo','Cena','Snack'].map(meal => {
          const items = byMeal[meal] || [];
          const tot = items.reduce((s,e) => s + e.kcal, 0);
          return (
            <div key={meal} style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${rule}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12, fontWeight: 500 }}>{meal}</span>
                <span className="mono" style={{ fontSize: 11, color: muted }}>{tot} kcal</span>
              </div>
              {items.length === 0 && <div className="mono" style={{ fontSize: 10, color: muted, marginTop: 4 }}>— non registrato</div>}
              {items.map((e, i) => (
                <div key={i} style={{ fontSize: 11, marginTop: 4 }}>
                  <div>{e.nome}</div>
                  <div className="mono" style={{ fontSize: 9, color: muted }}>{e.porzione} · {e.kcal} kcal</div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MacroMini({ color, label, v, pct }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <div style={{ width: 6, height: 6, borderRadius: 1, background: color }} />
        <span style={{ fontSize: 10 }}>{label}</span>
      </div>
      <div className="serif" style={{ fontSize: 16, lineHeight: 1, marginTop: 2 }}>{v || 0}<span className="mono" style={{ fontSize: 9, opacity: 0.5 }}>g</span></div>
      <div className="mono" style={{ fontSize: 9, opacity: 0.5 }}>{Math.round(pct || 0)}%</div>
    </div>
  );
}

// --- Training --------------------------------------------------------------
function MobTraining({ D, go, dark }) {
  const cardBg = dark ? '#1a1815' : '#fbf8f0';
  const rule = dark ? '#2a2722' : '#e8e2d3';
  const muted = dark ? '#8a8478' : '#807a72';
  const sessionDates = [...new Set(D.training_ex.map(e => e.date))].sort().reverse();

  // Focus totals are pre-aggregated server-side (sets, volume across the whole
  // dataset). Reshape to the {focus, sets, volume} triple the UI consumes.
  const focusSummary = (D.training_focus_totals || []).map(f => ({
    focus: f.focus,
    sets: f.n_sets,
    volume: f.volume,
  }));

  return (
    <div>
      <MobHeader title="Allenamento" sub={`${sessionDates.length} sessioni tracciate`} dark={dark} />

      <div style={{ margin: '0 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Focus · volume totale</div>
        <div style={{ marginTop: 10 }}>
          {focusSummary.map((f, i) => {
            const max = focusSummary[0].volume || 1;
            return (
              <div key={i} style={{ marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                  <span style={{ fontSize: 12 }}>{f.focus}</span>
                  <span className="mono" style={{ fontSize: 10, color: muted }}>{(f.volume/1000).toFixed(1)}t · {f.sets} serie</span>
                </div>
                <div style={{ height: 5, background: rule, borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${(f.volume/max)*100}%`, background: '#4a7c59' }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ margin: '12px 20px 20px' }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase', marginBottom: 8 }}>Sessioni recenti</div>
        {sessionDates.map(date => {
          const ex = D.training_ex.filter(e => e.date === date);
          const focuses = [...new Set(ex.map(e => e.focus))];
          // volume is pre-computed on every training_ex row
          const vol = ex.reduce((s, e) => s + (e.volume || 0), 0);
          return (
            <div key={date} style={{ padding: 12, background: cardBg, border: `1px solid ${rule}`, borderRadius: 14, marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div className="serif" style={{ fontSize: 18, lineHeight: 1.1 }}>{focuses.join(' + ')}</div>
                  <div className="mono" style={{ fontSize: 10, color: muted, marginTop: 3 }}>
                    {H.fmt.dayShort(date)} · scheda {ex[0].scheda} · {ex.length} esercizi
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="serif" style={{ fontSize: 16 }}>{(vol/1000).toFixed(1)}t</div>
                  <div className="mono" style={{ fontSize: 9, color: muted }}>volume</div>
                </div>
              </div>
              <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                {ex.slice(0, 4).map((e, i) => (
                  <div key={i} style={{ fontSize: 10, padding: 6, background: rule, borderRadius: 6, opacity: e.skipped ? 0.4 : 1 }}>
                    <div>{e.exercise}</div>
                    <div className="mono" style={{ fontSize: 9, opacity: 0.6 }}>{e.sets}×{e.reps} · {e.weight_kg != null ? e.weight_kg : '—'}kg</div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// --- Composition -----------------------------------------------------------
function MobComposition({ D, go, dark }) {
  const cardBg = dark ? '#1a1815' : '#fbf8f0';
  const rule = dark ? '#2a2722' : '#e8e2d3';
  const muted = dark ? '#8a8478' : '#807a72';
  const data = D.composizione.W;
  const latest = data[data.length - 1];
  const first = data[0];
  const ob = D.composizione.obiettivi;

  const metrics = [
    { k: 'peso', label: 'Peso', unit: 'kg', color: '#1a1a1a', goal: ob.peso, invert: true },
    { k: 'grasso', label: 'Massa grassa', unit: '%', color: '#c97b3f', goal: ob.grasso, invert: true },
    { k: 'muscolo', label: 'Muscolare', unit: '%', color: '#4a7c59', goal: ob.muscolo },
    { k: 'acqua', label: 'Acqua', unit: '%', color: '#5a7a9a', goal: ob.acqua },
  ];

  return (
    <div>
      <MobHeader title="Composizione" sub="bilancia · settimanale" dark={dark} />
      <div style={{ margin: '0 20px 20px' }}>
        {metrics.map(m => {
          const delta = (((latest[m.k] - first[m.k]) / first[m.k]) * 100).toFixed(1);
          return (
            <div key={m.k} style={{ padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 14, marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>{m.label}</div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 4 }}>
                    <span className="serif" style={{ fontSize: 28, color: dark ? '#f5f1e8' : m.color }}>{H.fmt.dec1(latest[m.k])}</span>
                    <span className="mono" style={{ fontSize: 10, color: muted }}>{m.unit}</span>
                  </div>
                  <div className="mono" style={{ fontSize: 10, color: muted, marginTop: 2 }}>obiettivo {m.goal}{m.unit}</div>
                </div>
                <div style={{ color: (m.invert ? delta < 0 : delta > 0) ? '#4a7c59' : '#b85a4a', fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }}>
                  {delta > 0 ? '↑' : '↓'} {Math.abs(delta)}%
                </div>
              </div>
              <div style={{ marginTop: 10 }}>
                <Sparkline data={data.map(d => d[m.k]).filter(v => v != null)} w={320} h={30} color={dark ? '#f5f1e8' : m.color} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// --- Sleep -----------------------------------------------------------------
function MobSleep({ D, go, dark }) {
  const cardBg = dark ? '#1a1815' : '#fbf8f0';
  const rule = dark ? '#2a2722' : '#e8e2d3';
  const muted = dark ? '#8a8478' : '#807a72';
  const byDay = (D.sleep_by_date.D || []).slice(-7);
  const last = byDay[byDay.length - 1] || {};
  const g = D.goals.sonno;

  return (
    <div>
      <MobHeader title="Sonno" sub="ultimi 7 giorni" dark={dark} />

      <div style={{ margin: '0 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Scorsa notte</div>
        <div className="serif" style={{ fontSize: 36, lineHeight: 1, marginTop: 6 }}>
          {H.fmt.dec1(last.asleep)}<span className="mono" style={{ fontSize: 11, color: muted, marginLeft: 4 }}>ore · obiettivo {g.ore}h</span>
        </div>
        <div style={{ marginTop: 14, display: 'flex', gap: 3, height: 8, borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ background: '#3a4a6a', flex: last.deep }} />
          <div style={{ background: '#9ab5c9', flex: last.rem }} />
          <div style={{ background: '#5a7a9a', flex: last.core }} />
          <div style={{ background: '#c9bfa8', flex: last.awake }} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 10 }}>
          <SleepMini c="#3a4a6a" l="Profondo" v={last.deep} />
          <SleepMini c="#9ab5c9" l="REM" v={last.rem} />
          <SleepMini c="#5a7a9a" l="Core" v={last.core} />
          <SleepMini c="#c9bfa8" l="Sveglio" v={last.awake} />
        </div>
      </div>

      <div style={{ margin: '12px 20px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Ultime notti</div>
        <div style={{ marginTop: 12, display: 'flex', alignItems: 'flex-end', gap: 4, height: 90 }}>
          {byDay.map((d, i) => {
            const max = Math.max(...byDay.map(x => x.asleep + x.awake));
            return (
              <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                <div style={{ width: '100%', height: 82, display: 'flex', flexDirection: 'column-reverse' }}>
                  <div style={{ height: `${(d.deep/max)*82}px`, background: '#3a4a6a' }} />
                  <div style={{ height: `${(d.core/max)*82}px`, background: '#5a7a9a' }} />
                  <div style={{ height: `${(d.rem/max)*82}px`, background: '#9ab5c9' }} />
                  <div style={{ height: `${(d.awake/max)*82}px`, background: '#c9bfa8' }} />
                </div>
                <div className="mono" style={{ fontSize: 8, color: muted }}>{H.fmt.dayInitial(d.date)}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SleepMini({ c, l, v }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
        <div style={{ width: 5, height: 5, borderRadius: 1, background: c }} />
        <span style={{ fontSize: 9, opacity: 0.6 }}>{l}</span>
      </div>
      <div className="serif" style={{ fontSize: 14, marginTop: 1 }}>{H.fmt.dec1(v)}<span className="mono" style={{ fontSize: 8, opacity: 0.5 }}>h</span></div>
    </div>
  );
}

// --- Heart -----------------------------------------------------------------
function MobHeart({ D, go, dark }) {
  const cardBg = dark ? '#1a1815' : '#fbf8f0';
  const rule = dark ? '#2a2722' : '#e8e2d3';
  const muted = dark ? '#8a8478' : '#807a72';
  const g = D.goals.cuore;
  const fcRip = D.metrics.fc_riposo.D.slice(-7);
  const hrv = D.metrics.hrv.D.slice(-7);
  const vo2Latest = D.metrics.vo2max.D[D.metrics.vo2max.D.length - 1]?.value;

  return (
    <div>
      <MobHeader title="Cuore" sub="ultimi 7 giorni" dark={dark} />

      <div style={{ margin: '0 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <MobStat dark={dark} label="FC riposo" value={Math.round(_avgM(fcRip, 'value'))} unit="bpm" sub={`≤ ${g.fc_riposo_max}`} />
        <MobStat dark={dark} label="HRV" value={Math.round(_avgM(hrv, 'value'))} unit="ms" sub={`≥ ${g.hrv_min}`} />
        <MobStat dark={dark} label="VO₂ max" value={H.fmt.dec1(vo2Latest)} unit="" sub={`≥ ${g.vo2max_min}`} />
        <MobStat dark={dark} label="SpO₂" value={Math.round((D.heart_averages.D?.spo2 || 0) * 100)} unit="%" sub="saturazione" />
      </div>

      <div style={{ margin: '14px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>FC a riposo · 7gg</div>
        <div style={{ marginTop: 10 }}>
          <Sparkline data={fcRip.map(d => d.value)} w={320} h={50} color="#b85a4a" />
        </div>
      </div>

      <div style={{ margin: '0 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>HRV · 7gg</div>
        <div style={{ marginTop: 10 }}>
          <Sparkline data={hrv.map(d => d.value)} w={320} h={50} color="#4a7c59" />
        </div>
      </div>

      <div style={{ margin: '14px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
        <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>Respirazione · SpO₂ · Temp</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 10 }}>
          <MobGait label="Resp" v={H.fmt.dec1(D.heart_averages.D?.resp)} u="/min" />
          <MobGait label="SpO₂" v={Math.round((D.heart_averages.D?.spo2 || 0)*100)} u="%" />
          <MobGait label="Temp" v={H.fmt.dec1(D.heart_averages.D?.temp_polso)} u="°C" />
        </div>
      </div>

      {D.ecg && D.ecg[0] && (
        <div style={{ margin: '14px 20px 20px', padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <div className="mono" style={{ fontSize: 10, color: muted, textTransform: 'uppercase' }}>ECG · {D.ecg[0].data}</div>
            <span className="mono" style={{ fontSize: 10, color: muted }}>{D.ecg[0].fc} bpm</span>
          </div>
          <div className="serif" style={{ fontSize: 14, marginTop: 4 }}>{D.ecg[0].classificazione}</div>
          <div style={{ marginTop: 10 }}>
            <ECGTrace w={320} h={80} bpm={D.ecg[0].fc} />
          </div>
        </div>
      )}
    </div>
  );
}

// --- Goals -----------------------------------------------------------------
function MobGoals({ D, go, dark }) {
  const cardBg = dark ? '#1a1815' : '#fbf8f0';
  const rule = dark ? '#2a2722' : '#e8e2d3';
  const muted = dark ? '#8a8478' : '#807a72';
  const t = D.today;
  const g = D.goals;
  const comp = D.composizione.W[D.composizione.W.length - 1];
  const ob = D.composizione.obiettivi;

  const cats = [
    { title: 'Attività', items: [
      { l: 'Passi', v: t.passi, g: g.attivita.passi },
      { l: 'Cal. attive', v: Math.round(t.cal_attive), g: g.attivita.cal_attive, u: ' kcal' },
      { l: 'Esercizio', v: t.esercizio_min, g: g.attivita.esercizio_min, u: ' min' },
    ]},
    { title: 'Sonno', items: [
      { l: 'Ore', v: H.fmt.dec1((D.sleep_last_7_avg || {}).avg_asleep), g: g.sonno.ore, u: 'h' },
    ]},
    { title: 'Cuore', items: [
      { l: 'FC riposo', v: t.fc_riposo, g: g.cuore.fc_riposo_max, u: ' bpm', invert: true },
      { l: 'HRV', v: Math.round(t.hrv), g: g.cuore.hrv_min, u: ' ms' },
      { l: 'VO₂ max', v: H.fmt.dec1(t.vo2max), g: g.cuore.vo2max_min, u: '' },
    ]},
    { title: 'Composizione', items: [
      { l: 'Peso', v: H.fmt.dec1(comp.peso), g: ob.peso, u: ' kg', invert: true },
      { l: 'Grasso', v: H.fmt.dec1(comp.grasso), g: ob.grasso, u: '%', invert: true },
      { l: 'Muscolo', v: H.fmt.dec1(comp.muscolo), g: ob.muscolo, u: '%' },
    ]},
  ];

  return (
    <div>
      <MobHeader title="Obiettivi" sub="in corso" dark={dark} />
      <div style={{ margin: '0 20px 20px' }}>
        {cats.map((c, i) => (
          <div key={i} style={{ padding: 14, background: cardBg, border: `1px solid ${rule}`, borderRadius: 14, marginBottom: 10 }}>
            <div className="serif" style={{ fontSize: 18, marginBottom: 10 }}>{c.title}</div>
            {c.items.map((it, j) => {
              const pct = Math.min(it.v / it.g, 1);
              const reached = it.invert ? it.v <= it.g : it.v >= it.g;
              return (
                <div key={j} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span style={{ fontSize: 12 }}>{it.l}</span>
                    <span className="mono" style={{ fontSize: 11, color: muted }}>{it.v}{it.u || ''} / {it.g}{it.u || ''}</span>
                  </div>
                  <div style={{ height: 5, background: rule, borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pct * 100}%`, background: reached ? '#4a7c59' : '#c97b3f' }} />
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

Object.assign(window, { MobileApp });
