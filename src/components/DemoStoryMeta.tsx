import { useState } from 'react';
import { demoPeople,getDemoSocial } from '../demo/social';

export function DemoPhotoBlock({uuid}:{uuid:string}){
  const photo=getDemoSocial(uuid)?.photo;
  if(!photo)return null;
  return <figure className="eng-post-photo"><img src={photo.src} alt={photo.alt} loading="lazy"/><figcaption>{photo.caption}<span>AI-generated fictional photo</span></figcaption></figure>;
}
export function DemoReplies({uuid}:{uuid:string}){
  const [open,setOpen]=useState(false);
  const replies=getDemoSocial(uuid)?.comments??[];
  if(!replies.length)return null;
  return <div className="eng-replies">
    <button className="eng-replies-toggle" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Hide':replies.length===1?'1 illustrative reply':replies.length+' illustrative replies'}</button>
    {open&&<div className="eng-replies-box"><span className="eng-kicker">FICTIONAL FAMILY REPLIES · NOT REAL USERS</span>{replies.map((reply,i)=>{
      const person=demoPeople.find(p=>p.name===reply.person);
      return <div className="eng-reply" key={i}><span aria-hidden="true" className="eng-small-avatar" style={{background:person?.color}}>{person?.initials??reply.person[0]}</span><div><b>{reply.person}</b><p>{reply.text}</p></div></div>
    })}</div>}
  </div>;
}
