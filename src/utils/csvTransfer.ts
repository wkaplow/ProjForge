import {
  DEPENDENCY_STATUS_META,
  DEPENDENCY_TYPE_META,
  DependencyItem,
  DependencyStatus,
  DependencyType,
  PRIORITY_META,
  PriorityLevel,
  Project,
  REQUIREMENT_ITEM_TYPE_META,
  Release,
  RequirementItemType,
  STORY_STATUS_META,
  StoryStatus,
  TeamMember,
  UserStory,
  getRequirementItemType,
} from '../types/requirements';
import { buildProjectDomainHierarchy, StoryHierarchyNumber } from './domainHierarchy';

export interface CsvStoryImportRow {
  rowNumber: number;
  rawCode: string;
  matchedStoryId: string | null;
  matchedStoryCode: string | null;
  itemType: RequirementItemType;
  title: string;
  status: StoryStatus;
  priority: PriorityLevel;
  points: number;
  releaseId: string | null;
  releaseLabel: string;
  assigneeId: string | null;
  assigneeLabel: string;
  domain: string;
  asA: string;
  iWant: string;
  soThat: string;
  givenPreconditions: string;
  whenTrigger: string;
  thenOutcome: string;
  description: string;
  acceptanceCriteria: string[];
  warnings: string[];
  error: string | null;
}

export interface CsvDependencyImportRow {
  rowNumber: number;
  rawCode: string;
  matchedDependencyId: string | null;
  matchedDependencyCode: string | null;
  title: string;
  type: DependencyType;
  status: DependencyStatus;
  priority: PriorityLevel;
  ownerTeam: string;
  assigneeId: string | null;
  assigneeLabel: string;
  dueDate: string;
  releaseId: string | null;
  releaseLabel: string;
  linkedStoryIds: string[];
  linkedStoryCodes: string[];
  description: string;
  warnings: string[];
  error: string | null;
}

// --- RFC 4180 CSV Core ---

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return lines.join('\r\n');
}

export function parseCsvText(rawInput: string): string[][] {
  const text = rawInput.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'project'
  );
}

// --- Exporters ---

export function exportStoriesCsv(
  stories: UserStory[],
  releases: Release[],
  members: TeamMember[],
  dependencies: DependencyItem[],
  hierarchyByStoryId?: Map<string, StoryHierarchyNumber>,
  domainOrder?: string[]
): string {
  const releaseById = new Map(releases.map((r) => [r.id, r]));
  const memberById = new Map(members.map((m) => [m.id, m]));
  const hierarchyMap =
    hierarchyByStoryId ?? buildProjectDomainHierarchy(stories, domainOrder).byStoryId;

  const sortedStories = [...stories].sort((a, b) => {
    const ha = hierarchyMap.get(a.id);
    const hb = hierarchyMap.get(b.id);
    if (ha && hb) {
      if (ha.domainSeq !== hb.domainSeq) return ha.domainSeq - hb.domainSeq;
      return ha.reqSeq - hb.reqSeq;
    }
    return a.rank - b.rank;
  });

  const headers = [
    'Domain Seq',
    'Domain',
    'Req Number',
    'Code',
    'Type',
    'Title',
    'Status',
    'Priority',
    'Points',
    'Release',
    'Assignee',
    'As A',
    'I Want',
    'So That',
    'Given (Preconditions)',
    'When (Action / Trigger)',
    'Then (Expected Outcome)',
    'Description',
    'Acceptance Criteria',
    'Linked Dependencies',
  ];

  const rows = sortedStories.map((story) => {
    const rel = story.releaseId ? releaseById.get(story.releaseId) : null;
    const member = story.assigneeId ? memberById.get(story.assigneeId) : null;
    const hier = hierarchyMap.get(story.id);
    const itemType = getRequirementItemType(story);
    const linkedDeps = dependencies
      .filter((d) => d.linkedStoryIds.includes(story.id))
      .map((d) => d.code)
      .join(' | ');

    return [
      hier ? hier.domainSeq : '',
      hier ? hier.domain : story.domain,
      hier ? hier.hierarchicalNumber : '',
      story.code,
      REQUIREMENT_ITEM_TYPE_META[itemType].label,
      story.title,
      STORY_STATUS_META[story.status].label,
      PRIORITY_META[story.priority].label,
      story.points,
      rel ? rel.version : '',
      member ? member.name : '',
      story.asA,
      story.iWant,
      story.soThat,
      story.givenPreconditions ?? '',
      story.whenTrigger ?? '',
      story.thenOutcome ?? '',
      story.description,
      story.acceptanceCriteria.map((c) => c.text).join(' | '),
      linkedDeps,
    ];
  });

  return buildCsv(headers, rows);
}

export function downloadStoriesCsv(
  project: Project,
  stories: UserStory[],
  releases: Release[],
  members: TeamMember[],
  dependencies: DependencyItem[],
  hierarchyByStoryId?: Map<string, StoryHierarchyNumber>
): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `projforge-${slugify(project.key || project.name)}-stories-${dateStamp}.csv`;
  const csv = exportStoriesCsv(
    stories,
    releases,
    members,
    dependencies,
    hierarchyByStoryId,
    project.domainOrder
  );
  downloadCsvFile(filename, csv);
  return filename;
}

export function downloadStoriesCsvTemplate(project: Project, releases: Release[]): string {
  const sampleRelease = releases[0]?.version ?? 'v1.0';
  const headers = [
    'Code',
    'Type',
    'Title',
    'Status',
    'Priority',
    'Points',
    'Release',
    'Assignee',
    'Domain',
    'As A',
    'I Want',
    'So That',
    'Given (Preconditions)',
    'When (Action / Trigger)',
    'Then (Expected Outcome)',
    'Description',
    'Acceptance Criteria',
  ];
  const sampleRows = [
    [
      '',
      'Story',
      'Add keyboard shortcut help overlay',
      'Backlog',
      'Medium',
      3,
      sampleRelease,
      '',
      'Workspace',
      'product manager',
      'to view available keyboard shortcuts quickly',
      'I can triage stories without leaving the keyboard',
      '',
      '',
      '',
      'Trigger with ? key outside text inputs.',
      'Pressing ? opens shortcut reference | Pressing Escape closes overlay',
    ],
    [
      '',
      'Requirement',
      'Enforce session idle timeout after 30 minutes',
      'Backlog',
      'High',
      5,
      sampleRelease,
      '',
      'Security',
      '',
      '',
      '',
      'An authenticated user session has no recorded activity for 30 consecutive minutes',
      'The user submits a request or interacts with the workspace',
      'The system invalidates the session token and prompts for re-authentication',
      'Applies to all standard and admin roles.',
      'Expired token returns HTTP 401 | Re-authentication restores previous route',
    ],
  ];
  const filename = `projforge-${slugify(project.key)}-stories-template.csv`;
  downloadCsvFile(filename, buildCsv(headers, sampleRows));
  return filename;
}

export function exportDependenciesCsv(
  dependencies: DependencyItem[],
  releases: Release[],
  members: TeamMember[],
  stories: UserStory[]
): string {
  const releaseById = new Map(releases.map((r) => [r.id, r]));
  const memberById = new Map(members.map((m) => [m.id, m]));
  const storyById = new Map(stories.map((s) => [s.id, s]));

  const headers = [
    'Code',
    'Title',
    'Category',
    'Status',
    'Priority',
    'Provider Team',
    'Internal Contact',
    'Due Date',
    'Release',
    'Linked Stories',
    'Description',
  ];

  const rows = dependencies.map((dep) => {
    const rel = dep.releaseId ? releaseById.get(dep.releaseId) : null;
    const member = dep.assigneeId ? memberById.get(dep.assigneeId) : null;
    const linkedCodes = dep.linkedStoryIds
      .map((id) => storyById.get(id)?.code)
      .filter((code): code is string => Boolean(code))
      .join(' | ');

    return [
      dep.code,
      dep.title,
      DEPENDENCY_TYPE_META[dep.type].label,
      DEPENDENCY_STATUS_META[dep.status].label,
      PRIORITY_META[dep.priority].label,
      dep.ownerTeam,
      member ? member.name : '',
      dep.dueDate,
      rel ? rel.version : '',
      linkedCodes,
      dep.description,
    ];
  });

  return buildCsv(headers, rows);
}

export function downloadDependenciesCsv(
  project: Project,
  dependencies: DependencyItem[],
  releases: Release[],
  members: TeamMember[],
  stories: UserStory[]
): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `projforge-${slugify(project.key || project.name)}-dependencies-${dateStamp}.csv`;
  const csv = exportDependenciesCsv(dependencies, releases, members, stories);
  downloadCsvFile(filename, csv);
  return filename;
}

export function downloadDependenciesCsvTemplate(project: Project, releases: Release[]): string {
  const sampleRelease = releases[0]?.version ?? 'v1.0';
  const headers = [
    'Code',
    'Title',
    'Category',
    'Status',
    'Priority',
    'Provider Team',
    'Internal Contact',
    'Due Date',
    'Release',
    'Linked Stories',
    'Description',
  ];
  const sampleRows = [
    [
      '',
      'Security review for export webhook',
      'Legal & Compliance',
      'Open',
      'High',
      'Security Team',
      '',
      new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      sampleRelease,
      '',
      'Needs sign-off prior to release freeze.',
    ],
  ];
  const filename = `projforge-${slugify(project.key)}-dependencies-template.csv`;
  downloadCsvFile(filename, buildCsv(headers, sampleRows));
  return filename;
}

// --- Normalization Helpers ---

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function pickCell(record: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const val = record[alias];
    if (val !== undefined && val.trim() !== '') {
      return val.trim();
    }
  }
  return '';
}

function normalizeRequirementItemType(
  raw: string,
  hasGivenWhenThen: boolean
): { value: RequirementItemType; warning?: string } {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!key) return { value: hasGivenWhenThen ? 'requirement' : 'story' };
  if (key === 'requirement' || key === 'req' || key === 'functional_requirement' || key === 'spec') {
    return { value: 'requirement' };
  }
  if (key === 'story' || key === 'user_story' || key === 'userstory') {
    return { value: 'story' };
  }
  return {
    value: hasGivenWhenThen ? 'requirement' : 'story',
    warning: `Unknown type "${raw}", defaulted to ${hasGivenWhenThen ? 'Requirement' : 'Story'}`,
  };
}

function normalizeStoryStatus(raw: string): { value: StoryStatus; warning?: string } {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!key) return { value: 'backlog' };
  if (key === 'backlog' || key === 'todo' || key === 'to_do' || key === 'new') {
    return { value: 'backlog' };
  }
  if (key === 'ready' || key === 'refined' || key === 'planned') return { value: 'ready' };
  if (key === 'in_progress' || key === 'inprogress' || key === 'active' || key === 'doing') {
    return { value: 'in_progress' };
  }
  if (key === 'in_review' || key === 'inreview' || key === 'review' || key === 'qa') {
    return { value: 'in_review' };
  }
  if (key === 'done' || key === 'complete' || key === 'completed' || key === 'shipped') {
    return { value: 'done' };
  }
  return { value: 'backlog', warning: `Unknown status "${raw}", defaulted to Backlog` };
}

function normalizePriority(raw: string): { value: PriorityLevel; warning?: string } {
  const key = raw.trim().toLowerCase();
  if (!key) return { value: 'medium' };
  if (key.includes('critical') || key === 'p0' || key === 'urgent' || key === 'blocker') {
    return { value: 'critical' };
  }
  if (key.includes('high') || key === 'p1') return { value: 'high' };
  if (key.includes('medium') || key === 'med' || key === 'p2' || key === 'normal') {
    return { value: 'medium' };
  }
  if (key.includes('low') || key === 'p3') return { value: 'low' };
  return { value: 'medium', warning: `Unknown priority "${raw}", defaulted to Medium` };
}

function normalizeDependencyStatus(raw: string): { value: DependencyStatus; warning?: string } {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!key) return { value: 'open' };
  if (key === 'open' || key === 'active' || key === 'pending') return { value: 'open' };
  if (key === 'at_risk' || key === 'atrisk' || key === 'risk' || key === 'warning') {
    return { value: 'at_risk' };
  }
  if (key === 'blocked' || key === 'blocker') return { value: 'blocked' };
  if (key === 'resolved' || key === 'done' || key === 'closed' || key === 'complete') {
    return { value: 'resolved' };
  }
  return { value: 'open', warning: `Unknown status "${raw}", defaulted to Open` };
}

function normalizeDependencyType(raw: string): { value: DependencyType; warning?: string } {
  const key = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
  if (!key) return { value: 'external_team' };
  if (key.includes('vendor') || key.includes('api') || key.includes('third')) {
    return { value: 'vendor_api' };
  }
  if (key.includes('infra') || key.includes('platform') || key.includes('cloud')) {
    return { value: 'infrastructure' };
  }
  if (key.includes('legal') || key.includes('compliance') || key.includes('security')) {
    return { value: 'legal_compliance' };
  }
  if (key.includes('customer') || key.includes('client')) {
    return { value: 'customer' };
  }
  if (key === 'internal' || key.includes('internal')) return { value: 'internal' };
  if (key.includes('external') || key.includes('team')) return { value: 'external_team' };
  return { value: 'external_team', warning: `Unknown category "${raw}", defaulted to External Team` };
}

function matchRelease(
  raw: string,
  releases: Release[]
): { id: string | null; label: string; warning?: string } {
  const q = raw.trim().toLowerCase();
  if (!q || q === 'unassigned' || q === 'none') return { id: null, label: 'Unassigned' };
  const exact = releases.find(
    (r) =>
      r.version.toLowerCase() === q ||
      r.name.toLowerCase() === q ||
      `${r.version} · ${r.name}`.toLowerCase() === q ||
      `${r.version} - ${r.name}`.toLowerCase() === q
  );
  if (exact) return { id: exact.id, label: `${exact.version} · ${exact.name}` };
  const partial = releases.find(
    (r) => q.includes(r.version.toLowerCase()) || r.name.toLowerCase().includes(q)
  );
  if (partial) return { id: partial.id, label: `${partial.version} · ${partial.name}` };
  return {
    id: null,
    label: 'Unassigned',
    warning: `Release "${raw}" not found; set to Unassigned`,
  };
}

function matchMember(
  raw: string,
  members: TeamMember[]
): { id: string | null; label: string; warning?: string } {
  const q = raw.trim().toLowerCase();
  if (!q || q === 'unassigned' || q === 'none') return { id: null, label: 'Unassigned' };
  const found = members.find(
    (m) =>
      m.name.toLowerCase() === q ||
      m.email.toLowerCase() === q ||
      m.name.toLowerCase().includes(q)
  );
  if (found) return { id: found.id, label: found.name };
  return {
    id: null,
    label: 'Unassigned',
    warning: `Member "${raw}" not found; set to Unassigned`,
  };
}

function normalizeIsoDate(raw: string): { value: string; warning?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: '' };
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return { value: trimmed };
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return { value: parsed.toISOString().slice(0, 10) };
  }
  return { value: '', warning: `Could not parse date "${raw}"` };
}

// --- Preview Parsers ---

export function parseStoriesCsvPreview(
  csvText: string,
  existingStories: UserStory[],
  releases: Release[],
  members: TeamMember[]
): { rows: CsvStoryImportRow[]; headerError: string | null } {
  const matrix = parseCsvText(csvText);
  if (matrix.length < 2) {
    return {
      rows: [],
      headerError:
        matrix.length === 0
          ? 'No CSV rows detected. Paste CSV text or upload a .csv file.'
          : 'CSV needs a header row plus at least one data row.',
    };
  }

  const headers = matrix[0].map(normalizeHeader);
  const hasTitleCol = headers.some((h) =>
    ['title', 'summary', 'name', 'story', 'storytitle'].includes(h)
  );
  if (!hasTitleCol) {
    return {
      rows: [],
      headerError: 'Missing required "Title" column in header row.',
    };
  }

  const storyByCode = new Map(existingStories.map((s) => [s.code.trim().toUpperCase(), s]));

  const rows: CsvStoryImportRow[] = matrix.slice(1).map((cells, idx) => {
    const record: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      if (h) record[h] = cells[colIdx] ?? '';
    });

    const warnings: string[] = [];
    const rawCode = pickCell(record, ['code', 'id', 'storyid', 'storycode', 'key']).toUpperCase();
    const matched = rawCode ? storyByCode.get(rawCode) ?? null : null;

    const title = pickCell(record, ['title', 'summary', 'name', 'story', 'storytitle']);
    const error = title ? null : 'Missing story title';

    const statusRes = normalizeStoryStatus(pickCell(record, ['status', 'state']));
    if (statusRes.warning) warnings.push(statusRes.warning);

    const prioRes = normalizePriority(pickCell(record, ['priority', 'prio', 'severity']));
    if (prioRes.warning) warnings.push(prioRes.warning);

    const rawPts = pickCell(record, ['points', 'storypoints', 'pts', 'estimate']);
    let points = 3;
    if (rawPts !== '') {
      const parsedPts = Number(rawPts);
      if (Number.isFinite(parsedPts) && parsedPts >= 0) {
        points = Math.min(40, Math.round(parsedPts));
      } else {
        warnings.push(`Invalid points "${rawPts}", defaulted to 3`);
      }
    }

    const relRes = matchRelease(
      pickCell(record, ['release', 'releaseversion', 'version', 'targetrelease']),
      releases
    );
    if (relRes.warning) warnings.push(relRes.warning);

    const memRes = matchMember(pickCell(record, ['assignee', 'owner', 'member']), members);
    if (memRes.warning) warnings.push(memRes.warning);

    const rawAc = pickCell(record, ['acceptancecriteria', 'criteria', 'ac']);
    const acceptanceCriteria = rawAc
      ? rawAc
          .split(/\s*[|;]\s*|\r?\n/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const givenPreconditions = pickCell(record, [
      'givenpreconditions',
      'given',
      'preconditions',
      'precondition',
    ]);
    const whenTrigger = pickCell(record, [
      'whenactiontrigger',
      'whentrigger',
      'when',
      'actiontrigger',
      'trigger',
    ]);
    const thenOutcome = pickCell(record, [
      'thenexpectedoutcome',
      'thenoutcome',
      'then',
      'expectedoutcome',
      'outcome',
    ]);

    const hasGwt = Boolean(givenPreconditions || whenTrigger || thenOutcome);
    const typeRes = normalizeRequirementItemType(
      pickCell(record, ['type', 'itemtype', 'requirementtype', 'kind']),
      hasGwt
    );
    if (typeRes.warning) warnings.push(typeRes.warning);

    return {
      rowNumber: idx + 2,
      rawCode,
      matchedStoryId: matched?.id ?? null,
      matchedStoryCode: matched?.code ?? null,
      itemType: typeRes.value,
      title,
      status: statusRes.value,
      priority: prioRes.value,
      points,
      releaseId: relRes.id,
      releaseLabel: relRes.label,
      assigneeId: memRes.id,
      assigneeLabel: memRes.label,
      domain: pickCell(record, ['domain', 'area', 'component', 'module']) || 'Core',
      asA: pickCell(record, ['asa', 'persona', 'role']),
      iWant: pickCell(record, ['iwant', 'capability', 'need']),
      soThat: pickCell(record, ['sothat', 'value', 'benefit']),
      givenPreconditions,
      whenTrigger,
      thenOutcome,
      description: pickCell(record, ['description', 'notes', 'spec', 'details']),
      acceptanceCriteria,
      warnings,
      error,
    };
  });

  return { rows, headerError: null };
}

export function parseDependenciesCsvPreview(
  csvText: string,
  existingDependencies: DependencyItem[],
  releases: Release[],
  members: TeamMember[],
  stories: UserStory[]
): { rows: CsvDependencyImportRow[]; headerError: string | null } {
  const matrix = parseCsvText(csvText);
  if (matrix.length < 2) {
    return {
      rows: [],
      headerError:
        matrix.length === 0
          ? 'No CSV rows detected. Paste CSV text or upload a .csv file.'
          : 'CSV needs a header row plus at least one data row.',
    };
  }

  const headers = matrix[0].map(normalizeHeader);
  const hasTitleCol = headers.some((h) =>
    ['title', 'summary', 'name', 'dependency', 'dependencytitle'].includes(h)
  );
  if (!hasTitleCol) {
    return {
      rows: [],
      headerError: 'Missing required "Title" column in header row.',
    };
  }

  const depByCode = new Map(existingDependencies.map((d) => [d.code.trim().toUpperCase(), d]));
  const storyByCode = new Map(stories.map((s) => [s.code.trim().toUpperCase(), s]));

  const rows: CsvDependencyImportRow[] = matrix.slice(1).map((cells, idx) => {
    const record: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      if (h) record[h] = cells[colIdx] ?? '';
    });

    const warnings: string[] = [];
    const rawCode = pickCell(record, ['code', 'id', 'depid', 'dependencyid', 'dependencycode']).toUpperCase();
    const matched = rawCode ? depByCode.get(rawCode) ?? null : null;

    const title = pickCell(record, ['title', 'summary', 'name', 'dependency', 'dependencytitle']);
    const error = title ? null : 'Missing dependency title';

    const typeRes = normalizeDependencyType(pickCell(record, ['category', 'type', 'kind']));
    if (typeRes.warning) warnings.push(typeRes.warning);

    const statusRes = normalizeDependencyStatus(pickCell(record, ['status', 'state']));
    if (statusRes.warning) warnings.push(statusRes.warning);

    const prioRes = normalizePriority(pickCell(record, ['priority', 'prio', 'severity']));
    if (prioRes.warning) warnings.push(prioRes.warning);

    const dateRes = normalizeIsoDate(
      pickCell(record, ['duedate', 'neededby', 'targetdate', 'date'])
    );
    if (dateRes.warning) warnings.push(dateRes.warning);

    const relRes = matchRelease(
      pickCell(record, ['release', 'releaseversion', 'version', 'associatedrelease']),
      releases
    );
    if (relRes.warning) warnings.push(relRes.warning);

    const memRes = matchMember(
      pickCell(record, ['internalcontact', 'contact', 'assignee', 'owner']),
      members
    );
    if (memRes.warning) warnings.push(memRes.warning);

    const rawLinked = pickCell(record, ['linkedstories', 'stories', 'blockedstories']);
    const linkedStoryIds: string[] = [];
    const linkedStoryCodes: string[] = [];
    if (rawLinked) {
      const tokens = rawLinked
        .split(/\s*[|,;]\s*/)
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean);
      tokens.forEach((token) => {
        const s = storyByCode.get(token);
        if (s) {
          if (!linkedStoryIds.includes(s.id)) {
            linkedStoryIds.push(s.id);
            linkedStoryCodes.push(s.code);
          }
        } else {
          warnings.push(`Linked story "${token}" not found`);
        }
      });
    }

    return {
      rowNumber: idx + 2,
      rawCode,
      matchedDependencyId: matched?.id ?? null,
      matchedDependencyCode: matched?.code ?? null,
      title,
      type: typeRes.value,
      status: statusRes.value,
      priority: prioRes.value,
      ownerTeam:
        pickCell(record, ['providerteam', 'ownerteam', 'team', 'provider', 'vendor']) ||
        'External Team',
      assigneeId: memRes.id,
      assigneeLabel: memRes.label,
      dueDate: dateRes.value,
      releaseId: relRes.id,
      releaseLabel: relRes.label,
      linkedStoryIds,
      linkedStoryCodes,
      description: pickCell(record, ['description', 'notes', 'details']),
      warnings,
      error,
    };
  });

  return { rows, headerError: null };
}
