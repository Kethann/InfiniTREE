export const relationshipFixture = {
  version:1,
  trees:[{id:'family-a',name:'Reddy family',x:40,y:40},{id:'family-b',name:'Cousins’ family',x:1100,y:40}],
  people:[
    ['grandma','Lakshmi','1940'],['grandpa','Raman','1938'],
    ['mother','Meera','1972'],['uncle','Suresh','1968'],['partner','Arun','1965'],['aunt','Nisha','1970'],
    ['focus','Kethan','1998'],['sibling','Mira','2001'],['cousin','Anu','2000'],
    ['unknown','Unknown shared parent',''],['possible','Asha','2003'],['outsider','Neighbor','1980']
  ].map(([id,name,birthYear]) => ({id,name,birthYear,treeId:id === 'cousin' ? 'family-b' : 'family-a',unknown:id === 'unknown'})),
  links:[
    ['partner','grandma','grandpa'],['parent','grandma','mother'],['parent','grandpa','mother'],
    ['parent','grandma','uncle'],['parent','grandpa','uncle'],
    ['partner','mother','partner'],['partner','uncle','aunt'],
    ['parent','mother','focus'],['parent','mother','sibling','adoptive'],['parent','uncle','cousin'],
    ['parent','unknown','focus'],['parent','unknown','possible'],['custom','focus','outsider']
  ].map(([type,from,to,kind],index) => ({id:'relationship-'+index,type,from,to,kind,label:type === 'custom' ? 'Cousin nickname only' : ''}))
};
