import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import RequestConsole from './components/RequestConsole';
import BriefWorkspace from './components/BriefWorkspace';
import SpaceBackdrop from './components/SpaceBackdrop';
import BriefiFyLogo3D from './components/BriefiFyLogo3D';
import RocketLaunchIntro from './components/RocketLaunchIntro';
import {
  SIX_PILLARS,
  calculateClarityScore,
  formatClientQuestions,
  formatFullBrief,
  isQuoteVerified,
  nextLocalId,
} from './utils/briefHelpers';
import { soundFx } from './utils/soundFx';

export default function App() {
  const [presets, setPresets] = useState([]);
  const [activePresetId, setActivePresetId] = useState(null);
  const [inputText, setInputText] = useState('');
  const [analyzedText, setAnalyzedText] = useState('');
  const [wheelPowerOn, setWheelPowerOn] = useState(false);
  const [activeSlot, setActiveSlot] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pulsedQuote, setPulsedQuote] = useState(null);
  const [toast, setToast] = useState('');
  const [introDone, setIntroDone] = useState(false);

  const [brief, setBrief] = useState({
    confirmedRequirements: [],
    unclearWording: [],
    missingDecisions: [],
    deliverables: [],
    clientQuestions: [],
    detectedTone: 'whatsapp',
    engine: 'hybrid-ml',
  });

  const pulseTimerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = (msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2500);
  };

  const triggerPulse = (id, type) => {
    setPulsedQuote(null);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    requestAnimationFrame(() => {
      setPulsedQuote({ id, type });
      pulseTimerRef.current = setTimeout(() => setPulsedQuote(null), 2200);
    });
  };

  const runAnalysis = async (text, isPreset = false) => {
    const trimmed = (text || '').trim();
    setErrorMsg('');
    if (!trimmed) {
      setAnalyzedText('');
      setBrief({
        confirmedRequirements: [],
        unclearWording: [],
        missingDecisions: [],
        deliverables: [],
        clientQuestions: [],
        detectedTone: 'whatsapp',
        engine: 'hybrid-ml',
      });
      return;
    }

    setIsAnalyzing(true);
    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          useMl: true,
          isPreset,
          autoLearn: true,
        }),
      });
      const data = await resp.json();
      setAnalyzedText(text);
      setBrief(data.brief);
      if (data.warning) setErrorMsg(data.warning);
    } catch (err) {
      setErrorMsg(`Analysis failed: ${err.message}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/presets');
        const data = await res.json();
        if (cancelled) return;
        const loadedPresets = data.presets || [];
        setPresets(loadedPresets);
        if (loadedPresets.length > 0) {
          setActivePresetId(loadedPresets[0].id);
          setInputText(loadedPresets[0].text);
          await runAnalysis(loadedPresets[0].text, true);
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(`Could not load presets: ${err.message}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const verifiedConfirmed = useMemo(
    () =>
      brief.confirmedRequirements.filter(
        (item) => item.isManual || item.isResolved || isQuoteVerified(analyzedText, item.exactQuote)
      ),
    [brief.confirmedRequirements, analyzedText]
  );

  const verifiedUnclear = useMemo(
    () =>
      brief.unclearWording.filter(
        (item) => item.isManual || isQuoteVerified(analyzedText, item.exactQuote)
      ),
    [brief.unclearWording, analyzedText]
  );

  const clarity = useMemo(
    () =>
      calculateClarityScore({
        confirmedCount: verifiedConfirmed.length,
        unclearCount: verifiedUnclear.length,
        missingCount: brief.missingDecisions.length,
      }),
    [verifiedConfirmed.length, verifiedUnclear.length, brief.missingDecisions.length]
  );

  const copyToClipboard = async (text, msg) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showToast(msg);
  };

  const teachInBackground = (examples) => {
    fetch('/api/learn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ examples }),
    }).catch(() => {});
  };

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setInputText(preset.text);
    setPulsedQuote(null);
    runAnalysis(preset.text, true);
  };

  const handleInputChange = (val) => {
    setInputText(val);
    const match = presets.find((p) => p.text === val);
    setActivePresetId(match ? match.id : null);
  };

  const handleClear = () => {
    setInputText('');
    setActivePresetId(null);
    setPulsedQuote(null);
    runAnalysis('', true);
  };

  // CRUD + Resolve Handlers
  const handleAddConfirmed = (label) => {
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: [
        ...prev.confirmedRequirements,
        { id: nextLocalId('conf'), label, exactQuote: null, isManual: true },
      ],
    }));
  };

  const handleEditConfirmed = (id, label) => {
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: prev.confirmedRequirements.map((x) =>
        x.id === id ? { ...x, label } : x
      ),
    }));
  };

  const handleDeleteConfirmed = (id) => {
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: prev.confirmedRequirements.filter((x) => x.id !== id),
    }));
  };

  const handleAddUnclear = (text) => {
    const matched = isQuoteVerified(analyzedText, text) ? text : null;
    const uId = nextLocalId('unc');
    const qText = matched
      ? `Could you clarify what you mean by "${matched}"?`
      : `Could you clarify: ${text}?`;
    setBrief((prev) => ({
      ...prev,
      unclearWording: [
        ...prev.unclearWording,
        {
          id: uId,
          exactQuote: matched,
          reason: matched ? 'Flagged manually for clarification.' : text,
          question: qText,
          category: 'Manual',
          isManual: !matched,
        },
      ],
      clientQuestions: [
        ...prev.clientQuestions,
        {
          id: nextLocalId('q'),
          text: qText,
          sourceType: 'unclear',
          sourceId: uId,
          badge: matched ? `Unclear: "${matched}"` : 'Unclear: Manual',
        },
      ],
    }));
  };

  const handleEditUnclear = (id, reason) => {
    setBrief((prev) => ({
      ...prev,
      unclearWording: prev.unclearWording.map((x) => (x.id === id ? { ...x, reason } : x)),
    }));
  };

  const handleDeleteUnclear = (id) => {
    setBrief((prev) => ({
      ...prev,
      unclearWording: prev.unclearWording.filter((x) => x.id !== id),
      clientQuestions: prev.clientQuestions.filter((q) => q.sourceId !== id),
    }));
  };

  const handleResolveUnclear = (id, answer) => {
    const target = brief.unclearWording.find((u) => u.id === id);
    if (!target) return;
    const confId = nextLocalId('conf');
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: [
        ...prev.confirmedRequirements,
        {
          id: confId,
          label: target.exactQuote ? `Clarified "${target.exactQuote}": ${answer}` : answer,
          exactQuote: target.exactQuote || null,
          isResolved: true,
        },
      ],
      unclearWording: prev.unclearWording.filter((u) => u.id !== id),
      deliverables: [
        ...prev.deliverables,
        {
          id: nextLocalId('del'),
          text: target.exactQuote ? `${answer} (clarifies "${target.exactQuote}")` : answer,
          done: false,
          sourceConfirmedId: confId,
        },
      ],
      clientQuestions: prev.clientQuestions.filter((q) => q.sourceId !== id),
    }));
    showToast('Resolved & promoted to Confirmed Facts');
  };

  const handleAddMissing = (pillarName, reason) => {
    const meta = SIX_PILLARS.find((p) => p.name === pillarName);
    const mId = nextLocalId('miss');
    const qText = meta?.defaultQuestion || `Please clarify ${pillarName}: ${reason}`;
    setBrief((prev) => ({
      ...prev,
      missingDecisions: [
        ...prev.missingDecisions,
        { id: mId, pillar: pillarName, pillarId: meta?.id || 'custom', reason, question: qText },
      ],
      clientQuestions: [
        ...prev.clientQuestions,
        { id: nextLocalId('q'), text: qText, sourceType: 'missing', sourceId: mId, badge: `Missing: ${pillarName}` },
      ],
    }));
  };

  const handleEditMissing = (id, reason) => {
    setBrief((prev) => ({
      ...prev,
      missingDecisions: prev.missingDecisions.map((x) => (x.id === id ? { ...x, reason } : x)),
    }));
  };

  const handleDeleteMissing = (id) => {
    setBrief((prev) => ({
      ...prev,
      missingDecisions: prev.missingDecisions.filter((x) => x.id !== id),
      clientQuestions: prev.clientQuestions.filter((q) => q.sourceId !== id),
    }));
  };

  const handleResolveMissing = (id, answer) => {
    const target = brief.missingDecisions.find((m) => m.id === id);
    if (!target) return;
    const confId = nextLocalId('conf');
    setBrief((prev) => {
      const remainingMissing = prev.missingDecisions.filter((m) => m.id !== id);
      const shouldStripTbd = remainingMissing.length === 0 && prev.unclearWording.length === 0;
      const updatedDeliverables = prev.deliverables.map((d) =>
        shouldStripTbd ? { ...d, text: d.text.replace(/\s*\[Scope TBD\]/g, '').trim() } : d
      );
      return {
        ...prev,
        confirmedRequirements: [
          ...prev.confirmedRequirements,
          { id: confId, label: `${target.pillar}: ${answer}`, exactQuote: null, isResolved: true },
        ],
        missingDecisions: remainingMissing,
        deliverables: [
          ...updatedDeliverables,
          { id: nextLocalId('del'), text: `${target.pillar}: ${answer}`, done: false, sourceConfirmedId: confId },
        ],
        clientQuestions: prev.clientQuestions.filter((q) => q.sourceId !== id),
      };
    });
    if (target.pillarId && target.pillarId !== 'custom') {
      teachInBackground([{ text: answer, label: target.pillarId, source: 'resolve-feedback' }]);
    }
    showToast(`Resolved ${target.pillar} & promoted to Brief`);
  };

  const handleToggleDeliverable = (id) => {
    setBrief((prev) => ({
      ...prev,
      deliverables: prev.deliverables.map((d) => (d.id === id ? { ...d, done: !d.done } : d)),
    }));
  };

  const handleAddDeliverable = (text) => {
    setBrief((prev) => ({
      ...prev,
      deliverables: [...prev.deliverables, { id: nextLocalId('del'), text, done: false }],
    }));
  };

  const handleEditDeliverable = (id, text) => {
    setBrief((prev) => ({
      ...prev,
      deliverables: prev.deliverables.map((d) => (d.id === id ? { ...d, text } : d)),
    }));
  };

  const handleDeleteDeliverable = (id) => {
    setBrief((prev) => ({
      ...prev,
      deliverables: prev.deliverables.filter((d) => d.id !== id),
    }));
  };

  const handleAddQuestion = (text) => {
    setBrief((prev) => ({
      ...prev,
      clientQuestions: [
        ...prev.clientQuestions,
        { id: nextLocalId('q'), text, sourceType: 'custom', sourceId: null, badge: 'Custom' },
      ],
    }));
  };

  const handleEditQuestion = (id, text) => {
    setBrief((prev) => ({
      ...prev,
      clientQuestions: prev.clientQuestions.map((q) => (q.id === id ? { ...q, text } : q)),
    }));
  };

  const handleDeleteQuestion = (id) => {
    setBrief((prev) => ({
      ...prev,
      clientQuestions: prev.clientQuestions.filter((q) => q.id !== id),
    }));
  };

  return (
    <>
      <SpaceBackdrop />
      {!introDone ? (
        <RocketLaunchIntro onComplete={() => setIntroDone(true)} />
      ) : (
        <div className="app-shell entering-cosmos">
        <header className="top-header">
          <div className="top-header-inner">
            <div className="brand-wrap">
              <BriefiFyLogo3D />
              <div className="brand-title-block">
                <h1 className="brand-name-gta" aria-label="Briefify">
                  <span className="gta-word-main">Briefi</span>
                  <span className="gta-word-vice">fy</span>
                </h1>
                <p className="brand-tagline">Quote-verified project brief studio</p>
              </div>
            </div>
          </div>
        </header>

        <main className="workspace-grid">
          <RequestConsole
            presets={presets}
            activePresetId={activePresetId}
            inputText={inputText}
            analyzedText={analyzedText}
            isAnalyzing={isAnalyzing}
            errorMsg={errorMsg}
            confirmedRequirements={verifiedConfirmed}
            unclearWording={verifiedUnclear}
            pulsedQuote={pulsedQuote}
            onSelectPreset={handleSelectPreset}
            onInputChange={handleInputChange}
            onClear={handleClear}
            onGenerate={() => runAnalysis(inputText, false)}
            onSelectEvidenceTab={(slot) => {
              setWheelPowerOn(true);
              setActiveSlot(slot);
            }}
          />

          <BriefWorkspace
            clarity={clarity}
            analyzedText={analyzedText}
            wheelPowerOn={wheelPowerOn}
            onTogglePower={(next) => {
              setWheelPowerOn(next);
              if (!next) setActiveSlot(null);
            }}
            activeSlot={activeSlot}
            onChangeSlot={setActiveSlot}
            confirmedRequirements={verifiedConfirmed}
            unclearWording={verifiedUnclear}
            missingDecisions={brief.missingDecisions}
            deliverables={brief.deliverables}
            clientQuestions={brief.clientQuestions}
            onTraceQuote={triggerPulse}
            onCopyBrief={() =>
              copyToClipboard(
                formatFullBrief({
                  clarity,
                  confirmedRequirements: verifiedConfirmed,
                  unclearWording: verifiedUnclear,
                  missingDecisions: brief.missingDecisions,
                  deliverables: brief.deliverables,
                  clientQuestions: brief.clientQuestions,
                }),
                'Copied Full Brief to clipboard'
              )
            }
            onCopyQuestions={() =>
              copyToClipboard(
                formatClientQuestions(brief.clientQuestions, brief.detectedTone || 'whatsapp'),
                'Copied Client Questions to clipboard'
              )
            }
            onAddConfirmed={handleAddConfirmed}
            onEditConfirmed={handleEditConfirmed}
            onDeleteConfirmed={handleDeleteConfirmed}
            onAddUnclear={handleAddUnclear}
            onEditUnclear={handleEditUnclear}
            onDeleteUnclear={handleDeleteUnclear}
            onResolveUnclear={handleResolveUnclear}
            onAddMissing={handleAddMissing}
            onEditMissing={handleEditMissing}
            onDeleteMissing={handleDeleteMissing}
            onResolveMissing={handleResolveMissing}
            onToggleDeliverable={handleToggleDeliverable}
            onAddDeliverable={handleAddDeliverable}
            onEditDeliverable={handleEditDeliverable}
            onDeleteDeliverable={handleDeleteDeliverable}
            onAddQuestion={handleAddQuestion}
            onEditQuestion={handleEditQuestion}
            onDeleteQuestion={handleDeleteQuestion}
          />
        </main>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={15} color="#34d399" />
          <span>{toast}</span>
        </div>
      )}
    </>
  );
}
