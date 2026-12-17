import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  ChevronsUp,
  Copy,
  Cpu,
  FileDown,
  Flag,
  FolderKanban,
  GitCompare,
  History,
  LocateFixed,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  X,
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

function ResolveBox({ label, placeholder, allowPillarSelect = false, onResolve, onCancel }) {
  const [answer, setAnswer] = useState('');
  const [targetPillar, setTargetPillar] = useState('features-functionality');
  return (
    <form
      className="resolve-panel"
      onClick={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = answer.trim();
        if (!trimmed) return;
        soundFx.playResolveSuccess();
        onResolve(trimmed, targetPillar);
      }}
    >
      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#5eead4' }}>
        {label}
      </label>
      <div className="inline-form">
        {allowPillarSelect && (
          <select
            className="inline-input"
            style={{ flex: '0 0 auto', minWidth: 145 }}
            aria-label="Target Scope Pillar"
            value={targetPillar}
            onChange={(e) => setTargetPillar(e.target.value)}
          >
            {SIX_PILLARS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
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
  projectTitle = '',
  resolvedHistory = [],
  contradictions = [],
  scopeCreep = [],
  brainInfo = null,
  projects = [],
  filteredProjects = null,
  savedSearchQuery = '',
  onSavedSearchChange,
  currentProjectId = null,
  titleDraft = '',
  saveStatus = 'idle',
  drawerOpen = false,
  onToggleDrawer,
  onTitleDraftChange,
  onRenameProject,
  onSelectProject,
  onNewBrief,
  onDeleteProject,
  formatShortTimestamp,
  clarity,
  analyzedText,
  activeSlot,
  onChangeSlot,
  confirmedRequirements,
  unclearWording,
  missingDecisions,
  deliverables,
  clientQuestions,
  onTraceQuote,
  onCopyBrief,
  onDownloadSignOffMd,
  onPrintSignOffPdf,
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
  onAcceptContradiction,
  onFlagContradiction,
  onDismissContradiction,
  onAcceptScopeCreep,
  onFlagScopeCreep,
  onDismissScopeCreep,
  onReclassifyQuote,
  onMarkFiller,
}) {
  const [editing, setEditing] = useState(null);
  const [resolving, setResolving] = useState(null);
  const [showAddMissing, setShowAddMissing] = useState(false);
  const [missingPillar, setMissingPillar] = useState(SIX_PILLARS[0].name);
  const [missingReason, setMissingReason] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [starImpactDone, setStarImpactDone] = useState(false);
  const [savedMorph, setSavedMorph] = useState(drawerOpen ? 'panel' : 'pill'); // 'pill' | 'shrinking-pill' | 'panel' | 'shrinking-panel' | 'pill-return'
  const [shrinkingToWheel, setShrinkingToWheel] = useState(false);
  const [pullProgress, setPullProgress] = useState(0);
  const [tabScrollPct, setTabScrollPct] = useState(0);
  const [isTabScrolling, setIsTabScrolling] = useState(false);

  const rightScrollRef = useRef(null);
  const scrollPulseTimerRef = useRef(null);
  const savedMorphTimerRef = useRef(null);
  const savedReturnTimerRef = useRef(null);
  const gestureDockRef = useRef(null);
  const touchStartYRef = useRef(null);
  const dockPointerStartYRef = useRef(null);
  const wheelAccumRef = useRef(0);
  const wheelDecayRef = useRef(null);

  const doneCount = deliverables.filter((d) => d.done).length;
  const displayedProjects = Array.isArray(filteredProjects) ? filteredProjects : projects;
  const isAll = activeSlot === 'all';
  const showTab = (id) => starImpactDone && activeSlot && (isAll || activeSlot === id);

  useEffect(() => {
    return () => {
      clearTimeout(savedMorphTimerRef.current);
      clearTimeout(savedReturnTimerRef.current);
    };
  }, []);

  const openSavedPanel = () => {
    if (savedMorph === 'shrinking-pill' || savedMorph === 'panel') return;
    clearTimeout(savedMorphTimerRef.current);
    clearTimeout(savedReturnTimerRef.current);
    soundFx.playSelectChime();
    setSavedMorph('shrinking-pill');
    savedMorphTimerRef.current = setTimeout(() => {
      onToggleDrawer?.(true);
      setSavedMorph('panel');
    }, 150);
  };

  const closeSavedPanel = (afterClose = null) => {
    if (savedMorph !== 'panel') {
      afterClose?.();
      return;
    }
    clearTimeout(savedMorphTimerRef.current);
    clearTimeout(savedReturnTimerRef.current);
    soundFx.playWheelReturn();
    setSavedMorph('shrinking-panel');
    savedMorphTimerRef.current = setTimeout(() => {
      onToggleDrawer?.(false);
      afterClose?.();
      setSavedMorph('pill-return');
      savedReturnTimerRef.current = setTimeout(() => {
        setSavedMorph('pill');
      }, 250);
    }, 175);
  };

  useEffect(() => {
    if (starImpactDone) return undefined;
    soundFx.playStarImpact();
    const timer = setTimeout(() => {
      setStarImpactDone(true);
    }, 780);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (activeSlot !== null && !starImpactDone) {
      setStarImpactDone(true);
    }
  }, [activeSlot, starImpactDone]);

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
  }, [activeSlot, starImpactDone]);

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
    if (!el || !starImpactDone || activeSlot === null) return undefined;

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
  }, [starImpactDone, activeSlot, shrinkingToWheel]);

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

  const totalDiffAlerts = contradictions.length + scopeCreep.length;
  const tabs = [
    {
      id: 'confirmed',
      idx: '01',
      shortName: 'Confirmed',
      wheelSub: totalDiffAlerts > 0 ? `${confirmedRequirements.length} · ${totalDiffAlerts} diff` : `${confirmedRequirements.length} · ${clarity.score}%`,
      accent: '#2dd4bf',
    },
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
        starImpactDone && activeSlot !== null ? 'tab-open-mode' : 'centered-mode'
      } ${savedMorph === 'panel' ? 'saved-panel-open' : ''}`}
    >
      {/* Background cosmic scroll aura replacing traditional scrollbar */}
      {starImpactDone && activeSlot !== null && (
        <div
          className={`right-scroll-aura ${isTabScrolling ? 'scrolling' : ''}`}
          style={{ '--scroll-pct': tabScrollPct }}
          aria-hidden="true"
        />
      )}

      {/* STATE 1: 3D Z-Axis Shooting Star Light-Burst Impact before Wheel Opens */}
      {!starImpactDone && activeSlot === null && (
        <div key="star-impact" className="z-star-impact-stage" aria-hidden="true">
          <div className="z-star-warp-trail" />
          <div className="z-impact-shockwave" />
          <div className="z-impact-rays" />
          <div className="z-star-runner">
            <svg viewBox="0 0 120 120" width="120" height="120">
              <defs>
                <radialGradient id="impactStarCore" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="40%" stopColor="#5eead4" />
                  <stop offset="78%" stopColor="#ff6eb4" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#818cf8" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="60" cy="60" r="46" fill="url(#impactStarCore)" opacity="0.55" />
              <path
                d="M60 4 C63.5 46 74 56.5 116 60 C74 63.5 63.5 74 60 116 C56.5 74 46 63.5 4 60 C46 56.5 56.5 46 60 4 Z"
                fill="url(#impactStarCore)"
              />
            </svg>
          </div>
        </div>
      )}

      {/* STATE 2+: Relocated & Enlarged Saved Briefs Morphing Dock at Top Center of Right Panel */}
      {starImpactDone && (
        <div className="top-switch-dock saved-briefs-dock">
          <div className="right-projects-anchor in-flow">
            {(savedMorph === 'pill' || savedMorph === 'shrinking-pill' || savedMorph === 'pill-return') && (
              <button
                type="button"
                className={`saved-briefs-trigger enlarged ${
                  savedMorph === 'shrinking-pill'
                    ? 'morph-out'
                    : savedMorph === 'pill-return'
                    ? 'morph-in'
                    : ''
                }`}
                aria-expanded={false}
                aria-label="Open Saved Briefs"
                onClick={openSavedPanel}
              >
                <FolderKanban size={16} color="#2dd4bf" />
                <span className="saved-briefs-label">Saved Briefs</span>
                <span className="saved-briefs-count">{projects.length}</span>
                {saveStatus === 'saving' && <span className="save-dot saving" title="Saving..." />}
                {saveStatus === 'saved' && <span className="save-dot saved" title="Saved to SQLite" />}
              </button>
            )}

            {(savedMorph === 'panel' || savedMorph === 'shrinking-panel') && (
              <div className={`saved-panel-flow ${savedMorph === 'panel' ? 'open' : 'closing'}`}>
                <div className="saved-panel-flow-inner">
                  <div
                    className={`saved-briefs-drawer in-flow ${
                      savedMorph === 'shrinking-panel' ? 'shrink-out' : 'bloom-in'
                    }`}
                    role="dialog"
                    aria-label="Saved Briefs Switcher"
                  >
                    <div className="drawer-top-bar">
                      <form
                        className="drawer-rename-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          onRenameProject?.();
                        }}
                      >
                        <input
                          type="text"
                          className="inline-input"
                          autoComplete="off"
                          data-lpignore="true"
                          data-1p-ignore="true"
                          value={titleDraft}
                          onChange={(e) => onTitleDraftChange?.(e.target.value)}
                          placeholder="Active brief title..."
                          aria-label="Project title"
                        />
                        <button type="submit" className="mini-btn resolve" title="Save title">
                          <Check size={12} />
                        </button>
                      </form>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ padding: '5px 10px' }}
                        onClick={() => closeSavedPanel(() => onNewBrief?.())}
                      >
                        <Plus size={12} />
                        <span>New Brief</span>
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        aria-label="Close Saved Briefs"
                        onClick={() => closeSavedPanel()}
                      >
                        <X size={13} />
                      </button>
                    </div>

                    {projects.length > 0 && (
                      <div className="drawer-search-row">
                        <Search size={13} className="drawer-search-icon" aria-hidden="true" />
                        <input
                          type="text"
                          className="inline-input drawer-search-input"
                          autoComplete="off"
                          data-lpignore="true"
                          data-1p-ignore="true"
                          value={savedSearchQuery}
                          onChange={(e) => onSavedSearchChange?.(e.target.value)}
                          placeholder="Search saved briefs..."
                          aria-label="Search saved briefs"
                        />
                        {savedSearchQuery.trim() && (
                          <button
                            type="button"
                            className="mini-btn"
                            aria-label="Clear saved briefs search"
                            onClick={() => onSavedSearchChange?.('')}
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                    )}

                    {projects.length === 0 ? (
                      <div className="drawer-empty">
                        No saved briefs yet. Generate or edit a brief to auto-save it cleanly across refreshes.
                      </div>
                    ) : displayedProjects.length === 0 ? (
                      <div className="drawer-empty">
                        No saved briefs match "{savedSearchQuery.trim()}".
                      </div>
                    ) : (
                      <ul className="saved-briefs-list">
                        {displayedProjects.map((p) => {
                          const isActive = p.id === currentProjectId;
                          return (
                            <li
                              key={p.id}
                              className={`saved-brief-row ${isActive ? 'active' : ''}`}
                              onClick={() => closeSavedPanel(() => onSelectProject?.(p.id))}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="saved-brief-title">{p.title}</div>
                                <div className="saved-brief-meta">
                                  <span className="saved-tone-tag">{p.client_tone}</span>
                                  <span>{formatShortTimestamp?.(p.updated_at)}</span>
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span className="saved-brief-score">{p.readiness_score}%</span>
                                <button
                                  type="button"
                                  className="mini-btn del"
                                  aria-label={`Delete ${p.title}`}
                                  onClick={(e) => onDeleteProject?.(p.id, e)}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STATE 2: Z-Axis Star Impact Finished & No Tab Selected -> Center Larger Radial Wheel */}
      {starImpactDone && activeSlot === null && (
        <div key="wheel-open" className="wheel-showcase-card">
          <RadialWheelNav
            tabs={tabs}
            activeSlot={activeSlot}
            onSelectSlot={onChangeSlot}
            projectTitle={projectTitle}
            resolvedCount={resolvedHistory.length}
          />
        </div>
      )}

      {/* STATE 3: SCROLLABLE OPEN TAB STAGE + ALWAYS-DOCKED BOTTOM-CENTER SWIPE-UP GESTURE */}
      {starImpactDone && activeSlot !== null && (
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

              <div className="export-signoff-wrap">
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '6px 12px' }}
                  aria-expanded={exportMenuOpen}
                  onClick={() => {
                    soundFx.playSelectChime();
                    setExportMenuOpen((v) => !v);
                  }}
                >
                  <FileDown size={12} />
                  <span>Export Sign-Off</span>
                </button>

                {exportMenuOpen && (
                  <div className="export-signoff-menu" role="menu" aria-label="Export Sign-Off Document">
                    <button
                      type="button"
                      className="export-menu-item"
                      onClick={() => {
                        soundFx.playResolveSuccess();
                        setExportMenuOpen(false);
                        onDownloadSignOffMd?.();
                      }}
                    >
                      <FileDown size={13} color="#2dd4bf" />
                      <span>Download Markdown (.md)</span>
                    </button>
                    <button
                      type="button"
                      className="export-menu-item"
                      onClick={() => {
                        soundFx.playSelectChime();
                        setExportMenuOpen(false);
                        onPrintSignOffPdf?.();
                      }}
                    >
                      <Printer size={13} color="#ff6eb4" />
                      <span>Print / Save PDF</span>
                    </button>
                  </div>
                )}
              </div>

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

          {(contradictions.length > 0 || scopeCreep.length > 0) && (
            <div className="thread-alert-banner" role="region" aria-label="Contradiction and Scope Creep Alert">
              <div className="thread-alert-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <GitCompare size={15} color="#ff6eb4" />
                  <span className="thread-alert-title">Contradiction &amp; Scope Creep Alert</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {contradictions.length > 0 && (
                    <span className="severity-pill high">
                      <AlertTriangle size={11} />
                      <span>{contradictions.length} Conflict{contradictions.length > 1 ? 's' : ''}</span>
                    </span>
                  )}
                  {scopeCreep.length > 0 && (
                    <span className="scope-creep-pill">
                      <Plus size={11} />
                      <span>{scopeCreep.length} Scope Addition{scopeCreep.length > 1 ? 's' : ''}</span>
                    </span>
                  )}
                </div>
              </div>

              {contradictions.length > 0 && (
                <div className="diff-cards-stack">
                  {contradictions.map((c) => (
                    <div key={c.id} className="diff-alert-card conflict">
                      <div className="row-between" style={{ marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="badge-pillar">{c.pillar}</span>
                          <span className={`severity-pill ${c.severity || 'medium'}`}>
                            {(c.severity || 'medium').toUpperCase()} CONFLICT
                          </span>
                        </div>
                        <button
                          type="button"
                          className="mini-btn"
                          title="Dismiss alert"
                          onClick={() => onDismissContradiction?.(c.id)}
                        >
                          <X size={12} />
                        </button>
                      </div>

                      <div className="diff-quote-grid">
                        <div
                          className="diff-quote-box prev"
                          onClick={() => onTraceQuote?.(c.id, 'conflict')}
                          title="Trace previous quote in Evidence Highlight View"
                        >
                          <div className="diff-box-label">Previous Confirmed</div>
                          <div className="diff-box-fact">{c.previous_fact}</div>
                          <div className="diff-box-quote">“{c.previous_quote}”</div>
                        </div>

                        <div
                          className="diff-quote-box next"
                          onClick={() => onTraceQuote?.(c.id, 'conflict')}
                          title="Trace follow-up quote in Evidence Highlight View"
                        >
                          <div className="diff-box-label">New Follow-Up Claim</div>
                          <div className="diff-box-fact">{c.new_claim}</div>
                          <div className="diff-box-quote">“{c.new_quote}”</div>
                        </div>
                      </div>

                      <div className="diff-actions-row">
                        <button
                          type="button"
                          className="btn btn-emerald"
                          onClick={() => {
                            soundFx.playResolveSuccess();
                            onAcceptContradiction?.(c);
                          }}
                        >
                          <Check size={12} />
                          <span>Accept Change</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            soundFx.playSelectChime();
                            onFlagContradiction?.(c);
                          }}
                        >
                          <Flag size={12} />
                          <span>Flag as Change Request</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {scopeCreep.length > 0 && (
                <div className="diff-cards-stack" style={{ marginTop: contradictions.length > 0 ? 10 : 0 }}>
                  {scopeCreep.map((s) => (
                    <div key={s.id} className="diff-alert-card creep">
                      <div className="row-between" style={{ marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="badge-verified">{s.pillar}</span>
                          <span className="scope-creep-pill">NEW SCOPE CREEP</span>
                        </div>
                        <button
                          type="button"
                          className="mini-btn"
                          title="Dismiss scope addition"
                          onClick={() => onDismissScopeCreep?.(s.id)}
                        >
                          <X size={12} />
                        </button>
                      </div>

                      <div
                        className="diff-quote-box next"
                        style={{ marginBottom: 8 }}
                        onClick={() => onTraceQuote?.(s.id, 'creep')}
                        title="Trace follow-up quote in Evidence Highlight View"
                      >
                        <div className="diff-box-fact">{s.item}</div>
                        <div className="diff-box-quote">“{s.new_quote}”</div>
                      </div>

                      <div className="diff-actions-row">
                        <button
                          type="button"
                          className="btn btn-emerald"
                          onClick={() => {
                            soundFx.playResolveSuccess();
                            onAcceptScopeCreep?.(s);
                          }}
                        >
                          <Check size={12} />
                          <span>Accept Change</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            soundFx.playSelectChime();
                            onFlagScopeCreep?.(s);
                          }}
                        >
                          <Flag size={12} />
                          <span>Flag as Change Request</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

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
                                <div className="quote-teach-controls" onClick={(e) => e.stopPropagation()}>
                                  <select
                                    className="teach-pillar-select"
                                    aria-label={`Reclassify pillar for ${item.exactQuote}`}
                                    value={item.pillar || ''}
                                    onChange={(e) => {
                                      const nextPillar = e.target.value;
                                      if (!nextPillar) return;
                                      soundFx.playResolveSuccess();
                                      onReclassifyQuote?.(item.id, nextPillar);
                                    }}
                                  >
                                    <option value="">Teach Pillar…</option>
                                    {SIX_PILLARS.map((p) => (
                                      <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="mini-btn teach-filler-btn"
                                    title="Mark as conversational filler (suppresses future false extraction)"
                                    onClick={() => {
                                      soundFx.playSelectChime();
                                      onMarkFiller?.('confirmed', item.id, item.exactQuote);
                                    }}
                                  >
                                    <Ban size={10} />
                                    <span>Mark Filler</span>
                                  </button>
                                </div>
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

          {resolvedHistory.length > 0 && (
            <div className="audit-log-strip">
              <div className="audit-log-head">
                <History size={13} color="#5eead4" />
                <span>Resolved Ambiguity Audit Log ({resolvedHistory.length})</span>
              </div>
              <ul className="audit-log-list">
                {resolvedHistory.map((entry) => (
                  <li key={entry.id} className="audit-log-item">
                    <span className="audit-origin">
                      {entry.sourceType === 'missing'
                        ? `Missing · ${entry.targetLabel}`
                        : `"${entry.originalQuote || entry.targetLabel}"`}
                    </span>
                    <span className="audit-arrow">→</span>
                    <span className="audit-answer">{entry.resolution}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {brainInfo && (brainInfo.learnedCount > 0 || brainInfo.userCorrectionCount > 0) && (
            <div className="brain-margin-strip">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700, color: '#a5b4fc' }}>
                <Cpu size={12} color="#818cf8" />
                <span>
                  Active ML Brain: {brainInfo.userCorrectionCount || 0} user corrections • {brainInfo.learnedCount || 0} total learned
                </span>
              </div>
              {brainInfo.classMargins && Object.keys(brainInfo.classMargins).length > 0 && (
                <div className="brain-margins-row">
                  {Object.entries(brainInfo.classMargins).slice(0, 6).map(([cls, val]) => (
                    <span key={cls} className="margin-chip">
                      {cls.replace('-functionality', '').replace('-ambiguous', '')}: {Math.round(val * 100)}%
                    </span>
                  ))}
                </div>
              )}
            </div>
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
                            {item.exactQuote && (
                              <button
                                type="button"
                                className="mini-btn teach-filler-btn"
                                title="Mark false positive as conversational filler"
                                onClick={() => {
                                  soundFx.playSelectChime();
                                  onMarkFiller?.('unclear', item.id, item.exactQuote);
                                }}
                              >
                                <Ban size={11} />
                              </button>
                            )}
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
                            allowPillarSelect={true}
                            label={`Client answer clarifying "${item.exactQuote || 'this ambiguity'}":`}
                            placeholder="Enter concrete client decision..."
                            onResolve={(ans, targetPillar) => {
                              onResolveUnclear(item.id, ans, targetPillar);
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
