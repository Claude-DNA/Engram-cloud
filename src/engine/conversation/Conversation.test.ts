import {describe,it,expect} from 'vitest';
import {validateCandidates,demoCandidates,parseModelCandidates,possibleDuplicate,type Turn} from './Conversation';
import {selectSources,localAnswer,validateGrounded} from './Personality';
import type {EngramItem} from '../../types/engram';
const turns:Turn[]=[{role:'guide',text:'This is a made-up suggestion.'},{role:'user',text:'At sixteen I repaired a telescope with my mother.'},{role:'user',text:'I believe patience matters.'}];
const correct={cloud:'memory',title:'A telescope',content:'Repaired telescope with mother.',quote:turns[1].text,turn:1};
const entry={id:1,uuid:'a',person_id:1,cloud_type:'memory',title:'A telescope',content:'Repaired telescope with mother.',date:null,life_phase_id:null,created_at:'',updated_at:'',deleted_at:null} as EngramItem;
describe('conversation review',()=>{
 it('quotes only user turns and retains attribution',()=>expect(demoCandidates(turns).map(x=>x.turn)).toEqual([1,2]));
 it('accepts defensible candidate',()=>expect(validateCandidates([correct],turns)).toEqual([correct]));
 it('rejects fabricated evidence',()=>expect(()=>validateCandidates([{...correct,quote:'invented'}],turns)).toThrow());
 it('rejects guide source',()=>expect(()=>validateCandidates([{...correct,quote:turns[0].text,turn:0}],turns)).toThrow());
 it('rejects unknown category',()=>expect(()=>validateCandidates([{...correct,cloud:'diagnosis'}],turns)).toThrow());
 it('rejects invalid source number',()=>expect(()=>validateCandidates([{...correct,turn:99}],turns)).toThrow());
 it('rejects duplicate proposals',()=>expect(()=>validateCandidates([correct,correct],turns)).toThrow());
 it('strictly parses response',()=>expect(parseModelCandidates(JSON.stringify([correct]),turns)).toEqual([correct]));
 it('does not accept malformed output',()=>expect(()=>parseModelCandidates('here are your results',turns)).toThrow());
 it('detects duplicate titles or contents',()=>expect(possibleDuplicate({...correct,cloud:'memory'},[entry])?.id).toBe(1));
});
describe('personality retrieval',()=>{
 it('retrieves relevant explicitly selected evidence',()=>expect(selectSources(1,[entry],[1],'telescope')).toHaveLength(1));
 it('abstains on irrelevant question',()=>expect(selectSources(1,[entry],[1],'weather')).toEqual([]));
 it('never retrieves unselected entries',()=>expect(selectSources(1,[entry],[],'telescope')).toEqual([]));
 it('rejects other profile',()=>expect(()=>selectSources(2,[entry],[1],'telescope')).toThrow());
 it('rejects deleted entries',()=>expect(()=>selectSources(1,[{...entry,deleted_at:'today'}],[1],'telescope')).toThrow());
 it('validates quotes and refs',()=>{const s=selectSources(1,[entry],[1],'telescope');expect(validateGrounded(localAnswer(s),s)).toEqual(localAnswer(s))});
 it('rejects invented citations',()=>{const s=selectSources(1,[entry],[1],'telescope');expect(()=>validateGrounded([{text:'foo',ref:'S9',quote:'telescope'}],s)).toThrow()});
 it('rejects invented quote',()=>{const s=selectSources(1,[entry],[1],'telescope');expect(()=>validateGrounded([{text:'foo',ref:'S1',quote:'not recorded'}],s)).toThrow()});
});
