export const SIX_PILLARS = [
  {
    id: 'pages-scope',
    name: 'Pages / Scope',
    defaultQuestion: 'Which exact pages, screens, or sections do you need included in this project?',
  },
  {
    id: 'features-functionality',
    name: 'Features / Functionality',
    defaultQuestion: 'What specific features or integrations (e.g., forms, bookings, accounts, payments) are required?',
  },
  {
    id: 'content-assets',
    name: 'Content & Assets Owner',
    defaultQuestion: 'Who is responsible for providing final text copy, photos, logos, and brand assets, and by when?',
  },
  {
    id: 'timeline-deadline',
    name: 'Timeline / Deadline',
    defaultQuestion: 'What is your target launch date or milestone schedule (in calendar dates or weeks)?',
  },
  {
    id: 'budget-pricing',
    name: 'Budget / Pricing',
    defaultQuestion: 'What budget range or pricing structure have you allocated for this project?',
  },
  {
    id: 'definition-of-done',
    name: 'Definition of Done',
    defaultQuestion: 'What are the launch acceptance criteria (hosting target, devices/browsers to test, and sign-off checks)?',
  },
];

let uidCounter = 1;
export function nextLocalId(prefix = 'ui') {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

export function isQuoteVerified(inputText, quote) {
  if (!inputText || !quote || typeof quote !== 'string') return false;
  const trimmed = quote.trim();
  return trimmed.length > 0 && inputText.toLowerCase().includes(trimmed.toLowerCase());
}

export function calculateClarityScore({ confirmedCount, unclearCount, missingCount }) {
  const total = confirmedCount + unclearCount + missingCount;
  if (total === 0) {
    return {
      score: 0,
      label: 'Waiting for Input',
      color: '#64748b',
      bg: 'rgba(30, 41, 59, 0.7)',
      fg: '#cbd5e1',
      border: 'rgba(148, 163, 184, 0.3)',
    };
  }

  const score = Math.round((confirmedCount / total) * 100);
  if (score === 100 && unclearCount === 0 && missingCount === 0) {
    return {
      score: 100,
      label: 'Scope Locked — Ready to Build',
      color: '#2dd4bf',
      bg: 'rgba(20, 184, 166, 0.16)',
      fg: '#5eead4',
      border: 'rgba(45, 212, 191, 0.45)',
    };
  }
  if (score >= 75) {
    return {
      score,
      label: 'Nearly Ready — Minor Gaps',
      color: '#60a5fa',
      bg: 'rgba(59, 130, 246, 0.16)',
      fg: '#93c5fd',
      border: 'rgba(96, 165, 250, 0.45)',
    };
  }
  if (score >= 45) {
    return {
      score,
      label: 'Needs Clarification',
      color: '#fbbf24',
      bg: 'rgba(245, 158, 11, 0.16)',
      fg: '#fcd34d',
      border: 'rgba(251, 191, 36, 0.45)',
    };
  }
  return {
    score,
    label: 'High Risk of Scope Creep',
    color: '#fb7185',
    bg: 'rgba(244, 63, 94, 0.16)',
    fg: '#fda4af',
    border: 'rgba(251, 113, 133, 0.45)',
  };
}

export function formatClientQuestions(questions, tone = 'whatsapp') {
  if (!questions || questions.length === 0) {
    return 'No open client questions — all scope details are confirmed!';
  }

  const numbered = questions.map((q, i) => `${i + 1}. ${q.text}`);
  if (tone === 'whatsapp') {
    return [
      'Hey! Thanks for sending the details over 🙌 Before I put together an accurate quote & timeline, could you clarify a few quick things?',
      '',
      ...numbered,
      '',
      'Once we lock these in, I can send over the exact plan right away!',
    ].join('\n');
  }
  if (tone === 'email') {
    return [
      'Subject: Quick clarification questions before finalizing your project brief',
      '',
      'Hi,',
      '',
      'Thank you for sharing your project requirements. To ensure our scope, timeline, and estimate are completely accurate with no surprises, could you please clarify the following items?',
      '',
      ...numbered,
      '',
      'Please let me know your thoughts on these points and I will finalize the brief and next steps.',
      '',
      'Best regards,',
    ].join('\n');
  }
  return questions.map((q) => `- ${q.text}`).join('\n');
}

export function formatFullBrief({
  clarity,
  confirmedRequirements,
  unclearWording,
  missingDecisions,
  deliverables,
  clientQuestions,
}) {
  const lines = [
    '# Project Brief (Briefify)',
    `**Scope Clarity:** ${clarity.score}% Ready — ${clarity.label}`,
    '',
    `## 1. Confirmed Requirements (${confirmedRequirements.length})`,
    ...(confirmedRequirements.length
      ? confirmedRequirements.map((i) => `- ${i.label}${i.exactQuote ? ` — Verified Quote: "${i.exactQuote}"` : ''}`)
      : ['- None confirmed yet.']),
    '',
    `## 2. Unclear Wording (${unclearWording.length})`,
    ...(unclearWording.length
      ? unclearWording.map((i) => `- "${i.exactQuote || 'Manual'}": ${i.reason}`)
      : ['- None detected.']),
    '',
    `## 3. Missing Decisions (${missingDecisions.length})`,
    ...(missingDecisions.length
      ? missingDecisions.map((i) => `- **${i.pillar}**: ${i.reason}`)
      : ['- All 6 project pillars are covered.']),
    '',
    `## 4. Deliverables Checklist (${deliverables.length})`,
    ...(deliverables.length
      ? deliverables.map((d) => `- [${d.done ? 'x' : ' '}] ${d.text}`)
      : ['- No concrete deliverables extracted yet.']),
    '',
    `## 5. Client Questions (${clientQuestions.length})`,
    ...(clientQuestions.length
      ? clientQuestions.map((q, idx) => `${idx + 1}. ${q.text}`)
      : ['- None needed.']),
  ];
  return lines.join('\n');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugifyFilename(title = 'briefify-signoff') {
  const cleaned = String(title || 'briefify-signoff')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'briefify-signoff';
}

export function formatSignOffMarkdown({
  projectTitle = 'Untitled Project Brief',
  domainProfileLabel = 'General Software',
  detectedTone = 'whatsapp',
  updatedAt = new Date().toISOString(),
  clarity,
  confirmedRequirements = [],
  unclearWording = [],
  missingDecisions = [],
  deliverables = [],
  clientQuestions = [],
  resolvedHistory = [],
}) {
  const missingIds = new Set(missingDecisions.map((m) => m.pillarId));
  const tbdTasks = deliverables.filter((d) => /\[Scope TBD\]/i.test(d.text));

  const lines = [
    `# Client Scope Sign-Off Document — ${projectTitle}`,
    '',
    '## 1. Project Summary',
    `- **Project:** ${projectTitle}`,
    `- **Domain Profile:** ${domainProfileLabel}`,
    `- **Client Communication Tone:** ${String(detectedTone).toUpperCase()}`,
    `- **Generated / Last Updated:** ${updatedAt}`,
    `- **Status:** ${clarity.label}`,
    '',
    '## 2. Readiness Score & 6-Pillar Coverage',
    `- **Readiness Score:** **${clarity.score}%** (${confirmedRequirements.length} confirmed · ${unclearWording.length} unclear · ${missingDecisions.length} missing)`,
    '',
    '| Pillar | Status |',
    '| :--- | :--- |',
    ...SIX_PILLARS.map((p) => `| ${p.name} | ${missingIds.has(p.id) ? 'Missing / Open Gap' : 'Covered / Resolved'} |`),
    '',
    `## 3. Verified Scope & Exact Client Quotes (${confirmedRequirements.length})`,
    ...(confirmedRequirements.length
      ? confirmedRequirements.map((i) =>
          i.exactQuote
            ? `- **${i.label}**  \n  > Verified Quote: "${i.exactQuote}"`
            : `- **${i.label}** (${i.isResolved ? 'Client Resolved' : 'Confirmed Manual Entry'})`
        )
      : ['- No confirmed concrete requirements logged yet.']),
    '',
    '## 4. Unresolved [Scope TBD] Disclaimers',
    ...(unclearWording.length || missingDecisions.length || tbdTasks.length
      ? [
          '> **Disclaimer:** Unresolved items remain open scope assumptions and carry `[Scope TBD]` status until confirmed in writing.',
          '',
          ...unclearWording.map((u) => `- **[Unclear Quote]** "${u.exactQuote || 'Manual'}": ${u.reason}`),
          ...missingDecisions.map((m) => `- **[Missing Pillar: ${m.pillar}]** ${m.reason}`),
          ...(tbdTasks.length ? ['', `- **Tasks Currently Marked \`[Scope TBD]\`:** ${tbdTasks.length}`] : []),
        ]
      : ['- None — all 6 pillars and ambiguities are explicitly settled with zero `[Scope TBD]` disclaimers.']),
    '',
    `## 5. Resolved Ambiguity Audit Log (${resolvedHistory.length})`,
    ...(resolvedHistory.length
      ? resolvedHistory.map(
          (r, idx) =>
            `${idx + 1}. **[${r.sourceType === 'missing' ? `Missing Pillar: ${r.targetLabel}` : `Unclear: "${r.originalQuote || r.targetLabel}"`}]** → Locked Decision: *"${r.resolution}"* (${r.resolvedAt || ''})`
        )
      : ['- No client resolutions recorded yet in this session.']),
    '',
    `## 6. Actionable Tasks (${deliverables.length})`,
    ...(deliverables.length
      ? deliverables.map((d) => `- [${d.done ? 'x' : ' '}] ${d.text}`)
      : ['- No concrete deliverables extracted yet.']),
    '',
    `## 7. Pending Client Questions (${clientQuestions.length})`,
    ...(clientQuestions.length
      ? clientQuestions.map((q, idx) => `${idx + 1}. ${q.badge ? `[${q.badge}] ` : ''}${q.text}`)
      : ['- None remaining — ready for final client sign-off.']),
    '',
    '---',
    '**Client Approval Signature:** ___________________________   **Date:** ____________',
  ];

  return lines.join('\n');
}

export function formatSignOffHtml({
  projectTitle = 'Untitled Project Brief',
  domainProfileLabel = 'General Software',
  detectedTone = 'whatsapp',
  updatedAt = new Date().toISOString(),
  clarity,
  confirmedRequirements = [],
  unclearWording = [],
  missingDecisions = [],
  deliverables = [],
  clientQuestions = [],
  resolvedHistory = [],
}) {
  const missingIds = new Set(missingDecisions.map((m) => m.pillarId));
  const tbdCount = deliverables.filter((d) => /\[Scope TBD\]/i.test(d.text)).length;

  const pillarsRows = SIX_PILLARS.map((p) => {
    const miss = missingIds.has(p.id);
    return `<div class="pillar ${miss ? 'miss' : 'ok'}"><strong>${escapeHtml(p.name)}</strong><span>${miss ? 'Open Gap' : 'Covered'}</span></div>`;
  }).join('');

  const confirmedRows = confirmedRequirements.length
    ? confirmedRequirements
        .map(
          (i) => `<li>
            <div class="item-main">${escapeHtml(i.label)}</div>
            ${i.exactQuote ? `<div class="quote">Verified Quote: &ldquo;${escapeHtml(i.exactQuote)}&rdquo;</div>` : `<div class="meta">${i.isResolved ? 'Client Confirmed Resolution' : 'Manual Scope Entry'}</div>`}
          </li>`
        )
        .join('')
    : '<li class="empty">No confirmed concrete requirements logged yet.</li>';

  const disclaimerBlock =
    unclearWording.length || missingDecisions.length || tbdCount
      ? `<div class="disclaimer-box">
          <strong>[Scope TBD] Notice:</strong> ${unclearWording.length} ambiguous quote(s), ${missingDecisions.length} missing pillar(s), and ${tbdCount} tentative task(s) remain unconfirmed and are excluded from fixed-scope guarantees until approved in writing.
          <ul>
            ${unclearWording.map((u) => `<li><strong>Unclear &ldquo;${escapeHtml(u.exactQuote || 'Manual')}&rdquo;:</strong> ${escapeHtml(u.reason)}</li>`).join('')}
            ${missingDecisions.map((m) => `<li><strong>Missing ${escapeHtml(m.pillar)}:</strong> ${escapeHtml(m.reason)}</li>`).join('')}
          </ul>
        </div>`
      : '<p class="ok-note">All 6 project pillars are settled — zero unresolved [Scope TBD] disclaimers.</p>';

  const auditRows = resolvedHistory.length
    ? resolvedHistory
        .map(
          (r) => `<tr>
            <td>${escapeHtml(r.sourceType === 'missing' ? `Missing: ${r.targetLabel}` : `Unclear: "${r.originalQuote || r.targetLabel}"`)}</td>
            <td><strong>${escapeHtml(r.resolution)}</strong></td>
            <td class="mono">${escapeHtml(r.resolvedAt || '')}</td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="3" class="empty">No resolved ambiguity history recorded yet.</td></tr>';

  const taskRows = deliverables.length
    ? deliverables
        .map(
          (d) => `<li class="${d.done ? 'done' : ''}">
            <span class="chk">${d.done ? '&#9745;' : '&#9744;'}</span>
            <span>${escapeHtml(d.text)}</span>
          </li>`
        )
        .join('')
    : '<li class="empty">No deliverable tasks generated yet.</li>';

  const questionRows = clientQuestions.length
    ? clientQuestions
        .map(
          (q) => `<li>${q.badge ? `<span class="q-badge">${escapeHtml(q.badge)}</span> ` : ''}${escapeHtml(q.text)}</li>`
        )
        .join('')
    : '<li class="ok-note">Zero pending client questions — ready for approval.</li>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>Client Sign-Off — ${escapeHtml(projectTitle)}</title>
  <style>
    @page { size: auto; margin: 16mm; }
    * { box-sizing: border-box; }
    body { font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif; color: #0f172a; margin: 0; padding: 28px; line-height: 1.5; background: #ffffff; }
    .doc { max-width: 860px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 20px; gap: 16px; }
    .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: #0d9488; margin-bottom: 4px; }
    h1 { margin: 0; font-size: 22px; line-height: 1.2; }
    .summary-meta { font-size: 12px; color: #475569; margin-top: 6px; }
    .score-box { text-align: right; padding: 10px 16px; border: 1.5px solid #0d9488; border-radius: 10px; background: #f0fdfa; min-width: 145px; }
    .score-num { font-size: 26px; font-weight: 800; color: #0f766e; line-height: 1; }
    .score-lbl { font-size: 11px; font-weight: 600; color: #115e59; margin-top: 4px; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 5px; margin: 22px 0 10px; }
    .pillars-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .pillar { display: flex; justify-content: space-between; align-items: center; padding: 7px 10px; border-radius: 7px; font-size: 11.5px; border: 1px solid #cbd5e1; }
    .pillar.ok { background: #f0fdfa; border-color: #99f6e4; color: #115e59; }
    .pillar.miss { background: #fff1f2; border-color: #fecdd3; color: #9f1239; }
    ul, ol { margin: 6px 0; padding-left: 20px; }
    li { margin-bottom: 7px; font-size: 12.5px; }
    .quote { font-size: 11.5px; color: #0f766e; background: #f0fdfa; border-left: 3px solid #14b8a6; padding: 3px 8px; margin-top: 3px; }
    .meta { font-size: 11px; color: #64748b; }
    .disclaimer-box { background: #fffbeb; border: 1px solid #fcd34d; border-left: 4px solid #f59e0b; border-radius: 8px; padding: 11px 14px; font-size: 12.5px; }
    .ok-note { color: #0f766e; font-size: 12.5px; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 6px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; }
    th { background: #f8fafc; font-weight: 700; }
    .mono { font-family: ui-monospace, monospace; font-size: 11px; color: #475569; white-space: nowrap; }
    .tasks { list-style: none; padding-left: 0; }
    .tasks li { display: flex; gap: 8px; align-items: baseline; }
    .tasks li.done { color: #64748b; text-decoration: line-through; }
    .chk { font-size: 14px; }
    .q-badge { display: inline-block; font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 4px; background: #f1f5f9; border: 1px solid #cbd5e1; color: #334155; }
    .signoff-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 34px; padding-top: 18px; border-top: 1.5px solid #94a3b8; page-break-inside: avoid; }
    .sig-line { border-bottom: 1px solid #0f172a; height: 28px; margin-bottom: 6px; }
    .sig-label { font-size: 11.5px; color: #475569; }
    .empty { color: #64748b; font-style: italic; }
  </style>
</head>
<body>
  <div class="doc">
    <div class="header">
      <div>
        <div class="brand">Briefify · Client Scope Sign-Off Sheet</div>
        <h1>${escapeHtml(projectTitle)}</h1>
        <div class="summary-meta">Profile: ${escapeHtml(domainProfileLabel)} &nbsp;|&nbsp; Tone: ${escapeHtml(String(detectedTone).toUpperCase())} &nbsp;|&nbsp; Updated: ${escapeHtml(updatedAt)}</div>
      </div>
      <div class="score-box">
        <div class="score-num">${Number(clarity?.score) || 0}%</div>
        <div class="score-lbl">${escapeHtml(clarity?.label || '')}</div>
      </div>
    </div>

    <h2>1. Readiness &amp; 6-Pillar Audit</h2>
    <div class="pillars-grid">${pillarsRows}</div>

    <h2>2. Verified Scope &amp; Exact Client Quotes (${confirmedRequirements.length})</h2>
    <ul>${confirmedRows}</ul>

    <h2>3. Unresolved [Scope TBD] Disclaimers</h2>
    ${disclaimerBlock}

    <h2>4. Resolved Ambiguity Audit Log (${resolvedHistory.length})</h2>
    <table>
      <thead><tr><th>Original Ambiguity / Missing Pillar</th><th>Locked Client Decision</th><th>Timestamp</th></tr></thead>
      <tbody>${auditRows}</tbody>
    </table>

    <h2>5. Actionable Deliverables Checklist (${deliverables.length})</h2>
    <ul class="tasks">${taskRows}</ul>

    <h2>6. Pending Client Questions (${clientQuestions.length})</h2>
    <ol>${questionRows}</ol>

    <div class="signoff-grid">
      <div><div class="sig-line"></div><div class="sig-label">Client Approval Signature &amp; Name</div></div>
      <div><div class="sig-line"></div><div class="sig-label">Date Signed</div></div>
    </div>
  </div>
</body>
</html>`;
}

export function downloadMarkdownFile(filename, markdownText) {
  const blob = new Blob([markdownText], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printSignOffHtml(htmlContent) {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(htmlContent);
    doc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) document.body.removeChild(iframe);
        }, 1200);
      }
    }, 180);
    return;
  }

  if (iframe.parentNode) document.body.removeChild(iframe);
  const win = window.open('', '_blank', 'noopener,noreferrer');
  if (win) {
    win.document.open();
    win.document.write(htmlContent);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 200);
  }
}
