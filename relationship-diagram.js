(() => {
  'use strict';
  const create=(tag,attributes={})=>{
    const element=document.createElementNS('http://www.w3.org/2000/svg',tag);
    Object.entries(attributes).forEach(([name,value])=>element.setAttribute(name,value));
    return element;
  };
  function space(layout) {
    layout.positions.forEach(point=>{point.x*=1.4;point.y=24+(point.generation-1)*196;});
    layout.width=Math.max(240,...[...layout.positions.values()].map(point=>point.x+point.width));
    layout.height=Math.max(136,...[...layout.positions.values()].map(point=>point.y+point.height));
    layout.rowStep=196;
    return layout;
  }
  function minimumScale(bounds,viewport,padding=20) {
    return Math.min(1,Math.max(1,viewport.width-padding*2)/Math.max(1,bounds.width),Math.max(1,viewport.height-padding*2)/Math.max(1,bounds.height));
  }
  function constrain(view,bounds,viewport,padding=20) {
    const scale=Math.max(minimumScale(bounds,viewport,padding),Math.min(2,view.scale));
    const axis=(position,start,size,available)=>{
      const extent=size*scale;
      if (extent<=available-padding*2) return (available-extent)/2-start*scale;
      return Math.max(available-padding-(start+size)*scale,Math.min(padding-start*scale,position));
    };
    return {scale,x:axis(view.x,bounds.x,bounds.width,viewport.width),y:axis(view.y,bounds.y,bounds.height,viewport.height)};
  }
  function annotate(svg,items,obstacles,graph) {
    let width=Number(svg.getAttribute('width')),height=Number(svg.getAttribute('height')),railY=20;
    let railX=width+24,railColumnWidth=0;
    const railHeight=height, occupied=obstacles.map(rect=>({...rect}));
    const intersects=(first,second)=>first.x<second.x+second.width+5 && first.x+first.width+5>second.x && first.y<second.y+second.height+5 && first.y+first.height+5>second.y;
    items.forEach(({line,links})=>{
      const labels=[...new Set(links.map(link=>window.RelationshipLanguage.connection(link,graph)))];
      const fullLabel=labels.join(' / ');
      const group=create('g',{class:'diagram-edge-label '+links[0].type});
      const title=create('title');title.textContent=links.map(link=>graph.people.find(person=>person.id===link.from)?.name+' — '+window.RelationshipLanguage.connection(link,graph)+' → '+graph.people.find(person=>person.id===link.to)?.name).join('\n');
      const text=create('text',{'text-anchor':'middle','dominant-baseline':'central'});
      const words=fullLabel.split(/\s+/).flatMap(word=>word.match(/.{1,24}/gu) || []),lines=[''];
      words.forEach(word=>{const index=lines.length-1;if (lines[index] && lines[index].length+word.length+1>24) lines.push(word);else lines[index]+=(lines[index] ? ' ' : '')+word;});
      const spans=lines.map(value=>{const span=create('tspan');span.textContent=value;text.append(span);return span;});
      group.append(title,text);svg.append(group);
      const labelWidth=Math.max(...spans.map(span=>span.getComputedTextLength()))+18,labelHeight=lines.length*16+8;
      const length=line.getTotalLength();
      const candidates=[.5,.25,.75,.1,.9,.02,.98,.4,.6].map(fraction=>line.getPointAtLength(length*fraction));
      let position=null,attachment=null;
      for (const offset of [0,-30,30,-60,60]) {
        for (const point of candidates) {
          const rect={x:point.x-labelWidth/2,y:point.y+offset-labelHeight/2,width:labelWidth,height:labelHeight};
          if (rect.x<0 || rect.y<0 || rect.x+rect.width>width || rect.y+rect.height>height || occupied.some(other=>intersects(rect,other))) continue;
          position=rect;attachment=offset ? point : null;break;
        }
        if (position) break;
      }
      if (!position) {
        if (railY>20 && railY+labelHeight>railHeight-20) {railX+=railColumnWidth+16;railY=20;railColumnWidth=0;}
        position={x:railX,y:railY,width:labelWidth,height:labelHeight};
        railColumnWidth=Math.max(railColumnWidth,labelWidth);
        railY+=labelHeight+10;attachment=candidates[0];
        width=Math.max(width,position.x+labelWidth+20);height=Math.max(height,railY+20);
      }
      if (attachment) group.prepend(create('path',{class:'diagram-label-leader',d:'M'+attachment.x+' '+attachment.y+' L'+(position.x+position.width/2)+' '+(position.y+position.height/2)}));
      group.insertBefore(create('rect',{x:position.x,y:position.y,width:position.width,height:position.height,rx:7}),text);
      spans.forEach((span,index)=>{span.setAttribute('x',position.x+position.width/2);span.setAttribute('y',position.y+12+index*16);});
      occupied.push(position);
    });
    svg.setAttribute('width',width);svg.setAttribute('height',height);
    const extents=[...occupied,...items.map(({line})=>line.getBBox())];
    return {width,height,left:Math.min(0,...extents.map(rect=>rect.x)),top:Math.min(0,...extents.map(rect=>rect.y)),right:Math.max(0,...extents.map(rect=>rect.x+rect.width)),bottom:Math.max(0,...extents.map(rect=>rect.y+rect.height))};
  }
  window.RelationshipDiagram={space,annotate,minimumScale,constrain};
})();
