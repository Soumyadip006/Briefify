import { useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, Eye, Loader2, MessageSquarePlus, Minimize2, Play, Sparkles, Trash2, X } from 'lucide-react';
import { isQuoteVerified } from '../utils/briefHelpers';
import { soundFx } from '../utils/soundFx';

const DEFAULT_DOMAIN_PROFILES = [
  { id: 'general', label: 'General Software', description: 'Balanced 6-pillar software & web audit' },
  { id: 'web-saas', label: 'Web / SaaS App', description: 'Multi-tenant roles/RBAC, API/SSO, billing tiers' },
  { id: 'mobile-app', label: 'Mobile App (iOS/Android)', description: 'iOS/Android targets, App Store deploys, push & offline' },
  { id: 'ui-ux', label: 'UI/UX Design', description: 'Figma deliverables, responsive breakpoints, design systems' },
];

function buildHighlightedSegments(
  sourceText,
  confirmedRequirements,
  unclearWording,
  contradictions = [],
  scopeCreep = []
) {
  if (!sourceText) return [];
  const lower = sourceText.toLowerCase();
  const spans = [];

  confirmedRequirements.forEach((item) => {
    if (!item.exactQuote || !isQuoteVerified(sourceText, item.exactQuote)) return;
    const idx = lower.indexOf(item.exactQuote.toLowerCase());
    if (idx !== -1) {
      spans.push({
        start: idx,
        end: idx + item.exactQuote.length,
        type: 'confirmed',
        id: item.id,
      });
    }
  });

  unclearWording.forEach((item) => {
    if (!item.exactQuote || !isQuoteVerified(sourceText, item.exactQuote)) return;
    const idx = lower.indexOf(item.exactQuote.toLowerCase());
    if (idx !== -1) {
      spans.push({
        start: idx,
        end: idx + item.exactQuote.length,
        type: 'unclear',
        id: item.id,
      });
    }
  });

  contradictions.forEach((item) => {
    [item.previous_quote, item.new_quote].forEach((q) => {
      if (!q || !isQuoteVerified(sourceText, q)) return;
      const idx = lower.indexOf(q.toLowerCase());
      if (idx !== -1) {
        spans.push({
          start: idx,
          end: idx + q.length,
          type: 'conflict',
          id: item.id,
        });
      }
    });
  });

  scopeCreep.forEach((item) => {
    if (!item.new_quote || !isQuoteVerified(sourceText, item.new_quote)) return;
    const idx = lower.indexOf(item.new_quote.toLowerCase());
    if (idx !== -1) {
      spans.push({
        start: idx,
        end: idx + item.new_quote.length,
        type: 'creep',
        id: item.id,
      });
    }
  });

  if (spans.length === 0) {
    return [{ text: sourceText, confirmedIds: [], unclearIds: [], conflictIds: [], creepIds: [] }];
  }

  const boundaries = Array.from(
    new Set([0, sourceText.length, ...spans.flatMap((s) => [s.start, s.end])])
  ).sort((a, b) => a - b);

  const segments = [];
  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const a = boundaries[i];
    const b = boundaries[i + 1];
    if (a === b) continue;
    const confirmedIds = spans
      .filter((s) => s.type === 'confirmed' && s.start <= a && s.end >= b)
      .map((s) => s.id);
    const unclearIds = spans
      .filter((s) => s.type === 'unclear' && s.start <= a && s.end >= b)
      .map((s) => s.id);
    const conflictIds = spans
      .filter((s) => s.type === 'conflict' && s.start <= a && s.end >= b)
      .map((s) => s.id);
    const creepIds = spans
      .filter((s) => s.type === 'creep' && s.start <= a && s.end >= b)
      .map((s) => s.id);
    segments.push({
      text: sourceText.slice(a, b),
      confirmedIds,
      unclearIds,
      conflictIds,
      creepIds,
    });
  }
  return segments;
}

export default function RequestConsole({
  presets,
  activePresetId,
  domainProfiles = DEFAULT_DOMAIN_PROFILES,
  domainProfile = 'general',
  brainInfo = null,
  inputText,
  analyzedText,
  isAnalyzing,
  errorMsg,
  confirmedRequirements,
  unclearWording,
  contradictions = [],
  scopeCreep = [],
  followUpText = '',
  isAnalyzingFollowUp = false,
  pulsedQuote,
  onSelectPreset,
  onSelectDomainProfile,
  onInputChange,
  onClear,
  onGenerate,
  onFollowUpChange,
  onAnalyzeFollowUp,
  onSelectEvidenceTab,
}) {
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [evidenceIsLarge, setEvidenceIsLarge] = useState(false);
  const quoteRefs = useRef({});
  const evidenceSurfaceRef = useRef(null);

  const segments = useMemo(
    () =>
      buildHighlightedSegments(
        analyzedText,
        confirmedRequirements,
        unclearWording,
        contradictions,
        scopeCreep
      ),
    [analyzedText, confirmedRequirements, unclearWording, contradictions, scopeCreep]
  );

  useEffect(() => {
    if (!pulsedQuote?.id) return;
    const el = quoteRefs.current[pulsedQuote.id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [pulsedQuote]);

  useEffect(() => {
    if (!analyzedText) {
      setEvidenceIsLarge(false);
      return undefined;
    }
    const raf = requestAnimationFrame(() => {
      const el = evidenceSurfaceRef.current;
      const renderedHeight = el ? el.scrollHeight : 0;
      const lineCount = analyzedText.split('\n').length;
      setEvidenceIsLarge(
        renderedHeight > 140 || analyzedText.length > 210 || lineCount > 4
      );
    });
    return () => cancelAnimationFrame(raf);
  }, [analyzedText, segments]);

  const registerRefs = (el, ids) => {
    if (!el) return;
    ids.forEach((id) => {
      quoteRefs.current[id] = el;
    });
  };

  return (
    <section className="left-scroll-col stack-col">
      {/* Sample Star + Collapsible Auto-Aligned Drawer */}
      <div className="sample-orbit-group">
        {/* Default State: Glowing Interactive Star Floating in Space */}
        <div className={`sample-star-row ${samplesOpen ? 'collapsed' : ''}`}>
          <div className="sample-star-sky">
            <button
              type="button"
              className="sample-star-beacon"
              aria-label="Open Sample Client Requests"
              aria-expanded={samplesOpen}
              onClick={() => {
                soundFx.playSelectChime();
                setSamplesOpen(true);
              }}
            >
              <span className="star-beacon-visual" aria-hidden="true">
                <svg className="star-orbit-svg" viewBox="0 0 76 76" width="68" height="68">
                  <defs>
                    <radialGradient id="sampleStarCore" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="45%" stopColor="#5eead4" />
                      <stop offset="100%" stopColor="#818cf8" stopOpacity="0.9" />
                    </radialGradient>
                    <path
                      id="sampleTextOrbitPath"
                      d="M 38, 38 m -28, 0 a 28,28 0 1,1 56,0 a 28,28 0 1,1 -56,0"
                    />
                  </defs>

                  {/* Rotating dual-arc orbital SAMPLES text wrapping cleanly around star */}
                  <g className="star-text-orbit-ring">
                    <text className="star-orbit-text">
                      <textPath href="#sampleTextOrbitPath" startOffset="25%" textAnchor="middle">
                        • SAMPLES •
                      </textPath>
                    </text>
                    <text className="star-orbit-text">
                      <textPath href="#sampleTextOrbitPath" startOffset="75%" textAnchor="middle">
                        • SAMPLES •
                      </textPath>
                    </text>
                  </g>

                  {/* Delicate inner orbital dashed halo */}
                  <circle
                    className="star-orbit-ring"
                    cx="38"
                    cy="38"
                    r="20"
                    fill="none"
                    stroke="rgba(94, 234, 212, 0.36)"
                    strokeWidth="1"
                    strokeDasharray="3 5"
                  />
                  {/* Center 4-point Pixel/Android starlight glyph */}
                  <path
                    className="star-glyph-core"
                    d="M38 22 C39.3 33.1 42.9 36.7 54 38 C42.9 39.3 39.3 42.9 38 54 C36.7 42.9 33.1 39.3 22 38 C33.1 36.7 36.7 33.1 38 22 Z"
                    fill="url(#sampleStarCore)"
                  />
                  {/* Micro companion stars */}
                  <circle cx="53" cy="23" r="1.4" fill="#c4b5fd" opacity="0.85" />
                  <circle cx="23" cy="52" r="1.1" fill="#5eead4" opacity="0.75" />
                </svg>
              </span>
            </button>
          </div>
        </div>

        {/* Expanded Sample Client Requests Drawer (blooms smoothly out from star) */}
        <div className={`samples-drawer ${samplesOpen ? 'open' : ''}`}>
          <div className="samples-drawer-inner">
            <div className="glass-panel sample-panel-card">
              <div className="panel-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Sparkles size={15} color="#2dd4bf" />
                  <h2 className="panel-title">Sample Client Requests</h2>
                </div>
                <button
                  type="button"
                  className="btn star-collapse-btn"
                  style={{ padding: '4px 9px', borderRadius: '999px' }}
                  aria-label="Fold back into star"
                  title="Fold back into star"
                  onClick={() => setSamplesOpen(false)}
                >
                  <Minimize2 size={12} color="#5eead4" />
                  <span style={{ fontSize: 10.5 }}>Back</span>
                </button>
              </div>

              <div className="preset-strip">
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      soundFx.playSelectChime();
                      onSelectPreset(preset);
                    }}
                    className={`preset-pill ${activePresetId === preset.id ? 'active' : ''}`}
                  >
                    <div className="preset-pill-title">{preset.label}</div>
                    <div className="preset-pill-sub">{preset.description}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Raw Client Input (smoothly aligns smaller when Sample Star or large Evidence opens) */}
      <div
        className={`glass-panel raw-request-panel ${
          samplesOpen ? 'compact' : 'expanded'
        } ${evidenceIsLarge ? 'evidence-compact' : ''}`}
      >
        <div className="panel-head">
          <h2 className="panel-title">Raw Client Request</h2>
          <span
            style={{
              fontSize: 11,
              color: 'var(--text-soft)',
              fontFamily: 'ui-monospace, monospace',
            }}
          >
            {inputText.length} chars
          </span>
        </div>

        <textarea
          className="request-textarea"
          value={inputText}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder="Paste a client email, WhatsApp message, discovery call notes, or project spec..."
          aria-label="Raw Client Request"
        />

        {errorMsg && (
          <div
            style={{
              marginTop: 8,
              padding: '8px 10px',
              borderRadius: 9,
              background: 'rgba(244, 63, 94, 0.14)',
              border: '1px solid rgba(244, 63, 94, 0.35)',
              color: '#fda4af',
              fontSize: 12,
            }}
          >
            {errorMsg}
          </div>
        )}

        <div className="domain-profile-bar" role="radiogroup" aria-label="Domain Pillar Profile">
          <div className="domain-bar-head">
            <span className="domain-bar-label">Domain Profile</span>
            {brainInfo && (
              <span
                className="ml-brain-badge"
                title={
                  brainInfo.classMargins && Object.keys(brainInfo.classMargins).length
                    ? `Avg Margins: ${Object.entries(brainInfo.classMargins)
                        .slice(0, 4)
                        .map(([k, v]) => `${k}:${Math.round(v * 100)}%`)
                        .join(' | ')}`
                    : 'Active-learning Hybrid ML Brain'
                }
              >
                <Cpu size={11} />
                <span>
                  {brainInfo.baseCorpusSize || 324} trained • +{brainInfo.learnedCount || 0} learned • {brainInfo.userCorrectionCount || 0} taught
                  {brainInfo.cvAccuracy ? ` • ${Math.round(brainInfo.cvAccuracy * 100)}% CV` : ''}
                </span>
              </span>
            )}
          </div>
          <div className="domain-pills-row">
            {(domainProfiles && domainProfiles.length ? domainProfiles : DEFAULT_DOMAIN_PROFILES).map((prof) => (
              <button
                key={prof.id}
                type="button"
                role="radio"
                aria-checked={domainProfile === prof.id}
                title={prof.description}
                className={`domain-pill ${domainProfile === prof.id ? 'active' : ''}`}
                onClick={() => {
                  soundFx.playSelectChime();
                  onSelectDomainProfile?.(prof.id);
                }}
              >
                {prof.label}
              </button>
            ))}
          </div>
        </div>

        <div className="row-between" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn"
            onClick={onClear}
            disabled={!inputText && !analyzedText}
          >
            <Trash2 size={14} />
            <span>Clear</span>
          </button>

          <button
            type="button"
            className={`btn btn-primary ${
              inputText.trim() && inputText.trim() !== (analyzedText || '').trim()
                ? 'btn-generate-pending'
                : ''
            }`}
            onClick={() => {
              soundFx.playButtonTap();
              onGenerate();
            }}
            disabled={!inputText.trim() || isAnalyzing}
          >
            {isAnalyzing ? (
              <>
                <Loader2 size={14} className="spin" />
                <span>Analyzing...</span>
              </>
            ) : (
              <>
                <Play size={13} fill="currentColor" />
                <span>Generate Brief</span>
              </>
            )}
          </button>
        </div>

        {Boolean(analyzedText && analyzedText.trim()) && (
          <div className="followup-module">
            {!followUpOpen ? (
              <button
                type="button"
                className="btn followup-toggle-btn"
                onClick={() => {
                  soundFx.playSelectChime();
                  setFollowUpOpen(true);
                }}
              >
                <MessageSquarePlus size={14} color="#ff6eb4" />
                <span>+ Append Client Follow-Up</span>
              </button>
            ) : (
              <div className="followup-composer">
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <MessageSquarePlus size={13} color="#ff6eb4" />
                    <span className="followup-title">Append Client Follow-Up Message</span>
                  </div>
                  <button
                    type="button"
                    className="mini-btn"
                    aria-label="Close follow-up input"
                    onClick={() => setFollowUpOpen(false)}
                  >
                    <X size={12} />
                  </button>
                </div>

                <textarea
                  className="request-textarea followup-textarea"
                  value={followUpText}
                  onChange={(e) => onFollowUpChange?.(e.target.value)}
                  placeholder="Paste the client's reply (e.g., budget changes, deadline shifts, removed features, or new requests)..."
                  aria-label="Client Follow-Up Message"
                />

                <div className="row-between" style={{ marginTop: 8 }}>
                  <span style={{ fontSize: 10.5, color: 'var(--text-soft)' }}>
                    Compares against active brief & flags conflicts verbatim
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!followUpText.trim() || isAnalyzingFollowUp}
                    onClick={() => {
                      soundFx.playButtonTap();
                      onAnalyzeFollowUp?.();
                    }}
                  >
                    {isAnalyzingFollowUp ? (
                      <>
                        <Loader2 size={13} className="spin" />
                        <span>Diffing...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={13} />
                        <span>Analyze Follow-Up Diff</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Evidence Highlight View (expands automatically & reclaims space when content is large) */}
      <div className={`glass-panel evidence-panel ${evidenceIsLarge ? 'evidence-dominant' : ''}`}>
        <div className="panel-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Eye size={15} color="#94a3b8" />
            <h2 className="panel-title">Evidence Highlight View</h2>
          </div>
          <div style={{ display: 'flex', gap: 10, fontSize: 11, fontWeight: 600 }}>
            <span style={{ color: '#34d399' }}>● Confirmed</span>
            <span style={{ color: '#fbbf24' }}>● Unclear</span>
          </div>
        </div>

        {!analyzedText ? (
          <div className="evidence-empty">
            Select a sample preset or paste a message and click <strong>Generate Brief</strong> to inspect verbatim highlighted evidence.
          </div>
        ) : (
          <div ref={evidenceSurfaceRef} className="evidence-surface">
            {segments.map((seg, idx) => {
              const allIds = [
                ...seg.confirmedIds,
                ...seg.unclearIds,
                ...seg.conflictIds,
                ...seg.creepIds,
              ];
              const isConfirmed = seg.confirmedIds.length > 0;
              const isUnclear = seg.unclearIds.length > 0;
              const isConflict = seg.conflictIds.length > 0;
              const isCreep = seg.creepIds.length > 0;
              if (!isConfirmed && !isUnclear && !isConflict && !isCreep) {
                return <span key={idx}>{seg.text}</span>;
              }
              const cls = isConflict
                ? 'hl-conflict'
                : isCreep
                ? 'hl-creep'
                : isConfirmed && isUnclear
                ? 'hl-both'
                : isUnclear
                ? 'hl-unclear'
                : 'hl-confirmed';
              const isPulsed = pulsedQuote?.id && allIds.includes(pulsedQuote.id);
              const pulseCls = isPulsed
                ? pulsedQuote.type === 'unclear' || pulsedQuote.type === 'conflict' || pulsedQuote.type === 'creep'
                  ? 'quote-pulse-unclear'
                  : 'quote-pulse-confirmed'
                : '';

              return (
                <mark
                  key={`${idx}-${allIds.join('-')}`}
                  ref={(el) => registerRefs(el, allIds)}
                  className={`${cls} ${pulseCls}`}
                  onClick={() =>
                    onSelectEvidenceTab(
                      isUnclear && !isConfirmed && !isConflict ? 'unclear' : 'confirmed'
                    )
                  }
                  title="Click to jump to this tab"
                >
                  {seg.text}
                </mark>
              );
            })}
          </div>
        )}

        <div style={{ marginTop: 9, fontSize: 11, color: 'var(--text-soft)' }}>
          Click any item on the right to trace and pulse its exact quote here.
        </div>
      </div>
    </section>
  );
}
