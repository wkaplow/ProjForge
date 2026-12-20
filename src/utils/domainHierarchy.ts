import { UserStory } from '../types/requirements';

export interface StoryHierarchyNumber {
  domain: string;
  domainSeq: number;
  reqSeq: number;
  hierarchicalNumber: string; // e.g. "1.1", "2.3"
}

export interface DomainGroup {
  domain: string;
  domainSeq: number;
  stories: Array<{
    story: UserStory;
    reqSeq: number;
    hierarchicalNumber: string;
  }>;
  totalPoints: number;
  doneStories: number;
}

export function normalizeDomainName(domain: string | undefined | null): string {
  const trimmed = (domain ?? '').trim();
  return trimmed || 'Core';
}

/**
 * Computes canonical domain sequence numbers (1, 2, 3...) and hierarchical
 * requirement numbers (1.1, 1.2, 2.1...) for a project's stories.
 *
 * Uses `domainOrder` when provided, then appends any additional domains found
 * in stories ordered by their first appearance (lowest story rank).
 */
export function buildProjectDomainHierarchy(
  allProjectStories: UserStory[],
  domainOrder?: string[]
): {
  orderedDomains: string[];
  groups: DomainGroup[];
  byStoryId: Map<string, StoryHierarchyNumber>;
} {
  const sortedStories = [...allProjectStories].sort((a, b) => a.rank - b.rank);

  // Collect canonical domain names in first-appearance order (case-insensitive dedupe)
  const firstSeenByLower = new Map<string, string>();
  const storiesByLower = new Map<string, UserStory[]>();

  sortedStories.forEach((story) => {
    const clean = normalizeDomainName(story.domain);
    const lower = clean.toLowerCase();
    if (!firstSeenByLower.has(lower)) {
      firstSeenByLower.set(lower, clean);
    }
    const bucket = storiesByLower.get(lower) ?? [];
    bucket.push(story);
    storiesByLower.set(lower, bucket);
  });

  const orderedLowers: string[] = [];
  const seenLowers = new Set<string>();

  (domainOrder ?? []).forEach((name) => {
    const clean = normalizeDomainName(name);
    const lower = clean.toLowerCase();
    if (storiesByLower.has(lower) && !seenLowers.has(lower)) {
      seenLowers.add(lower);
      orderedLowers.push(lower);
    }
  });

  firstSeenByLower.forEach((_display, lower) => {
    if (!seenLowers.has(lower)) {
      seenLowers.add(lower);
      orderedLowers.push(lower);
    }
  });

  const orderedDomains: string[] = [];
  const groups: DomainGroup[] = [];
  const byStoryId = new Map<string, StoryHierarchyNumber>();

  orderedLowers.forEach((lower, domainIdx) => {
    const domainSeq = domainIdx + 1;
    const displayName = firstSeenByLower.get(lower) ?? 'Core';
    const domainStories = storiesByLower.get(lower) ?? [];

    orderedDomains.push(displayName);

    const numberedStories = domainStories.map((story, reqIdx) => {
      const reqSeq = reqIdx + 1;
      const hierarchicalNumber = `${domainSeq}.${reqSeq}`;
      byStoryId.set(story.id, {
        domain: displayName,
        domainSeq,
        reqSeq,
        hierarchicalNumber,
      });
      return {
        story,
        reqSeq,
        hierarchicalNumber,
      };
    });

    groups.push({
      domain: displayName,
      domainSeq,
      stories: numberedStories,
      totalPoints: domainStories.reduce((sum, s) => sum + s.points, 0),
      doneStories: domainStories.filter((s) => s.status === 'done').length,
    });
  });

  return {
    orderedDomains,
    groups,
    byStoryId,
  };
}
