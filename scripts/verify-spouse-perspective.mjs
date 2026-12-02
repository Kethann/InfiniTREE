import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import Language from '../relationship-language.js';
import {spouseFixture} from './spouse-fixture.mjs';

const context={window:{},crypto:webcrypto};
for (const file of ['event-schema.js','model.js']) runInNewContext(await readFile(file,'utf8'),context);
const data=context.window.GardenData, graph=data.validate(structuredClone(spouseFixture));
const before=JSON.stringify(graph);
const labels=(focus,target,language='en')=>data.kinship(graph,focus).get(target).map(record=>Language.label(record,graph,language));
for (const [focus,target,english,telugu] of [
  ['aries','wife','Wife','Bharya (Wife)'],['wife','aries','Husband','Bhartha (Husband)'],
  ['aries','father','Father','Nanna (Father)'],['wife','wife-mother','Mother','Amma (Mother)'],
  ['wife','father','Father-in-law','Mamayya (Father-in-law)'],['wife','mother','Mother-in-law','Attayya (Mother-in-law)'],
  ['aries','wife-father','Father-in-law','Mamayya (Father-in-law)'],['aries','wife-mother','Mother-in-law','Attayya (Mother-in-law)'],
  ['father','wife','Daughter-in-law','Kodalu (Daughter-in-law)'],['wife-father','aries','Son-in-law','Alludu (Son-in-law)'],
  ['wife','uncle','Uncle','Mamayya (Uncle)'],['wife','aunt','Aunt','Attayya (Aunt)'],
  ['aries','son','Son','Koduku (Son)'],['wife','son','Son','Koduku (Son)'],
  ['aries','daughter','Daughter','Kuthuru (Daughter)'],['wife','daughter','Daughter','Kuthuru (Daughter)']
]) {
  assert(labels(focus,target).includes(english),focus+' → '+target+' English');
  assert(labels(focus,target,'te-Latn').includes(telugu),focus+' → '+target+' Telugu');
}
assert.equal(Language.connection(graph.links.find(link=>link.type==='partner'),graph,'aries'),'Husband');
assert.equal(Language.connection(graph.links.find(link=>link.type==='partner'),graph,'wife'),'Wife');
assert.equal(JSON.stringify(graph),before,'Translations do not modify records');
const displayed = (source,focus,target) => [...new Set(Language.translate(data.kinship(source,focus),source).get(target).map(record=>record.label))];
assert.deepEqual(displayed(graph,'aries','son'),['Son'],'A recorded child is not also labelled spouse’s child');
assert.deepEqual(displayed(graph,'son','wife'),['Mother'],'A recorded parent is not also labelled parent’s spouse');
assert.deepEqual(displayed(graph,'wife','father'),['Father-in-law'],'A genuine in-law relationship stays visible');
const sample = data.validate(data.sample());
assert.deepEqual(displayed(sample,'p5','p1'),['Grandparent'],'Equivalent grandparent/partner paths share one name');
assert.equal(Language.translate(data.kinship(sample,'p5'),sample).get('p1').length,data.kinship(sample,'p5').get('p1').length,'Every evidence route is retained');
const typed = structuredClone(graph);
typed.links.find(link=>link.from==='wife' && link.to==='son').kind='adoptive';
assert.equal(displayed(typed,'aries','son').length,2,'Distinct parent types are not collapsed');
const multiple = structuredClone(graph);
multiple.links.push({id:'second-relationship',type:'parent',from:'wife-father',to:'aries',kind:'birth'});
assert(displayed(multiple,'aries','wife').includes('Wife') && displayed(multiple,'aries','wife').includes('Sister'),'Genuine simultaneous relationships remain visible');
graph.links.find(link=>link.type==='partner').union='partner';
assert(labels('aries','wife').includes('Partner'));
assert(!labels('wife','father').includes('Father-in-law'),'No marriage is inferred');
graph.links.find(link=>link.type==='partner').union='married';
graph.links=graph.links.filter(link=>!(link.from==='wife' && link.to==='son'));
assert(!labels('wife','son').includes('Son'),'Marriage does not infer parenthood');
graph.people.find(person=>person.id==='wife').kinshipTerms='neutral';
assert(labels('aries','wife').includes('Spouse'),'No wife/husband term is guessed');
assert(labels('father','wife').includes('Child-in-law'));
graph.people.find(person=>person.id==='father').unknown=true;
assert(!labels('wife','father').includes('Father-in-law'),'Unknown people remain uncertain');
console.log('Spouse perspective: reciprocal spouse/parent/child/in-law labels, Telugu, uncle/aunt, directional edges, missing information and no inferred marriage/parenthood passed.');
