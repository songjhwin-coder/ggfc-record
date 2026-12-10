/* Read-only Champions League exports. Use the shared XLSX writer and an independent poster canvas. */
const GGFCTournamentExport = (() => {
  const sizes = Object.freeze({
    '1600x1600':[1600,1600],'2496x2496':[2496,2496],'1080x1350':[1080,1350],'1080x1920':[1080,1920]
  });
  const rounds = {R6:'6강',R4:'4강',R2:'결승'};
  const blue={deep:'#071A30',navy:'#0C3054',stadium:'#155C8C',ice:'#A9D9ED',line:'#93D4F0',silver:'#E0E9F4',white:'#FFFFFF',green:'#61BC9B'};
  const standard = ['6R-A','6R-B','4R-A','4R-B','2R-A'];
  const show = value=>Number.isSafeInteger(value)?String(value):'–';
  const period = event=>event.season+' 시즌 · '+(event.half==='H1'?'상반기':'하반기');
  const half = event=>event.half==='H1'?'상반기':'하반기';
  const eventName = event=>event.name || 'GGFC 챔피언스리그';
  const rowsText = rows=>(rows || []).map(({player,count})=>player+(count===1?'':' '+count)).join(', ');

  function exportTournamentSheet(events, headers) {
    const ordered=events.slice().sort((a,b)=>a.season-b.season||a.half.localeCompare(b.half)||a.eventId.localeCompare(b.eventId));
    const rows=ordered.flatMap(event=>event.fixtures.slice().sort((a,b)=>standard.indexOf(a.matchNo)-standard.indexOf(b.matchNo)).flatMap(fixture=>
      [fixture.home,fixture.away].map(side=>{
        const raw=side.sourceText || {};
        return [fixture.date,raw.competition || '챔스',raw.half || half(event),raw.round || rounds[fixture.round],fixture.matchNo,raw.team ?? side.team,
          raw.opponent ?? side.opponent,side.score,side.against,side.extraFouls,side.pointDeduction,raw.forfeit ?? side.forfeit,
          raw.goals ?? rowsText(side.goals),raw.assists ?? rowsText(side.assists),raw.fouls ?? rowsText(side.fouls),raw.keeper ?? side.keeper,
          side.penaltyScore,raw.mom ?? rowsText(side.mom),raw.check ?? '',
          ...Array.from({length:14},(_,index)=>side.lineup?.[index] ?? ''),raw.youtube ?? side.youtube,
          event.eventId,side.seed,side.bye?'Y':'N',side.nextMatchNo].map(value=>value ?? '');
      })));
    return {name:'챔스',head:headers.join(','),rows};
  }

  function posterData(model) {
    const matches=model.bracket.matches.map(match=>{
      const fixture=model.actual.get(match.id);
      const accepted=match.completed && match.status!=='INVALID';
      const sides=match.slots.map((slot,index)=>{
        const record=index===0?fixture?.home:fixture?.away;
        return {team:slot.team || record?.team || '',score:accepted?record?.score:null,
          pk:accepted?record?.penaltyScore:null,goals:accepted?record?.goals || []:[]};
      });
      return {id:match.matchNo,round:rounds[match.round],sides,winner:match.winner || null,accepted,
        sources:match.slots.map(slot=>slot.winnerOf?.split(':').at(-1) || slot.seed)};
    });
    const dates=[...new Set(model.event.fixtures.map(fixture=>fixture.date).filter(Boolean))].sort();
    return {
      id:model.event.eventId,name:eventName(model.event),period:period(model.event),
      dates:dates.length?dates[0]+(dates.length>1?' ~ '+dates.at(-1):''):'일정 미정',
      champion:model.title?.champion || null,matches,seeds:model.event.seeds.slice().sort((a,b)=>a.seed-b.seed)
    };
  }

  function verifyPng(bytes,width,height) {
    const signature=[137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82];
    if (bytes.length<24 || !signature.every((value,index)=>bytes[index]===value)) return false;
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    return view.getUint32(16)===width && view.getUint32(20)===height;
  }

  async function loadLogo(value) {
    if (!value) return null;
    try {
      const url=new URL(value,document.baseURI);
      const inline=/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(value);
      if (!inline && (url.origin!==location.origin || !['http:','https:'].includes(url.protocol))) return null;
      const img=new Image();
      if (!inline) img.crossOrigin='anonymous';
      img.src=url.href;
      let timer;
      try {
        await Promise.race([img.decode(),new Promise((_,reject)=>{timer=setTimeout(reject,5000);})]);
      } finally {clearTimeout(timer);}
      return img.naturalWidth>0 && img.naturalHeight>0?img:null;
    } catch {return null;}
  }

  const font=(size,display=false)=>display?'800 '+size+'px "Barlow Condensed", "Arial Narrow", sans-serif':
    '700 '+size+'px Pretendard, "Malgun Gothic", sans-serif';

  function draw(canvas, data, logos, teamLabel) {
    const ctx=canvas.getContext('2d',{alpha:false});
    if (!ctx) throw new Error('포스터를 그릴 수 없습니다.');
    const width=1080, available=canvas.height*width/canvas.width, edge=42, gap=35, cardWidth=(width-2*edge-gap)/2;
    const getName=team=>team?teamLabel(team) || team:'미확정';
    const matchById=new Map(data.matches.map(match=>[match.id,match]));
    const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ko'):null;
    function wrap(text,limit,size) {
      ctx.font=font(size);
      const result=[];
      for (const line of String(text).split('\n')) {
        let part='';
        const chars=segmenter?Array.from(segmenter.segment(line),entry=>entry.segment):Array.from(line);
        for (const char of chars) {
          if (part && ctx.measureText(part+char).width>limit) {result.push(part.trimEnd());part='';}
          part+=char;
        }
        if (part) result.push(part.trimEnd());
      }
      return result;
    }
    function text(value,x,y,size,color=blue.white,{center=false,display=false,max}={}) {
      ctx.font=font(size,display);ctx.fillStyle=color;ctx.textAlign=center?'center':'left';ctx.textBaseline='middle';
      if (max) ctx.fillText(value,x,y,max);
      else ctx.fillText(value,x,y);
    }
    function panel(x,y,w,h,r=15) {
      ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=blue.navy;ctx.fill();
      ctx.strokeStyle='#5386ad';ctx.lineWidth=1.6;ctx.stroke();
    }
    function logo(img,x,y,w,h,fallback='GG') {
      if (!img) {
        panel(x+4,y+4,w-8,h-8,10);
        text(fallback,x+w/2,y+h/2,Math.min(22,w/2),blue.ice,{center:true,max:w-12});return;
      }
      const ratio=Math.min(w/img.naturalWidth,h/img.naturalHeight);
      const w2=img.naturalWidth*ratio,h2=img.naturalHeight*ratio;
      ctx.drawImage(img,x+(w-w2)/2,y+(h-h2)/2,w2,h2);
    }
    function trophy(x,y,scale) {
      ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.strokeStyle=blue.ice;
      ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=3;
      const glyph=new Path2D('M16 5h32v15c0 13-7 23-16 23s-16-10-16-23ZM16 11H5v7c0 10 6 16 15 17m28-24h11v7c0 10-6 16-15 17M32 44v9m-9 0h18l5 7H18Z');
      ctx.stroke(glyph);ctx.restore();
    }
    const isPortrait=canvas.width!==canvas.height;
    const fontSize=isPortrait?19:18;
    const rowHeight=fontSize+5;
    function cardInfo(match,wide) {
      const w=wide?Math.min(760,width-2*edge):cardWidth;
      const content=match.sides.map(side=>{
        const labels=side.goals.map(row=>row.player+' '+row.count+'골').join(' · ');
        return {side,name:wrap(getName(side.team),w-126,23),goals:wrap(labels,w-83,fontSize)};
      });
      const pk=match.sides.some(side=>side.pk!=null);
      const block=entry=>Math.max(41,entry.name.length*25)+entry.goals.length*rowHeight+9;
      return {match,w,content,pk,block,h:41+content.reduce((sum,entry)=>sum+block(entry),0)+(pk?29:0)};
    }
    const final=cardInfo(matchById.get('2R-A'),true);
    const semis=['4R-A','4R-B'].map(id=>cardInfo(matchById.get(id),false));
    const opens=['6R-A','6R-B'].map(id=>cardInfo(matchById.get(id),false));
    const dates=data.dates.replace(/(\d{4})-(\d{2})-(\d{2})/g,'$1.$2.$3');
    const winnerLines=data.champion?wrap(getName(data.champion),610,45):[];
    const headerName=wrap(data.name,790,34);
    const headerEnd=154+headerName.length*40;
    const winnerEnd=headerEnd+Math.max(126,winnerLines.length*49+63);
    const laneGap=57;
    const finalY=winnerEnd+20;
    const semiY=finalY+final.h+laneGap;
    const openingY=semiY+Math.max(...semis.map(card=>card.h))+laneGap;
    const seedsY=openingY+Math.max(...opens.map(card=>card.h))+48;
    const seedCols=isPortrait?3:6;
    const seedW=(width-2*edge-10*(seedCols-1))/seedCols;
    const seedNames=data.seeds.map(seed=>wrap(getName(seed.team),seedW-16,20));
    const seedHeight=100+Math.max(1,...seedNames.map(lines=>lines.length))*24;
    const contentHeight=seedsY+36+Math.ceil(data.seeds.length/seedCols)*(seedHeight+10)+39;
    const fit=Math.min(1,(available-24)/contentHeight);
    const scale=canvas.width/width;
    ctx.setTransform(scale,0,0,scale,0,0);
    const sky=ctx.createLinearGradient(0,0,width,available);
    sky.addColorStop(0,blue.navy);sky.addColorStop(.52,blue.deep);sky.addColorStop(1,'#050f1c');
    ctx.fillStyle=sky;ctx.fillRect(0,0,width,available);
    const light=ctx.createRadialGradient(550,145,20,550,145,680);
    light.addColorStop(0,'#155c8c99');light.addColorStop(1,'#155c8c00');
    ctx.fillStyle=light;ctx.fillRect(0,0,width,available);
    ctx.strokeStyle='#93d4f012';ctx.lineWidth=1;
    for(let y=90;y<available+180;y+=36) {
      ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(width,y-176);ctx.stroke();
    }
    ctx.strokeStyle='#93d4f075';ctx.beginPath();ctx.roundRect(15,15,width-30,available-30,20);ctx.stroke();
    ctx.translate((width-width*fit)/2,(available-contentHeight*fit)/2);
    ctx.scale(fit,fit);
    logo(logos.brand,edge,31,85,85);
    headerName.forEach((line,index)=>text(line,edge+109,45+index*40,34,blue.silver));
    const titleY=45+headerName.length*40;
    text('MATCH RESULTS',edge+106,titleY+19,76,blue.ice,{display:true,max:825});
    text(data.period+' · '+data.id,edge+111,titleY+65,22,blue.silver,{max:790});
    text(dates,edge+111,titleY+96,20,blue.silver);
    panel(edge,headerEnd,width-2*edge,winnerEnd-headerEnd,20);
    if (data.champion) {
      logo(logos.teams.get(data.champion),edge+20,headerEnd+16,96,96);
      text('CHAMPIONS',edge+143,headerEnd+29,31,blue.ice,{display:true});
      winnerLines.forEach((name,index)=>text(name,edge+141,headerEnd+76+index*49,45));
      trophy(width-edge-119,headerEnd+22,1.28);
    } else {
      text('대회 진행 중 · 우승 미확정',width/2,headerEnd+(winnerEnd-headerEnd)/2,31,blue.silver,{center:true});
    }
    const layout=new Map([
      [final.match.id,{...final,x:(width-final.w)/2,y:finalY}],
      ...semis.map((card,index)=>[card.match.id,{...card,x:edge+index*(cardWidth+gap),y:semiY}]),
      ...opens.map((card,index)=>[card.match.id,{...card,x:edge+index*(cardWidth+gap),y:openingY}])
    ]);
    // Draw each advancement route behind the panels.
    ctx.strokeStyle=blue.line;ctx.lineWidth=3;
    for (const target of layout.values()) target.match.sources.forEach((sourceId,index)=>{
      const source=layout.get(sourceId);
      if (!source) return;
      const a=source.x+source.w/2,b=target.x+target.w*(target===layout.get('2R-A')?(index===0?.29:.71):.5);
      const end=target.y+target.h, y=(source.y+end)/2;
      ctx.beginPath();ctx.moveTo(a,source.y);ctx.lineTo(a,y);ctx.lineTo(b,y);ctx.lineTo(b,end);ctx.stroke();
    });
    for (const card of layout.values()) {
      const {x,y,w,h,match}=card;
      panel(x,y,w,h);
      text(match.round+' · '+match.id,x+15,y+19,17,blue.ice);
      if (!match.accepted) text('미확정',x+w-78,y+19,16,blue.silver);
      let top=y+37;
      for (const entry of card.content) {
        const {side}=entry;
        logo(logos.teams.get(side.team),x+12,top,46,43,side.team?'GG':'–');
        const nameColor=match.winner && match.winner===side.team?blue.green:blue.silver;
        entry.name.forEach((name,index)=>text(name,x+64,top+15+index*25,23,nameColor));
        text(show(side.score),x+w-56,top+18,35,blue.white,{display:true,max:43});
        const begin=top+Math.max(40,entry.name.length*25);
        entry.goals.forEach((line,index)=>text(line,x+64,begin+index*rowHeight,fontSize,blue.ice));
        top+=card.block(entry);
      }
      if (card.pk) text('PK '+show(match.sides[0].pk)+' : '+show(match.sides[1].pk),x+w/2,y+h-16,23,blue.ice,{center:true,display:true});
    }
    text('참가팀 · 확정 시드',edge,seedsY+12,25,blue.silver);
    data.seeds.forEach((seed,index)=>{
      const x=edge+(index%seedCols)*(seedW+10),y=seedsY+34+Math.floor(index/seedCols)*(seedHeight+10);
      panel(x,y,seedW,seedHeight,12);
      logo(logos.teams.get(seed.team),x+(seedW-54)/2,y+7,54,54);
      seedNames[index].forEach((name,i)=>text(name,x+seedW/2,y+69+i*24,20,blue.white,{center:true}));
      text('시드 '+seed.seed+(seed.bye?' · 부전승':''),x+seedW/2,y+seedHeight-18,16,blue.ice,{center:true,max:seedW-10});
    });
  }

  async function renderPoster(model,size,{teamLogo,teamLabel,brandLogo}) {
    if (!Object.hasOwn(sizes,size)) throw new Error('지원하지 않는 이미지 크기입니다.');
    const [width,height]=sizes[size];
    const data=posterData(model);
    const names=[...new Set(data.seeds.map(seed=>seed.team))];
    const fonts=document.fonts;
    const requests=[loadLogo(brandLogo),Promise.all(names.map(team=>loadLogo(teamLogo(team))))];
    if (fonts) requests.push(Promise.allSettled([fonts.load(font(76,true),'MATCH RESULTS'),fonts.load(font(34),'GGFC 챔피언스리그')]));
    const [brand,teamImages]=await Promise.all(requests);
    const logos={brand,teams:new Map(names.map((team,index)=>[team,teamImages[index]]))};
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    try {
      draw(canvas,data,logos,teamLabel);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if (!blob || !verifyPng(new Uint8Array(await blob.slice(0,24).arrayBuffer()),width,height)) throw new Error('PNG 크기를 확인할 수 없습니다.');
      return {blob,width,height,missingLogos:Number(!brand)+teamImages.filter(image=>!image).length};
    } finally {canvas.width=0;canvas.height=0;}
  }

  return Object.freeze({exportTournamentSheet,renderPoster,posterData,verifyPng,sizes});
})();
if (typeof window === 'object') window.GGFCTournamentExport = GGFCTournamentExport;
if (typeof module === 'object' && module.exports) module.exports = GGFCTournamentExport;
