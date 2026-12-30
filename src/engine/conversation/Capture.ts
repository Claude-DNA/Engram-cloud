import { db } from '../../lib/db';
import { generateUUIDv7 } from '../../lib/uuid';
import { originalArchive } from '../archive/OriginalArchive';
import { engramItemRepository } from '../../repositories';
import { useEngramStore } from '../../stores/engramStore';
import { validateCandidates, type Candidate, type Turn } from './Conversation';
export async function saveConversationSelection(profileId:number,turns:readonly Turn[],selected:readonly Candidate[]){
  if(useEngramStore.getState().activePersonId!==profileId)throw new Error('Profile changed; review again');
  if(!selected.length)throw new Error('Select at least one experience');
  const safe=validateCandidates(selected,turns);
  const archived=await originalArchive.save(profileId,new File([JSON.stringify({format:'engram-conversation/1',turns},null,2)],'Conversation.json',{type:'application/json'}));
  const saved=[];
  for(const c of safe){
    if(useEngramStore.getState().activePersonId!==profileId)throw new Error('Profile changed; remaining proposals not saved');
    const uuid=generateUUIDv7();
    // Source and quote are part of the inserted card, not a separate fallible save.
    const result=await db.execute('INSERT INTO engram_items (uuid,person_id,cloud_type,title,content,source_uuid,source_quote,source_turn) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM persons WHERE id=? AND deleted_at IS NULL)',[uuid,profileId,c.cloud,c.title,c.content,archived.uuid,c.quote,c.turn,profileId]);
    if(result.rows_affected!==1)throw new Error('Profile no longer available');
    const item=await engramItemRepository.findByUuid(uuid);
    if(!item)throw new Error('Saved entry could not be loaded');
    useEngramStore.getState().itemCreated(item); saved.push(item);
  }return saved;
}
