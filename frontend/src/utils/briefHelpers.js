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
