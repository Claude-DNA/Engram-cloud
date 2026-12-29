import { describe, expect, it } from 'vitest';
import { buildExperiencePackage } from './ExperiencePackage';
import type { EngramItem, Person, Transformation } from '../../types/engram';
const profile: Person = { id: 1, uuid: 'private-profile-id', name: 'Private owner', profile_kind: 'human', created_at: 'date', updated_at: 'date', deleted_at: null };
const entry = (id: number, person_id=1, deleted_at: string|null=null): EngramItem => ({
  id, person_id, uuid: 'private-entry-'+id, cloud_type: 'memory', title: 'Title '+id, content: 'Content '+id,
  date: null, life_phase_id: 99, created_at: 'date', updated_at: 'date', deleted_at,
});
const link = (source_id: number, target_id: number, person_id=1): Transformation => ({
  id: 1, uuid: 'secret-relationship', person_id, source_id, target_id, transformation_type: 'inspired',
  description: 'Unselected private relationship narrative', created_at: 'date', updated_at: 'date',
});
describe('explicit experience disclosure', () => {
  it('emits only selected same-profile entries and the declared display name', () => {
    const p=buildExperiencePackage(profile,[entry(1),entry(2),entry(3,2)],[link(1,2)], [1], 'family','Grandad','2070-01-01');
    expect(p.subject).toEqual({displayName:'Grandad',kind:'human'});
    expect(p.experiences).toEqual([{ref:'experience-1',cloud:'memory',title:'Title 1',content:'Content 1',date:null}]);
    expect(p.connections).toEqual([]);
    expect(JSON.stringify(p)).not.toMatch(/private-profile|private-entry|Private owner|Title 2|Title 3|life_phase_id/);
  });
  it('includes only edges with both endpoints selected, without hidden descriptions', () => {
    const p=buildExperiencePackage(profile,[entry(1),entry(2),entry(3)],[link(1,2),link(2,3),link(1,2,2)],[2,1],'ai-partner','Author');
    expect(p.connections).toEqual([{from:'experience-2',to:'experience-1',relationship:'inspired'}]);
    expect(JSON.stringify(p)).not.toContain('Unselected private relationship');
  });
  it('rejects wrong-profile, deleted and unknown entries even if IDs are passed explicitly', () => {
    for(const id of [2,3,4]) expect(()=>buildExperiencePackage(profile,[entry(1),entry(2,2),entry(3,1,'deleted')],[],[id],'public','Author')).toThrow();
  });
  it('requires a nonempty, distinct, bounded selection and explicit name', () => {
    for(const ids of [[],[1,1],Array.from({length:101},(_,i)=>i+1)]) expect(()=>buildExperiencePackage(profile,[entry(1)],[],ids,'public','Author')).toThrow();
    expect(()=>buildExperiencePackage(profile,[entry(1)],[],[1],'public',' ')).toThrow();
  });
  it('supports a clearly labeled AI lineage profile without claiming continuity of consciousness', () => {
    const p=buildExperiencePackage({...profile,profile_kind:'ai'},[entry(1)],[],[1],'lineage','Navigator');
    expect(p.subject.kind).toBe('ai'); expect(p.intendedAudience).toBe('lineage'); expect(p.notice).toContain('unencrypted');
  });
  it('refuses deleted profiles and invalid runtime audience values', () => {
    expect(()=>buildExperiencePackage({...profile,deleted_at:'date'},[entry(1)],[],[1],'family','Name')).toThrow();
    expect(()=>buildExperiencePackage(profile,[entry(1)],[],[1],'unknown' as never,'Name')).toThrow();
  });
});
