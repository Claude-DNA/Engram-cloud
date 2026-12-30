// Runtime-only presentation metadata for the deliberately fictional browser demo.
// Never map by a user-editable title or profile name. Only seeded UUIDs are registered.
export type DemoPhoto = {src:string;alt:string;caption:string};
export type DemoComment = {person: 'Mira'|'Nora'|'Ruth'|'Leon';text:string};
export type DemoSocial = {photo?:DemoPhoto;people?:DemoComment['person'][];place?:string;comments?:DemoComment[]};
const posts=new Map<string,DemoSocial>();
const portraits=new Map<number,string>();
const fixtureKeys=new Map<string,string>();
export function registerDemoSocial(uuid:string, metadata:DemoSocial, fixtureKey?:string){posts.set(uuid,metadata);if(fixtureKey)fixtureKeys.set(uuid,fixtureKey);}
export function getFixtureBindings(){return {posts:Array.from(fixtureKeys.entries()),portraits:Array.from(portraits.keys())};}
export function clearDemoMetadata(){posts.clear();portraits.clear();fixtureKeys.clear();}
export function getDemoSocial(uuid:string){return posts.get(uuid);}
export function registerDemoPortrait(personId:number,src:string){portraits.set(personId,src);}
export function getDemoPortrait(personId:number){return portraits.get(personId);}
export const demoPeople = [
 {name:'Mira',role:'Partner',color:'#bd806d',initials:'MR'},
 {name:'Nora',role:'Daughter',color:'#7d9bba',initials:'NR'},
 {name:'Ruth',role:'Mother',color:'#8d9180',initials:'RR'},
 {name:'Leon',role:'Friend & neighbour',color:'#8a80aa',initials:'LP'},
] as const;
