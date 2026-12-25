import {
  DEPENDENCY_STATUS_META,
  DEPENDENCY_TYPE_META,
  DependencyItem,
  PRIORITY_META,
  Project,
  RELEASE_STATUS_META,
  REQUIREMENT_ITEM_TYPE_META,
  Release,
  STORY_STATUS_META,
  TASK_STATUS_META,
  TeamMember,
  UserStory,
  getRequirementItemType,
} from '../types/requirements';
import { buildProjectDomainHierarchy } from './domainHierarchy';

export interface ExportHtmlOptions {
  scopeReleaseId?: string;
  dependencies?: DependencyItem[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeForInlineScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function generateProjectHtmlReport(
  project: Project,
  releases: Release[],
  stories: UserStory[],
  teamMembers: TeamMember[],
  options: ExportHtmlOptions = {}
): string {
  const scopeReleaseId = options.scopeReleaseId ?? 'all';
  const scopedRelease =
    scopeReleaseId !== 'all' && scopeReleaseId !== 'unassigned'
      ? releases.find((r) => r.id === scopeReleaseId) ?? null
      : null;

  const filteredReleases = scopedRelease ? [scopedRelease] : releases;
  const filteredStories =
    scopeReleaseId === 'all'
      ? stories
      : scopeReleaseId === 'unassigned'
      ? stories.filter((s) => s.releaseId === null)
      : stories.filter((s) => s.releaseId === scopeReleaseId);

  const allDependencies = options.dependencies ?? [];
  const filteredDependencies =
    scopeReleaseId === 'all'
      ? allDependencies
      : scopeReleaseId === 'unassigned'
      ? allDependencies.filter((d) => d.releaseId === null)
      : allDependencies.filter((d) => d.releaseId === scopeReleaseId);

  const generatedAt = new Date().toISOString();
  const generatedLabel = new Date(generatedAt).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const ownerMember = teamMembers.find((m) => m.id === project.ownerId) ?? null;
  const altOwnerMember = teamMembers.find((m) => m.id === project.alternateOwnerId) ?? null;

  const domainHierarchy = buildProjectDomainHierarchy(stories, project.domainOrder);

  const payload = {
    generatedAt,
    generatedLabel,
    scopeLabel: scopedRelease
      ? `${scopedRelease.version} — ${scopedRelease.name}`
      : scopeReleaseId === 'unassigned'
      ? 'Unassigned Backlog'
      : 'All Project Releases',
    project: {
      id: project.id,
      name: project.name,
      key: project.key,
      description: project.description,
      ownerName: ownerMember?.name ?? null,
      alternateOwnerName: altOwnerMember?.name ?? null,
    },
    releases: filteredReleases.map((r) => ({
      id: r.id,
      version: r.version,
      name: r.name,
      goal: r.goal,
      startDate: r.startDate ?? null,
      targetDate: r.targetDate,
      status: r.status,
      statusLabel: RELEASE_STATUS_META[r.status].label,
    })),
    members: teamMembers.map((m) => ({
      id: m.id,
      name: m.name,
      role: m.role,
      initials: m.initials,
    })),
    stories: [...filteredStories]
      .sort((a, b) => {
        const ha = domainHierarchy.byStoryId.get(a.id);
        const hb = domainHierarchy.byStoryId.get(b.id);
        if (ha && hb) {
          if (ha.domainSeq !== hb.domainSeq) return ha.domainSeq - hb.domainSeq;
          return ha.reqSeq - hb.reqSeq;
        }
        return a.rank - b.rank;
      })
      .map((s) => {
        const hier = domainHierarchy.byStoryId.get(s.id);
        const itemType = getRequirementItemType(s);
        return {
        id: s.id,
        code: s.code,
        itemType,
        itemTypeLabel: REQUIREMENT_ITEM_TYPE_META[itemType].label,
        domainSeq: hier?.domainSeq ?? 1,
        reqSeq: hier?.reqSeq ?? 1,
        hierarchicalNumber: hier?.hierarchicalNumber ?? '1.1',
        title: s.title,
        asA: s.asA,
        iWant: s.iWant,
        soThat: s.soThat,
        givenPreconditions: s.givenPreconditions ?? '',
        whenTrigger: s.whenTrigger ?? '',
        thenOutcome: s.thenOutcome ?? '',
        description: s.description,
        status: s.status,
        statusLabel: STORY_STATUS_META[s.status].label,
        priority: s.priority,
        priorityLabel: PRIORITY_META[s.priority].label,
        priorityShort: PRIORITY_META[s.priority].shortLabel,
        rank: s.rank,
        points: s.points,
        releaseId: s.releaseId,
        assigneeId: s.assigneeId,
        domain: hier?.domain ?? (s.domain || 'Core'),
        acceptanceCriteria: [...s.acceptanceCriteria]
          .sort((a, b) => a.order - b.order)
          .map((c) => ({
            id: c.id,
            text: c.text,
            verified: c.verified,
          })),
        tasks: [...s.tasks]
          .sort((a, b) => a.order - b.order)
          .map((t) => ({
            id: t.id,
            title: t.title,
            description: t.description,
            status: t.status,
            statusLabel: TASK_STATUS_META[t.status].label,
            assigneeId: t.assigneeId,
            estimateHours: t.estimateHours,
            subtasks: [...t.subtasks]
              .sort((a, b) => a.order - b.order)
              .map((sub) => ({
                id: sub.id,
                title: sub.title,
                completed: sub.completed,
                assigneeId: sub.assigneeId,
              })),
          })),
      };
      }),
    dependencies: [...filteredDependencies]
      .sort((a, b) => a.rank - b.rank)
      .map((d) => ({
        id: d.id,
        code: d.code,
        title: d.title,
        description: d.description,
        ownerTeam: d.ownerTeam,
        type: d.type,
        typeLabel: DEPENDENCY_TYPE_META[d.type].label,
        status: d.status,
        statusLabel: DEPENDENCY_STATUS_META[d.status].label,
        priority: d.priority,
        priorityLabel: PRIORITY_META[d.priority].label,
        priorityShort: PRIORITY_META[d.priority].shortLabel,
        releaseId: d.releaseId,
        assigneeId: d.assigneeId,
        dueDate: d.dueDate,
        linkedStoryIds: d.linkedStoryIds,
      })),
  };

  const titleText = escapeHtml(
    `${project.name} (${project.key}) — Requirements & Release Report | TENICA ProjForge`
  );
  const projectHeading = escapeHtml(project.name);
  const projectKey = escapeHtml(project.key);
  const projectDescription = escapeHtml(
    project.description || 'Project requirements, user stories, tasks, and release readiness.'
  );
  const scopeText = escapeHtml(payload.scopeLabel);
  const ownershipText = ownerMember
    ? escapeHtml(
        altOwnerMember
          ? `${ownerMember.name} · Alt: ${altOwnerMember.name}`
          : ownerMember.name
      )
    : '';
  const generatedEscaped = escapeHtml(generatedLabel);
  const jsonPayload = serializeForInlineScript(payload);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${titleText}</title>
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-muted: #f1f5f9;
      --border: #e2e8f0;
      --border-soft: #f1f5f9;
      --ink: #0f172a;
      --ink-secondary: #475569;
      --ink-muted: #64748b;
      --accent: #8b2635;
      --accent-soft: #fdf2f4;
      --green: #15803d;
      --green-bar: #16a34a;
      --amber: #b45309;
      --amber-bar: #d97706;
      --red: #b91c1c;
      --red-bar: #dc2626;
      --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "DM Sans", sans-serif;
      --font-display: -apple-system, BlinkMacSystemFont, "Segoe UI", "Plus Jakarta Sans", sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 14px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }

    .mono {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .tabular {
      font-variant-numeric: tabular-nums;
    }

    .topbar {
      background: var(--surface);
      border-top: 3px solid var(--accent);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      z-index: 20;
    }

    .topbar-inner {
      max-width: 1280px;
      margin: 0 auto;
      padding: 0 24px;
      height: 56px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-family: var(--font-display);
      font-weight: 700;
      font-size: 15px;
      letter-spacing: -0.02em;
      white-space: nowrap;
    }

    .brand-mark {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      color: #0a0a0a;
    }

    .brand-org {
      font-weight: 800;
      letter-spacing: 0.08em;
      font-size: 13px;
    }

    .brand-sep { color: #cbd5e1; margin: 0 4px; font-weight: 400; }
    .brand-project { color: var(--ink-secondary); font-weight: 500; font-size: 14px; }

    .nav-tabs {
      display: flex;
      align-items: center;
      gap: 4px;
      background: var(--surface-muted);
      padding: 4px;
      border-radius: 8px;
    }

    .nav-tab {
      border: 0;
      background: transparent;
      color: var(--ink-secondary);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      padding: 6px 12px;
      border-radius: 6px;
      cursor: pointer;
      white-space: nowrap;
    }

    .nav-tab.active {
      background: var(--surface);
      color: var(--ink);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
    }

    .btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      padding: 7px 14px;
      border-radius: 8px;
      cursor: pointer;
      white-space: nowrap;
    }

    .btn:hover { background: var(--surface-muted); }

    .container {
      max-width: 1280px;
      margin: 0 auto;
      padding: 28px 24px 64px;
    }

    .hero {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 24px;
    }

    .hero h1 {
      margin: 0;
      font-family: var(--font-display);
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.2;
    }

    .hero p {
      margin: 6px 0 0;
      color: var(--ink-secondary);
      max-width: 720px;
    }

    .hero-meta {
      font-size: 12px;
      color: var(--ink-muted);
      text-align: right;
    }

    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      margin-bottom: 24px;
    }

    .panel-header {
      padding: 16px 20px;
      border-bottom: 1px solid var(--border);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .panel-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 15px;
      font-weight: 700;
    }

    .panel-subtitle {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--ink-muted);
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .kpi-cell {
      padding: 20px;
      border-right: 1px solid var(--border);
    }

    .kpi-cell:last-child { border-right: 0; }

    .kpi-label {
      font-size: 12px;
      font-weight: 500;
      color: var(--ink-muted);
    }

    .kpi-row {
      margin-top: 8px;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }

    .kpi-value {
      font-family: var(--font-display);
      font-size: 24px;
      font-weight: 700;
    }

    .kpi-denom {
      font-size: 15px;
      font-weight: 400;
      color: #94a3b8;
    }

    .kpi-pct {
      font-size: 12px;
      font-weight: 600;
    }

    .bar-track {
      margin-top: 12px;
      height: 6px;
      background: var(--surface-muted);
      border-radius: 999px;
      overflow: hidden;
    }

    .bar-fill {
      height: 100%;
      border-radius: 999px;
      background: var(--accent);
    }

    .toolbar {
      padding: 14px 20px;
      border-bottom: 1px solid var(--border);
      background: #f8fafc;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }

    .input, .select {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      border-radius: 8px;
      padding: 7px 10px;
      font-family: inherit;
      font-size: 12px;
      outline: none;
    }

    .input:focus, .select:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15);
    }

    .input-search {
      flex: 1 1 240px;
      min-width: 200px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }

    th {
      padding: 10px 16px;
      font-size: 12px;
      font-weight: 500;
      color: var(--ink-muted);
      background: #f8fafc;
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }

    td {
      padding: 12px 16px;
      font-size: 13px;
      border-bottom: 1px solid var(--border-soft);
      vertical-align: middle;
    }

    tr:last-child td { border-bottom: 0; }
    tr.clickable { cursor: pointer; }
    tr.clickable:hover td { background: #f8fafc; }

    .text-right { text-align: right; }

    .status-backlog { color: #475569; }
    .status-ready { color: #1e293b; }
    .status-in_progress { color: #1d4ed8; }
    .status-in_review { color: #b45309; }
    .status-done { color: #15803d; }

    .status-planned { color: #475569; }
    .status-active { color: #1d4ed8; }
    .status-at_risk { color: #b45309; }
    .status-shipped { color: #15803d; }

    .status-todo { color: #475569; }
    .status-blocked { color: #b91c1c; }
    .status-open { color: #1d4ed8; }
    .status-resolved { color: #15803d; }

    .prio-critical { color: #b91c1c; }
    .prio-high { color: #b45309; }
    .prio-medium { color: #1d4ed8; }
    .prio-low { color: #64748b; }

    .domain-header {
      width: 100%;
      border: 0;
      border-bottom: 1px solid var(--border);
      background: #f1f5f9;
      padding: 10px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      cursor: pointer;
      text-align: left;
      font-family: inherit;
      transition: background 0.12s ease;
    }

    .domain-header:hover { background: #e2e8f0; }

    .domain-header:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }

    .domain-items.is-collapsed {
      display: none;
    }

    .story-item {
      border-bottom: 1px solid var(--border);
    }

    .story-item:last-child { border-bottom: 0; }

    .story-summary {
      width: 100%;
      border: 0;
      background: transparent;
      text-align: left;
      padding: 14px 20px;
      cursor: pointer;
      display: grid;
      grid-template-columns: 24px 124px minmax(0, 1fr) 110px 100px 150px 120px 56px;
      align-items: center;
      gap: 12px;
      font-family: inherit;
    }

    .story-summary:hover { background: #f8fafc; }

    .story-title {
      font-weight: 600;
      color: var(--ink);
      font-size: 14px;
    }

    .story-submeta {
      margin-top: 2px;
      font-size: 12px;
      color: var(--ink-muted);
    }

    .story-detail {
      padding: 16px 20px 22px 56px;
      background: #f8fafc;
      border-top: 1px solid var(--border-soft);
    }

    .narrative {
      margin: 0 0 12px;
      font-size: 13px;
      color: var(--ink-secondary);
      max-width: 820px;
    }

    .narrative strong { color: var(--ink); }

    .spec-notes {
      margin: 0 0 18px;
      font-size: 13px;
      color: var(--ink-secondary);
      max-width: 820px;
      white-space: pre-wrap;
    }

    .detail-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
    }

    .section-heading {
      margin: 0 0 10px;
      font-family: var(--font-display);
      font-size: 12px;
      font-weight: 700;
      color: var(--ink);
    }

    .checklist {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .ac-row {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: 12.5px;
      color: var(--ink-secondary);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
    }

    .ac-row.verified { color: var(--ink-muted); }

    .check-mark {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      flex-shrink: 0;
      margin-top: 1px;
    }

    .task-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
    }

    .task-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
    }

    .task-meta {
      margin-top: 2px;
      font-size: 11.5px;
      color: var(--ink-muted);
    }

    .subtask-list {
      list-style: none;
      margin: 8px 0 0;
      padding: 8px 0 0 14px;
      border-top: 1px solid var(--border-soft);
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      color: var(--ink-secondary);
    }

    .subtask-done {
      text-decoration: line-through;
      color: #94a3b8;
    }

    .breakdown-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
    }

    .stacked-bar {
      height: 10px;
      background: var(--surface-muted);
      border-radius: 999px;
      overflow: hidden;
      display: flex;
      margin-bottom: 14px;
    }

    .timeline-row {
      padding: 16px 20px;
      border-bottom: 1px solid var(--border);
    }

    .timeline-row:last-child { border-bottom: 0; }

    .timeline-track-bg {
      position: relative;
      height: 30px;
      background: var(--surface-muted);
      border-radius: 8px;
      margin-top: 10px;
      overflow: hidden;
    }

    .timeline-bar {
      position: absolute;
      top: 0;
      bottom: 0;
      border-radius: 8px;
      border: 1px solid #93c5fd;
      background: #dbeafe;
      overflow: hidden;
      min-width: 48px;
    }

    .timeline-bar-fill {
      position: absolute;
      inset: 0 auto 0 0;
      background: rgba(37, 99, 235, 0.25);
    }

    .timeline-bar-label {
      position: relative;
      z-index: 1;
      padding: 0 10px;
      line-height: 28px;
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tl-axis-row {
      display: flex;
      background: #f8fafc;
      border-bottom: 1px solid var(--border);
    }

    .tl-axis-col {
      padding: 8px 10px;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      font-size: 11px;
      color: var(--ink-muted);
      border-right: 1px solid var(--border);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tl-axis-col:last-child { border-right: 0; }
    .tl-axis-col.today { background: var(--accent-soft); color: var(--accent); font-weight: 600; }

    .cal-toolbar {
      padding: 14px 20px;
      border-bottom: 1px solid var(--border);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: var(--surface);
    }

    .cal-nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .cal-heading {
      margin: 0 0 0 6px;
      font-family: var(--font-display);
      font-size: 15px;
      font-weight: 700;
    }

    .cal-jump {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: var(--ink-muted);
    }

    .cal-jump-btn {
      border: 0;
      background: transparent;
      color: var(--ink-secondary);
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 4px;
    }

    .cal-jump-btn:hover { color: var(--accent); background: var(--accent-soft); }

    .cal-weekdays {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      background: #f8fafc;
      border-bottom: 1px solid var(--border);
    }

    .cal-weekday {
      padding: 8px 10px;
      font-size: 11px;
      font-weight: 600;
      color: var(--ink-muted);
      border-right: 1px solid var(--border);
    }

    .cal-weekday:last-child { border-right: 0; }
    .cal-weekday.today { background: var(--accent-soft); color: var(--accent); }

    .cal-month-grid {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
    }

    .cal-day-cell {
      min-height: 110px;
      padding: 8px;
      border-right: 1px solid var(--border);
      border-bottom: 1px solid var(--border);
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }

    .cal-day-cell.week-cell { min-height: 240px; }
    .cal-day-cell:nth-child(7n) { border-right: 0; }
    .cal-day-cell.muted { background: #f8fafc; }

    .cal-day-num {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--ink-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border-radius: 5px;
    }

    .cal-day-cell.muted .cal-day-num { color: #94a3b8; font-weight: 400; }
    .cal-day-num.today { background: var(--accent); color: #ffffff; }

    .cal-event {
      width: 100%;
      text-align: left;
      border-radius: 6px;
      padding: 5px 7px;
      cursor: pointer;
      font-family: inherit;
      display: block;
      min-width: 0;
    }

    .cal-event-rel { border: 1px solid #bfdbfe; background: #eff6ff; }
    .cal-event-rel.st-shipped { border-color: #a7f3d0; background: #ecfdf5; }
    .cal-event-rel.st-at_risk { border-color: #fde68a; background: #fffbeb; }
    .cal-event-rel.st-planned { border-color: #cbd5e1; background: #f8fafc; }

    .cal-event-dep { border: 1px dashed #93c5fd; background: #eff6ff; }
    .cal-event-dep.st-blocked { border-color: #fca5a5; background: #fef2f2; }
    .cal-event-dep.st-at_risk { border-color: #fcd34d; background: #fffbeb; }
    .cal-event-dep.st-resolved { border-color: #6ee7b7; background: #ecfdf5; }

    .cal-event-top {
      display: flex;
      justify-content: space-between;
      gap: 4px;
      font-size: 10.5px;
    }

    .cal-event-title {
      font-size: 11px;
      font-weight: 600;
      color: var(--ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 2px;
    }

    .cal-event-sub {
      font-size: 10px;
      color: var(--ink-muted);
      display: flex;
      justify-content: space-between;
      gap: 4px;
      margin-top: 2px;
    }

    .cal-quarter-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .cal-quarter-col {
      padding: 16px;
      border-right: 1px solid var(--border);
    }

    .cal-quarter-col:last-child { border-right: 0; }

    .cal-year-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1px;
      background: var(--border);
    }

    .cal-year-cell {
      background: var(--surface);
      padding: 14px;
    }

    .cal-mini-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }

    .cal-mini-title {
      border: 0;
      background: transparent;
      padding: 0;
      font-family: var(--font-display);
      font-size: 13px;
      font-weight: 700;
      color: var(--ink);
      cursor: pointer;
    }

    .cal-mini-title:hover { color: var(--accent); }

    .cal-mini-grid {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 2px;
      text-align: center;
    }

    .cal-mini-wd {
      font-size: 10px;
      color: #94a3b8;
      padding-bottom: 3px;
    }

    .cal-mini-day {
      height: 24px;
      border-radius: 4px;
      border: 1px solid transparent;
      background: transparent;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      font-size: 11px;
      color: var(--ink-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: default;
    }

    .cal-mini-day.muted { color: #cbd5e1; }
    .cal-mini-day.today { border-color: var(--accent); color: var(--accent); font-weight: 700; }
    .cal-mini-day.has-rel { background: #0f172a; color: #ffffff; font-weight: 600; cursor: pointer; }
    .cal-mini-day.has-dep { border: 1px dashed #60a5fa; background: #eff6ff; color: #1d4ed8; font-weight: 600; cursor: pointer; }
    .cal-mini-day.has-dep-blocked { border: 1px dashed #f87171; background: #fef2f2; color: #b91c1c; font-weight: 600; cursor: pointer; }
    .cal-mini-day.has-dep-risk { border: 1px dashed #fbbf24; background: #fffbeb; color: #b45309; font-weight: 600; cursor: pointer; }
    .cal-mini-day.has-dep-resolved { border: 1px dashed #34d399; background: #ecfdf5; color: #15803d; font-weight: 600; cursor: pointer; }

    .cal-mini-list {
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid var(--border-soft);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .cal-mini-item {
      width: 100%;
      border: 0;
      background: transparent;
      padding: 4px 6px;
      border-radius: 5px;
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-family: inherit;
      font-size: 11.5px;
      color: var(--ink-secondary);
      cursor: pointer;
      text-align: left;
    }

    .cal-mini-item:hover { background: var(--surface-muted); }

    .empty-state {
      padding: 40px 20px;
      text-align: center;
      color: var(--ink-muted);
      font-size: 13px;
    }

    .hidden { display: none !important; }

    @media (max-width: 960px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-cell { border-bottom: 1px solid var(--border); }
      .story-summary {
        grid-template-columns: 20px 76px minmax(0, 1fr) 90px;
      }
      .hide-md { display: none; }
      .detail-grid, .breakdown-grid, .cal-quarter-grid { grid-template-columns: 1fr; }
      .cal-quarter-col { border-right: 0; border-bottom: 1px solid var(--border); }
      .cal-year-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .story-detail { padding-left: 20px; }
    }

    @media print {
      .topbar, .toolbar, .no-print { display: none !important; }
      body { background: #ffffff; }
      .panel { break-inside: avoid; box-shadow: none; }
      .domain-items.is-collapsed { display: block !important; }
      .story-detail { display: block !important; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <span class="brand-mark">
          <svg width="24" height="21" viewBox="0 0 64 56" aria-hidden="true">
            <polygon points="2,2 62,2 50,14 14,14" fill="#0a0a0a" />
            <polygon points="14,20 26,20 26,40 4,54" fill="#8b2635" />
            <polygon points="38,20 50,20 60,54 38,40" fill="#8b2635" />
          </svg>
          <span class="brand-org">TENICA</span>
        </span>
        <span class="brand-sep">|</span>
        <span>ProjForge</span>
        <span class="brand-sep">/</span>
        <span class="brand-project">${projectKey} — ${projectHeading}</span>
      </div>
      <nav class="nav-tabs" aria-label="Report views">
        <button type="button" class="nav-tab active" data-tab="requirements">Requirements</button>
        <button type="button" class="nav-tab" data-tab="dependencies">Dependencies</button>
        <button type="button" class="nav-tab" data-tab="releases">Releases &amp; Status</button>
        <button type="button" class="nav-tab" data-tab="calendar">Calendar</button>
        <button type="button" class="nav-tab" data-tab="timeline">Timeline</button>
      </nav>
      <button type="button" class="btn no-print" id="print-btn">Print / Save PDF</button>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <div>
        <h1>${projectHeading}</h1>
        <p>${projectDescription}</p>
      </div>
      <div class="hero-meta">
        <div><strong>Scope:</strong> ${scopeText}</div>
        ${ownershipText ? `<div><strong>Owner:</strong> ${ownershipText}</div>` : ''}
        <div class="mono">Exported ${generatedEscaped}</div>
      </div>
    </section>

    <section class="panel" aria-label="Summary metrics">
      <div class="kpi-grid" id="kpi-grid"></div>
    </section>

    <!-- TAB 1: REQUIREMENTS EXPLORER -->
    <section id="view-requirements" class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">User Stories &amp; Requirements</h2>
          <p class="panel-subtitle">Click any domain header to collapse or expand its list, or click any item to inspect its details, acceptance criteria, tasks, and subtasks.</p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="mono" style="font-size:12px;color:#64748b;" id="story-count-label"></span>
          <button type="button" class="btn no-print" id="toggle-domains-btn">Collapse Domains</button>
          <button type="button" class="btn no-print" id="toggle-all-btn">Expand All</button>
        </div>
      </div>

      <div class="toolbar no-print">
        <input type="search" id="search-input" class="input input-search" placeholder="Search stories, criteria, tasks, or subtasks..." />
        <select id="filter-status" class="select" aria-label="Filter by status">
          <option value="all">All Statuses</option>
          <option value="backlog">Backlog</option>
          <option value="ready">Ready</option>
          <option value="in_progress">In Progress</option>
          <option value="in_review">In Review</option>
          <option value="done">Done</option>
        </select>
        <select id="filter-priority" class="select" aria-label="Filter by priority">
          <option value="all">All Priorities</option>
          <option value="critical">P0 Critical</option>
          <option value="high">P1 High</option>
          <option value="medium">P2 Medium</option>
          <option value="low">P3 Low</option>
        </select>
        <select id="filter-release" class="select" aria-label="Filter by release">
          <option value="all">All Releases</option>
          <option value="unassigned">Unassigned Only</option>
        </select>
        <select id="filter-owner" class="select" aria-label="Filter by owner">
          <option value="all">All Owners</option>
        </select>
        <button type="button" class="btn" id="reset-filters-btn">Reset</button>
      </div>

      <div id="stories-list"></div>
    </section>

    <!-- TAB 1B: DEPENDENCIES -->
    <section id="view-dependencies" class="panel hidden">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Dependencies</h2>
          <p class="panel-subtitle">Cross-team, vendor, infrastructure, and compliance dependencies associated with releases.</p>
        </div>
        <span class="mono" style="font-size:12px;color:#64748b;" id="dep-count-label"></span>
      </div>

      <div class="toolbar no-print">
        <input type="search" id="dep-search-input" class="input input-search" placeholder="Search dependencies, provider teams, notes..." />
        <select id="dep-filter-status" class="select" aria-label="Filter dependencies by status">
          <option value="all">All Statuses</option>
          <option value="open">Open</option>
          <option value="at_risk">At Risk</option>
          <option value="blocked">Blocked</option>
          <option value="resolved">Resolved</option>
        </select>
        <select id="dep-filter-release" class="select" aria-label="Filter dependencies by release">
          <option value="all">All Releases</option>
          <option value="unassigned">Unassigned Only</option>
        </select>
        <button type="button" class="btn" id="dep-reset-btn">Reset</button>
      </div>

      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Key</th>
              <th>Dependency &amp; Provider</th>
              <th>Status</th>
              <th>Priority</th>
              <th>Associated Release</th>
              <th>Contact</th>
              <th>Needed By</th>
            </tr>
          </thead>
          <tbody id="dependencies-table-body"></tbody>
        </table>
      </div>
    </section>

    <!-- TAB 2: RELEASES & STATUS -->
    <section id="view-releases" class="hidden">
      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Release Readiness</h2>
            <p class="panel-subtitle">Click any release row to filter the Requirements Explorer to that release.</p>
          </div>
        </div>
        <div style="overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Release</th>
                <th>Status</th>
                <th>Window</th>
                <th class="text-right">Stories</th>
                <th class="text-right">Points</th>
                <th class="text-right">Tasks</th>
                <th class="text-right">Criteria</th>
                <th class="text-right">Deps</th>
                <th style="width:180px;">Progress</th>
              </tr>
            </thead>
            <tbody id="releases-table-body"></tbody>
          </table>
        </div>
      </div>

      <div class="breakdown-grid">
        <div class="panel" style="margin-bottom:0;">
          <div class="panel-header">
            <h2 class="panel-title">Status Breakdown</h2>
          </div>
          <div style="padding:18px 20px;" id="status-breakdown"></div>
        </div>

        <div class="panel" style="margin-bottom:0;">
          <div class="panel-header">
            <h2 class="panel-title">Priority Coverage</h2>
          </div>
          <div style="padding:18px 20px;" id="priority-breakdown"></div>
        </div>
      </div>
    </section>

    <!-- TAB 3: CALENDAR -->
    <section id="view-calendar" class="panel hidden">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Release &amp; Dependency Calendar</h2>
          <p class="panel-subtitle">Click any release to inspect its requirements, or click a dependency to inspect it in the Dependencies tab.</p>
        </div>
        <div class="nav-tabs no-print" aria-label="Calendar mode">
          <button type="button" class="nav-tab cal-mode-btn" data-cal-mode="week">Week</button>
          <button type="button" class="nav-tab cal-mode-btn active" data-cal-mode="month">Month</button>
          <button type="button" class="nav-tab cal-mode-btn" data-cal-mode="quarter">Quarter</button>
          <button type="button" class="nav-tab cal-mode-btn" data-cal-mode="year">Year</button>
        </div>
      </div>
      <div class="cal-toolbar">
        <div class="cal-nav">
          <button type="button" class="btn no-print" id="cal-prev-btn" aria-label="Previous period">&lt;</button>
          <button type="button" class="btn no-print" id="cal-today-btn">Today</button>
          <button type="button" class="btn no-print" id="cal-next-btn" aria-label="Next period">&gt;</button>
          <h3 class="cal-heading tabular" id="cal-heading"></h3>
        </div>
        <div class="cal-jump no-print" id="cal-jump-links"></div>
      </div>
      <div id="calendar-body"></div>
    </section>

    <!-- TAB 4: TIMELINE -->
    <section id="view-timeline" class="panel hidden">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Release Roadmap Timeline</h2>
          <p class="panel-subtitle">Chronological span of release windows, dependencies, and completion progress.</p>
        </div>
        <div class="nav-tabs no-print" aria-label="Timeline horizon">
          <button type="button" class="nav-tab tl-mode-btn" data-tl-mode="1w">1 Week</button>
          <button type="button" class="nav-tab tl-mode-btn" data-tl-mode="1m">1 Month</button>
          <button type="button" class="nav-tab tl-mode-btn active" data-tl-mode="all">Full Span</button>
        </div>
      </div>
      <div class="cal-toolbar">
        <div class="cal-nav">
          <button type="button" class="btn no-print" id="tl-prev-btn" aria-label="Previous timeline period">&lt;</button>
          <button type="button" class="btn no-print" id="tl-today-btn">Today</button>
          <button type="button" class="btn no-print" id="tl-next-btn" aria-label="Next timeline period">&gt;</button>
          <h3 class="cal-heading tabular" id="timeline-range-label"></h3>
        </div>
      </div>
      <div id="timeline-body"></div>
    </section>
  </main>

  <script id="projforge-report-data" type="application/json">${jsonPayload}</script>
  <script>
    (function () {
      const data = JSON.parse(document.getElementById('projforge-report-data').textContent);
      const memberById = new Map(data.members.map(m => [m.id, m]));
      const releaseById = new Map(data.releases.map(r => [r.id, r]));

      function parseIsoParts(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
        if (!m) return null;
        return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
      }

      function initCalCursor() {
        if (data.releases.length > 0) {
          const p = parseIsoParts(data.releases[0].targetDate);
          if (p) return { year: p.year, month: p.month, day: p.day };
        }
        const firstDepWithDate = (data.dependencies || []).find(d => d.dueDate);
        if (firstDepWithDate) {
          const p = parseIsoParts(firstDepWithDate.dueDate);
          if (p) return { year: p.year, month: p.month, day: p.day };
        }
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
      }

      const initCursor = initCalCursor();

      const state = {
        tab: 'requirements',
        search: '',
        status: 'all',
        priority: 'all',
        release: 'all',
        owner: 'all',
        expanded: new Set(),
        collapsedDomains: new Set(),
        depSearch: '',
        depStatus: 'all',
        depRelease: 'all',
        calMode: 'month',
        calYear: initCursor.year,
        calMonth: initCursor.month,
        calDay: initCursor.day,
        tlMode: 'all',
        tlYear: initCursor.year,
        tlMonth: initCursor.month,
        tlDay: initCursor.day,
      };

      function el(tag, attrs, text) {
        const node = document.createElement(tag);
        if (attrs) {
          Object.keys(attrs).forEach(k => {
            if (k === 'class') node.className = attrs[k];
            else if (k === 'style') node.setAttribute('style', attrs[k]);
            else node.setAttribute(k, attrs[k]);
          });
        }
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
      }

      // Populate filter dropdowns
      const releaseSelect = document.getElementById('filter-release');
      const depReleaseSelect = document.getElementById('dep-filter-release');
      data.releases.forEach(r => {
        releaseSelect.appendChild(el('option', { value: r.id }, r.version + ' · ' + r.name));
        depReleaseSelect.appendChild(el('option', { value: r.id }, r.version + ' · ' + r.name));
      });

      const ownerSelect = document.getElementById('filter-owner');
      data.members.forEach(m => {
        const opt = el('option', { value: m.id }, m.name);
        ownerSelect.appendChild(opt);
      });

      // Render KPIs
      function renderKpis() {
        const stories = data.stories;
        const doneStories = stories.filter(s => s.status === 'done').length;
        const totalPoints = stories.reduce((sum, s) => sum + s.points, 0);
        const donePoints = stories.filter(s => s.status === 'done').reduce((sum, s) => sum + s.points, 0);

        let totalTasks = 0, doneTasks = 0, blockedTasks = 0, totalSub = 0, doneSub = 0, totalAc = 0, verifiedAc = 0;
        stories.forEach(s => {
          totalAc += s.acceptanceCriteria.length;
          verifiedAc += s.acceptanceCriteria.filter(c => c.verified).length;
          s.tasks.forEach(t => {
            totalTasks += 1;
            if (t.status === 'done') doneTasks += 1;
            if (t.status === 'blocked') blockedTasks += 1;
            totalSub += t.subtasks.length;
            doneSub += t.subtasks.filter(sub => sub.completed).length;
          });
        });

        const storyPct = stories.length ? Math.round((doneStories / stories.length) * 100) : 0;
        const ptsPct = totalPoints ? Math.round((donePoints / totalPoints) * 100) : 0;
        const taskPct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;
        const acPct = totalAc ? Math.round((verifiedAc / totalAc) * 100) : 0;

        const cards = [
          { label: 'Stories Completed', num: doneStories, den: stories.length, right: storyPct + '%', pct: storyPct, color: '#16a34a' },
          { label: 'Story Points Delivered', num: donePoints, den: totalPoints, right: ptsPct + '%', pct: ptsPct, color: '#8b2635' },
          {
            label: 'Tasks & Subtasks',
            num: doneTasks,
            den: totalTasks,
            right: doneSub + '/' + totalSub + ' subtasks',
            pct: taskPct,
            color: blockedTasks > 0 ? '#dc2626' : '#0f172a',
            note: blockedTasks > 0 ? blockedTasks + ' blocked task' + (blockedTasks === 1 ? '' : 's') : null,
          },
          { label: 'Acceptance Criteria Verified', num: verifiedAc, den: totalAc, right: acPct + '%', pct: acPct, color: '#0f172a' },
        ];

        const grid = document.getElementById('kpi-grid');
        grid.textContent = '';
        cards.forEach(c => {
          const cell = el('div', { class: 'kpi-cell' });
          cell.appendChild(el('div', { class: 'kpi-label' }, c.label));
          const row = el('div', { class: 'kpi-row' });
          const val = el('div', { class: 'kpi-value tabular' });
          val.appendChild(document.createTextNode(String(c.num)));
          val.appendChild(el('span', { class: 'kpi-denom' }, '/' + c.den));
          row.appendChild(val);
          row.appendChild(el('div', { class: 'kpi-pct mono' }, c.right));
          cell.appendChild(row);
          const track = el('div', { class: 'bar-track' });
          track.appendChild(el('div', { class: 'bar-fill', style: 'width:' + c.pct + '%;background:' + c.color }));
          cell.appendChild(track);
          if (c.note) {
            cell.appendChild(el('div', { style: 'margin-top:6px;font-size:11px;color:#b91c1c;font-weight:600;' }, c.note));
          }
          grid.appendChild(cell);
        });
      }

      function getFilteredStories() {
        const q = state.search.trim().toLowerCase();
        return data.stories.filter(s => {
          if (state.status !== 'all' && s.status !== state.status) return false;
          if (state.priority !== 'all' && s.priority !== state.priority) return false;
          if (state.release === 'unassigned' && s.releaseId !== null) return false;
          if (state.release !== 'all' && state.release !== 'unassigned' && s.releaseId !== state.release) return false;
          if (state.owner !== 'all' && s.assigneeId !== state.owner) return false;
          if (q) {
            const hay = [
              s.hierarchicalNumber || '', String(s.domainSeq || ''), s.code, s.itemTypeLabel || '', s.title, s.domain, s.asA, s.iWant, s.soThat, s.givenPreconditions || '', s.whenTrigger || '', s.thenOutcome || '', s.description,
              ...s.acceptanceCriteria.map(c => c.text),
              ...s.tasks.map(t => t.title + ' ' + t.subtasks.map(sub => sub.title).join(' '))
            ].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
      }

      function renderStories() {
        const list = document.getElementById('stories-list');
        list.textContent = '';
        const visible = getFilteredStories();
        const pts = visible.reduce((sum, s) => sum + s.points, 0);

        const domainMap = new Map();
        visible.forEach(s => {
          const dKey = String(s.domainSeq || 1) + '::' + (s.domain || 'Core');
          if (!domainMap.has(dKey)) {
            domainMap.set(dKey, { key: dKey, domainSeq: s.domainSeq || 1, domain: s.domain || 'Core', stories: [] });
          }
          domainMap.get(dKey).stories.push(s);
        });
        const domainGroups = Array.from(domainMap.values()).sort((a, b) => a.domainSeq - b.domainSeq);
        document.getElementById('story-count-label').textContent = domainGroups.length + ' domains · ' + visible.length + ' items · ' + pts + ' pts';

        const toggleDomainsBtn = document.getElementById('toggle-domains-btn');
        const allDomainsCollapsed = domainGroups.length > 0 && domainGroups.every(g => state.collapsedDomains.has(g.key));
        toggleDomainsBtn.textContent = allDomainsCollapsed ? 'Expand Domains' : 'Collapse Domains';
        toggleDomainsBtn.disabled = domainGroups.length === 0;

        const toggleAllBtn = document.getElementById('toggle-all-btn');
        const allOpen = visible.length > 0 && visible.every(s => state.expanded.has(s.id));
        toggleAllBtn.textContent = allOpen ? 'Collapse All' : 'Expand All';

        if (visible.length === 0) {
          list.appendChild(el('div', { class: 'empty-state' }, 'No user stories or requirements match the active filters.'));
          return;
        }

        domainGroups.forEach(group => {
          const isCollapsed = state.collapsedDomains.has(group.key);
          const groupPts = group.stories.reduce((sum, s) => sum + s.points, 0);
          const groupDone = group.stories.filter(s => s.status === 'done').length;
          const groupStoryCount = group.stories.filter(s => s.itemType !== 'requirement').length;
          const groupReqCount = group.stories.filter(s => s.itemType === 'requirement').length;
          const typeSummary = [
            groupStoryCount > 0 ? groupStoryCount + (groupStoryCount === 1 ? ' story' : ' stories') : null,
            groupReqCount > 0 ? groupReqCount + (groupReqCount === 1 ? ' req' : ' reqs') : null,
          ].filter(Boolean).join(', ');

          const groupSection = el('div', { class: 'domain-group' });
          const groupHeader = el('button', {
            type: 'button',
            class: 'domain-header',
            'aria-expanded': String(!isCollapsed),
            'aria-label': (isCollapsed ? 'Expand ' : 'Collapse ') + 'domain ' + group.domainSeq + ' ' + group.domain,
          });
          groupHeader.addEventListener('click', () => {
            if (state.collapsedDomains.has(group.key)) state.collapsedDomains.delete(group.key);
            else state.collapsedDomains.add(group.key);
            renderStories();
          });

          const headerLeft = el('div', { style: 'display:flex;align-items:center;gap:10px;min-width:0;' });
          headerLeft.appendChild(el('span', {
            class: 'mono',
            style: 'color:#475569;font-size:12px;width:12px;text-align:center;flex-shrink:0;'
          }, isCollapsed ? '▸' : '▾'));
          headerLeft.appendChild(el('span', {
            class: 'mono tabular',
            style: 'display:inline-flex;align-items:center;justify-content:center;min-width:24px;padding:2px 6px;border-radius:4px;background:#0f172a;color:#ffffff;font-size:12px;font-weight:700;flex-shrink:0;'
          }, String(group.domainSeq)));
          headerLeft.appendChild(el('span', {
            style: 'font-size:13.5px;font-weight:700;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
          }, group.domain));
          headerLeft.appendChild(el('span', {
            class: 'mono tabular',
            style: 'font-size:12px;color:#64748b;white-space:nowrap;'
          }, '· ' + typeSummary + ' · ' + groupPts + ' pts · ' + groupDone + ' done'));
          groupHeader.appendChild(headerLeft);

          groupHeader.appendChild(el('span', {
            class: 'no-print',
            style: 'font-size:11px;font-weight:500;color:#64748b;white-space:nowrap;flex-shrink:0;'
          }, isCollapsed ? 'Show list' : 'Hide list'));

          groupSection.appendChild(groupHeader);

          const itemsWrap = el('div', { class: 'domain-items' + (isCollapsed ? ' is-collapsed' : '') });
          group.stories.forEach(story => {
          const isOpen = state.expanded.has(story.id);
          const item = el('div', { class: 'story-item' });
          const rel = story.releaseId ? releaseById.get(story.releaseId) : null;
          const owner = story.assigneeId ? memberById.get(story.assigneeId) : null;
          const doneTasks = story.tasks.filter(t => t.status === 'done').length;
          const verifiedAc = story.acceptanceCriteria.filter(c => c.verified).length;
          const totalSub = story.tasks.reduce((sum, t) => sum + t.subtasks.length, 0);
          const doneSub = story.tasks.reduce((sum, t) => sum + t.subtasks.filter(sub => sub.completed).length, 0);

          const btn = el('button', { type: 'button', class: 'story-summary', 'aria-expanded': String(isOpen) });
          btn.addEventListener('click', () => {
            if (state.expanded.has(story.id)) state.expanded.delete(story.id);
            else state.expanded.add(story.id);
            renderStories();
          });

          btn.appendChild(el('span', { class: 'mono', style: 'color:#64748b;font-size:11px;' }, isOpen ? '▾' : '▸'));
          btn.appendChild(el('span', { class: 'mono tabular', style: 'font-size:12px;font-weight:700;color:#0f172a;' }, (story.hierarchicalNumber || '') + ' · ' + story.code));

          const titleWrap = el('div', { style: 'min-width:0;' });
          titleWrap.appendChild(el('div', { class: 'story-title' }, story.title));
          const submeta = [
            story.itemType === 'requirement' ? 'Requirement' : 'Story',
            doneTasks + '/' + story.tasks.length + ' tasks',
            totalSub > 0 ? doneSub + '/' + totalSub + ' subtasks' : null,
            verifiedAc + '/' + story.acceptanceCriteria.length + ' criteria verified',
          ].filter(Boolean).join(' · ');
          titleWrap.appendChild(el('div', { class: 'story-submeta tabular' }, submeta));
          btn.appendChild(titleWrap);

          btn.appendChild(el('span', { class: 'status-' + story.status, style: 'font-size:12px;font-weight:600;' }, story.statusLabel));
          btn.appendChild(el('span', { class: 'prio-' + story.priority + ' hide-md', style: 'font-size:12px;font-weight:600;' }, story.priorityShort + ' ' + story.priorityLabel));
          btn.appendChild(el('span', { class: 'hide-md', style: 'font-size:12px;color:#475569;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' }, rel ? rel.version + ' · ' + rel.name : 'Unassigned'));
          btn.appendChild(el('span', { class: 'hide-md', style: 'font-size:12px;color:#475569;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' }, owner ? owner.name : 'Unassigned'));
          btn.appendChild(el('span', { class: 'mono text-right hide-md', style: 'font-size:12px;color:#475569;' }, story.points + ' pt'));
          item.appendChild(btn);

          if (isOpen) {
            const detail = el('div', { class: 'story-detail' });
            if (story.itemType === 'requirement') {
              if (story.givenPreconditions || story.whenTrigger || story.thenOutcome) {
                const gwt = el('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:14px;' });
                [
                  ['Given (Preconditions)', story.givenPreconditions || '—'],
                  ['When (Action / Trigger)', story.whenTrigger || '—'],
                  ['Then (Expected Outcome)', story.thenOutcome || '—'],
                ].forEach(([lbl, val]) => {
                  const box = el('div', { style: 'background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;font-size:12px;' });
                  box.appendChild(el('div', { style: 'font-weight:600;color:#334155;margin-bottom:3px;' }, lbl));
                  box.appendChild(el('div', { style: 'color:#475569;line-height:1.45;' }, val));
                  gwt.appendChild(box);
                });
                detail.appendChild(gwt);
              }
            } else if (story.asA || story.iWant || story.soThat) {
              const p = el('p', { class: 'narrative' });
              p.appendChild(el('strong', null, 'As a '));
              p.appendChild(document.createTextNode((story.asA || 'user') + ', '));
              p.appendChild(el('strong', null, 'I want '));
              p.appendChild(document.createTextNode((story.iWant || '…') + ', '));
              p.appendChild(el('strong', null, 'so that '));
              p.appendChild(document.createTextNode((story.soThat || '…') + '.'));
              detail.appendChild(p);
            }
            if (story.description) {
              detail.appendChild(el('p', { class: 'spec-notes' }, story.description));
            }

            const grid = el('div', { class: 'detail-grid' });

            // Acceptance criteria column
            const acCol = el('div');
            acCol.appendChild(el('h3', { class: 'section-heading' }, 'Acceptance Criteria (' + verifiedAc + '/' + story.acceptanceCriteria.length + ' verified)'));
            if (story.acceptanceCriteria.length === 0) {
              acCol.appendChild(el('div', { style: 'font-size:12px;color:#94a3b8;' }, 'No acceptance criteria recorded.'));
            } else {
              const ul = el('ul', { class: 'checklist' });
              story.acceptanceCriteria.forEach(c => {
                const li = el('li', { class: 'ac-row' + (c.verified ? ' verified' : '') });
                li.appendChild(el('span', { class: 'check-mark', style: c.verified ? 'color:#15803d;' : 'color:#94a3b8;' }, c.verified ? '[PASS]' : '[OPEN]'));
                li.appendChild(el('span', null, c.text));
                ul.appendChild(li);
              });
              acCol.appendChild(ul);
            }
            grid.appendChild(acCol);

            // Tasks & Subtasks column
            const taskCol = el('div');
            taskCol.appendChild(el('h3', { class: 'section-heading' }, 'Tasks & Subtasks (' + doneTasks + '/' + story.tasks.length + ' tasks done)'));
            if (story.tasks.length === 0) {
              taskCol.appendChild(el('div', { style: 'font-size:12px;color:#94a3b8;' }, 'No tasks added to this story.'));
            } else {
              const ul = el('ul', { class: 'checklist' });
              story.tasks.forEach(t => {
                const card = el('li', { class: 'task-card' });
                const top = el('div', { class: 'task-top' });
                top.appendChild(el('span', { style: t.status === 'done' ? 'text-decoration:line-through;color:#94a3b8;' : '' }, t.title));
                top.appendChild(el('span', { class: 'status-' + t.status, style: 'font-size:11.5px;white-space:nowrap;' }, t.statusLabel));
                card.appendChild(top);

                const tOwner = t.assigneeId ? memberById.get(t.assigneeId) : null;
                card.appendChild(el('div', { class: 'task-meta mono' }, (tOwner ? tOwner.name : 'Unassigned') + ' · ' + t.estimateHours + 'h estimate'));

                if (t.subtasks.length > 0) {
                  const subUl = el('ul', { class: 'subtask-list' });
                  t.subtasks.forEach(sub => {
                    const subLi = el('li', { class: sub.completed ? 'subtask-done' : '' }, (sub.completed ? '[x] ' : '[ ] ') + sub.title);
                    subUl.appendChild(subLi);
                  });
                  card.appendChild(subUl);
                }
                ul.appendChild(card);
              });
              taskCol.appendChild(ul);
            }
            grid.appendChild(taskCol);

            detail.appendChild(grid);
            item.appendChild(detail);
          }

          itemsWrap.appendChild(item);
          });

          groupSection.appendChild(itemsWrap);
          list.appendChild(groupSection);
        });
      }

      function renderDependencies() {
        const tbody = document.getElementById('dependencies-table-body');
        tbody.textContent = '';
        const q = state.depSearch.trim().toLowerCase();
        const deps = (data.dependencies || []).filter(d => {
          if (state.depStatus !== 'all' && d.status !== state.depStatus) return false;
          if (state.depRelease === 'unassigned' && d.releaseId !== null) return false;
          if (state.depRelease !== 'all' && state.depRelease !== 'unassigned' && d.releaseId !== state.depRelease) return false;
          if (q) {
            const hay = [d.code, d.title, d.description, d.ownerTeam, d.typeLabel].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        const blocked = deps.filter(d => d.status === 'blocked').length;
        const resolved = deps.filter(d => d.status === 'resolved').length;
        document.getElementById('dep-count-label').textContent =
          deps.length + ' dependencies · ' + resolved + ' resolved' + (blocked ? ' · ' + blocked + ' blocked' : '');

        if (deps.length === 0) {
          const tr = el('tr');
          tr.appendChild(el('td', { colspan: '7', class: 'empty-state' }, 'No dependencies match the active filters.'));
          tbody.appendChild(tr);
          return;
        }

        const storyById = new Map(data.stories.map(s => [s.id, s]));
        deps.forEach(dep => {
          const rel = dep.releaseId ? releaseById.get(dep.releaseId) : null;
          const contact = dep.assigneeId ? memberById.get(dep.assigneeId) : null;
          const tr = el('tr');

          tr.appendChild(el('td', { class: 'mono', style: 'font-size:12px;font-weight:600;color:#475569;white-space:nowrap;' }, dep.code));

          const infoTd = el('td');
          infoTd.appendChild(el('div', { style: 'font-weight:600;color:#0f172a;' }, dep.title));
          const metaParts = [dep.typeLabel, dep.ownerTeam ? 'Owner: ' + dep.ownerTeam : null];
          const linkedCodes = (dep.linkedStoryIds || []).map(id => storyById.get(id)).filter(Boolean).map(s => s.code);
          if (linkedCodes.length > 0) metaParts.push('Impacts: ' + linkedCodes.join(', '));
          infoTd.appendChild(el('div', { style: 'font-size:12px;color:#64748b;margin-top:2px;' }, metaParts.filter(Boolean).join(' · ')));
          if (dep.description) {
            infoTd.appendChild(el('div', { style: 'font-size:12px;color:#475569;margin-top:4px;max-width:560px;' }, dep.description));
          }
          tr.appendChild(infoTd);

          tr.appendChild(el('td', { class: 'status-' + dep.status, style: 'font-weight:600;white-space:nowrap;font-size:12px;' }, dep.statusLabel));
          tr.appendChild(el('td', { class: 'prio-' + dep.priority, style: 'font-weight:600;white-space:nowrap;font-size:12px;' }, dep.priorityShort + ' ' + dep.priorityLabel));
          tr.appendChild(el('td', { style: 'font-size:12px;color:#475569;white-space:nowrap;' }, rel ? rel.version + ' · ' + rel.name : 'Unassigned'));
          tr.appendChild(el('td', { style: 'font-size:12px;color:#475569;white-space:nowrap;' }, contact ? contact.name : 'Unassigned'));
          tr.appendChild(el('td', { class: 'mono', style: 'font-size:12px;color:#475569;white-space:nowrap;' }, dep.dueDate || '—'));

          tbody.appendChild(tr);
        });
      }

      function renderReleasesAndBreakdowns() {
        const tbody = document.getElementById('releases-table-body');
        tbody.textContent = '';

        if (data.releases.length === 0) {
          const tr = el('tr');
          const td = el('td', { colspan: '9', class: 'empty-state' }, 'No releases defined in this export scope.');
          tr.appendChild(td);
          tbody.appendChild(tr);
        } else {
          data.releases.forEach(rel => {
            const relStories = data.stories.filter(s => s.releaseId === rel.id);
            const relDeps = (data.dependencies || []).filter(d => d.releaseId === rel.id);
            const resolvedDeps = relDeps.filter(d => d.status === 'resolved').length;
            const blockedDeps = relDeps.filter(d => d.status === 'blocked').length;
            const doneStories = relStories.filter(s => s.status === 'done').length;
            const pts = relStories.reduce((sum, s) => sum + s.points, 0);
            const donePts = relStories.filter(s => s.status === 'done').reduce((sum, s) => sum + s.points, 0);
            const totalTasks = relStories.reduce((sum, s) => sum + s.tasks.length, 0);
            const doneTasks = relStories.reduce((sum, s) => sum + s.tasks.filter(t => t.status === 'done').length, 0);
            const totalAc = relStories.reduce((sum, s) => sum + s.acceptanceCriteria.length, 0);
            const verifiedAc = relStories.reduce((sum, s) => sum + s.acceptanceCriteria.filter(c => c.verified).length, 0);
            const pct = relStories.length ? Math.round((doneStories / relStories.length) * 100) : 0;

            const tr = el('tr', { class: 'clickable' });
            tr.addEventListener('click', () => {
              state.release = rel.id;
              releaseSelect.value = rel.id;
              setTab('requirements');
              renderStories();
            });

            const nameTd = el('td');
            nameTd.appendChild(el('div', { style: 'font-weight:600;' }, rel.version + ' · ' + rel.name));
            if (rel.goal) nameTd.appendChild(el('div', { style: 'font-size:12px;color:#64748b;margin-top:2px;' }, rel.goal));
            tr.appendChild(nameTd);

            tr.appendChild(el('td', { class: 'status-' + rel.status, style: 'font-weight:600;white-space:nowrap;' }, rel.statusLabel));
            tr.appendChild(el('td', { class: 'mono', style: 'white-space:nowrap;font-size:12px;color:#475569;' }, (rel.startDate ? rel.startDate + ' → ' : 'Target ') + rel.targetDate));
            tr.appendChild(el('td', { class: 'mono text-right' }, doneStories + '/' + relStories.length));
            tr.appendChild(el('td', { class: 'mono text-right' }, donePts + '/' + pts + ' pt'));
            tr.appendChild(el('td', { class: 'mono text-right' }, doneTasks + '/' + totalTasks));
            tr.appendChild(el('td', { class: 'mono text-right' }, verifiedAc + '/' + totalAc));
            tr.appendChild(el('td', {
              class: 'mono text-right',
              style: blockedDeps > 0 ? 'color:#b91c1c;font-weight:600;white-space:nowrap;' : 'white-space:nowrap;'
            }, relDeps.length === 0 ? '—' : resolvedDeps + '/' + relDeps.length + (blockedDeps > 0 ? ' (' + blockedDeps + ' blk)' : '')));

            const progTd = el('td');
            const wrap = el('div', { style: 'display:flex;align-items:center;gap:10px;' });
            const track = el('div', { class: 'bar-track', style: 'flex:1;margin-top:0;' });
            track.appendChild(el('div', { class: 'bar-fill', style: 'width:' + pct + '%;' }));
            wrap.appendChild(track);
            wrap.appendChild(el('span', { class: 'mono', style: 'font-size:12px;width:36px;text-align:right;' }, pct + '%'));
            progTd.appendChild(wrap);
            tr.appendChild(progTd);

            tbody.appendChild(tr);
          });
        }

        // Status breakdown
        const statusOrder = [
          { key: 'backlog', label: 'Backlog', color: '#94a3b8' },
          { key: 'ready', label: 'Ready', color: '#64748b' },
          { key: 'in_progress', label: 'In Progress', color: '#2563eb' },
          { key: 'in_review', label: 'In Review', color: '#d97706' },
          { key: 'done', label: 'Done', color: '#16a34a' },
        ];
        const statusHost = document.getElementById('status-breakdown');
        statusHost.textContent = '';
        const stacked = el('div', { class: 'stacked-bar' });
        const total = Math.max(1, data.stories.length);
        statusOrder.forEach(st => {
          const count = data.stories.filter(s => s.status === st.key).length;
          if (count > 0) {
            stacked.appendChild(el('div', { style: 'width:' + ((count / total) * 100) + '%;background:' + st.color + ';' }));
          }
        });
        statusHost.appendChild(stacked);
        statusOrder.forEach(st => {
          const items = data.stories.filter(s => s.status === st.key);
          const pts = items.reduce((sum, s) => sum + s.points, 0);
          const row = el('div', { style: 'display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:12.5px;' });
          const left = el('span', { style: 'display:inline-flex;align-items:center;gap:8px;' });
          left.appendChild(el('span', { style: 'width:9px;height:9px;border-radius:2px;background:' + st.color + ';display:inline-block;' }));
          left.appendChild(document.createTextNode(st.label));
          row.appendChild(left);
          row.appendChild(el('span', { class: 'mono', style: 'color:#475569;' }, items.length + ' stories · ' + pts + ' pt'));
          statusHost.appendChild(row);
        });

        // Priority breakdown
        const prioOrder = [
          { key: 'critical', label: 'P0 Critical', color: '#dc2626' },
          { key: 'high', label: 'P1 High', color: '#d97706' },
          { key: 'medium', label: 'P2 Medium', color: '#2563eb' },
          { key: 'low', label: 'P3 Low', color: '#94a3b8' },
        ];
        const prioHost = document.getElementById('priority-breakdown');
        prioHost.textContent = '';
        prioOrder.forEach(pr => {
          const items = data.stories.filter(s => s.priority === pr.key);
          const done = items.filter(s => s.status === 'done').length;
          const pct = items.length ? Math.round((done / items.length) * 100) : 0;
          const wrap = el('div', { style: 'margin-bottom:14px;' });
          const top = el('div', { style: 'display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;' });
          top.appendChild(el('span', { class: 'prio-' + pr.key, style: 'font-weight:600;' }, pr.label));
          top.appendChild(el('span', { class: 'mono', style: 'color:#475569;' }, done + '/' + items.length + ' done (' + pct + '%)'));
          wrap.appendChild(top);
          const track = el('div', { class: 'bar-track', style: 'margin-top:0;' });
          track.appendChild(el('div', { class: 'bar-fill', style: 'width:' + pct + '%;background:' + pr.color + ';' }));
          wrap.appendChild(track);
          prioHost.appendChild(wrap);
        });
      }

      function renderTimeline() {
        const MONTH_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        const MONTH_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
        const WEEKDAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

        document.querySelectorAll('.tl-mode-btn').forEach(btn => {
          btn.classList.toggle('active', btn.getAttribute('data-tl-mode') === state.tlMode);
        });

        const showNav = state.tlMode !== 'all';
        document.getElementById('tl-prev-btn').classList.toggle('hidden', !showNav);
        document.getElementById('tl-today-btn').classList.toggle('hidden', !showNav);
        document.getElementById('tl-next-btn').classList.toggle('hidden', !showNav);

        const host = document.getElementById('timeline-body');
        host.textContent = '';
        if (data.releases.length === 0) {
          document.getElementById('timeline-range-label').textContent = 'No releases';
          host.appendChild(el('div', { class: 'empty-state' }, 'No releases scheduled for this project.'));
          return;
        }

        const MS_DAY = 86400000;
        const parse = iso => {
          const p = iso.split('-').map(Number);
          return Date.UTC(p[0], p[1] - 1, p[2]);
        };
        const fmt = ms => {
          const d = new Date(ms);
          return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
        };
        const now = new Date();
        const todayIso = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

        const rows = data.releases.map((r, i) => {
          const end = parse(r.targetDate);
          const start = r.startDate ? Math.min(parse(r.startDate), end - 3 * MS_DAY) : (i > 0 ? Math.min(parse(data.releases[i - 1].targetDate), end - 21 * MS_DAY) : end - 28 * MS_DAY);
          return { rel: r, start, end };
        });

        let minMs, maxMs;
        const axisCols = [];

        if (state.tlMode === '1w') {
          const anchor = new Date(Date.UTC(state.tlYear, state.tlMonth, state.tlDay));
          const sunday = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate() - anchor.getUTCDay()));
          minMs = sunday.getTime();
          maxMs = minMs + 7 * MS_DAY;
          for (let i = 0; i < 7; i++) {
            const cMs = minMs + i * MS_DAY;
            const d = new Date(cMs);
            axisCols.push({
              label: WEEKDAYS[d.getUTCDay()] + ' ' + MONTH_SHORT[d.getUTCMonth()] + ' ' + d.getUTCDate(),
              widthPct: 100 / 7,
              isToday: fmt(cMs) === todayIso,
            });
          }
          const lastD = new Date(maxMs - MS_DAY);
          const lbl = sunday.getUTCFullYear() !== lastD.getUTCFullYear()
            ? MONTH_SHORT[sunday.getUTCMonth()] + ' ' + sunday.getUTCDate() + ', ' + sunday.getUTCFullYear() + ' – ' + MONTH_SHORT[lastD.getUTCMonth()] + ' ' + lastD.getUTCDate() + ', ' + lastD.getUTCFullYear()
            : sunday.getUTCMonth() !== lastD.getUTCMonth()
            ? MONTH_SHORT[sunday.getUTCMonth()] + ' ' + sunday.getUTCDate() + ' – ' + MONTH_SHORT[lastD.getUTCMonth()] + ' ' + lastD.getUTCDate() + ', ' + lastD.getUTCFullYear()
            : MONTH_SHORT[sunday.getUTCMonth()] + ' ' + sunday.getUTCDate() + ' – ' + lastD.getUTCDate() + ', ' + sunday.getUTCFullYear();
          document.getElementById('timeline-range-label').textContent = lbl;
        } else if (state.tlMode === '1m') {
          minMs = Date.UTC(state.tlYear, state.tlMonth, 1);
          maxMs = Date.UTC(state.tlYear, state.tlMonth + 1, 1);
          const daysInMonth = Math.round((maxMs - minMs) / MS_DAY);
          const mShort = MONTH_SHORT[state.tlMonth];
          for (let sDay = 1; sDay <= daysInMonth; sDay += 7) {
            const eDay = Math.min(sDay + 6, daysInMonth);
            const segMs = (eDay - sDay + 1) * MS_DAY;
            axisCols.push({
              label: sDay === eDay ? mShort + ' ' + sDay : mShort + ' ' + sDay + '–' + eDay,
              widthPct: (segMs / (maxMs - minMs)) * 100,
              isToday: false,
            });
          }
          document.getElementById('timeline-range-label').textContent = MONTH_LONG[state.tlMonth] + ' ' + state.tlYear;
        } else {
          minMs = Math.min(...rows.map(r => r.start));
          maxMs = Math.max(...rows.map(r => r.end));
          document.getElementById('timeline-range-label').textContent = fmt(minMs) + ' → ' + fmt(maxMs);
        }

        const spanMs = Math.max(MS_DAY, maxMs - minMs);

        if (axisCols.length > 0) {
          const axisRow = el('div', { class: 'tl-axis-row' });
          axisCols.forEach(c => {
            axisRow.appendChild(el('div', { class: 'tl-axis-col' + (c.isToday ? ' today' : ''), style: 'width:' + c.widthPct + '%;' }, c.label));
          });
          host.appendChild(axisRow);
        }

        rows.forEach(item => {
          const rel = item.rel;
          const relStories = data.stories.filter(s => s.releaseId === rel.id);
          const relDeps = (data.dependencies || []).filter(d => d.releaseId === rel.id);
          const done = relStories.filter(s => s.status === 'done').length;
          const pct = relStories.length ? Math.round((done / relStories.length) * 100) : 0;

          const rowEl = el('div', { class: 'timeline-row' });
          const header = el('div', { style: 'display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:baseline;' });
          const left = el('div');
          left.appendChild(el('span', { class: 'mono', style: 'font-weight:700;margin-right:8px;' }, rel.version));
          left.appendChild(el('span', { style: 'font-weight:600;margin-right:8px;' }, rel.name));
          left.appendChild(el('span', { class: 'status-' + rel.status, style: 'font-size:12px;font-weight:600;' }, rel.statusLabel));
          header.appendChild(left);
          const depSuffix = relDeps.length > 0 ? ' · ' + relDeps.length + (relDeps.length === 1 ? ' dep' : ' deps') : '';
          header.appendChild(el('div', { class: 'mono', style: 'font-size:12px;color:#64748b;' }, fmt(item.start) + ' → ' + rel.targetDate + ' · ' + done + '/' + relStories.length + ' stories (' + pct + '%)' + depSuffix));
          rowEl.appendChild(header);

          const track = el('div', { class: 'timeline-track-bg' });
          if (item.end >= minMs && item.start <= maxMs) {
            const clampedStart = Math.max(item.start, minMs);
            const clampedEnd = Math.min(item.end, maxMs);
            const leftPct = ((clampedStart - minMs) / spanMs) * 100;
            const widthPct = Math.max(4, ((clampedEnd - clampedStart) / spanMs) * 100);
            const bar = el('div', { class: 'timeline-bar', style: 'left:' + leftPct + '%;width:' + widthPct + '%;' });
            bar.appendChild(el('div', { class: 'timeline-bar-fill', style: 'width:' + pct + '%;' }));
            bar.appendChild(el('div', { class: 'timeline-bar-label' }, rel.version + ' · ' + pct + '% complete'));
            track.appendChild(bar);
          } else {
            const out = el('div', { style: 'padding:0 12px;line-height:30px;font-size:11.5px;color:#64748b;display:flex;align-items:center;gap:10px;' });
            out.appendChild(document.createTextNode('Outside current window (' + rel.targetDate + ')'));
            const jumpBtn = el('button', { type: 'button', class: 'cal-jump-btn', style: 'color:#8b2635;font-family:inherit;' }, 'Jump to target');
            jumpBtn.addEventListener('click', () => {
              const p = parseIsoParts(rel.targetDate);
              if (p) {
                state.tlYear = p.year;
                state.tlMonth = p.month;
                state.tlDay = p.day;
                renderTimeline();
              }
            });
            out.appendChild(jumpBtn);
            track.appendChild(out);
          }
          rowEl.appendChild(track);

          if (relDeps.length > 0) {
            const depList = el('div', { style: 'margin-top:10px;padding-top:8px;border-top:1px solid #f1f5f9;display:flex;flex-direction:column;gap:4px;' });
            relDeps.forEach(dep => {
              const dRow = el('div', { style: 'display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:12px;' });
              const dLeft = el('span', { style: 'color:#334155;' });
              dLeft.appendChild(el('span', { class: 'mono', style: 'color:#64748b;margin-right:6px;' }, dep.code));
              dLeft.appendChild(document.createTextNode(dep.title));
              if (dep.ownerTeam) dLeft.appendChild(el('span', { style: 'color:#64748b;' }, ' · ' + dep.ownerTeam));
              dRow.appendChild(dLeft);
              const dRight = el('span', { class: 'mono status-' + dep.status, style: 'font-weight:600;white-space:nowrap;' }, dep.statusLabel + (dep.dueDate ? ' · Due ' + dep.dueDate : ''));
              dRow.appendChild(dRight);
              depList.appendChild(dRow);
            });
            rowEl.appendChild(depList);
          }

          host.appendChild(rowEl);
        });
      }

      function renderCalendar() {
        const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
        const WEEKDAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
        const fmtIso = (y, m, d) => y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        const now = new Date();
        const todayIso = fmtIso(now.getFullYear(), now.getMonth(), now.getDate());

        const releasesByDate = new Map();
        data.releases.forEach(r => {
          const list = releasesByDate.get(r.targetDate) || [];
          list.push(r);
          releasesByDate.set(r.targetDate, list);
        });

        const depsByDate = new Map();
        (data.dependencies || []).forEach(d => {
          if (!d.dueDate) return;
          const list = depsByDate.get(d.dueDate) || [];
          list.push(d);
          depsByDate.set(d.dueDate, list);
        });

        function buildCells(year, month) {
          const firstDow = new Date(year, month, 1).getDay();
          const daysInMonth = new Date(year, month + 1, 0).getDate();
          const daysInPrev = new Date(year, month, 0).getDate();
          const cells = [];
          for (let i = firstDow - 1; i >= 0; i--) {
            const d = new Date(year, month - 1, daysInPrev - i);
            cells.push({ iso: fmtIso(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), inMonth: false });
          }
          for (let day = 1; day <= daysInMonth; day++) {
            cells.push({ iso: fmtIso(year, month, day), day: day, inMonth: true });
          }
          const trail = (7 - (cells.length % 7)) % 7;
          for (let day = 1; day <= trail; day++) {
            const d = new Date(year, month + 1, day);
            cells.push({ iso: fmtIso(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), inMonth: false });
          }
          return cells;
        }

        function jumpToReleaseStories(relId) {
          state.release = relId;
          releaseSelect.value = relId;
          setTab('requirements');
          renderStories();
        }

        function jumpToDepTab(relId) {
          const val = relId || 'unassigned';
          state.depRelease = val;
          depReleaseSelect.value = val;
          setTab('dependencies');
          renderDependencies();
        }

        function relPct(relId) {
          const relStories = data.stories.filter(s => s.releaseId === relId);
          const done = relStories.filter(s => s.status === 'done').length;
          return { total: relStories.length, pct: relStories.length ? Math.round((done / relStories.length) * 100) : 0 };
        }

        function miniDepClass(dayDeps) {
          if (dayDeps.some(d => d.status === 'blocked')) return 'has-dep-blocked';
          if (dayDeps.some(d => d.status === 'at_risk')) return 'has-dep-risk';
          if (dayDeps.every(d => d.status === 'resolved')) return 'has-dep-resolved';
          return 'has-dep';
        }

        // Update Jump Links
        const jumpHost = document.getElementById('cal-jump-links');
        jumpHost.textContent = '';
        if (data.releases.length > 0) {
          jumpHost.appendChild(el('span', null, 'Jump:'));
          data.releases.forEach((rel, idx) => {
            if (idx > 0) jumpHost.appendChild(el('span', { 'aria-hidden': 'true' }, '·'));
            const jBtn = el('button', { type: 'button', class: 'cal-jump-btn' }, rel.version);
            jBtn.addEventListener('click', () => {
              const p = parseIsoParts(rel.targetDate);
              if (p) {
                state.calYear = p.year;
                state.calMonth = p.month;
                state.calDay = p.day;
                renderCalendar();
              }
            });
            jumpHost.appendChild(jBtn);
          });
        }

        // Mode toggle active classes
        document.querySelectorAll('.cal-mode-btn').forEach(btn => {
          btn.classList.toggle('active', btn.getAttribute('data-cal-mode') === state.calMode);
        });

        const headingEl = document.getElementById('cal-heading');
        const body = document.getElementById('calendar-body');
        body.textContent = '';

        function renderDayEvents(cellEl, iso) {
          (releasesByDate.get(iso) || []).forEach(rel => {
            const stats = relPct(rel.id);
            const btn = el('button', { type: 'button', class: 'cal-event cal-event-rel st-' + rel.status });
            btn.addEventListener('click', () => jumpToReleaseStories(rel.id));
            const top = el('div', { class: 'cal-event-top' });
            top.appendChild(el('span', { class: 'mono', style: 'font-weight:700;color:#0f172a;' }, rel.version));
            top.appendChild(el('span', { class: 'mono', style: 'color:#475569;' }, stats.pct + '%'));
            btn.appendChild(top);
            btn.appendChild(el('div', { class: 'cal-event-title' }, rel.name));
            const sub = el('div', { class: 'cal-event-sub' });
            sub.appendChild(el('span', { class: 'status-' + rel.status }, rel.statusLabel));
            sub.appendChild(el('span', { class: 'mono' }, stats.total + ' st'));
            btn.appendChild(sub);
            cellEl.appendChild(btn);
          });

          (depsByDate.get(iso) || []).forEach(dep => {
            const rel = dep.releaseId ? releaseById.get(dep.releaseId) : null;
            const btn = el('button', { type: 'button', class: 'cal-event cal-event-dep st-' + dep.status });
            btn.addEventListener('click', () => jumpToDepTab(dep.releaseId));
            const top = el('div', { class: 'cal-event-top' });
            top.appendChild(el('span', { class: 'mono', style: 'font-weight:700;color:#334155;' }, dep.code));
            top.appendChild(el('span', { class: 'status-' + dep.status, style: 'font-weight:600;' }, dep.statusLabel));
            btn.appendChild(top);
            btn.appendChild(el('div', { class: 'cal-event-title' }, dep.title));
            const sub = el('div', { class: 'cal-event-sub' });
            sub.appendChild(el('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' }, dep.ownerTeam || 'External'));
            if (rel) sub.appendChild(el('span', { class: 'mono' }, rel.version));
            btn.appendChild(sub);
            cellEl.appendChild(btn);
          });
        }

        if (state.calMode === 'week') {
          const anchor = new Date(state.calYear, state.calMonth, state.calDay);
          const sunday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - anchor.getDay());
          const weekCells = [];
          for (let i = 0; i < 7; i++) {
            const d = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + i);
            weekCells.push({
              iso: fmtIso(d.getFullYear(), d.getMonth(), d.getDate()),
              year: d.getFullYear(),
              month: d.getMonth(),
              day: d.getDate(),
              weekday: WEEKDAYS[i],
            });
          }
          const ws = weekCells[0];
          const we = weekCells[6];
          headingEl.textContent = ws.year !== we.year
            ? MONTH_NAMES[ws.month].slice(0, 3) + ' ' + ws.day + ', ' + ws.year + ' – ' + MONTH_NAMES[we.month].slice(0, 3) + ' ' + we.day + ', ' + we.year
            : ws.month !== we.month
            ? MONTH_NAMES[ws.month].slice(0, 3) + ' ' + ws.day + ' – ' + MONTH_NAMES[we.month].slice(0, 3) + ' ' + we.day + ', ' + we.year
            : MONTH_NAMES[ws.month].slice(0, 3) + ' ' + ws.day + ' – ' + we.day + ', ' + ws.year;

          const wdRow = el('div', { class: 'cal-weekdays' });
          weekCells.forEach(c => {
            wdRow.appendChild(
              el(
                'div',
                { class: 'cal-weekday' + (c.iso === todayIso ? ' today' : '') },
                c.weekday + ' · ' + MONTH_NAMES[c.month].slice(0, 3) + ' ' + c.day
              )
            );
          });
          body.appendChild(wdRow);

          const grid = el('div', { class: 'cal-month-grid' });
          weekCells.forEach(cell => {
            const cellEl = el('div', { class: 'cal-day-cell week-cell' });
            cellEl.appendChild(el('span', { class: 'cal-day-num' + (cell.iso === todayIso ? ' today' : '') }, cell.day));
            renderDayEvents(cellEl, cell.iso);
            grid.appendChild(cellEl);
          });
          body.appendChild(grid);
        } else if (state.calMode === 'month') {
          headingEl.textContent = MONTH_NAMES[state.calMonth] + ' ' + state.calYear;

          const wdRow = el('div', { class: 'cal-weekdays' });
          WEEKDAYS.forEach(w => wdRow.appendChild(el('div', { class: 'cal-weekday' }, w)));
          body.appendChild(wdRow);

          const grid = el('div', { class: 'cal-month-grid' });
          buildCells(state.calYear, state.calMonth).forEach(cell => {
            const cellEl = el('div', { class: 'cal-day-cell' + (cell.inMonth ? '' : ' muted') });
            cellEl.appendChild(el('span', { class: 'cal-day-num' + (cell.iso === todayIso ? ' today' : '') }, cell.day));
            renderDayEvents(cellEl, cell.iso);
            grid.appendChild(cellEl);
          });
          body.appendChild(grid);
        } else if (state.calMode === 'quarter') {
          const months = [0, 1, 2].map(off => {
            const d = new Date(state.calYear, state.calMonth + off, 1);
            return { year: d.getFullYear(), month: d.getMonth() };
          });
          headingEl.textContent =
            MONTH_NAMES[months[0].month].slice(0, 3) + ' ' + months[0].year + ' – ' +
            MONTH_NAMES[months[2].month].slice(0, 3) + ' ' + months[2].year;

          const qGrid = el('div', { class: 'cal-quarter-grid' });
          months.forEach(m => {
            const col = el('div', { class: 'cal-quarter-col' });
            const head = el('div', { class: 'cal-mini-head' });
            const tBtn = el('button', { type: 'button', class: 'cal-mini-title' }, MONTH_NAMES[m.month] + ' ' + m.year);
            tBtn.addEventListener('click', () => {
              state.calYear = m.year;
              state.calMonth = m.month;
              state.calMode = 'month';
              renderCalendar();
            });
            head.appendChild(tBtn);
            const expBtn = el('button', { type: 'button', class: 'cal-jump-btn', style: 'color:#8b2635;font-family:inherit;' }, 'Expand');
            expBtn.addEventListener('click', () => {
              state.calYear = m.year;
              state.calMonth = m.month;
              state.calMode = 'month';
              renderCalendar();
            });
            head.appendChild(expBtn);
            col.appendChild(head);

            const mini = el('div', { class: 'cal-mini-grid' });
            WEEKDAYS.forEach(w => mini.appendChild(el('span', { class: 'cal-mini-wd' }, w.slice(0, 2))));
            buildCells(m.year, m.month).forEach(cell => {
              const dRels = releasesByDate.get(cell.iso) || [];
              const dDeps = depsByDate.get(cell.iso) || [];
              let cls = 'cal-mini-day';
              if (!cell.inMonth) cls += ' muted';
              else if (dRels.length > 0) cls += ' has-rel';
              else if (dDeps.length > 0) cls += ' ' + miniDepClass(dDeps);
              else if (cell.iso === todayIso) cls += ' today';
              const dayBtn = el('button', { type: 'button', class: cls }, cell.day);
              if (dRels.length > 0 || dDeps.length > 0) {
                const tips = [
                  ...dRels.map(r => r.version + ' ' + r.name),
                  ...dDeps.map(d => d.code + ' ' + d.title + ' (' + d.statusLabel + ')'),
                ];
                dayBtn.setAttribute('title', tips.join(' · '));
                dayBtn.addEventListener('click', () => {
                  if (dRels.length > 0) jumpToReleaseStories(dRels[0].id);
                  else jumpToDepTab(dDeps[0].releaseId);
                });
              }
              mini.appendChild(dayBtn);
            });
            col.appendChild(mini);

            const mRels = data.releases.filter(r => {
              const p = parseIsoParts(r.targetDate);
              return p && p.year === m.year && p.month === m.month;
            });
            const mDeps = (data.dependencies || []).filter(d => {
              const p = parseIsoParts(d.dueDate);
              return p && p.year === m.year && p.month === m.month;
            });

            const list = el('div', { class: 'cal-mini-list' });
            if (mRels.length === 0 && mDeps.length === 0) {
              list.appendChild(el('div', { style: 'font-size:11.5px;color:#94a3b8;' }, 'No releases or dependencies due.'));
            } else {
              mRels.forEach(rel => {
                const item = el('button', { type: 'button', class: 'cal-mini-item' });
                item.addEventListener('click', () => jumpToReleaseStories(rel.id));
                const left = el('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' });
                left.appendChild(el('span', { class: 'mono', style: 'font-weight:700;color:#0f172a;margin-right:6px;' }, rel.version));
                left.appendChild(document.createTextNode(rel.name));
                item.appendChild(left);
                item.appendChild(el('span', { class: 'mono', style: 'color:#64748b;flex-shrink:0;' }, rel.targetDate.slice(5)));
                list.appendChild(item);
              });
              mDeps.forEach(dep => {
                const item = el('button', { type: 'button', class: 'cal-mini-item' });
                item.addEventListener('click', () => jumpToDepTab(dep.releaseId));
                const left = el('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' });
                left.appendChild(el('span', { class: 'mono', style: 'font-weight:600;color:#334155;margin-right:6px;' }, dep.code));
                left.appendChild(document.createTextNode(dep.title));
                item.appendChild(left);
                item.appendChild(el('span', { class: 'mono status-' + dep.status, style: 'font-weight:600;flex-shrink:0;' }, dep.dueDate.slice(5)));
                list.appendChild(item);
              });
            }
            col.appendChild(list);
            qGrid.appendChild(col);
          });
          body.appendChild(qGrid);
        } else {
          // Year 12-Month Overview
          const yrRels = data.releases.filter(r => {
            const p = parseIsoParts(r.targetDate);
            return p && p.year === state.calYear;
          }).length;
          const yrDeps = (data.dependencies || []).filter(d => {
            const p = parseIsoParts(d.dueDate);
            return p && p.year === state.calYear;
          }).length;
          headingEl.textContent =
            state.calYear + ' · ' + yrRels + (yrRels === 1 ? ' release' : ' releases') +
            (yrDeps > 0 ? ' · ' + yrDeps + (yrDeps === 1 ? ' dep' : ' deps') : '');

          const yGrid = el('div', { class: 'cal-year-grid' });
          for (let mIdx = 0; mIdx < 12; mIdx++) {
            const cellWrap = el('div', { class: 'cal-year-cell' });
            const mRels = data.releases.filter(r => {
              const p = parseIsoParts(r.targetDate);
              return p && p.year === state.calYear && p.month === mIdx;
            });
            const mDeps = (data.dependencies || []).filter(d => {
              const p = parseIsoParts(d.dueDate);
              return p && p.year === state.calYear && p.month === mIdx;
            });

            const head = el('div', { class: 'cal-mini-head' });
            const mBtn = el('button', { type: 'button', class: 'cal-mini-title' }, MONTH_NAMES[mIdx]);
            mBtn.addEventListener('click', () => {
              state.calMonth = mIdx;
              state.calMode = 'month';
              renderCalendar();
            });
            head.appendChild(mBtn);
            if (mRels.length > 0 || mDeps.length > 0) {
              const countParts = [];
              if (mRels.length > 0) countParts.push(mRels.length + ' rel');
              if (mDeps.length > 0) countParts.push(mDeps.length + (mDeps.length === 1 ? ' dep' : ' deps'));
              head.appendChild(el('span', { class: 'mono', style: 'font-size:11px;color:#8b2635;' }, countParts.join(' · ')));
            }
            cellWrap.appendChild(head);

            const mini = el('div', { class: 'cal-mini-grid' });
            WEEKDAYS.forEach(w => mini.appendChild(el('span', { class: 'cal-mini-wd' }, w[0])));
            buildCells(state.calYear, mIdx).forEach(cell => {
              const dRels = releasesByDate.get(cell.iso) || [];
              const dDeps = depsByDate.get(cell.iso) || [];
              let cls = 'cal-mini-day';
              if (!cell.inMonth) cls += ' muted';
              else if (dRels.length > 0) cls += ' has-rel';
              else if (dDeps.length > 0) cls += ' ' + miniDepClass(dDeps);
              else if (cell.iso === todayIso) cls += ' today';
              const dayBtn = el('button', { type: 'button', class: cls }, cell.day);
              if (cell.inMonth && (dRels.length > 0 || dDeps.length > 0)) {
                const tips = [
                  ...dRels.map(r => r.version + ' ' + r.name),
                  ...dDeps.map(d => d.code + ' ' + d.title + ' (' + d.statusLabel + ')'),
                ];
                dayBtn.setAttribute('title', tips.join(' · '));
                dayBtn.addEventListener('click', () => {
                  if (dRels.length > 0) jumpToReleaseStories(dRels[0].id);
                  else jumpToDepTab(dDeps[0].releaseId);
                });
              }
              mini.appendChild(dayBtn);
            });
            cellWrap.appendChild(mini);

            if (mRels.length > 0 || mDeps.length > 0) {
              const list = el('div', { class: 'cal-mini-list' });
              mRels.forEach(rel => {
                const item = el('button', { type: 'button', class: 'cal-mini-item' });
                item.addEventListener('click', () => jumpToReleaseStories(rel.id));
                const left = el('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' });
                left.appendChild(el('span', { class: 'mono', style: 'font-weight:700;color:#0f172a;margin-right:5px;' }, rel.version));
                left.appendChild(document.createTextNode(rel.name));
                item.appendChild(left);
                item.appendChild(el('span', { class: 'mono', style: 'color:#64748b;flex-shrink:0;' }, rel.targetDate.slice(5)));
                list.appendChild(item);
              });
              mDeps.forEach(dep => {
                const item = el('button', { type: 'button', class: 'cal-mini-item' });
                item.addEventListener('click', () => jumpToDepTab(dep.releaseId));
                const left = el('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' });
                left.appendChild(el('span', { class: 'mono', style: 'font-weight:600;color:#334155;margin-right:5px;' }, dep.code));
                left.appendChild(document.createTextNode(dep.title));
                item.appendChild(left);
                item.appendChild(el('span', { class: 'mono status-' + dep.status, style: 'font-weight:600;flex-shrink:0;' }, dep.dueDate.slice(5)));
                list.appendChild(item);
              });
              cellWrap.appendChild(list);
            }

            yGrid.appendChild(cellWrap);
          }
          body.appendChild(yGrid);
        }
      }

      function setTab(nextTab) {
        state.tab = nextTab;
        document.querySelectorAll('.nav-tab[data-tab]').forEach(btn => {
          btn.classList.toggle('active', btn.getAttribute('data-tab') === nextTab);
        });
        document.getElementById('view-requirements').classList.toggle('hidden', nextTab !== 'requirements');
        document.getElementById('view-dependencies').classList.toggle('hidden', nextTab !== 'dependencies');
        document.getElementById('view-releases').classList.toggle('hidden', nextTab !== 'releases');
        document.getElementById('view-calendar').classList.toggle('hidden', nextTab !== 'calendar');
        document.getElementById('view-timeline').classList.toggle('hidden', nextTab !== 'timeline');
      }

      document.querySelectorAll('.nav-tab[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => setTab(btn.getAttribute('data-tab')));
      });

      document.querySelectorAll('.cal-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          state.calMode = btn.getAttribute('data-cal-mode');
          renderCalendar();
        });
      });

      document.getElementById('cal-prev-btn').addEventListener('click', () => {
        if (state.calMode === 'week') {
          const d = new Date(state.calYear, state.calMonth, state.calDay - 7);
          state.calYear = d.getFullYear();
          state.calMonth = d.getMonth();
          state.calDay = d.getDate();
        } else {
          const delta = state.calMode === 'month' ? -1 : state.calMode === 'quarter' ? -3 : -12;
          const d = new Date(state.calYear, state.calMonth + delta, 1);
          state.calYear = d.getFullYear();
          state.calMonth = d.getMonth();
          state.calDay = 1;
        }
        renderCalendar();
      });

      document.getElementById('cal-next-btn').addEventListener('click', () => {
        if (state.calMode === 'week') {
          const d = new Date(state.calYear, state.calMonth, state.calDay + 7);
          state.calYear = d.getFullYear();
          state.calMonth = d.getMonth();
          state.calDay = d.getDate();
        } else {
          const delta = state.calMode === 'month' ? 1 : state.calMode === 'quarter' ? 3 : 12;
          const d = new Date(state.calYear, state.calMonth + delta, 1);
          state.calYear = d.getFullYear();
          state.calMonth = d.getMonth();
          state.calDay = 1;
        }
        renderCalendar();
      });

      document.getElementById('cal-today-btn').addEventListener('click', () => {
        const now = new Date();
        state.calYear = now.getFullYear();
        state.calMonth = now.getMonth();
        state.calDay = now.getDate();
        renderCalendar();
      });

      document.querySelectorAll('.tl-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          state.tlMode = btn.getAttribute('data-tl-mode');
          renderTimeline();
        });
      });

      document.getElementById('tl-prev-btn').addEventListener('click', () => {
        if (state.tlMode === '1w') {
          const d = new Date(Date.UTC(state.tlYear, state.tlMonth, state.tlDay - 7));
          state.tlYear = d.getUTCFullYear();
          state.tlMonth = d.getUTCMonth();
          state.tlDay = d.getUTCDate();
        } else if (state.tlMode === '1m') {
          const d = new Date(Date.UTC(state.tlYear, state.tlMonth - 1, 1));
          state.tlYear = d.getUTCFullYear();
          state.tlMonth = d.getUTCMonth();
          state.tlDay = 1;
        }
        renderTimeline();
      });

      document.getElementById('tl-next-btn').addEventListener('click', () => {
        if (state.tlMode === '1w') {
          const d = new Date(Date.UTC(state.tlYear, state.tlMonth, state.tlDay + 7));
          state.tlYear = d.getUTCFullYear();
          state.tlMonth = d.getUTCMonth();
          state.tlDay = d.getUTCDate();
        } else if (state.tlMode === '1m') {
          const d = new Date(Date.UTC(state.tlYear, state.tlMonth + 1, 1));
          state.tlYear = d.getUTCFullYear();
          state.tlMonth = d.getUTCMonth();
          state.tlDay = 1;
        }
        renderTimeline();
      });

      document.getElementById('tl-today-btn').addEventListener('click', () => {
        const now = new Date();
        state.tlYear = now.getFullYear();
        state.tlMonth = now.getMonth();
        state.tlDay = now.getDate();
        renderTimeline();
      });

      document.getElementById('print-btn').addEventListener('click', () => window.print());

      document.getElementById('search-input').addEventListener('input', e => {
        state.search = e.target.value;
        renderStories();
      });
      document.getElementById('filter-status').addEventListener('change', e => {
        state.status = e.target.value;
        renderStories();
      });
      document.getElementById('filter-priority').addEventListener('change', e => {
        state.priority = e.target.value;
        renderStories();
      });
      releaseSelect.addEventListener('change', e => {
        state.release = e.target.value;
        renderStories();
      });
      ownerSelect.addEventListener('change', e => {
        state.owner = e.target.value;
        renderStories();
      });
      document.getElementById('reset-filters-btn').addEventListener('click', () => {
        state.search = '';
        state.status = 'all';
        state.priority = 'all';
        state.release = 'all';
        state.owner = 'all';
        document.getElementById('search-input').value = '';
        document.getElementById('filter-status').value = 'all';
        document.getElementById('filter-priority').value = 'all';
        releaseSelect.value = 'all';
        ownerSelect.value = 'all';
        renderStories();
      });
      document.getElementById('toggle-domains-btn').addEventListener('click', () => {
        const visible = getFilteredStories();
        const domainKeys = Array.from(
          new Set(visible.map(s => String(s.domainSeq || 1) + '::' + (s.domain || 'Core')))
        );
        const allCollapsed = domainKeys.length > 0 && domainKeys.every(k => state.collapsedDomains.has(k));
        if (allCollapsed) {
          domainKeys.forEach(k => state.collapsedDomains.delete(k));
        } else {
          domainKeys.forEach(k => state.collapsedDomains.add(k));
        }
        renderStories();
      });
      document.getElementById('toggle-all-btn').addEventListener('click', () => {
        const visible = getFilteredStories();
        const allOpen = visible.length > 0 && visible.every(s => state.expanded.has(s.id));
        if (allOpen) {
          visible.forEach(s => state.expanded.delete(s.id));
        } else {
          visible.forEach(s => {
            state.expanded.add(s.id);
            state.collapsedDomains.delete(String(s.domainSeq || 1) + '::' + (s.domain || 'Core'));
          });
        }
        renderStories();
      });

      document.getElementById('dep-search-input').addEventListener('input', e => {
        state.depSearch = e.target.value;
        renderDependencies();
      });
      document.getElementById('dep-filter-status').addEventListener('change', e => {
        state.depStatus = e.target.value;
        renderDependencies();
      });
      depReleaseSelect.addEventListener('change', e => {
        state.depRelease = e.target.value;
        renderDependencies();
      });
      document.getElementById('dep-reset-btn').addEventListener('click', () => {
        state.depSearch = '';
        state.depStatus = 'all';
        state.depRelease = 'all';
        document.getElementById('dep-search-input').value = '';
        document.getElementById('dep-filter-status').value = 'all';
        depReleaseSelect.value = 'all';
        renderDependencies();
      });

      // Default expand top story so structure is immediately clear
      if (data.stories.length > 0) state.expanded.add(data.stories[0].id);

      renderKpis();
      renderStories();
      renderDependencies();
      renderReleasesAndBreakdowns();
      renderCalendar();
      renderTimeline();
    })();
  </script>
</body>
</html>`;
}

export function downloadProjectHtmlReport(
  project: Project,
  releases: Release[],
  stories: UserStory[],
  teamMembers: TeamMember[],
  options: ExportHtmlOptions = {}
): string {
  const html = generateProjectHtmlReport(project, releases, stories, teamMembers, options);
  const slug = project.key.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project';
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `projforge-${slug}-report-${dateStamp}.html`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return filename;
}
