(() => {
  'use strict';
  function create(plots, edges, hillside = false) {
    const patches = plots.map(plot => {
      const left = plot.x-38, right = plot.x+plot.width+38;
      const rootY = Math.min(...plot.roots.map(root=>root.y));
      const bottom = Math.max(rootY+90,plot.y+plot.height+30);
      const center = (left+right)/2;
      const top = rootY-52;
      const surface = 'M'+left+' '+(rootY+16)+' C'+(left-16)+' '+(top+10)+' '+(center-85)+' '+(top-16)+' '+center+' '+top+' C'+(center+80)+' '+(top-18)+' '+(right+16)+' '+(top+16)+' '+right+' '+(rootY+22)+' C'+(right+20)+' '+(bottom-35)+' '+(center+100)+' '+(bottom+8)+' '+center+' '+bottom+' C'+(center-100)+' '+(bottom+12)+' '+(left-28)+' '+(bottom-35)+' '+left+' '+(rootY+16)+' Z';
      const contour = 'M'+(left+18)+' '+(rootY+28)+' Q'+center+' '+(rootY+54)+' '+(right-18)+' '+(rootY+22);
      return {...plot,left,right,top,bottom,center,rootY,surface,contour};
    });
    const byId = new Map(patches.map(patch=>[patch.id,patch]));
    const paths = edges.flatMap(edge=>{
      const first = byId.get(edge.from), second = byId.get(edge.to);
      if (!first || !second) return [];
      const start = {x:first.center,y:first.rootY+40}, end = {x:second.center,y:second.rootY+40};
      const middle = (start.y+end.y)/2;
      return [{from:edge.from,to:edge.to,d:'M'+start.x+' '+start.y+' C'+start.x+' '+middle+' '+end.x+' '+middle+' '+end.x+' '+end.y}];
    });
    const left = Math.min(0,...patches.map(patch=>patch.left-70));
    const top = Math.min(0,...patches.map(patch=>hillside ? patch.y-130 : patch.top-30));
    const right = Math.max(400,...patches.map(patch=>patch.right+70));
    const bottom = Math.max(300,...patches.map(patch=>patch.bottom+45));
    let hill = null;
    const terraces = [];
    if (hillside && patches.length) {
      const rows = new Map();
      patches.forEach(patch=>{ if (!rows.has(patch.y)) rows.set(patch.y,[]); rows.get(patch.y).push(patch); });
      const ordered = [...rows].sort(([first],[second])=>first-second).map(([,entries])=>entries);
      const center = (Math.min(...patches.map(patch=>patch.left))+Math.max(...patches.map(patch=>patch.right)))/2;
      let half = 0;
      ordered.forEach((entries,index)=>{
        half = Math.max(half+32,...entries.flatMap(patch=>[center-patch.left+48,patch.right-center+48]));
        const rootY = Math.min(...entries.map(patch=>patch.rootY));
        const y = Math.max(...entries.map(patch=>patch.bottom))-12;
        terraces.push({left:center-half,right:center+half,y,rootY,crest:index===0 ? rootY-40 : rootY-18});
      });
      const first = terraces[0], last = terraces.at(-1);
      const start = {x:center,y:first.crest};
      const leftSide = terraces.map(row=>({x:row.left,y:row.rootY+30}));
      const rightSide = terraces.map(row=>({x:row.right,y:row.rootY+30}));
      const base = last.y+48;
      const outline = [start,{x:first.left+36,y:first.crest+12},...leftSide,{x:last.left,y:base},{x:center,y:base+24},{x:last.right,y:base},...rightSide.reverse(),{x:first.right-36,y:first.crest+12}];
      const midpoint = (first,second)=>({x:(first.x+second.x)/2,y:(first.y+second.y)/2});
      const beginning = midpoint(outline.at(-1),outline[0]);
      const surface = 'M'+beginning.x+' '+beginning.y+outline.map((point,index)=>{const end=midpoint(point,outline[(index+1)%outline.length]);return ' Q'+point.x+' '+point.y+' '+end.x+' '+end.y;}).join('')+' Z';
      hill = {surface,center,crest:first.crest,bottom:base,left:last.left,right:last.right};
      terraces.forEach(row=>{row.contour='M'+(row.left+18)+' '+row.y+' Q'+center+' '+(row.y+50)+' '+(row.right-18)+' '+row.y;});
    }
    const boundLeft = Math.min(left,hill ? hill.left-24 : left), boundRight = Math.max(right,hill ? hill.right+24 : right);
    return {patches,paths,hill,terraces,bounds:{x:boundLeft,y:top,width:boundRight-boundLeft,height:Math.max(bottom,hill ? hill.bottom+24 : bottom)-top}};
  }
  const api = {create};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.GardenLandscape = api;
})();
