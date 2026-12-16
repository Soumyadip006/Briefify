import { useEffect, useRef, useState } from 'react';
import { soundFx } from '../utils/soundFx';

function shortestAngleDelta(fromDeg, toDeg) {
  const diff = (toDeg - fromDeg) % 360;
  return ((diff + 540) % 360) - 180;
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSectorPath(cx, cy, rInner, rOuter, startAngle, endAngle) {
  const p1 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p2 = polarToCartesian(cx, cy, rOuter, endAngle);
  const p3 = polarToCartesian(cx, cy, rInner, endAngle);
  const p4 = polarToCartesian(cx, cy, rInner, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export default function RadialWheelNav({
  tabs,
  activeSlot,
  onSelectSlot,
  projectTitle = '',
  resolvedCount = 0,
}) {
  const [hoveredId, setHoveredId] = useState(null);
  const [closingId, setClosingId] = useState(null);
  const [arcDeg, setArcDeg] = useState(null);
  const arcDegRef = useRef(null);
  const animFrameRef = useRef(null);
  const hideTimerRef = useRef(null);
  const wasHiddenRef = useRef(true);

  const cx = 230;
  const cy = 230;
  const rHub = 64;
  const rInner = 78;
  const rOuter = 198;
  const sliceAngle = 360 / tabs.length;
  const gapDeg = 4.6;
  const halfSpan = sliceAngle / 2 - gapDeg / 2;

  const hoveredIdx = tabs.findIndex((t) => t.id === hoveredId);
  const activeIdx = tabs.findIndex((t) => t.id === activeSlot);
  const targetIdx = hoveredIdx !== -1 ? hoveredIdx : activeIdx;
  const targetDeg = targetIdx !== -1 ? targetIdx * sliceAngle : null;

  // Glide inner hub indicator arc strictly along shortest angular path via rAF
  // (avoids CSS SVG transform: rotate(360deg) wrapping/back-spin in Chromium)
  useEffect(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    if (targetDeg === null) {
      hideTimerRef.current = setTimeout(() => {
        wasHiddenRef.current = true;
      }, 190);
      return () => {
        if (hideTimerRef.current) {
          clearTimeout(hideTimerRef.current);
          hideTimerRef.current = null;
        }
      };
    }

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    if (arcDegRef.current === null || wasHiddenRef.current) {
      wasHiddenRef.current = false;
      const snapped = ((targetDeg % 360) + 360) % 360;
      arcDegRef.current = snapped;
      setArcDeg(snapped);
      return undefined;
    }

    const startDeg = arcDegRef.current;
    const delta = shortestAngleDelta(startDeg, targetDeg);
    if (Math.abs(delta) < 0.05) {
      const normalized = ((targetDeg % 360) + 360) % 360;
      arcDegRef.current = normalized;
      setArcDeg(normalized);
      return undefined;
    }

    const durationMs = 210;
    const startTime = performance.now();

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = startDeg + delta * eased;
      arcDegRef.current = current;
      setArcDeg(current);

      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        const settled = ((targetDeg % 360) + 360) % 360;
        arcDegRef.current = settled;
        setArcDeg(settled);
        animFrameRef.current = null;
      }
    };

    animFrameRef.current = requestAnimationFrame(step);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [targetDeg]);

  const hoveredTab = hoveredIdx !== -1 ? tabs[hoveredIdx] : null;
  const activeTab = activeIdx !== -1 ? tabs[activeIdx] : null;
  const displayTab = hoveredTab || activeTab;
  const hasHighlight = displayTab !== null;
  const highlightColor = displayTab?.accent || '#2dd4bf';

  // Inner air-gap pointer arc sitting right between hub (53) and sectors (64)
  const rArc = (rHub + rInner) / 2;
  const arcHalf = 22;
  const arcStart = polarToCartesian(cx, cy, rArc, -arcHalf);
  const arcEnd = polarToCartesian(cx, cy, rArc, arcHalf);
  const innerPointerArc = `M ${arcStart.x.toFixed(2)} ${arcStart.y.toFixed(2)} A ${rArc} ${rArc} 0 0 1 ${arcEnd.x.toFixed(2)} ${arcEnd.y.toFixed(2)}`;

  const triggerSelect = (tabId) => {
    if (closingId) return;
    soundFx.playSelectChime();
    setClosingId(tabId);
    setTimeout(() => {
      setClosingId(null);
      onSelectSlot(tabId);
    }, 175);
  };

  return (
    <div className="radial-wheel-stage">
      <svg
        className="radial-wheel-svg"
        viewBox="0 0 460 460"
        role="tablist"
        aria-label="Brief Workspace Tabs"
      >
        <defs>
          <radialGradient id="wheelBaseGrad" cx="50%" cy="50%" r="50%">
            <stop offset="32%" stopColor="#161922" />
            <stop offset="100%" stopColor="#202532" />
          </radialGradient>
          {tabs.map((tab) => (
            <radialGradient
              key={`grad-${tab.id}`}
              id={`sliceGlow-${tab.id}`}
              cx="50%"
              cy="50%"
              r="50%"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="30%" stopColor={tab.accent} stopOpacity="0.28" />
              <stop offset="100%" stopColor={tab.accent} stopOpacity="0.86" />
            </radialGradient>
          ))}
        </defs>

        {/* Individual Separated Sectors with Crisp Gaps (exact video structure) */}
        {tabs.map((tab, idx) => {
          const centerAngle = idx * sliceAngle;
          const startAngle = centerAngle - halfSpan;
          const endAngle = centerAngle + halfSpan;
          const midAngle = centerAngle;

          const isHovered = hoveredId === tab.id;
          const isActive = activeSlot === tab.id;
          const isSelectedClose = closingId === tab.id;
          const lit = isHovered || isActive || isSelectedClose;

          // Outward radial unit vector for smooth video-style pop-out on hover
          const midRad = ((midAngle - 90) * Math.PI) / 180;
          const liftPx = lit ? 11 : 0;
          const liftX = (Math.cos(midRad) * liftPx).toFixed(2);
          const liftY = (Math.sin(midRad) * liftPx).toFixed(2);

          const labelPos = polarToCartesian(cx, cy, (rInner + rOuter) / 2 + 2, midAngle);
          const sectorPath = describeSectorPath(cx, cy, rInner, rOuter, startAngle, endAngle);
          const hitPath = describeSectorPath(cx, cy, rHub, rOuter + 14, centerAngle - sliceAngle / 2, centerAngle + sliceAngle / 2);

          const outerRimStart = polarToCartesian(cx, cy, rOuter, startAngle);
          const outerRimEnd = polarToCartesian(cx, cy, rOuter, endAngle);
          const outerRimPath = `M ${outerRimStart.x.toFixed(2)} ${outerRimStart.y.toFixed(2)} A ${rOuter} ${rOuter} 0 0 1 ${outerRimEnd.x.toFixed(2)} ${outerRimEnd.y.toFixed(2)}`;

          return (
            <g
              key={tab.id}
              className={closingId ? 'radial-sector-collapse' : 'radial-sector-fan'}
              style={{
                transformOrigin: `${cx}px ${cy}px`,
                animationDelay: closingId ? `${(tabs.length - 1 - idx) * 18}ms` : `${idx * 42}ms`,
              }}
            >
              {/* Invisible generous hit wedge so mouse stays latched cleanly even across gaps */}
              <g
                role="tab"
                aria-selected={isActive}
                tabIndex={0}
                className="radial-wedge"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => {
                  if (!closingId && hoveredId !== tab.id) {
                    setHoveredId(tab.id);
                    soundFx.playHoverTick(idx);
                  }
                }}
                onMouseLeave={() => {
                  if (!closingId) setHoveredId(null);
                }}
                onClick={() => triggerSelect(tab.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    triggerSelect(tab.id);
                  }
                }}
              >
                <path d={hitPath} fill="transparent" />

                {/* Floating Slice Body with Gap + Outward Radial Push Hover Animation */}
                <g
                  className="radial-slice-lift"
                  style={{
                    transform: `translate(${liftX}px, ${liftY}px)`,
                    filter: lit ? `drop-shadow(0 8px 18px ${tab.accent}55)` : 'none',
                  }}
                >
                  <path
                    d={sectorPath}
                    fill={lit ? `url(#sliceGlow-${tab.id})` : 'url(#wheelBaseGrad)'}
                    stroke={lit ? tab.accent : 'rgba(255, 255, 255, 0.13)'}
                    strokeWidth={lit ? '1.8' : '1.15'}
                    style={{ transition: 'stroke 0.18s ease, fill 0.18s ease' }}
                  />
                  {lit && (
                    <path
                      d={outerRimPath}
                      fill="none"
                      stroke="#ffffff"
                      strokeOpacity="0.65"
                      strokeWidth="2"
                      strokeLinecap="round"
                      style={{ pointerEvents: 'none' }}
                    />
                  )}

                  <text
                    x={labelPos.x}
                    y={labelPos.y - 8}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={lit ? '#ffffff' : '#d4d4d8'}
                    fontSize="13.5"
                    fontWeight="700"
                    style={{
                      pointerEvents: 'none',
                      letterSpacing: '-0.01em',
                      transition: 'fill 0.16s ease',
                    }}
                  >
                    {tab.shortName}
                  </text>
                  <text
                    x={labelPos.x}
                    y={labelPos.y + 12}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={lit ? '#ffffff' : tab.accent}
                    fontSize="12.5"
                    fontWeight="800"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    style={{
                      pointerEvents: 'none',
                      transition: 'fill 0.16s ease',
                    }}
                  >
                    {tab.wheelSub}
                  </text>
                </g>
              </g>
            </g>
          );
        })}

        {/* Gliding Inner Air-Gap Pointer Arc (rotates smoothly toward hovered slice) */}
        {arcDeg !== null && (
          <g
            className="sweep-wedge-layer"
            transform={`rotate(${arcDeg.toFixed(2)} ${cx} ${cy})`}
            style={{
              opacity: hasHighlight && !closingId ? 1 : 0,
            }}
          >
            <path
              d={innerPointerArc}
              fill="none"
              stroke={highlightColor}
              strokeWidth="3.5"
              strokeLinecap="round"
              style={{ filter: `drop-shadow(0 0 8px ${highlightColor})` }}
            />
          </g>
        )}

        {/* Crisp Central Hub Circle — pops in first at 0ms */}
        <g
          className={closingId ? 'radial-hub-exit' : 'radial-hub-core'}
          style={{ transformOrigin: `${cx}px ${cy}px` }}
        >
          <circle
            cx={cx}
            cy={cy}
            r={rHub}
            fill="#0e1015"
            stroke={hasHighlight ? highlightColor : 'rgba(255, 255, 255, 0.2)'}
            strokeWidth={hasHighlight ? '2' : '1.4'}
            style={{ transition: 'stroke 0.2s ease' }}
          />

          {displayTab ? (
            <>
              <text
                x={cx}
                y={cy - 20}
                textAnchor="middle"
                fill={highlightColor}
                fontSize="11"
                fontWeight="800"
                letterSpacing="0.1em"
                style={{ pointerEvents: 'none', textTransform: 'uppercase' }}
              >
                TAB {displayTab.idx}
              </text>
              <text
                x={cx}
                y={cy + 3}
                textAnchor="middle"
                fill="#ffffff"
                fontSize="16"
                fontWeight="800"
                style={{ pointerEvents: 'none' }}
              >
                {displayTab.shortName}
              </text>
              <text
                x={cx}
                y={cy + 24}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="11.5"
                fontWeight="600"
                style={{ pointerEvents: 'none' }}
              >
                Click to open →
              </text>
            </>
          ) : (
            <>
              {/* Clean Center Hub Emblem (video-style neutral core, no percentage!) */}
              <circle
                cx={cx}
                cy={cy - 12}
                r="13"
                fill="none"
                stroke="#2dd4bf"
                strokeWidth="2"
                opacity="0.85"
                style={{ pointerEvents: 'none' }}
              />
              <circle
                cx={cx}
                cy={cy - 12}
                r="4.2"
                fill="#2dd4bf"
                style={{ pointerEvents: 'none' }}
              />
              <text
                x={cx}
                y={cy + 16}
                textAnchor="middle"
                fill="#f1f5f9"
                fontSize="14"
                fontWeight="800"
                letterSpacing="0.04em"
                style={{ pointerEvents: 'none' }}
              >
                Briefify
              </text>
              <text
                x={cx}
                y={cy + 33}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="10.5"
                fontWeight="600"
                style={{ pointerEvents: 'none' }}
              >
                {resolvedCount > 0
                  ? `${resolvedCount} resolved`
                  : projectTitle
                  ? projectTitle.slice(0, 14)
                  : 'Hover a tab'}
              </text>
            </>
          )}
        </g>
      </svg>
    </div>
  );
}
