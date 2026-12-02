export const spouseFixture = {
  version:1,
  trees:[{id:'aries-family',name:'Aries family'},{id:'wife-family',name:'Wife’s family'}],
  people:[
    ['aries','Aries','masculine','aries-family'],['wife','Anu','feminine','wife-family'],
    ['father','Ravi','masculine','aries-family'],['mother','Lakshmi','feminine','aries-family'],
    ['son','Kiran','masculine','aries-family'],['daughter','Mira','feminine','aries-family'],
    ['wife-father','Suresh','masculine','wife-family'],['wife-mother','Meera','feminine','wife-family'],
    ['uncle','Raman','masculine','wife-family'],['aunt','Radha','feminine','wife-family'],
    ['grandparent','Maternal grandparent','neutral','wife-family'],['paternal-grandparent','Paternal grandparent','neutral','wife-family']
  ].map(([id,name,kinshipTerms,treeId])=>({id,name,kinshipTerms,treeId,birthYear:'',living:true})),
  links:[
    ['parent','father','aries'],['parent','mother','aries'],
    ['partner','aries','wife'],
    ['parent','aries','son'],['parent','wife','son'],
    ['parent','aries','daughter'],['parent','wife','daughter'],
    ['parent','wife-father','wife'],['parent','wife-mother','wife'],
    ['parent','grandparent','wife-mother'],['parent','grandparent','uncle'],
    ['parent','paternal-grandparent','wife-father'],['parent','paternal-grandparent','aunt']
  ].map(([type,from,to],index)=>({id:'spouse-link-'+index,type,from,to,...(type==='partner' ? {union:'married'} : {kind:'birth'})}))
};
