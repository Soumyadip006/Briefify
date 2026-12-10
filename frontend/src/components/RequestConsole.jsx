import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Loader2, Minimize2, Play, Sparkles, Trash2 } from 'lucide-react';
import { isQuoteVerified } from '../utils/briefHelpers';
import { soundFx } from '../utils/soundFx';

function buildHighlightedSegments(sourceText, confirmedRequirements, unclearWording) {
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

  if (spans.length === 0) {
    return [{ text: sourceText, confirmedIds: [], unclearIds: [] }];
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
    segments.push({
      text: sourceText.slice(a, b),
      confirmedIds,
      unclearIds,
    });
  }
  return segments;
}

export default function RequestConsole({
  presets,
  activePresetId,
  inputText,
  analyzedText,
  isAnalyzing,
  errorMsg,
  confirmedRequirements,
  unclearWording,
  pulsedQuote,
  onSelectPreset,
  onInputChange,
  onClear,
  onGenerate,
  onSelectEvidenceTab,
}) {
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [evidenceIsLarge, setEvidenceIsLarge] = useState(false);
  const quoteRefs = useRef({});
  const evidenceSurfaceRef = useRef(null);

  const segments = useMemo(
    () => buildHighlightedSegments(analyzedText, confirmedRequirements, unclearWording),
    [analyzedText, confirmedRequirements, unclearWording]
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
              onClick={() => setSamplesOpen(true)}
            >
              <span className="star-beacon-visual" aria-hidden="true">
                <svg className="star-orbit-svg" viewBox="0 0 56 56" width="52" height="52">
                  <defs>
                    <radialGradient id="sampleStarCore" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="45%" stopColor="#5eead4" />
                      <stop offset="100%" stopColor="#818cf8" stopOpacity="0.9" />
                    </radialGradient>
                  </defs>
                  {/* Delicate orbital dashed halo */}
                  <circle
                    className="star-orbit-ring"
                    cx="28"
                    cy="28"
                    r="21"
                    fill="none"
                    stroke="rgba(94, 234, 212, 0.34)"
                    strokeWidth="1"
                    strokeDasharray="3 5"
                  />
                  {/* Center 4-point Pixel/Android starlight glyph */}
                  <path
                    className="star-glyph-core"
                    d="M28 10 C29.4 22.2 33.8 26.6 46 28 C33.8 29.4 29.4 33.8 28 46 C26.6 33.8 22.2 29.4 10 28 C22.2 26.6 26.6 22.2 28 10 Z"
                    fill="url(#sampleStarCore)"
                  />
                  {/* Micro companion stars */}
                  <circle cx="45" cy="14" r="1.4" fill="#c4b5fd" opacity="0.85" />
                  <circle cx="12" cy="40" r="1.1" fill="#5eead4" opacity="0.75" />
                </svg>
              </span>
              <span className="star-beacon-hint">Samples</span>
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
                    onClick={() => onSelectPreset(preset)}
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
            className="btn btn-primary"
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
              const allIds = [...seg.confirmedIds, ...seg.unclearIds];
              const isConfirmed = seg.confirmedIds.length > 0;
              const isUnclear = seg.unclearIds.length > 0;
              if (!isConfirmed && !isUnclear) {
                return <span key={idx}>{seg.text}</span>;
              }
              const cls =
                isConfirmed && isUnclear
                  ? 'hl-both'
                  : isUnclear
                  ? 'hl-unclear'
                  : 'hl-confirmed';
              const isPulsed = pulsedQuote?.id && allIds.includes(pulsedQuote.id);
              const pulseCls = isPulsed
                ? pulsedQuote.type === 'unclear'
                  ? 'quote-pulse-unclear'
                  : 'quote-pulse-confirmed'
                : '';

              return (
                <mark
                  key={`${idx}-${allIds.join('-')}`}
                  ref={(el) => registerRefs(el, allIds)}
                  className={`${cls} ${pulseCls}`}
                  onClick={() => onSelectEvidenceTab(isUnclear && !isConfirmed ? 'unclear' : 'confirmed')}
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
