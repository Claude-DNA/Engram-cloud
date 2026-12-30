import type { CloudType } from '../types/engram';
import type { DemoSocial } from './social';
import portrait from '../assets/demo-life/elias-portrait.webp';
import ferry from '../assets/demo-life/ferry.webp';
import family from '../assets/demo-life/family.webp';
import optics from '../assets/demo-life/optics.webp';
import hike from '../assets/demo-life/hike.webp';
import observatory from '../assets/demo-life/observatory.webp';
import bread from '../assets/demo-life/bread.webp';
import beach from '../assets/demo-life/beach.webp';
import telescope from '../assets/telescope-memory.webp';
export { portrait };
type Fixture={type:CloudType;title:string;content:string;date:string;social:DemoSocial};
const photo=(src:string,alt:string,caption:string)=>({src,alt,caption});
export const originalFixtures:Record<string,DemoSocial>={
 'The broken telescope':{photo:photo(telescope,'A teenage boy and his mother look through a telescope on a coastal deck at dusk','Ruth and Elias on the deck, August 2034'),people:['Ruth'],place:'Home on the coast',comments:[{person:'Ruth',text:'You left the Allen key in the flowerpot, as I recall.'}]},
 'Understanding takes patience':{people:['Ruth'],comments:[{person:'Ruth',text:'And a second cup of tea.'}]},
 'Repairing optical instruments':{photo:photo(optics,'Hands adjust a lens assembly on an ordinary workshop bench','Optical repair bench, March 2041'),place:'Workshop'},
 'Make time for family':{people:['Mira','Nora']},
 'The night sky':{place:'Coastal town'},
 'Build an observatory for my town':{people:['Leon'],place:'Coastal town'},
 'What I wish I had told my children':{people:['Nora','Mira'],comments:[{person:'Nora',text:'Dad, I remember those evenings too.'}]},
};
export const lifeFixtures:Fixture[]=[
 {type:'memory',title:'The bread survived. Mostly.',date:'2065-12-08',content:'Mira said the crust was a little too dark. I maintain that it was deliberately rustic. We ate half of it before the kettle boiled. Next time: five minutes less in the oven.',social:{photo:photo(bread,'Homemade bread and butter on a blue plate beside a recipe and a mug','Sunday breakfast, slightly overdone'),people:['Mira'],place:'Our kitchen',comments:[{person:'Mira',text:'Deliberately rustic is one way of putting it.'},{person:'Nora',text:'Save me a slice next time!'}]}},
 {type:'reflection',title:'A quiet evening, no plans',date:'2065-11-22',content:'It has been raining for three days. Put the phone away, made soup, read a few pages, and listened to the rain. I used to think days like this were wasted. Apparently I was in a hurry to get somewhere I already was.',social:{people:['Mira'],place:'Home'}},
 {type:'memory',title:'The long way home',date:'2062-10-14',content:'Nora and I took the beach path instead of driving straight home. We talked about her first week at college. Then we sat in silence for almost an hour. I think that was the best part. The wind was cold, but neither of us wanted to leave.',social:{photo:photo(beach,'A father and his teenage daughter sit on driftwood looking at the sea','Beach path with Nora, October 2062'),people:['Nora'],place:'North beach',comments:[{person:'Nora',text:'It was the best part for me, too.'}]}},
 {type:'goal',title:'A small promise to Nora',date:'2062-09-03',content:'Nora is moving away for college. I am going to call her on Sundays, ask her how she is doing before offering advice, and remember that being her father does not mean solving every problem.',social:{people:['Nora']}},
 {type:'memory',title:'We finally got the dome open',date:'2051-07-20',content:'Nine years of arguing with the council, fundraising dinners and a surprising amount of paint. Tonight our little observatory opened. A seven-year-old saw Saturn and shouted, “It has ears!” That was worth all of it.',social:{photo:photo(observatory,'A small coastal community observatory with a white dome, ramp and families visiting at blue hour','Opening night, community observatory'),people:['Leon','Mira','Nora'],place:'Town observatory',comments:[{person:'Leon',text:'And next weekend we fix that squeaky door.'},{person:'Mira',text:'I’m so proud of all of you.'}]}},
 {type:'knowledge',title:'Why the sky looks different here',date:'2055-08-02',content:'On the ridge above the lake, the view of the stars was almost entirely unobstructed. I explained a little about light pollution to Nora. She asked why cities couldn’t aim every lamp down instead of lighting the sky. She had an excellent point.',social:{photo:photo(hike,'Wildflowers beside a lake and mountains, a thermos and hiking backpacks on a rock','A weekend hike above the lake'),people:['Nora'],place:'Lake trail',comments:[{person:'Nora',text:'The thermos was very important scientific equipment.'}]}},
 {type:'memory',title:'The day the flour won',date:'2049-05-06',content:'Tried making bread with Mira and three-year-old Nora. Nora decided yeast needed company and added three fistfuls of flour. The kitchen was covered in white powder. Nobody got angry. We ordered dinner and took this photo.',social:{photo:photo(family,'A young father, mother and toddler laugh at a flour-covered kitchen table','Family baking experiment, May 2049'),people:['Mira','Nora'],place:'Our kitchen',comments:[{person:'Mira',text:'I think we still found flour behind the fridge in June.'},{person:'Nora',text:'There are NO charges I can defend myself against.'}]}},
 {type:'memory',title:'The ferry was late again',date:'2040-11-03',content:'Took my bike onto the morning ferry. The weather was awful and I missed my connection, but the person next to me shared her coffee and we talked for forty minutes. Her name was Mira. I wrote her number on the back of a ticket.',social:{photo:photo(ferry,'A bicycle by a rainy wooden ferry pier with a coffee cup','The pier where I missed my connection'),people:['Mira'],place:'Old ferry terminal',comments:[{person:'Mira',text:'The coffee was terrible. The company wasn’t.'}]}},
 {type:'memory',title:'Mum kept that ridiculous ticket',date:'2046-06-15',content:'Nora arrived at 4:18 this morning. Ruth came later with a bag of baby clothes and, for some reason, the old ferry ticket Mira had given her. There are now three generations of Reeds in this room. I have never been so tired, or so happy.',social:{people:['Ruth','Mira','Nora'],place:'Hospital'}},
 {type:'memory',title:'First shift at the repair shop',date:'2038-09-01',content:'Mr Havel handed me a box of broken lenses and said, “Don’t fix the expensive one first.” He made me clean the bench, sort screws by size and find the manual. I think I expected apprenticeship to look a little more dramatic.',social:{place:'Workshop'}},
 {type:'skill',title:'The pencil test',date:'2043-04-19',content:'Leon showed me a useful trick for a stubborn hinge: mark the original position with a pencil, then adjust one part at a time. It makes it much easier to undo a bad change. I use the same habit at the workshop now.',social:{people:['Leon'],place:'Workshop'}},
 {type:'skill',title:'Bread without a recipe',date:'2054-01-11',content:'Mira has taught me to judge dough by feel instead of counting minutes. If it sticks like glue, wait before adding flour. Absolutely nothing about this method feels scientific, which is why it took me a decade to learn.',social:{people:['Mira'],place:'Our kitchen'}},
 {type:'skill',title:'Let someone else use the tools',date:'2052-09-09',content:'Teaching a child to align the telescope means keeping my hands behind my back. Say what to look for, then let them turn the knob. I still have to remind myself not to take over.',social:{people:['Nora','Leon'],place:'Town observatory'}},
 {type:'knowledge',title:'The difference between seeing and knowing',date:'2051-08-05',content:'A visitor asked why Saturn has rings. I could offer the accepted explanation, but also had to admit which details astronomers are still investigating. Standing next to the telescope makes it impossible to pretend everything is settled.',social:{place:'Town observatory'}},
 {type:'knowledge',title:'What salt does to metal',date:'2039-04-07',content:'The broken mount came from a coastal house. Salt and moisture had worked into every little joint. I learned to look for corrosion before blaming a motor. The sea is beautiful, but it is not kind to metal.',social:{place:'Workshop'}},
 {type:'belief',title:'Not every delay is wasted time',date:'2040-11-04',content:'Yesterday I missed my ferry connection and met Mira. I know that not every missed train changes your life. But perhaps I should stop treating every small delay as a personal insult.',social:{people:['Mira']}},
 {type:'belief',title:'Knowledge belongs in reach',date:'2050-12-16',content:'The committee wanted the observatory fee to cover every expense. We agreed to keep the public nights free and cover the cost through donations instead. A child should not need to know how much money their parents have before looking at the sky.',social:{people:['Leon'],place:'Town council'}},
 {type:'belief',title:'Changing my mind is allowed',date:'2058-01-03',content:'I used to tell Nora that working hard was enough. She pointed out that not everybody starts at the same place. I dismissed it at first. This year I want to listen more carefully when my old explanations no longer fit.',social:{people:['Nora']}},
 {type:'value',title:'Keep the people, not just the photographs',date:'2047-12-21',content:'Looking through some of Mum’s old photographs. I can recognise a face but often have no idea what the person meant to her. I started writing names, places and the stories she tells me beside each picture.',social:{people:['Ruth'],place:'Family album'}},
 {type:'value',title:'Give people a way in',date:'2051-03-16',content:'One of the observatory volunteers asked whether a child using a wheelchair could get from the ramp to the eyepiece alone. The answer was no. We changed the plan. I’m grateful someone thought to ask.',social:{people:['Leon'],place:'Town observatory'}},
 {type:'goal',title:'Retire from the bench, not from curiosity',date:'2065-07-03',content:'My hands get tired more quickly these days. I want to spend less time taking repair jobs and more time teaching the Saturday group. Still have plenty to learn myself. Nora has suggested I try painting; apparently the family could use some less technical drawings.',social:{people:['Nora','Leon']}},
 {type:'goal',title:'The walking route map',date:'2059-04-26',content:'Leon and I want to put together a map of the old paths along the coast, with places to stop and rest and a few notes on the history. Nothing fancy, just something people can actually use.',social:{people:['Leon'],place:'Coastal town'}},
 {type:'reflection',title:'Things I inherited from Ruth',date:'2063-02-11',content:'Mum taught me to mend things before buying replacements. Her better lesson was that people occasionally need the same patience as a broken telescope. The photograph in the old album still makes me smile. I wish I had asked her more about the years before I was born.',social:{people:['Ruth'],place:'Family album',comments:[{person:'Nora',text:'Tell me those stories when you feel like it.'}]}},
];
export const demoLinks=[
 ['The ferry was late again','Not every delay is wasted time','inspired'],
 ['The broken telescope','Things I inherited from Ruth','inspired'],
 ['The broken telescope','Build an observatory for my town','inspired'],
 ['Build an observatory for my town','We finally got the dome open','supports'],
 ['Give people a way in','We finally got the dome open','supports'],
 ['Knowledge belongs in reach','We finally got the dome open','supports'],
 ['First shift at the repair shop','Repairing optical instruments','inspired'],
 ['The day the flour won','Bread without a recipe','inspired'],
 ['Bread without a recipe','The bread survived. Mostly.','supports'],
 ['The long way home','Make time for family','supports'],
 ['The long way home','What I wish I had told my children','inspired'],
 ['Changing my mind is allowed','A small promise to Nora','supports'],
] as const;
