import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronsUp,
  Copy,
  LocateFixed,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import RadialWheelNav from './RadialWheelNav';
import { SIX_PILLARS, isQuoteVerified } from '../utils/briefHelpers';
import { soundFx } from '../utils/soundFx';

function InlineAdd({ placeholder, onAdd }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');

  if (!open) {
    return (
      <button type="button" className="add-btn" onClick={() => setOpen(true)}>
        <Plus size={13} />
        <span>Add</span>
      </button>
    );
  }

  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = value.trim();
        if (!trimmed) return;
        onAdd(trimmed);
        setValue('');
        setOpen(false);
      }}
    >
      <input
        type="text"
        autoFocus
        className="inline-input"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
      />
      <button type="submit" className="btn btn-primary">
        Add
      </button>
      <button
        type="button"
        className="btn"
        onClick={() => {
          setOpen(false);
          setValue('');
        }}
      >
        Cancel
      </button>
    </form>
  );
}

function ResolveBox({ label, placeholder, onResolve, onCancel }) {
  const [answer, setAnswer] = useState('');
  return (
    <form
      className="resolve-panel"
      onClick={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = answer.trim();
        if (!trimmed) return;
        soundFx.playResolveSuccess();
        onResolve(trimmed);
      }}
    >
      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#5eead4' }}>
        {label}
      </label>
      <div className="inline-form">
        <input
          type="text"
          autoFocus
          className="inline-input"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder={placeholder}
        />
        <button type="submit" className="btn btn-emerald">
          <span>Promote</span>
          <ArrowUpRight size={13} />
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function AnimatedScoreTab({
  clarity,
  confirmedCount,
  unclearCount,
  missingDecisions,
  onJumpToTab,
}) {
  const [displayScore, setDisplayScore] = useState(0);

  useEffect(() => {
    setDisplayScore(0);
    const timer = setTimeout(() => setDisplayScore(clarity.score), 60);
    return () => clearTimeout(timer);
  }, [clarity.score]);

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - displayScore / 100);
  const total = Math.max(1, confirmedCount + unclearCount + missingDecisions.length);
  const missingIds = new Set(missingDecisions.map((m) => m.pillarId));

  return (
    <div className="score-tab-layout">
      {/* Animated Circular Readiness Gauge */}
      <div className="score-gauge-box">
        <div className="score-ring-wrap" style={{ '--score-glow': clarity.color }}>
          <svg width="160" height="160" viewBox="0 0 160 160">
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="10"
            />
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={clarity.color}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              transform="rotate(-90 80 80)"
              style={{
                transition: 'stroke-dashoffset 0.85s cubic-bezier(0.22, 1, 0.36, 1), stroke 0.3s ease',
                filter: `drop-shadow(0 0 10px ${clarity.color})`,
              }}
            />
          </svg>
          <div className="score-center-readout">
            <div className="score-big-num" style={{ color: clarity.color }}>{displayScore}%</div>
            <div className="score-sub-txt">READY</div>
          </div>
        </div>

        <span
          className="clarity-pill"
          style={{ background: clarity.bg, color: clarity.fg, borderColor: clarity.border, marginTop: 12 }}
        >
          {clarity.label}
        </span>
      </div>

      {/* Animated Ratio Bars + 6-Pillar Health */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="score-bars-group">
          {[
            { label: 'Confirmed Facts', count: confirmedCount, color: '#2dd4bf', slot: 'confirmed' },
            { label: 'Unclear Wording', count: unclearCount, color: '#fbbf24', slot: 'unclear' },
            { label: 'Missing Decisions', count: missingDecisions.length, color: '#fb7185', slot: 'missing' },
          ].map((row) => (
            <button
              key={row.label}
              type="button"
              className="score-bar-row"
              onClick={() => {
                soundFx.playSelectChime();
                onJumpToTab(row.slot);
              }}
            >
              <div className="row-between" style={{ fontSize: 12, fontWeight: 600 }}>
                <span style={{ color: '#e2e8f0' }}>{row.label}</span>
                <span style={{ color: row.color, fontFamily: 'ui-monospace, monospace' }}>{row.count}</span>
              </div>
              <div className="score-bar-track">
                <div
                  className="score-bar-fill"
                  style={{
                    width: `${Math.round((row.count / total) * 100)}%`,
                    background: row.color,
                  }}
                />
              </div>
            </button>
          ))}
        </div>

        <div className="pillars-mini-grid">
          {SIX_PILLARS.map((p) => {
            const isMissing = missingIds.has(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className={`pillar-chip ${isMissing ? 'miss' : 'ok'}`}
                onClick={() => {
                  soundFx.playSelectChime();
                  onJumpToTab(isMissing ? 'missing' : 'confirmed');
                }}
              >
                {isMissing ? <AlertCircle size={12} /> : <CheckCircle2 size={12} />}
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function BriefWorkspace({
  clarity,
  analyzedText,
  wheelPowerOn,
  onTogglePower,
  activeSlot,
  onChangeSlot,
  confirmedRequirements,
  unclearWording,
  missingDecisions,
  deliverables,
  clientQuestions,
  onTraceQuote,
  onCopyBrief,
  onCopyQuestions,
  onAddConfirmed,
  onEditConfirmed,
  onDeleteConfirmed,
  onAddUnclear,
  onEditUnclear,
  onDeleteUnclear,
  onResolveUnclear,
  onAddMissing,
  onEditMissing,
  onDeleteMissing,
  onResolveMissing,
  onToggleDeliverable,
  onAddDeliverable,
  onEditDeliverable,
  onDeleteDeliverable,
  onAddQuestion,
  onEditQuestion,
  onDeleteQuestion,
}) {
  const [editing, setEditing] = useState(null);
  const [resolving, setResolving] = useState(null);
  const [showAddMissing, setShowAddMissing] = useState(false);
  const [missingPillar, setMissingPillar] = useState(SIX_PILLARS[0].name);
  const [missingReason, setMissingReason] = useState('');
  const [morphingOn, setMorphingOn] = useState(false);
  const [shrinkingToWheel, setShrinkingToWheel] = useState(false);
  const [pullProgress, setPullProgress] = useState(0);
  const [tabScrollPct, setTabScrollPct] = useState(0);
  const [isTabScrolling, setIsTabScrolling] = useState(false);

  const rightScrollRef = useRef(null);
  const scrollPulseTimerRef = useRef(null);
  const gestureDockRef = useRef(null);
  const touchStartYRef = useRef(null);
  const dockPointerStartYRef = useRef(null);
  const wheelAccumRef = useRef(0);
  const wheelDecayRef = useRef(null);

  const doneCount = deliverables.filter((d) => d.done).length;
  const isAll = activeSlot === 'all';
  const showTab = (id) => wheelPowerOn && activeSlot && (isAll || activeSlot === id);

  const handleTabScroll = (e) => {
    const el = e.currentTarget;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const pct = el.scrollHeight > el.clientHeight + 2 ? Math.min(1, Math.max(0, el.scrollTop / maxScroll)) : 0;
    setTabScrollPct(pct);
    setIsTabScrolling(true);
    clearTimeout(scrollPulseTimerRef.current);
    scrollPulseTimerRef.current = setTimeout(() => setIsTabScrolling(false), 260);
    window.dispatchEvent(new CustomEvent('briefready:cosmos-scroll', { detail: { pct, boost: 0.65 } }));
  };

  useEffect(() => {
    setTabScrollPct(0);
    setIsTabScrolling(false);
    if (rightScrollRef.current) rightScrollRef.current.scrollTop = 0;
    return () => clearTimeout(scrollPulseTimerRef.current);
  }, [activeSlot, wheelPowerOn]);

  const triggerReturnToWheel = () => {
    if (shrinkingToWheel || activeSlot === null) return;
    soundFx.playWheelReturn();
    setPullProgress(0);
    wheelAccumRef.current = 0;
    setShrinkingToWheel(true);
    setTimeout(() => {
      setShrinkingToWheel(false);
      onChangeSlot(null);
    }, 260);
  };

  useEffect(() => {
    const el = gestureDockRef.current;
    if (!el || !wheelPowerOn || activeSlot === null) return undefined;

    const handleWheelGesture = (e) => {
      if (shrinkingToWheel) return;
      if (Math.abs(e.deltaY) < 1) return;
      e.preventDefault();
      wheelAccumRef.current += Math.abs(e.deltaY);
      const nextProg = Math.min(1, wheelAccumRef.current / 42);
      setPullProgress(nextProg);

      clearTimeout(wheelDecayRef.current);
      if (wheelAccumRef.current >= 42) {
        triggerReturnToWheel();
      } else {
        wheelDecayRef.current = setTimeout(() => {
          wheelAccumRef.current = 0;
          setPullProgress(0);
        }, 160);
      }
    };

    el.addEventListener('wheel', handleWheelGesture, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheelGesture);
      clearTimeout(wheelDecayRef.current);
    };
  }, [wheelPowerOn, activeSlot, shrinkingToWheel]);

  const handleTurnOn = () => {
    if (morphingOn || wheelPowerOn) return;
    soundFx.playPowerOn();
    setMorphingOn(true);
    setTimeout(() => {
      setMorphingOn(false);
      onTogglePower(true);
    }, 360);
  };

  const handleTurnOff = () => {
    if (!wheelPowerOn || morphingOn) return;
    soundFx.playPowerOff();
    setMorphingOn(false);
    setShrinkingToWheel(false);
    setPullProgress(0);
    onTogglePower(false);
  };

  const saveEdit = () => {
    if (!editing) return;
    const val = editing.value.trim();
    if (!val) return;
    if (editing.section === 'confirmed') onEditConfirmed(editing.id, val);
    if (editing.section === 'unclear') onEditUnclear(editing.id, val);
    if (editing.section === 'missing') onEditMissing(editing.id, val);
    if (editing.section === 'deliverables') onEditDeliverable(editing.id, val);
    if (editing.section === 'questions') onEditQuestion(editing.id, val);
    setEditing(null);
  };

  const tabs = [
    { id: 'confirmed', idx: '01', shortName: 'Confirmed', wheelSub: `${confirmedRequirements.length} · ${clarity.score}%`, accent: '#2dd4bf' },
    { id: 'unclear', idx: '02', shortName: 'Unclear', wheelSub: `${unclearWording.length} flags`, accent: '#fbbf24' },
    { id: 'missing', idx: '03', shortName: 'Missing', wheelSub: `${missingDecisions.length} gaps`, accent: '#fb7185' },
    { id: 'deliverables', idx: '04', shortName: 'Tasks', wheelSub: `${doneCount}/${deliverables.length}`, accent: '#60a5fa' },
    { id: 'questions', idx: '05', shortName: 'Questions', wheelSub: `${clientQuestions.length} ask`, accent: '#34d399' },
    { id: 'all', idx: '06', shortName: 'View All', wheelSub: 'All tabs', accent: '#e2e8f0' },
  ];

  const switchSlot = (nextId) => {
    if (nextId === null) {
      triggerReturnToWheel();
      return;
    }
    soundFx.playSelectChime();
    onChangeSlot(nextId);
  };

  return (
    <section
      className={`right-workspace-col ${
        wheelPowerOn && activeSlot !== null ? 'tab-open-mode' : 'centered-mode'
      }`}
    >
      {/* Background cosmic scroll aura replacing traditional scrollbar */}
      {wheelPowerOn && activeSlot !== null && (
        <div
          className={`right-scroll-aura ${isTabScrolling ? 'scrolling' : ''}`}
          style={{ '--scroll-pct': tabScrollPct }}
          aria-hidden="true"
        />
      )}
      {/* STATE 1: OFF or BLUR-TO-TOP MORPHING */}
      {!wheelPowerOn && (
        <div key="board-off" className={`switchboard-stage ${morphingOn ? 'morphing-up' : ''}`}>
          <div className="wall-plate">
            <div className="plate-screw top" />
            <div
              role="group"
              aria-label="Power switch"
              className={`rocker-switch ${morphingOn ? 'on' : 'off'}`}
            >
              <div className="rocker-paddle">
                <button
                  type="button"
                  aria-label="Switch ON"
                  aria-pressed={morphingOn}
                  className="rocker-zone rocker-zone-on"
                  onClick={handleTurnOn}
                >
                  <span className="rocker-mark-top">I</span>
                </button>
                <span className="rocker-led" />
                <button
                  type="button"
                  aria-label="Switch OFF"
                  aria-pressed={!morphingOn}
                  className="rocker-zone rocker-zone-off"
                  onClick={handleTurnOff}
                >
                  <span className="rocker-mark-bottom">O</span>
                </button>
              </div>
            </div>
            <div className="plate-screw bottom" />
          </div>
        </div>
      )}

      {/* STATE 2+: ON -> Mini Home Electric Board Switch at Top Center (no box behind it) */}
      {wheelPowerOn && (
        <div className="top-switch-dock">
          <div className="wall-plate mini">
            <div className="plate-screw top" />
            <div
              role="group"
              aria-label="Power switch"
              className="rocker-switch mini on"
            >
              <div className="rocker-paddle">
                <button
                  type="button"
                  aria-label="Switch ON"
                  aria-pressed={true}
                  className="rocker-zone rocker-zone-on"
                  onClick={handleTurnOn}
                >
                  <span className="rocker-mark-top">I</span>
                </button>
                <span className="rocker-led" />
                <button
                  type="button"
                  aria-label="Switch OFF"
                  aria-pressed={false}
                  className="rocker-zone rocker-zone-off"
                  onClick={handleTurnOff}
                >
                  <span className="rocker-mark-bottom">O</span>
                </button>
              </div>
            </div>
            <div className="plate-screw bottom" />
          </div>
        </div>
      )}

      {/* STATE 2: SWITCH ON & NO TAB SELECTED YET -> Center Circular Wheel */}
      {wheelPowerOn && activeSlot === null && (
        <div key="wheel-open" className="wheel-showcase-card">
          <RadialWheelNav
            tabs={tabs}
            activeSlot={activeSlot}
            onSelectSlot={onChangeSlot}
          />
        </div>
      )}

      {/* STATE 3: SCROLLABLE OPEN TAB STAGE + ALWAYS-DOCKED BOTTOM-CENTER SWIPE-UP GESTURE */}
      {wheelPowerOn && activeSlot !== null && (
        <div
          className="active-tabs-shell"
          onTouchStart={(e) => {
            if (e.touches.length >= 2) {
              touchStartYRef.current = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length >= 2 && touchStartYRef.current !== null) {
              const avgY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
              const upward = touchStartYRef.current - avgY;
              if (upward > 0) {
                setPullProgress(Math.min(1, upward / 48));
                if (upward >= 44) {
                  touchStartYRef.current = null;
                  triggerReturnToWheel();
                }
              }
            }
          }}
          onTouchEnd={() => {
            touchStartYRef.current = null;
            if (!shrinkingToWheel) setPullProgress(0);
          }}
          onTouchCancel={() => {
            touchStartYRef.current = null;
            if (!shrinkingToWheel) setPullProgress(0);
          }}
        >
          <div
            ref={rightScrollRef}
            className="right-tabs-scroll"
            onScroll={handleTabScroll}
          >
            <div
              className={`tab-center-stage ${shrinkingToWheel ? 'shrinking-to-hub' : ''}`}
              style={
                !shrinkingToWheel && pullProgress > 0
                  ? {
                      transform: `translateY(${-pullProgress * 20}px) scale(${1 - pullProgress * 0.28})`,
                      opacity: Math.max(0.35, 1 - pullProgress * 0.45),
                    }
                  : undefined
              }
            >
      {/* TAB 01: CONFIRMED REQUIREMENTS */}
      {showTab('confirmed') && (
        <div key="tab-confirmed" className="tab-card" style={{ '--slot-accent': '#2dd4bf', '--slot-glow': 'rgba(45,212,191,0.18)' }}>
          <div className="panel-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="tab-num-tag">01</span>
              <div>
                <h3 className="panel-title">Confirmed Facts</h3>
                <p className="panel-sub">Verified client quotes + live clarity readiness percentage</p>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-emerald"
                style={{ padding: '6px 12px' }}
                onClick={() => {
                  soundFx.playSelectChime();
                  onCopyBrief();
                }}
              >
                <Copy size={12} />
                <span>Copy Full Brief</span>
              </button>
              <span className="count-pill" style={{ background: clarity.bg, color: clarity.fg, border: `1px solid ${clarity.border}` }}>
                {clarity.score}%
              </span>
              <span className="count-pill" style={{ background: 'rgba(45,212,191,0.14)', color: '#5eead4', border: '1px solid rgba(45,212,191,0.36)' }}>
                {confirmedRequirements.length}
              </span>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <AnimatedScoreTab
              clarity={clarity}
              confirmedCount={confirmedRequirements.length}
              unclearCount={unclearWording.length}
              missingDecisions={missingDecisions}
              onJumpToTab={(slot) => onChangeSlot(slot)}
            />
          </div>

          {confirmedRequirements.length === 0 ? (
            <div className="brief-item" style={{ textAlign: 'center', color: 'var(--text-soft)', fontSize: 12 }}>
              No confirmed concrete requirements yet.
            </div>
          ) : (
            <ul className="brief-list">
              {confirmedRequirements.map((item) => {
                const hasQuote = item.exactQuote && isQuoteVerified(analyzedText, item.exactQuote);
                const isEditing = editing?.section === 'confirmed' && editing.id === item.id;

                return (
                  <li
                    key={item.id}
                    className="brief-item confirmed"
                    onClick={() => {
                      if (!isEditing && hasQuote) onTraceQuote(item.id, 'confirmed');
                    }}
                  >
                    {isEditing ? (
                      <form
                        className="inline-form"
                        style={{ marginTop: 0 }}
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveEdit();
                        }}
                      >
                        <input
                          type="text"
                          autoFocus
                          className="inline-input"
                          value={editing.value}
                          onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        />
                        <button type="submit" className="btn btn-emerald">Save</button>
                        <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
                      </form>
                    ) : (
                      <div className="row-between" style={{ alignItems: 'flex-start' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p className="item-title">{item.label}</p>
                          <div className="item-meta">
                            {hasQuote ? (
                              <>
                                <span className="badge-verified">
                                  <ShieldCheck size={11} />
                                  Verified Quote
                                </span>
                                <span className="badge-quote">
                                  “{item.exactQuote}” <LocateFixed size={10} style={{ display: 'inline', marginLeft: 3 }} />
                                </span>
                              </>
                            ) : (
                              <span className="badge-verified">
                                {item.isResolved ? 'Client Confirmed' : 'Manual Entry'}
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                          <button type="button" className="mini-btn" onClick={() => setEditing({ section: 'confirmed', id: item.id, value: item.label })}>
                            <Pencil size={12} />
                          </button>
                          <button type="button" className="mini-btn del" onClick={() => onDeleteConfirmed(item.id)}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <InlineAdd placeholder="Add a confirmed client requirement..." onAdd={onAddConfirmed} />

          <div className="tab-nav-footer">
            <button type="button" className="btn" onClick={() => switchSlot(null)}>
              <ArrowLeft size={13} />
              <span>Wheel</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => switchSlot('unclear')}>
              Next: Unclear →
            </button>
          </div>
        </div>
      )}

      {/* TAB 02: UNCLEAR WORDING */}
      {showTab('unclear') && (
        <div key="tab-unclear" className="tab-card" style={{ '--slot-accent': '#fbbf24', '--slot-glow': 'rgba(251,191,36,0.18)' }}>
          <div className="panel-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="tab-num-tag">02</span>
              <div>
                <h3 className="panel-title">Unclear Wording</h3>
                <p className="panel-sub">Resolve vague words with client answers</p>
              </div>
            </div>
            <span className="count-pill" style={{ background: 'rgba(245,158,11,0.14)', color: '#fcd34d', border: '1px solid rgba(245,158,11,0.36)' }}>
              {unclearWording.length}
            </span>
          </div>

          {unclearWording.length === 0 ? (
            <div className="brief-item" style={{ textAlign: 'center', color: 'var(--text-soft)', fontSize: 12 }}>
              No vague or contradictory wording flagged.
            </div>
          ) : (
            <ul className="brief-list">
              {unclearWording.map((item) => {
                const hasQuote = item.exactQuote && isQuoteVerified(analyzedText, item.exactQuote);
                const isEditing = editing?.section === 'unclear' && editing.id === item.id;
                const isResolving = resolving?.section === 'unclear' && resolving.id === item.id;

                return (
                  <li
                    key={item.id}
                    className="brief-item unclear"
                    onClick={() => {
                      if (!isEditing && !isResolving && hasQuote) onTraceQuote(item.id, 'unclear');
                    }}
                  >
                    {isEditing ? (
                      <form
                        className="inline-form"
                        style={{ marginTop: 0 }}
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveEdit();
                        }}
                      >
                        <input
                          type="text"
                          autoFocus
                          className="inline-input"
                          value={editing.value}
                          onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        />
                        <button type="submit" className="btn btn-primary">Save</button>
                        <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
                      </form>
                    ) : (
                      <>
                        <div className="row-between" style={{ alignItems: 'flex-start' }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="item-meta" style={{ marginTop: 0, marginBottom: 6 }}>
                              {item.exactQuote && <span className="badge-amber-quote">“{item.exactQuote}”</span>}
                              {item.category && (
                                <span style={{ fontSize: 10, fontWeight: 700, background: 'rgba(10,12,16,0.65)', border: '1px solid rgba(251,191,36,0.35)', color: '#fcd34d', padding: '2px 6px', borderRadius: 5 }}>
                                  {item.category}
                                </span>
                              )}
                            </div>
                            <p className="item-title" style={{ fontWeight: 500, color: '#e2e8f0' }}>{item.reason}</p>
                          </div>

                          <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="mini-btn resolve"
                              onClick={() => setResolving(isResolving ? null : { section: 'unclear', id: item.id })}
                            >
                              <Check size={12} />
                              <span>Resolve</span>
                            </button>
                            <button type="button" className="mini-btn" onClick={() => setEditing({ section: 'unclear', id: item.id, value: item.reason })}>
                              <Pencil size={12} />
                            </button>
                            <button type="button" className="mini-btn del" onClick={() => onDeleteUnclear(item.id)}>
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        {isResolving && (
                          <ResolveBox
                            label={`Client answer clarifying "${item.exactQuote || 'this ambiguity'}":`}
                            placeholder="Enter concrete client decision..."
                            onResolve={(ans) => {
                              onResolveUnclear(item.id, ans);
                              setResolving(null);
                            }}
                            onCancel={() => setResolving(null)}
                          />
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <InlineAdd placeholder="Flag an unclear phrase or ambiguity..." onAdd={onAddUnclear} />

          <div className="tab-nav-footer">
            <button type="button" className="btn" onClick={() => switchSlot(null)}>
              <ArrowLeft size={13} />
              <span>Wheel</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => switchSlot('missing')}>
              Next: Missing →
            </button>
          </div>
        </div>
      )}

      {/* TAB 03: MISSING DECISIONS */}
      {showTab('missing') && (
        <div key="tab-missing" className="tab-card" style={{ '--slot-accent': '#fb7185', '--slot-glow': 'rgba(251,113,133,0.18)' }}>
          <div className="panel-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="tab-num-tag">03</span>
              <div>
                <h3 className="panel-title">Missing Decisions</h3>
                <p className="panel-sub">6-pillar scope gaps — click Resolve to lock them in</p>
              </div>
            </div>
            <span className="count-pill" style={{ background: 'rgba(244,63,94,0.14)', color: '#fda4af', border: '1px solid rgba(244,63,94,0.36)' }}>
              {missingDecisions.length}
            </span>
          </div>

          {missingDecisions.length === 0 ? (
            <div className="brief-item" style={{ textAlign: 'center', color: '#5eead4', background: 'rgba(20,184,166,0.14)', borderColor: 'rgba(45,212,191,0.36)', fontSize: 12, fontWeight: 600 }}>
              All 6 project pillars are explicitly covered!
            </div>
          ) : (
            <ul className="brief-list">
              {missingDecisions.map((item) => {
                const isEditing = editing?.section === 'missing' && editing.id === item.id;
                const isResolving = resolving?.section === 'missing' && resolving.id === item.id;

                return (
                  <li key={item.id} className="brief-item missing">
                    {isEditing ? (
                      <form
                        className="inline-form"
                        style={{ marginTop: 0 }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveEdit();
                        }}
                      >
                        <input
                          type="text"
                          autoFocus
                          className="inline-input"
                          value={editing.value}
                          onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        />
                        <button type="submit" className="btn btn-primary">Save</button>
                        <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
                      </form>
                    ) : (
                      <>
                        <div className="row-between" style={{ alignItems: 'flex-start' }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <span className="badge-pillar">{item.pillar}</span>
                            <p className="item-title" style={{ marginTop: 6, fontWeight: 500, color: '#e2e8f0' }}>{item.reason}</p>
                          </div>

                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className="mini-btn resolve"
                              onClick={() => setResolving(isResolving ? null : { section: 'missing', id: item.id })}
                            >
                              <Check size={12} />
                              <span>Resolve</span>
                            </button>
                            <button type="button" className="mini-btn" onClick={() => setEditing({ section: 'missing', id: item.id, value: item.reason })}>
                              <Pencil size={12} />
                            </button>
                            <button type="button" className="mini-btn del" onClick={() => onDeleteMissing(item.id)}>
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        {isResolving && (
                          <ResolveBox
                            label={`Client answer for ${item.pillar}:`}
                            placeholder={`Enter agreed ${item.pillar.toLowerCase()}...`}
                            onResolve={(ans) => {
                              onResolveMissing(item.id, ans);
                              setResolving(null);
                            }}
                            onCancel={() => setResolving(null)}
                          />
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {!showAddMissing ? (
            <button type="button" className="add-btn" onClick={() => setShowAddMissing(true)}>
              <Plus size={13} />
              <span>Add</span>
            </button>
          ) : (
            <form
              className="inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!missingReason.trim()) return;
                onAddMissing(missingPillar, missingReason.trim());
                setMissingReason('');
                setShowAddMissing(false);
              }}
            >
              <select
                className="inline-input"
                style={{ flex: '0 0 auto', minWidth: 150 }}
                value={missingPillar}
                onChange={(e) => setMissingPillar(e.target.value)}
              >
                {SIX_PILLARS.map((p) => (
                  <option key={p.id} value={p.name}>{p.name}</option>
                ))}
              </select>
              <input
                type="text"
                autoFocus
                className="inline-input"
                value={missingReason}
                onChange={(e) => setMissingReason(e.target.value)}
                placeholder="Describe what decision is missing..."
              />
              <button type="submit" className="btn btn-primary">Add</button>
              <button type="button" className="btn" onClick={() => setShowAddMissing(false)}>
                <X size={13} />
              </button>
            </form>
          )}

          <div className="tab-nav-footer">
            <button type="button" className="btn" onClick={() => switchSlot(null)}>
              <ArrowLeft size={13} />
              <span>Wheel</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => switchSlot('deliverables')}>
              Next: Tasks →
            </button>
          </div>
        </div>
      )}

      {/* TAB 04: DELIVERABLES CHECKLIST */}
      {showTab('deliverables') && (
        <div key="tab-deliverables" className="tab-card" style={{ '--slot-accent': '#60a5fa', '--slot-glow': 'rgba(96,165,250,0.18)' }}>
          <div className="panel-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="tab-num-tag">04</span>
              <div>
                <h3 className="panel-title">Deliverables Checklist</h3>
                <p className="panel-sub">Checkable tasks derived strictly from confirmed facts</p>
              </div>
            </div>
            <span className="count-pill" style={{ background: 'rgba(59,130,246,0.14)', color: '#93c5fd', border: '1px solid rgba(59,130,246,0.36)' }}>
              {doneCount}/{deliverables.length}
            </span>
          </div>

          {deliverables.length === 0 ? (
            <div className="brief-item" style={{ textAlign: 'center', color: 'var(--text-soft)', fontSize: 12 }}>
              No concrete deliverables yet.
            </div>
          ) : (
            <ul className="brief-list">
              {deliverables.map((item) => {
                const isEditing = editing?.section === 'deliverables' && editing.id === item.id;
                const hasTbd = item.text.includes('[Scope TBD]');
                const cleanText = hasTbd ? item.text.replace('[Scope TBD]', '').trim() : item.text;

                return (
                  <li key={item.id} className="brief-item">
                    {isEditing ? (
                      <form
                        className="inline-form"
                        style={{ marginTop: 0 }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveEdit();
                        }}
                      >
                        <input
                          type="text"
                          autoFocus
                          className="inline-input"
                          value={editing.value}
                          onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        />
                        <button type="submit" className="btn btn-primary">Save</button>
                        <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
                      </form>
                    ) : (
                      <div className="row-between">
                        <label style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={item.done}
                            onChange={() => onToggleDeliverable(item.id)}
                            style={{ accentColor: '#14b8a6', width: 15, height: 15 }}
                          />
                          <span style={{ fontSize: 13, textDecoration: item.done ? 'line-through' : 'none', color: item.done ? 'var(--text-dim)' : '#f8fafc' }}>
                            {cleanText}
                            {hasTbd && <span className="badge-tbd">[Scope TBD]</span>}
                          </span>
                        </label>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button type="button" className="mini-btn" onClick={() => setEditing({ section: 'deliverables', id: item.id, value: item.text })}>
                            <Pencil size={12} />
                          </button>
                          <button type="button" className="mini-btn del" onClick={() => onDeleteDeliverable(item.id)}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <InlineAdd placeholder="Add a deliverable task..." onAdd={onAddDeliverable} />

          <div className="tab-nav-footer">
            <button type="button" className="btn" onClick={() => switchSlot(null)}>
              <ArrowLeft size={13} />
              <span>Wheel</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => switchSlot('questions')}>
              Next: Questions →
            </button>
          </div>
        </div>
      )}

      {/* TAB 05: CLIENT QUESTIONS */}
      {showTab('questions') && (
        <div key="tab-questions" className="tab-card" style={{ '--slot-accent': '#34d399', '--slot-glow': 'rgba(52,211,153,0.18)' }}>
          <div className="panel-head" style={{ flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="tab-num-tag">05</span>
              <div>
                <h3 className="panel-title">Client Questions</h3>
                <p className="panel-sub">Ready-to-send questions for every unclear or missing item</p>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '6px 12px' }}
                onClick={() => {
                  soundFx.playSelectChime();
                  onCopyQuestions();
                }}
              >
                <Copy size={12} />
                <span>Copy Questions</span>
              </button>
              <span className="count-pill" style={{ background: 'rgba(16,185,129,0.14)', color: '#6ee7b7', border: '1px solid rgba(16,185,129,0.36)' }}>
                {clientQuestions.length}
              </span>
            </div>
          </div>

          {clientQuestions.length === 0 ? (
            <div className="brief-item" style={{ textAlign: 'center', color: '#5eead4', background: 'rgba(20,184,166,0.14)', borderColor: 'rgba(45,212,191,0.36)', fontSize: 12, fontWeight: 600 }}>
              Zero open questions — ready to quote or build!
            </div>
          ) : (
            <ol className="brief-list">
              {clientQuestions.map((q, idx) => {
                const isEditing = editing?.section === 'questions' && editing.id === q.id;
                const tagStyle =
                  q.sourceType === 'unclear'
                    ? { background: 'rgba(245,158,11,0.14)', color: '#fcd34d', border: '1px solid rgba(245,158,11,0.36)' }
                    : q.sourceType === 'missing'
                    ? { background: 'rgba(244,63,94,0.14)', color: '#fda4af', border: '1px solid rgba(244,63,94,0.36)' }
                    : { background: 'rgba(255,255,255,0.08)', color: '#e2e8f0', border: '1px solid var(--border-subtle)' };

                return (
                  <li key={q.id} className="brief-item question">
                    {isEditing ? (
                      <form
                        className="inline-form"
                        style={{ marginTop: 0 }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveEdit();
                        }}
                      >
                        <input
                          type="text"
                          autoFocus
                          className="inline-input"
                          value={editing.value}
                          onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        />
                        <button type="submit" className="btn btn-primary">Save</button>
                        <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
                      </form>
                    ) : (
                      <div className="row-between" style={{ alignItems: 'flex-start' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 5 }}>
                            <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'linear-gradient(135deg,#14b8a6,#3b82f6)', color: '#fff', fontSize: 10, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                              {idx + 1}
                            </span>
                            {q.badge && (
                              <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 5, ...tagStyle }}>
                                {q.badge}
                              </span>
                            )}
                          </div>
                          <p className="item-title" style={{ fontWeight: 500, color: '#e2e8f0' }}>{q.text}</p>
                        </div>

                        <div style={{ display: 'flex', gap: 4 }}>
                          <button type="button" className="mini-btn" onClick={() => setEditing({ section: 'questions', id: q.id, value: q.text })}>
                            <Pencil size={12} />
                          </button>
                          <button type="button" className="mini-btn del" onClick={() => onDeleteQuestion(q.id)}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          <InlineAdd placeholder="Add a custom question for the client..." onAdd={onAddQuestion} />

          <div className="tab-nav-footer">
            <button type="button" className="btn" onClick={() => switchSlot(null)}>
              <ArrowLeft size={13} />
              <span>Wheel</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => switchSlot('all')}>
              View All Tabs →
            </button>
          </div>
        </div>
      )}
          </div>
          </div>

          <div className="gesture-dock-wrap">
            <button
              ref={gestureDockRef}
              type="button"
              className={`bottom-gesture-dock ${pullProgress > 0 ? 'pulling' : ''}`}
              aria-label="Swipe up with two fingers to shrink tab into wheel center"
              onTouchStart={(e) => {
                if (e.touches.length >= 1) {
                  const avgY =
                    e.touches.length >= 2
                      ? (e.touches[0].clientY + e.touches[1].clientY) / 2
                      : e.touches[0].clientY;
                  dockPointerStartYRef.current = avgY;
                }
              }}
              onTouchMove={(e) => {
                if (dockPointerStartYRef.current !== null && e.touches.length >= 1) {
                  const avgY =
                    e.touches.length >= 2
                      ? (e.touches[0].clientY + e.touches[1].clientY) / 2
                      : e.touches[0].clientY;
                  const upward = dockPointerStartYRef.current - avgY;
                  if (upward > 0) {
                    setPullProgress(Math.min(1, upward / 36));
                    if (upward >= 30) {
                      dockPointerStartYRef.current = null;
                      triggerReturnToWheel();
                    }
                  }
                }
              }}
              onTouchEnd={() => {
                dockPointerStartYRef.current = null;
                if (!shrinkingToWheel) setPullProgress(0);
              }}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse') {
                  dockPointerStartYRef.current = e.clientY;
                }
              }}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' && dockPointerStartYRef.current !== null) {
                  const upward = dockPointerStartYRef.current - e.clientY;
                  if (upward > 3) {
                    setPullProgress(Math.min(1, upward / 28));
                    if (upward >= 24) {
                      dockPointerStartYRef.current = null;
                      triggerReturnToWheel();
                    }
                  }
                }
              }}
              onPointerUp={() => {
                dockPointerStartYRef.current = null;
                if (!shrinkingToWheel) setPullProgress(0);
              }}
              onClick={() => triggerReturnToWheel()}
            >
              <span className="gesture-dock-meta" aria-hidden="true">
                <ChevronsUp size={15} className="gesture-chevrons" />
              </span>
              <span
                className="gesture-pill-bar"
                style={pullProgress > 0 ? { width: `${56 + pullProgress * 28}px` } : undefined}
              />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
