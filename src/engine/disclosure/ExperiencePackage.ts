import type { EngramItem, Person, Transformation } from '../../types/engram';

export const AUDIENCES = ['public', 'family', 'ai-partner', 'lineage'] as const;
export type Audience = typeof AUDIENCES[number];

/**
 * Manually exported snapshot. Audience labels describe the owner's intention;
 * they are not access controls. No live database IDs, other profile information,
 * source archives, tags, unpublished links or relationship descriptions are emitted.
 */
export function buildExperiencePackage(
  profile: Person,
  entries: readonly EngramItem[],
  links: readonly Transformation[],
  selectedIds: readonly number[],
  audience: Audience,
  displayName: string,
  createdAt = new Date().toISOString(),
) {
  if (profile.deleted_at || !AUDIENCES.includes(audience)) throw new Error('Invalid profile or audience');
  const name = displayName.trim();
  if (!name || name.length > 120) throw new Error('Choose a display name of up to 120 characters.');
  if (selectedIds.length === 0 || selectedIds.length > 100 || new Set(selectedIds).size !== selectedIds.length)
    throw new Error('Choose between 1 and 100 distinct experiences.');
  const available = new Map(entries.filter(e => e.person_id === profile.id && !e.deleted_at).map(e => [e.id, e]));
  const selected = selectedIds.map(id => {
    const e = available.get(id);
    if (!e) throw new Error('A selected experience is not available in this profile. Review the selection again.');
    return e;
  });
  const refs = new Map(selected.map((entry, i) => [entry.id, `experience-${i + 1}`]));
  return {
    format: 'engram-experience-package/1' as const,
    createdAt,
    intendedAudience: audience,
    subject: { displayName: name, kind: profile.profile_kind },
    notice: 'An archive snapshot of selected experiences, not the original person or a verified personality model. The audience label is advisory; the exported file is unencrypted.',
    experiences: selected.map(e => ({
      ref: refs.get(e.id)!,
      cloud: e.cloud_type,
      title: e.title,
      content: e.content,
      date: e.date,
    })),
    connections: links.filter(l => l.person_id === profile.id && refs.has(l.source_id) && refs.has(l.target_id))
      .map(l => ({ from: refs.get(l.source_id)!, to: refs.get(l.target_id)!, relationship: l.transformation_type })),
  };
}
