import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, User } from 'lucide-react';
import RequestConsole from './components/RequestConsole';
import BriefWorkspace from './components/BriefWorkspace';
import AuthModal, { getUserInitials } from './components/AuthModal';
import SpaceBackdrop from './components/SpaceBackdrop';
import BriefiFyLogo3D from './components/BriefiFyLogo3D';
import RocketLaunchIntro from './components/RocketLaunchIntro';
import {
  SIX_PILLARS,
  calculateClarityScore,
  downloadMarkdownFile,
  formatClientQuestions,
  formatFullBrief,
  formatSignOffHtml,
  formatSignOffMarkdown,
  isQuoteVerified,
  nextLocalId,
  printSignOffHtml,
  slugifyFilename,
} from './utils/briefHelpers';
import { soundFx } from './utils/soundFx';

const ACTIVE_PROJECT_STORAGE_KEY = 'briefify_active_project_id';

const DOMAIN_PILLAR_TO_ML_CLASS = {
  'saas-roles': 'features-functionality',
  'saas-billing-api': 'features-functionality',
  'mobile-platforms': 'features-functionality',
  'mobile-store-deploy': 'definition-of-done',
  'mobile-offline-push': 'features-functionality',
  'ux-figma': 'features-functionality',
  'ux-breakpoints': 'features-functionality',
  'ux-revisions': 'definition-of-done',
};

function formatShortTimestamp(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso).slice(0, 16);
  }
}

function isDistinctRequest(prevRaw, nextRaw) {
  const normA = (prevRaw || '').trim().replace(/\s+/g, ' ');
  const normB = (nextRaw || '').trim().replace(/\s+/g, ' ');
  if (!normA || !normB) return Boolean(normB);
  if (normA === normB) return false;
  if (normB.includes(normA) || normA.includes(normB)) return false;
  const wordsA = new Set(normA.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
  const wordsB = new Set(normB.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
  if (wordsA.size === 0 || wordsB.size === 0) return true;
  let overlap = 0;
  wordsB.forEach((w) => {
    if (wordsA.has(w)) overlap += 1;
  });
  return overlap / Math.max(wordsA.size, wordsB.size) < 0.45;
}

export default function App() {
  const [presets, setPresets] = useState([]);
  const [activePresetId, setActivePresetId] = useState(null);
  const [inputText, setInputText] = useState('');
  const [analyzedText, setAnalyzedText] = useState('');
  const [activeSlot, setActiveSlot] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pulsedQuote, setPulsedQuote] = useState(null);
  const [toast, setToast] = useState('');
  const [introDone, setIntroDone] = useState(false);

  const [projects, setProjects] = useState([]);
  const [currentProjectId, setCurrentProjectId] = useState(null);
  const [currentProjectTitle, setCurrentProjectTitle] = useState('');
  const [domainProfiles, setDomainProfiles] = useState([]);
  const [domainProfile, setDomainProfile] = useState('general');
  const [brainInfo, setBrainInfo] = useState(null);
  const [resolvedHistory, setResolvedHistory] = useState([]);
  const [followUpText, setFollowUpText] = useState('');
  const [isAnalyzingFollowUp, setIsAnalyzingFollowUp] = useState(false);
  const [contradictions, setContradictions] = useState([]);
  const [scopeCreep, setScopeCreep] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [savedSearchQuery, setSavedSearchQuery] = useState('');
  const [searchedProjects, setSearchedProjects] = useState(null);
  const [saveStatus, setSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved'
  const [titleDraft, setTitleDraft] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [demoCredentials, setDemoCredentials] = useState({
    email: 'supernova123@briefify.app',
    password: 'Obscura',
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);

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
  const saveTimerRef = useRef(null);
  const csrfTokenRef = useRef('');
  const hasDirtyWorkRef = useRef(false);
  const suppressAutoSaveRef = useRef(false);

  const refreshCsrfToken = async () => {
    try {
      const res = await fetch('/api/presets');
      const tok = res.headers.get('X-Briefify-CSRF');
      if (tok) csrfTokenRef.current = tok;
      return tok || '';
    } catch {
      return '';
    }
  };

  const secureFetch = async (url, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    const needsCsrf = method === 'POST' || method === 'DELETE' || method === 'PUT';
    if (needsCsrf && !csrfTokenRef.current) {
      await refreshCsrfToken();
    }
    const buildInit = () => {
      const hdrs = { ...(options.headers || {}) };
      if (csrfTokenRef.current) hdrs['X-Briefify-CSRF'] = csrfTokenRef.current;
      return {
        ...options,
        credentials: options.credentials || 'same-origin',
        headers: hdrs,
      };
    };
    let resp = await fetch(url, buildInit());
    if (needsCsrf && resp.status === 403) {
      const fresh = await refreshCsrfToken();
      if (fresh) resp = await fetch(url, buildInit());
    }
    return resp;
  };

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

  const runAnalysis = async (
    text,
    isPreset = false,
    shouldPersist = false,
    profileOverride = null,
    forceNewProject = false
  ) => {
    const activeProfile = profileOverride || domainProfile || 'general';
    const trimmed = (text || '').trim();
    setErrorMsg('');
    if (!trimmed) {
      clearTimeout(saveTimerRef.current);
      setCurrentProjectId(null);
      setCurrentProjectTitle('');
      setTitleDraft('');
      setSaveStatus('idle');
      setAnalyzedText('');
      setResolvedHistory([]);
      setContradictions([]);
      setScopeCreep([]);
      setBrief({
        confirmedRequirements: [],
        unclearWording: [],
        missingDecisions: [],
        deliverables: [],
        clientQuestions: [],
        detectedTone: 'whatsapp',
        domainProfile: activeProfile,
        engine: 'hybrid-ml',
      });
      return;
    }

    const startNewProject =
      shouldPersist && (forceNewProject || isDistinctRequest(analyzedText, text));
    if (startNewProject) {
      clearTimeout(saveTimerRef.current);
      hasDirtyWorkRef.current = false;
    }

    setIsAnalyzing(true);
    try {
      const resp = await secureFetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          useMl: true,
          isPreset,
          autoLearn: true,
          domainProfile: activeProfile,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      if (startNewProject) {
        setCurrentProjectId(null);
        setCurrentProjectTitle('');
        setTitleDraft('');
        setSaveStatus('idle');
        try {
          localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
        } catch {
          // ignore storage failure
        }
      }
      if (!shouldPersist) suppressAutoSaveRef.current = true;
      else hasDirtyWorkRef.current = true;
      setAnalyzedText(text);
      if (text !== analyzedText || startNewProject) {
        setResolvedHistory([]);
        setContradictions([]);
        setScopeCreep([]);
      }
      setBrief(data.brief);
      if (data.brain) setBrainInfo(data.brain);
      if (data.warning) setErrorMsg(data.warning);
    } catch (err) {
      setErrorMsg(`Analysis failed: ${err.message}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const applyLoadedProject = (proj) => {
    if (!proj) return;
    suppressAutoSaveRef.current = true;
    hasDirtyWorkRef.current = false;
    setCurrentProjectId(proj.id);
    setCurrentProjectTitle(proj.title || '');
    setTitleDraft(proj.title || '');
    setDomainProfile(proj.domainProfile || 'general');
    setInputText(proj.raw_text || '');
    setAnalyzedText(proj.analyzed_text || '');
    setResolvedHistory(Array.isArray(proj.resolvedHistory) ? proj.resolvedHistory : []);
    setContradictions(Array.isArray(proj.contradictions) ? proj.contradictions : []);
    setScopeCreep(Array.isArray(proj.scopeCreep) ? proj.scopeCreep : []);
    setFollowUpText('');
    setBrief({
      confirmedRequirements: proj.confirmedRequirements || [],
      unclearWording: proj.unclearWording || [],
      missingDecisions: proj.missingDecisions || [],
      deliverables: proj.deliverables || [],
      clientQuestions: proj.clientQuestions || [],
      detectedTone: proj.client_tone || 'whatsapp',
      domainProfile: proj.domainProfile || 'general',
      engine: proj.engine || 'hybrid-ml',
    });
    const matchedPreset = presets.find((p) => p.text === (proj.raw_text || ''));
    setActivePresetId(matchedPreset ? matchedPreset.id : null);
    try {
      localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, proj.id);
    } catch {
      // ignore storage failure
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [presetsRes, projectsRes, authRes] = await Promise.all([
          fetch('/api/presets'),
          fetch('/api/projects'),
          fetch('/api/auth/me'),
        ]);
        const initialCsrf = presetsRes.headers.get('X-Briefify-CSRF');
        if (initialCsrf) csrfTokenRef.current = initialCsrf;
        const presetsData = await presetsRes.json();
        const projectsData = projectsRes.ok ? await projectsRes.json() : { projects: [] };
        const authData = authRes.ok ? await authRes.json() : { user: null };
        if (cancelled) return;

        setCurrentUser(authData.user || null);
        if (authData.demoCredentials) setDemoCredentials(authData.demoCredentials);

        const loadedPresets = presetsData.presets || [];
        const savedList = projectsData.projects || [];
        setPresets(loadedPresets);
        if (Array.isArray(presetsData.domainProfiles)) setDomainProfiles(presetsData.domainProfiles);
        if (presetsData.brain) setBrainInfo(presetsData.brain);
        setProjects(savedList);

        let restored = false;
        let lastActiveId = null;
        try {
          lastActiveId = localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY);
        } catch {
          lastActiveId = null;
        }

        const targetId =
          lastActiveId && savedList.some((p) => p.id === lastActiveId)
            ? lastActiveId
            : savedList[0]?.id || null;

        if (targetId) {
          const detailRes = await fetch(`/api/projects/${encodeURIComponent(targetId)}`);
          if (!cancelled && detailRes.ok) {
            const detailData = await detailRes.json();
            if (detailData.project) {
              applyLoadedProject(detailData.project);
              restored = true;
            }
          }
        }

        if (!restored && loadedPresets.length > 0) {
          suppressAutoSaveRef.current = true;
          setActivePresetId(loadedPresets[0].id);
          setInputText(loadedPresets[0].text);
          await runAnalysis(loadedPresets[0].text, true, false);
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(`Could not load workspace data: ${err.message}`);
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

  const submitActiveLearning = (examples, toastMsg = null, fallbackMsg = null) => {
    secureFetch('/api/learn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ examples }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.brain) {
          setBrainInfo(data.brain);
          if (data.brain.added > 0 && toastMsg) showToast(toastMsg);
          else if (fallbackMsg) showToast(fallbackMsg);
        }
      })
      .catch(() => {});
  };

  const persistCurrentProject = async (titleOverride = null) => {
    setSaveStatus('saving');
    try {
      const resp = await secureFetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: currentProjectId,
          title: titleOverride !== null ? titleOverride : currentProjectTitle,
          raw_text: inputText,
          analyzed_text: analyzedText,
          client_tone: brief.detectedTone || 'whatsapp',
          domainProfile,
          readiness_score: clarity.score,
          confirmedRequirements: brief.confirmedRequirements,
          unclearWording: brief.unclearWording,
          missingDecisions: brief.missingDecisions,
          deliverables: brief.deliverables,
          clientQuestions: brief.clientQuestions,
          contradictions,
          scopeCreep,
          resolvedHistory,
          engine: brief.engine || 'hybrid-ml',
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (data.project) {
        setCurrentProjectId(data.project.id);
        setCurrentProjectTitle(data.project.title);
        setTitleDraft(data.project.title);
        try {
          localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, data.project.id);
        } catch {
          // ignore storage failure
        }
      }
      if (Array.isArray(data.projects)) {
        setProjects(data.projects);
      }
      setSaveStatus('saved');
    } catch {
      setSaveStatus('idle');
    }
  };

  // Debounced auto-save after any explicit analysis, inline edit, or resolution
  useEffect(() => {
    if (suppressAutoSaveRef.current) {
      suppressAutoSaveRef.current = false;
      return undefined;
    }
    if (!hasDirtyWorkRef.current) return undefined;
    const hasContent =
      Boolean((analyzedText || '').trim()) ||
      brief.confirmedRequirements.length > 0 ||
      brief.unclearWording.length > 0 ||
      brief.missingDecisions.length > 0 ||
      brief.deliverables.length > 0;
    if (!hasContent) return undefined;

    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      persistCurrentProject();
    }, 450);

    return () => clearTimeout(saveTimerRef.current);
  }, [analyzedText, brief, contradictions, scopeCreep, resolvedHistory, clarity.score, currentProjectTitle]);

  useEffect(() => {
    const trimmedQuery = savedSearchQuery.trim();
    if (!trimmedQuery) {
      setSearchedProjects(null);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/projects?q=${encodeURIComponent(trimmedQuery)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        setSearchedProjects(Array.isArray(data.projects) ? data.projects : []);
      } catch {
        // ignore abort or transient network error
      }
    }, 160);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [savedSearchQuery, projects]);

  const reloadAccountWorkspace = async (nextUser, toastMessage) => {
    clearTimeout(saveTimerRef.current);
    suppressAutoSaveRef.current = true;
    hasDirtyWorkRef.current = false;
    setCurrentUser(nextUser || null);
    setSavedSearchQuery('');
    setSearchedProjects(null);
    setDrawerOpen(false);
    try {
      localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    } catch {
      // ignore
    }
    const listRes = await fetch('/api/projects');
    const listData = listRes.ok ? await listRes.json() : { projects: [] };
    const savedList = listData.projects || [];
    setProjects(savedList);
    if (savedList.length > 0) {
      const detailRes = await fetch(`/api/projects/${encodeURIComponent(savedList[0].id)}`);
      if (detailRes.ok) {
        const detailData = await detailRes.json();
        if (detailData.project) {
          applyLoadedProject(detailData.project);
          if (toastMessage) showToast(toastMessage);
          return;
        }
      }
    }
    handleNewBrief();
    if (toastMessage) showToast(toastMessage);
  };

  const handleAuthRequest = async (mode, creds) => {
    const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const resp = await secureFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creds),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    await reloadAccountWorkspace(
      data.user,
      `Signed in as ${data.user?.displayName || data.user?.email}`
    );
  };

  const handleLogout = async () => {
    await secureFetch('/api/auth/logout', { method: 'POST' });
    await reloadAccountWorkspace(null, 'Signed out cleanly');
  };

  const handleSelectProject = async (projectId) => {
    if (!projectId) return;
    try {
      const resp = await fetch(`/api/projects/${encodeURIComponent(projectId)}`);
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.project) {
        applyLoadedProject(data.project);
        setDrawerOpen(false);
        showToast(`Loaded "${data.project.title}"`);
      }
    } catch (err) {
      showToast(`Could not load brief: ${err.message}`);
    }
  };

  const handleNewBrief = () => {
    clearTimeout(saveTimerRef.current);
    suppressAutoSaveRef.current = true;
    hasDirtyWorkRef.current = false;
    setCurrentProjectId(null);
    setCurrentProjectTitle('');
    setTitleDraft('');
    setActivePresetId(null);
    setInputText('');
    setAnalyzedText('');
    setFollowUpText('');
    setResolvedHistory([]);
    setContradictions([]);
    setScopeCreep([]);
    setPulsedQuote(null);
    setSaveStatus('idle');
    setDrawerOpen(false);
    setBrief({
      confirmedRequirements: [],
      unclearWording: [],
      missingDecisions: [],
      deliverables: [],
      clientQuestions: [],
      detectedTone: 'whatsapp',
      engine: 'hybrid-ml',
    });
    try {
      localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    } catch {
      // ignore
    }
    showToast('Started a fresh project brief');
  };

  const handleDeleteProject = async (projectId, e) => {
    if (e) e.stopPropagation();
    try {
      const resp = await secureFetch(`/api/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE' });
      if (!resp.ok) return;
      const nextList = projects.filter((p) => p.id !== projectId);
      setProjects(nextList);
      if (currentProjectId === projectId) {
        if (nextList.length > 0) {
          await handleSelectProject(nextList[0].id);
        } else {
          handleNewBrief();
        }
      }
      showToast('Deleted saved brief');
    } catch {
      showToast('Failed to delete saved brief');
    }
  };

  const handleRenameCurrentProject = () => {
    const cleaned = titleDraft.trim();
    if (!cleaned || cleaned === currentProjectTitle) return;
    hasDirtyWorkRef.current = true;
    setCurrentProjectTitle(cleaned);
    persistCurrentProject(cleaned);
    showToast('Renamed project brief');
  };

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setInputText(preset.text);
    setPulsedQuote(null);
    setErrorMsg('');
    if (preset.text.trim() !== (analyzedText || '').trim()) {
      showToast(`Loaded "${preset.label}" — click Generate Brief to analyze`);
    }
  };

  const handleInputChange = (val) => {
    setInputText(val);
    const match = presets.find((p) => p.text === val);
    setActivePresetId(match ? match.id : null);
  };

  const handleClear = () => {
    clearTimeout(saveTimerRef.current);
    suppressAutoSaveRef.current = true;
    hasDirtyWorkRef.current = false;
    setCurrentProjectId(null);
    setCurrentProjectTitle('');
    setTitleDraft('');
    setSaveStatus('idle');
    setInputText('');
    setFollowUpText('');
    setActivePresetId(null);
    setPulsedQuote(null);
    setResolvedHistory([]);
    setContradictions([]);
    setScopeCreep([]);
    try {
      localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    } catch {
      // ignore storage failure
    }
    runAnalysis('', true, false);
  };

  const handleSelectDomainProfile = (nextProfile) => {
    setDomainProfile(nextProfile);
    const hasAnalyzedCurrent =
      Boolean(analyzedText.trim()) &&
      (!inputText.trim() || inputText.trim() === analyzedText.trim());
    if (hasAnalyzedCurrent) {
      runAnalysis(analyzedText, Boolean(activePresetId), true, nextProfile);
      showToast(`Switched profile to ${domainProfiles.find((p) => p.id === nextProfile)?.label || nextProfile}`);
    } else {
      showToast(`Profile set to ${domainProfiles.find((p) => p.id === nextProfile)?.label || nextProfile}`);
    }
  };

  const handleAnalyzeFollowUp = async () => {
    const trimmed = (followUpText || '').trim();
    if (!trimmed || !analyzedText.trim()) return;
    setErrorMsg('');
    setIsAnalyzingFollowUp(true);
    try {
      const resp = await secureFetch('/api/analyze/followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          existingBrief: brief,
          previousText: analyzedText,
          followupText: trimmed,
          useMl: true,
          domainProfile,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);

      hasDirtyWorkRef.current = true;
      const combinedText = `${analyzedText}\n\n--- Client Follow-Up ---\n${trimmed}`;
      setAnalyzedText(combinedText);
      const newContradictions = Array.isArray(data.contradictions) ? data.contradictions : [];
      const newCreep = Array.isArray(data.scope_creep) ? data.scope_creep : [];
      setContradictions((prev) => [...newContradictions, ...prev]);
      setScopeCreep((prev) => [...newCreep, ...prev]);
      if (data.brain) setBrainInfo(data.brain);
      setFollowUpText('');

      if (newContradictions.length > 0 || newCreep.length > 0) {
        setActiveSlot('confirmed');
        soundFx.playSelectChime();
        showToast(
          `Detected ${newContradictions.length} conflict(s) & ${newCreep.length} scope addition(s)`
        );
      } else {
        showToast('Follow-up appended — no conflicts or new scope creep detected');
      }
    } catch (err) {
      setErrorMsg(`Follow-up diff failed: ${err.message}`);
    } finally {
      setIsAnalyzingFollowUp(false);
    }
  };

  const handleAcceptContradiction = (item) => {
    if (!item) return;
    hasDirtyWorkRef.current = true;
    const resolvedAt = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
    const isRemoval = String(item.new_claim || '').startsWith('Follow-up removes');

    setBrief((prev) => {
      let nextConfirmed = prev.confirmedRequirements;
      if (isRemoval && item.targetConfirmedId) {
        nextConfirmed = prev.confirmedRequirements.filter((x) => x.id !== item.targetConfirmedId);
      } else if (item.targetConfirmedId && prev.confirmedRequirements.some((x) => x.id === item.targetConfirmedId)) {
        nextConfirmed = prev.confirmedRequirements.map((x) =>
          x.id === item.targetConfirmedId
            ? { ...x, label: item.new_claim, exactQuote: item.new_quote, isResolved: true }
            : x
        );
      } else {
        nextConfirmed = [
          ...prev.confirmedRequirements,
          {
            id: nextLocalId('conf'),
            label: item.new_claim,
            exactQuote: item.new_quote,
            pillar: item.pillarId,
            isResolved: true,
          },
        ];
      }

      let nextDeliverables = prev.deliverables;
      if (isRemoval && item.targetConfirmedId) {
        nextDeliverables = prev.deliverables.filter((d) => d.sourceConfirmedId !== item.targetConfirmedId);
      } else if (item.deliverableText && item.targetConfirmedId) {
        const hadDeliv = prev.deliverables.some((d) => d.sourceConfirmedId === item.targetConfirmedId);
        if (hadDeliv) {
          nextDeliverables = prev.deliverables.map((d) =>
            d.sourceConfirmedId === item.targetConfirmedId ? { ...d, text: item.deliverableText } : d
          );
        } else {
          nextDeliverables = [
            ...prev.deliverables,
            { id: nextLocalId('del'), text: item.deliverableText, done: false, sourceConfirmedId: item.targetConfirmedId },
          ];
        }
      }

      return { ...prev, confirmedRequirements: nextConfirmed, deliverables: nextDeliverables };
    });

    setResolvedHistory((prev) => [
      {
        id: nextLocalId('res'),
        sourceType: 'contradiction',
        targetLabel: item.pillar,
        originalQuote: item.previous_quote,
        resolution: `${item.new_claim} ("${item.new_quote}")`,
        resolvedAt,
      },
      ...prev,
    ]);
    setContradictions((prev) => prev.filter((c) => c.id !== item.id));
    showToast(`Accepted ${item.pillar} revision`);
  };

  const handleFlagContradiction = (item) => {
    if (!item) return;
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      deliverables: [
        ...prev.deliverables,
        {
          id: nextLocalId('del'),
          text: `[Change Request] Resolve ${item.pillar} conflict: "${item.new_quote}" vs "${item.previous_quote}"`,
          done: false,
        },
      ],
      clientQuestions: [
        ...prev.clientQuestions,
        {
          id: nextLocalId('q'),
          text: `Your follow-up says "${item.new_quote}", which differs from "${item.previous_quote}" (${item.pillar}). Should we treat this as a formal change request?`,
          sourceType: 'change-request',
          sourceId: item.id,
          badge: `Change Request: ${item.pillar}`,
        },
      ],
    }));
    setContradictions((prev) => prev.filter((c) => c.id !== item.id));
    showToast('Flagged conflict as Change Request in Tasks & Questions');
  };

  const handleDismissContradiction = (id) => {
    hasDirtyWorkRef.current = true;
    setContradictions((prev) => prev.filter((c) => c.id !== id));
  };

  const handleAcceptScopeCreep = (item) => {
    if (!item) return;
    hasDirtyWorkRef.current = true;
    const confId = nextLocalId('conf');
    const resolvedAt = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: [
        ...prev.confirmedRequirements,
        {
          id: confId,
          label: item.item,
          exactQuote: item.new_quote,
          pillar: item.pillarId,
          isResolved: true,
        },
      ],
      deliverables: [
        ...prev.deliverables,
        {
          id: nextLocalId('del'),
          text: item.deliverableText || item.item,
          done: false,
          sourceConfirmedId: confId,
        },
      ],
    }));
    setResolvedHistory((prev) => [
      {
        id: nextLocalId('res'),
        sourceType: 'scope-creep',
        targetLabel: item.pillar,
        originalQuote: null,
        resolution: `Accepted scope addition: ${item.item} ("${item.new_quote}")`,
        resolvedAt,
      },
      ...prev,
    ]);
    setScopeCreep((prev) => prev.filter((s) => s.id !== item.id));
    showToast(`Added "${item.item}" to Confirmed Brief & Tasks`);
  };

  const handleFlagScopeCreep = (item) => {
    if (!item) return;
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      deliverables: [
        ...prev.deliverables,
        {
          id: nextLocalId('del'),
          text: `[Change Request] Quote & approve net-new scope: ${item.item} ("${item.new_quote}")`,
          done: false,
        },
      ],
      clientQuestions: [
        ...prev.clientQuestions,
        {
          id: nextLocalId('q'),
          text: `You requested "${item.new_quote}" (${item.pillar}) in your follow-up, which was not in the original scope. Should we include it in v1 or add a change-order quote?`,
          sourceType: 'change-request',
          sourceId: item.id,
          badge: `Change Request: ${item.pillar}`,
        },
      ],
    }));
    setScopeCreep((prev) => prev.filter((s) => s.id !== item.id));
    showToast('Flagged scope addition as Change Request in Tasks & Questions');
  };

  const handleDismissScopeCreep = (id) => {
    hasDirtyWorkRef.current = true;
    setScopeCreep((prev) => prev.filter((s) => s.id !== id));
  };

  // CRUD + Resolve Handlers (each marks project dirty for automatic SQLite save)
  const handleAddConfirmed = (label) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: [
        ...prev.confirmedRequirements,
        { id: nextLocalId('conf'), label, exactQuote: null, isManual: true },
      ],
    }));
  };

  const handleEditConfirmed = (id, label) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: prev.confirmedRequirements.map((x) =>
        x.id === id ? { ...x, label } : x
      ),
    }));
  };

  const handleDeleteConfirmed = (id) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: prev.confirmedRequirements.filter((x) => x.id !== id),
    }));
  };

  const handleAddUnclear = (text) => {
    hasDirtyWorkRef.current = true;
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
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      unclearWording: prev.unclearWording.map((x) => (x.id === id ? { ...x, reason } : x)),
    }));
  };

  const handleDeleteUnclear = (id) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      unclearWording: prev.unclearWording.filter((x) => x.id !== id),
      clientQuestions: prev.clientQuestions.filter((q) => q.sourceId !== id),
    }));
  };

  const handleResolveUnclear = (id, answer, pillarId = 'features-functionality') => {
    const target = brief.unclearWording.find((u) => u.id === id);
    if (!target) return;
    hasDirtyWorkRef.current = true;
    const confId = nextLocalId('conf');
    const resolvedAt = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: [
        ...prev.confirmedRequirements,
        {
          id: confId,
          label: target.exactQuote ? `Clarified "${target.exactQuote}": ${answer}` : answer,
          exactQuote: target.exactQuote || null,
          pillar: pillarId,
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
    setResolvedHistory((prev) => [
      {
        id: nextLocalId('res'),
        sourceType: 'unclear',
        targetLabel: target.exactQuote || target.category || 'Unclear phrase',
        originalQuote: target.exactQuote || null,
        resolution: answer,
        resolvedAt,
      },
      ...prev,
    ]);
    submitActiveLearning(
      [{ text: answer, label: pillarId, source: 'user_correction', weight: 2.0 }],
      '+1 sample learned • Resolved & promoted to Confirmed Facts'
    );
  };

  const handleAddMissing = (pillarName, reason) => {
    hasDirtyWorkRef.current = true;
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
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      missingDecisions: prev.missingDecisions.map((x) => (x.id === id ? { ...x, reason } : x)),
    }));
  };

  const handleDeleteMissing = (id) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      missingDecisions: prev.missingDecisions.filter((x) => x.id !== id),
      clientQuestions: prev.clientQuestions.filter((q) => q.sourceId !== id),
    }));
  };

  const handleResolveMissing = (id, answer) => {
    const target = brief.missingDecisions.find((m) => m.id === id);
    if (!target) return;
    hasDirtyWorkRef.current = true;
    const confId = nextLocalId('conf');
    const resolvedAt = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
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
    setResolvedHistory((prev) => [
      {
        id: nextLocalId('res'),
        sourceType: 'missing',
        targetLabel: target.pillar,
        originalQuote: null,
        resolution: answer,
        resolvedAt,
      },
      ...prev,
    ]);
    const resolvedMlLabel =
      target.pillarId && target.pillarId !== 'custom'
        ? DOMAIN_PILLAR_TO_ML_CLASS[target.pillarId] || target.pillarId
        : null;
    if (resolvedMlLabel) {
      submitActiveLearning(
        [{ text: answer, label: resolvedMlLabel, source: 'user_correction', weight: 2.0 }],
        `+1 sample learned • Resolved ${target.pillar}`,
        `Resolved ${target.pillar} & promoted to Brief`
      );
    } else {
      showToast(`Resolved ${target.pillar} & promoted to Brief`);
    }
  };

  const handleReclassifyQuote = (itemId, newPillarId) => {
    const item = brief.confirmedRequirements.find((x) => x.id === itemId);
    if (!item || !newPillarId) return;
    hasDirtyWorkRef.current = true;
    const pillarMeta = SIX_PILLARS.find((p) => p.id === newPillarId);
    const stripped = item.label.replace(/^[^:]+:\s*/, '');
    setBrief((prev) => ({
      ...prev,
      confirmedRequirements: prev.confirmedRequirements.map((x) =>
        x.id === itemId
          ? {
              ...x,
              pillar: newPillarId,
              label: pillarMeta ? `${pillarMeta.name}: ${stripped}` : x.label,
            }
          : x
      ),
    }));
    if (item.exactQuote) {
      submitActiveLearning(
        [{ text: item.exactQuote, label: newPillarId, source: 'user_correction', weight: 2.0 }],
        `+1 sample learned • Reclassified to ${pillarMeta?.name || newPillarId}`
      );
    }
  };

  const handleMarkFiller = (section, itemId, exactQuote) => {
    hasDirtyWorkRef.current = true;
    if (section === 'confirmed') {
      setBrief((prev) => ({
        ...prev,
        confirmedRequirements: prev.confirmedRequirements.filter((x) => x.id !== itemId),
        deliverables: prev.deliverables.filter((d) => d.sourceConfirmedId !== itemId),
      }));
    } else if (section === 'unclear') {
      setBrief((prev) => ({
        ...prev,
        unclearWording: prev.unclearWording.filter((x) => x.id !== itemId),
        clientQuestions: prev.clientQuestions.filter((q) => q.sourceId !== itemId),
      }));
    }
    if (exactQuote) {
      submitActiveLearning(
        [{ text: exactQuote, label: 'conversational-filler', source: 'user_correction', weight: 2.0 }],
        'Marked as conversational-filler • Model updated'
      );
    }
  };

  const handleToggleDeliverable = (id) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      deliverables: prev.deliverables.map((d) => (d.id === id ? { ...d, done: !d.done } : d)),
    }));
  };

  const handleAddDeliverable = (text) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      deliverables: [...prev.deliverables, { id: nextLocalId('del'), text, done: false }],
    }));
  };

  const handleEditDeliverable = (id, text) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      deliverables: prev.deliverables.map((d) => (d.id === id ? { ...d, text } : d)),
    }));
  };

  const handleDeleteDeliverable = (id) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      deliverables: prev.deliverables.filter((d) => d.id !== id),
    }));
  };

  const handleAddQuestion = (text) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      clientQuestions: [
        ...prev.clientQuestions,
        { id: nextLocalId('q'), text, sourceType: 'custom', sourceId: null, badge: 'Custom' },
      ],
    }));
  };

  const handleEditQuestion = (id, text) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      clientQuestions: prev.clientQuestions.map((q) => (q.id === id ? { ...q, text } : q)),
    }));
  };

  const handleDeleteQuestion = (id) => {
    hasDirtyWorkRef.current = true;
    setBrief((prev) => ({
      ...prev,
      clientQuestions: prev.clientQuestions.filter((q) => q.id !== id),
    }));
  };

  const effectiveProjectTitle = currentProjectTitle || (analyzedText ? analyzedText.split('\n')[0].slice(0, 48) : 'Untitled Brief');

  const effectiveDomainProfileLabel =
    domainProfiles.find((p) => p.id === domainProfile)?.label || domainProfile || 'General Software';

  const signOffPayload = () => ({
    projectTitle: effectiveProjectTitle,
    domainProfileLabel: effectiveDomainProfileLabel,
    detectedTone: brief.detectedTone || 'whatsapp',
    updatedAt: new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
    clarity,
    confirmedRequirements: verifiedConfirmed,
    unclearWording: verifiedUnclear,
    missingDecisions: brief.missingDecisions,
    deliverables: brief.deliverables,
    clientQuestions: brief.clientQuestions,
    resolvedHistory,
  });

  const handleDownloadSignOffMd = () => {
    const payload = signOffPayload();
    const md = formatSignOffMarkdown(payload);
    downloadMarkdownFile(`${slugifyFilename(payload.projectTitle)}-signoff.md`, md);
    showToast('Downloaded Sign-Off Markdown (.md)');
  };

  const handlePrintSignOffPdf = () => {
    const html = formatSignOffHtml(signOffPayload());
    printSignOffHtml(html);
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

            <button
              type="button"
              className={`top-auth-circle ${currentUser ? 'signed-in' : ''} ${
                currentUser?.isDemo ? 'is-demo' : ''
              }`}
              title={
                currentUser
                  ? currentUser.isDemo
                    ? 'DEMO Account'
                    : `${currentUser.displayName} (${currentUser.email})`
                  : 'Sign In / Demo Account'
              }
              aria-label="Open profile account"
              onClick={() => {
                soundFx.playSelectChime();
                setAuthModalOpen(true);
              }}
            >
              {!currentUser ? (
                <User size={22} color="#5eead4" />
              ) : currentUser.isDemo ? (
                <span className="auth-circle-demo">DEMO</span>
              ) : (
                <span className="auth-circle-initials">
                  {getUserInitials(currentUser.displayName, currentUser.email)}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className={`workspace-grid ${activeSlot !== null ? 'tab-balanced-mode' : 'wheel-wide-left-mode'}`}>
          <RequestConsole
            presets={presets}
            activePresetId={activePresetId}
            domainProfiles={domainProfiles}
            domainProfile={domainProfile}
            inputText={inputText}
            analyzedText={analyzedText}
            isAnalyzing={isAnalyzing}
            errorMsg={errorMsg}
            confirmedRequirements={verifiedConfirmed}
            unclearWording={verifiedUnclear}
            contradictions={contradictions}
            scopeCreep={scopeCreep}
            followUpText={followUpText}
            isAnalyzingFollowUp={isAnalyzingFollowUp}
            pulsedQuote={pulsedQuote}
            onSelectPreset={handleSelectPreset}
            onSelectDomainProfile={handleSelectDomainProfile}
            onInputChange={handleInputChange}
            onClear={handleClear}
            onGenerate={() => runAnalysis(inputText, Boolean(activePresetId), true)}
            onFollowUpChange={setFollowUpText}
            onAnalyzeFollowUp={handleAnalyzeFollowUp}
            onSelectEvidenceTab={(slot) => setActiveSlot(slot)}
          />

          <div className="workspace-divider" aria-hidden="true">
            <span className="workspace-divider-line" />
          </div>

          <BriefWorkspace
            projectTitle={effectiveProjectTitle}
            resolvedHistory={resolvedHistory}
            contradictions={contradictions}
            scopeCreep={scopeCreep}
            brainInfo={brainInfo}
            projects={projects}
            filteredProjects={searchedProjects !== null ? searchedProjects : projects}
            savedSearchQuery={savedSearchQuery}
            onSavedSearchChange={setSavedSearchQuery}
            currentProjectId={currentProjectId}
            titleDraft={titleDraft}
            saveStatus={saveStatus}
            drawerOpen={drawerOpen}
            onToggleDrawer={(val) => setDrawerOpen((o) => (typeof val === 'boolean' ? val : !o))}
            onTitleDraftChange={setTitleDraft}
            onRenameProject={handleRenameCurrentProject}
            onSelectProject={handleSelectProject}
            onNewBrief={handleNewBrief}
            onDeleteProject={handleDeleteProject}
            formatShortTimestamp={formatShortTimestamp}
            clarity={clarity}
            analyzedText={analyzedText}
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
            onDownloadSignOffMd={handleDownloadSignOffMd}
            onPrintSignOffPdf={handlePrintSignOffPdf}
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
            onAcceptContradiction={handleAcceptContradiction}
            onFlagContradiction={handleFlagContradiction}
            onDismissContradiction={handleDismissContradiction}
            onAcceptScopeCreep={handleAcceptScopeCreep}
            onFlagScopeCreep={handleFlagScopeCreep}
            onDismissScopeCreep={handleDismissScopeCreep}
            onReclassifyQuote={handleReclassifyQuote}
            onMarkFiller={handleMarkFiller}
          />
        </main>
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        user={currentUser}
        demoCredentials={demoCredentials}
        onClose={() => setAuthModalOpen(false)}
        onAuthRequest={handleAuthRequest}
        onLogout={handleLogout}
      />

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={15} color="#34d399" />
          <span>{toast}</span>
        </div>
      )}
    </>
  );
}
