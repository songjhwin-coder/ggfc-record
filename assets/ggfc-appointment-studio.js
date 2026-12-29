/* User-provided GGFC 2027 Appointment Studio. Mounted only by the admin view. */
window.GGFCAppointmentStudio=(()=>{
 'use strict';
 const documentSource="<!DOCTYPE html>\n<html lang=\"ko\">\n<head>\n<meta charset=\"UTF-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n<meta name=\"color-scheme\" content=\"dark\">\n<title>GGFC 2027 Appointment Studio</title>\n<style>\n:root{--bg:#111111;--panel:#191919;--soft:#222222;--edge:#33312d;--ink:#f6f3ed;--muted:#a8a49d;--gold:#c8a36c;--gold2:#dbbc86;--dark:#0b0b0b;--radius:13px}*{box-sizing:border-box}html,body{margin:0;min-height:100%;font-family:\"Malgun Gothic\",\"Apple SD Gothic Neo\",Arial,sans-serif;color:var(--ink);background:var(--bg)}button,input,select{font:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--gold);outline-offset:2px}.shell{max-width:1600px;margin:auto}.topbar{height:78px;display:flex;align-items:center;justify-content:space-between;padding:0 28px;border-bottom:1px solid var(--edge);background:#131313;position:sticky;top:0;z-index:5}.brand{display:flex;align-items:center;gap:12px}.brandmark{width:43px;height:43px;border:1px solid var(--gold);transform:skew(-7deg);display:grid;place-items:center;color:var(--gold);font-size:20px;font-weight:900;letter-spacing:-2px;font-style:italic}.brandtext{display:flex;flex-direction:column;gap:4px}.brandtext b{font-size:15px;letter-spacing:.08em}.brandtext span{font-size:11px;color:var(--muted)}.topactions{display:flex;align-items:center;gap:8px}.btn{border:1px solid #45413c;background:#222;color:var(--ink);border-radius:8px;padding:10px 13px;font-size:12px;font-weight:700;white-space:nowrap}.btn:hover{background:#302b22;border-color:var(--gold)}.btn.primary{background:var(--gold);border-color:var(--gold);color:#10100f}.btn.primary:hover{background:var(--gold2)}.btn.small{font-size:11px;padding:7px 9px}.btn.ghost{background:transparent}.main{display:grid;grid-template-columns:390px minmax(0,1fr);min-height:calc(100vh - 78px)}.editor{background:#171717;border-right:1px solid var(--edge);padding:22px 20px 36px;overflow:auto;max-height:calc(100vh - 78px)}.editor h1{font-size:21px;letter-spacing:-.045em;margin:0 0 6px}.editor .desc{font-size:12px;color:#aaa7a0;line-height:1.7;margin:0 0 22px}.section{padding:17px 0;border-top:1px solid #34312b}.section:last-child{padding-bottom:0}.section-title{display:flex;align-items:center;justify-content:space-between;margin-bottom:13px}.section-title h2{font-size:13px;margin:0;color:#ece9e3;letter-spacing:.02em}.section-title span{font-size:10px;color:var(--muted)}.control{margin:0 0 13px}.control:last-child{margin-bottom:0}.row{display:grid;grid-template-columns:1fr 1fr;gap:10px}.field{display:flex;flex-direction:column;gap:6px;min-width:0}.field label,.label{font-size:11px;color:#bcb8b0;font-weight:700}.field input,.field select,.select{width:100%;border:1px solid #3b3935;border-radius:8px;background:#222;color:#f3f0ea;padding:10px;min-height:40px;font-size:12px}.field input:focus,.field select:focus{border-color:var(--gold)}.field input[type=color]{height:40px;padding:4px;cursor:pointer}.choice-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.choice{padding:9px 7px;border:1px solid #403b33;background:#20201e;border-radius:8px;text-align:center;color:#b9b4aa;font-size:11px;font-weight:700;line-height:1.5;min-height:56px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px}.choice strong{font-size:12px;color:#eee9df}.choice.active{border-color:var(--gold);background:#30281b;color:#d8bd8d}.choice.active strong{color:var(--gold2)}.asset{display:flex;gap:10px;align-items:center;background:#20201e;border:1px solid #3b3934;padding:9px;border-radius:10px;margin-bottom:9px}.thumb{width:62px;height:62px;flex:0 0 62px;border-radius:7px;border:1px solid #48423a;display:grid;place-items:center;background:#101010;overflow:hidden;color:#777;font-size:10px;text-align:center}.thumb img{width:100%;height:100%;object-fit:contain}.asset-info{min-width:0;flex:1}.asset-info b{display:block;font-size:12px;margin-bottom:5px}.asset-info p{font-size:10px;color:#99958e;margin:0 0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.asset-actions{display:flex;gap:6px}.fileinput{display:none}.range{display:grid;grid-template-columns:62px 1fr 42px;align-items:center;gap:8px;margin:9px 0;font-size:11px;color:#bcb8b0}.range input{min-width:0;width:100%;accent-color:var(--gold)}.range output{text-align:right;color:var(--gold2);font-size:11px;font-variant-numeric:tabular-nums}.person-head{display:flex;align-items:center;justify-content:space-between;margin:12px 0 9px;padding-bottom:9px;border-bottom:1px solid #33312c}.person-head b{font-size:11px;color:var(--gold2);letter-spacing:.05em}.hint{font-size:10px;color:#98948b;line-height:1.6;margin:8px 0 0}.preview-area{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;min-width:0;padding:23px 28px 32px;background:radial-gradient(ellipse at 50% 25%,#28241d 0%,#191818 42%,#111 88%)}.preview-top{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;max-width:1000px;margin-bottom:14px}.preview-top .title{font-size:13px;font-weight:800;letter-spacing:.04em}.preview-top .meta{font-size:11px;color:#ada79c;margin-top:5px}.preview-top .tag{display:flex;gap:7px;align-items:center;background:#191919;border:1px solid #423b30;border-radius:7px;padding:7px 10px;font-size:10px;color:#d8bd8b;white-space:nowrap}.dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#c8a36c}.stage{display:flex;align-items:center;justify-content:center;width:100%;min-height:0;padding:14px;border:1px solid #3e3730;background:#0d0d0c;border-radius:12px;box-shadow:0 18px 60px #0008;overflow:hidden}.stage canvas{display:block;width:auto;height:auto;max-width:100%;max-height:calc(100vh - 200px);background:#080808;box-shadow:0 12px 30px #0008;object-fit:contain}.preview-footer{display:flex;justify-content:space-between;align-items:center;gap:12px;max-width:1000px;width:100%;margin-top:13px;color:#aaa49a;font-size:11px;line-height:1.5}.preview-footer b{color:var(--gold2)}.status{color:#c8a36c;min-height:18px}.hidden{display:none!important}.mobile-only{display:none}@media(max-width:1000px){.main{grid-template-columns:335px minmax(0,1fr)}.editor{padding:19px 15px}.preview-area{padding:20px 15px}.topbar{padding:0 17px}}@media(max-width:760px){.topbar{height:auto;min-height:74px;position:static;flex-wrap:wrap;gap:10px;padding:13px}.topactions{width:100%;flex-wrap:wrap}.topactions .btn{flex:1}.main{display:flex;flex-direction:column}.preview-area{padding:15px 12px;order:0}.editor{order:1;max-height:none;border-right:0;border-top:1px solid var(--edge);padding:20px 16px}.stage{padding:10px}.stage canvas{max-height:70vh}.preview-top{margin-bottom:10px}.preview-footer{margin-top:10px}.mobile-only{display:block}}@media(max-width:425px){.brandtext b{font-size:13px}.brandtext span{font-size:10px}.topactions .btn{font-size:10px;padding:9px}.preview-top .tag{display:none}.row{gap:8px}}\n</style>\n</head>\n<body>\n<div class=\"shell\">\n<header class=\"topbar\">\n  <div class=\"brand\"><div class=\"brandmark\">GG</div><div class=\"brandtext\"><b>GGFC APPOINTMENT STUDIO</b><span>2027 SEASON · OFFICIAL ANNOUNCEMENT</span></div></div>\n  <div class=\"topactions\"><button class=\"btn ghost\" id=\"newBtn\">초기화</button><button class=\"btn\" id=\"openBtn\">프로젝트 열기</button><button class=\"btn\" id=\"saveBtn\">프로젝트 저장</button><button class=\"btn primary\" id=\"exportBtn\">PNG 이미지 다운로드</button></div>\n  <input class=\"fileinput\" type=\"file\" id=\"projectFile\" accept=\"application/json,.json\">\n</header>\n<main class=\"main\">\n <aside class=\"editor\">\n  <h1>발표 이미지 편집</h1><p class=\"desc\">팀 로고 및 인물 사진을 등록하고 발표 문구를 수정하세요. 미리보기와 동일한 PNG 이미지가 저장됩니다.</p>\n  <section class=\"section\">\n   <div class=\"section-title\"><h2>발표 스타일</h2><span>DESIGN</span></div>\n   <div class=\"choice-grid\" id=\"templates\"><button class=\"choice active\" data-template=\"spotlight\"><strong>SPOTLIGHT</strong>인물 중심</button><button class=\"choice\" data-template=\"draft\"><strong>DRAFT</strong>드래프트</button><button class=\"choice\" data-template=\"official\"><strong>OFFICIAL</strong>공식 선임</button></div>\n   <div class=\"row control\" style=\"margin-top:13px\"><div class=\"field\"><label for=\"mode\">발표 인원</label><select id=\"mode\"><option value=\"single\">단독 발표</option><option value=\"double\">감독 · 코치 동시</option></select></div><div class=\"field\"><label for=\"size\">이미지 비율</label><select id=\"size\"><option value=\"portrait\">세로 1080 × 1350</option><option value=\"landscape\">가로 1920 × 1080</option><option value=\"square\">정사각 1080 × 1080</option></select></div></div>\n   <div class=\"row\"><div class=\"field\"><label for=\"accent\">포인트 색상</label><input type=\"color\" id=\"accent\" value=\"#c8a36c\"></div><div class=\"field\"><label for=\"resolution\">저장 해상도</label><select id=\"resolution\"><option value=\"1\">표준 (1×)</option><option value=\"2\" selected>고해상도 (2×)</option><option value=\"3\">최고 해상도 (3×)</option></select></div></div>\n  </section>\n  <section class=\"section\">\n   <div class=\"section-title\"><h2>팀 및 공통 문구</h2><span>TEAM</span></div>\n   <div class=\"asset\" data-asset=\"logo\"><div class=\"thumb\" id=\"logoThumb\">TEAM<br>LOGO</div><div class=\"asset-info\"><b>팀 로고</b><p id=\"logoFileName\">등록된 파일 없음</p><div class=\"asset-actions\"><button class=\"btn small\" data-upload=\"logo\">이미지 등록</button><button class=\"btn small ghost\" data-remove=\"logo\">삭제</button></div></div><input class=\"fileinput\" type=\"file\" id=\"logoInput\" accept=\"image/*\"></div>\n   <div class=\"row control\"><div class=\"field\"><label for=\"team\">팀명</label><input id=\"team\" maxlength=\"40\" placeholder=\"GGFC\"></div><div class=\"field\"><label for=\"season\">시즌</label><input id=\"season\" maxlength=\"28\" placeholder=\"2027 SEASON\"></div></div>\n   <div class=\"field control\"><label for=\"eyebrow\">상단 구분 문구</label><input id=\"eyebrow\" maxlength=\"60\" placeholder=\"OFFICIAL ANNOUNCEMENT\"></div>\n   <div class=\"field control\"><label for=\"headline\">메인 타이틀</label><input id=\"headline\" maxlength=\"58\" placeholder=\"NEW LEADERSHIP\"></div>\n   <div class=\"field control\"><label for=\"subtitle\">보조 문구</label><input id=\"subtitle\" maxlength=\"95\" placeholder=\"2027 시즌 감독 선임 발표\"></div>\n   <div class=\"field control\"><label for=\"watermark\">배경 워터마크</label><input id=\"watermark\" maxlength=\"8\" placeholder=\"GG\"></div>\n   <div class=\"row control\"><div class=\"field\"><label for=\"date\">발표 일자</label><input id=\"date\" maxlength=\"35\" placeholder=\"2027.01.01\"></div><div class=\"field\"><label for=\"footer\">하단 문구</label><input id=\"footer\" maxlength=\"70\" placeholder=\"ONE TEAM. ONE GOAL.\"></div></div>\n  </section>\n  <section class=\"section\">\n   <div class=\"section-title\"><h2>발표 인물</h2><span>PEOPLE</span></div>\n   <div id=\"person1\">\n    <div class=\"person-head\"><b>01 · FIRST APPOINTMENT</b></div>\n    <div class=\"asset\"><div class=\"thumb\" id=\"p1Thumb\">PLAYER<br>PHOTO</div><div class=\"asset-info\"><b>인물 1 사진</b><p id=\"p1FileName\">등록된 파일 없음</p><div class=\"asset-actions\"><button class=\"btn small\" data-upload=\"p1\">이미지 등록</button><button class=\"btn small ghost\" data-remove=\"p1\">삭제</button></div></div><input class=\"fileinput\" type=\"file\" id=\"p1Input\" accept=\"image/*\"></div>\n    <div class=\"row control\"><div class=\"field\"><label for=\"p1Role\">역할</label><input id=\"p1Role\" maxlength=\"35\"></div><div class=\"field\"><label for=\"p1Name\">이름</label><input id=\"p1Name\" maxlength=\"30\"></div></div>\n    <div class=\"field control\"><label for=\"p1Caption\">인물 소개 문구</label><input id=\"p1Caption\" maxlength=\"70\"></div>\n    <div class=\"range\"><span>사진 확대</span><input type=\"range\" id=\"p1Zoom\" min=\"0.8\" max=\"2.5\" step=\"0.01\"><output id=\"p1ZoomVal\"></output></div><div class=\"range\"><span>좌우 이동</span><input type=\"range\" id=\"p1X\" min=\"-100\" max=\"100\" step=\"1\"><output id=\"p1XVal\"></output></div><div class=\"range\"><span>상하 이동</span><input type=\"range\" id=\"p1Y\" min=\"-100\" max=\"100\" step=\"1\"><output id=\"p1YVal\"></output></div>\n   </div>\n   <div id=\"person2\" class=\"hidden\">\n    <div class=\"person-head\"><b>02 · SECOND APPOINTMENT</b></div>\n    <div class=\"asset\"><div class=\"thumb\" id=\"p2Thumb\">PLAYER<br>PHOTO</div><div class=\"asset-info\"><b>인물 2 사진</b><p id=\"p2FileName\">등록된 파일 없음</p><div class=\"asset-actions\"><button class=\"btn small\" data-upload=\"p2\">이미지 등록</button><button class=\"btn small ghost\" data-remove=\"p2\">삭제</button></div></div><input class=\"fileinput\" type=\"file\" id=\"p2Input\" accept=\"image/*\"></div>\n    <div class=\"row control\"><div class=\"field\"><label for=\"p2Role\">역할</label><input id=\"p2Role\" maxlength=\"35\"></div><div class=\"field\"><label for=\"p2Name\">이름</label><input id=\"p2Name\" maxlength=\"30\"></div></div>\n    <div class=\"field control\"><label for=\"p2Caption\">인물 소개 문구</label><input id=\"p2Caption\" maxlength=\"70\"></div>\n    <div class=\"range\"><span>사진 확대</span><input type=\"range\" id=\"p2Zoom\" min=\"0.8\" max=\"2.5\" step=\"0.01\"><output id=\"p2ZoomVal\"></output></div><div class=\"range\"><span>좌우 이동</span><input type=\"range\" id=\"p2X\" min=\"-100\" max=\"100\" step=\"1\"><output id=\"p2XVal\"></output></div><div class=\"range\"><span>상하 이동</span><input type=\"range\" id=\"p2Y\" min=\"-100\" max=\"100\" step=\"1\"><output id=\"p2YVal\"></output></div>\n   </div><p class=\"hint\">사진은 투명 배경 PNG가 가장 자연스럽지만 JPG도 사용할 수 있습니다. 확대 및 위치를 조절해 얼굴과 상체를 배치하세요.</p>\n  </section>\n </aside>\n <section class=\"preview-area\">\n  <div class=\"preview-top\"><div><div class=\"title\">실시간 포스터 미리보기</div><div class=\"meta\" id=\"dimensionText\">1080 × 1350 · PNG</div></div><div class=\"tag\"><i class=\"dot\"></i><span id=\"templateText\">SPOTLIGHT</span></div></div>\n  <div class=\"stage\" id=\"stage\"><canvas id=\"poster\" width=\"1080\" height=\"1350\" aria-label=\"선임 발표 이미지\"></canvas></div>\n  <div class=\"preview-footer\"><span id=\"status\" class=\"status\" aria-live=\"polite\"></span><span><b>GGFC / 2027</b> · 입력한 이미지와 문구는 이 기기에서만 처리됩니다.</span></div>\n </section>\n</main>\n</div>\n<script>\n'use strict';\nconst $=id=>document.getElementById(id);\nconst DEFAULT={template:'spotlight',mode:'single',size:'portrait',accent:'#c8a36c',resolution:'2',team:'GGFC',season:'2027 SEASON',eyebrow:'OFFICIAL ANNOUNCEMENT',headline:'NEW LEADERSHIP',subtitle:'2027 시즌 감독 선임 발표',watermark:'GG',date:'2027.01.XX',footer:'ONE TEAM. ONE GOAL.',p1Role:'감독  /  HEAD COACH',p1Name:'선임자 이름',p1Caption:'2027 시즌의 새로운 리더',p2Role:'코치  /  COACH',p2Name:'선임자 이름',p2Caption:'함께 만드는 새로운 시즌',p1Zoom:1,p1X:0,p1Y:0,p2Zoom:1,p2X:0,p2Y:0,assets:{logo:null,p1:null,p2:null}};\nconst dimensions={portrait:[1080,1350],landscape:[1920,1080],square:[1080,1080]};\nconst keys=['mode','size','accent','resolution','team','season','eyebrow','headline','subtitle','watermark','date','footer','p1Role','p1Name','p1Caption','p2Role','p2Name','p2Caption','p1Zoom','p1X','p1Y','p2Zoom','p2X','p2Y'];\nlet state=structuredClone(DEFAULT), pics={logo:null,p1:null,p2:null}, statusTimer, frameQueued=false;\nconst canvas=$('poster');\nconst fontFamily='\"Arial Black\", \"Malgun Gothic\", \"Apple SD Gothic Neo\", Arial, sans-serif';\nconst koreanFont='\"Malgun Gothic\", \"Apple SD Gothic Neo\", \"Noto Sans CJK KR\", Arial, sans-serif';\nconst displayFont='\"Arial Black\", Impact, \"Malgun Gothic\", sans-serif';\n\nfunction sync(){\n for(const key of keys) $(key).value=state[key];\n document.querySelectorAll('[data-template]').forEach(b=>b.classList.toggle('active',b.dataset.template===state.template));\n $('person2').classList.toggle('hidden',state.mode!=='double');\n $('templateText').textContent=state.template.toUpperCase();\n for(const k of ['p1','p2']){ $(k+'ZoomVal').textContent=Number(state[k+'Zoom']).toFixed(2)+'×'; $(k+'XVal').textContent=state[k+'X']; $(k+'YVal').textContent=state[k+'Y']; }\n for(const k of ['logo','p1','p2']) renderThumb(k);\n const [w,h]=dimensions[state.size];const f=Number(state.resolution);$('dimensionText').textContent=`${w*f} × ${h*f} · PNG (${f}×)`;\n scheduleRender();\n}\nfunction renderThumb(k){const thumb=$(k+'Thumb'),a=state.assets[k];thumb.replaceChildren();if(a&&pics[k]){const im=document.createElement('img');im.src=a.data;im.alt=k+' thumbnail';thumb.appendChild(im);}else{thumb.innerHTML=k==='logo'?'TEAM<br>LOGO':'PLAYER<br>PHOTO';}$(k+'FileName').textContent=a?a.name:'등록된 파일 없음';}\nfunction scheduleRender(){if(frameQueued)return;frameQueued=true;requestAnimationFrame(()=>{frameQueued=false;const [w,h]=dimensions[state.size];canvas.width=w;canvas.height=h;drawPoster(canvas,w,h);});}\nfunction message(s){$('status').textContent=s;clearTimeout(statusTimer);statusTimer=setTimeout(()=>$('status').textContent='',3500);}\nfunction decodeImage(src){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error('이미지 형식을 읽을 수 없습니다.'));im.src=src;});}\nasync function readImage(file){if(!file||!file.type.startsWith('image/'))throw new Error('이미지 파일을 선택해주세요.');const url=URL.createObjectURL(file);try{const img=await decodeImage(url);const max=2400,r=Math.min(1,max/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*r));c.height=Math.max(1,Math.round(img.height*r));c.getContext('2d').drawImage(img,0,0,c.width,c.height);const jpg=file.type==='image/jpeg';const data=c.toDataURL(jpg?'image/jpeg':'image/png',.94);return {name:file.name,data};}finally{URL.revokeObjectURL(url);}}\nasync function setAsset(k,file){try{const a=await readImage(file);const im=await decodeImage(a.data);state.assets[k]=a;pics[k]=im;sync();message('이미지가 등록되었습니다.');}catch(e){message(e.message||'이미지를 등록하지 못했습니다.');}}\nfor(const k of keys){$(k).addEventListener('input',()=>{state[k]=['p1Zoom','p1X','p1Y','p2Zoom','p2X','p2Y'].includes(k)?Number($(k).value):$(k).value;if(k==='mode'){const dualTitle='2027 시즌 감독 · 코치 선임 발표';if(state.mode==='double'&&state.subtitle===DEFAULT.subtitle)state.subtitle=dualTitle;else if(state.mode==='single'&&state.subtitle===dualTitle)state.subtitle=DEFAULT.subtitle;}sync();});}\ndocument.querySelectorAll('[data-template]').forEach(b=>b.addEventListener('click',()=>{const next=b.dataset.template;if(next==='draft'&&state.template!=='draft'&&state.watermark==='GG')state.watermark=state.season.match(/\\d{4}/)?.[0]||'2027';else if(next!=='draft'&&state.template==='draft'&&state.watermark===(state.season.match(/\\d{4}/)?.[0]||'2027'))state.watermark='GG';state.template=next;sync();}));\ndocument.querySelectorAll('[data-upload]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.upload+'Input').click()));\ndocument.querySelectorAll('[data-remove]').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.remove;state.assets[k]=null;pics[k]=null;$(k+'Input').value='';sync();message('이미지를 제거했습니다.');}));\nfor(const k of ['logo','p1','p2'])$(k+'Input').addEventListener('change',e=>{if(e.target.files[0])setAsset(k,e.target.files[0]);e.target.value='';});\nfunction download(blob,name){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}\nfunction safeName(t){return (t||'GGFC').replace(/[<>:\"/\\\\|?*\\s]+/g,'_').replace(/^_+|_+$/g,'')||'GGFC';}\n$('exportBtn').addEventListener('click',()=>{const [w,h]=dimensions[state.size],scale=Number(state.resolution),exportCanvas=document.createElement('canvas');exportCanvas.width=w*scale;exportCanvas.height=h*scale;const c=exportCanvas.getContext('2d');c.scale(scale,scale);drawPoster(exportCanvas,w,h,c);$('exportBtn').disabled=true;exportCanvas.toBlob(blob=>{$('exportBtn').disabled=false;if(!blob){message('PNG 저장에 실패했습니다.');return;}download(blob,`${safeName(state.team)}_2027_${safeName(state.p1Name)}${state.mode==='double'?'_'+safeName(state.p2Name):''}_${state.template}_${w*scale}x${h*scale}.png`);message('PNG 이미지 다운로드를 시작했습니다.');},'image/png');});\n$('saveBtn').addEventListener('click',()=>{download(new Blob([JSON.stringify({schema:'ggfc-appointment-studio',version:1,data:state},null,2)],{type:'application/json'}),`${safeName(state.team)}_2027_발표프로젝트.json`);message('프로젝트 파일을 저장했습니다.');});\n$('openBtn').addEventListener('click',()=>$('projectFile').click());\n$('projectFile').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{const project=JSON.parse(await file.text());if(project.schema!=='ggfc-appointment-studio'||project.version!==1||!project.data)throw new Error('지원하는 발표 프로젝트 형식이 아닙니다.');const next=structuredClone(DEFAULT);for(const k of keys)if(project.data[k]!==undefined)next[k]=project.data[k];if(['spotlight','draft','official'].includes(project.data.template))next.template=project.data.template;if(!dimensions[next.size])next.size=DEFAULT.size; if(!['single','double'].includes(next.mode))next.mode=DEFAULT.mode;if(!['1','2','3'].includes(String(next.resolution)))next.resolution=DEFAULT.resolution;if(!/^#[0-9a-f]{6}$/i.test(next.accent))next.accent=DEFAULT.accent;for(const k of keys){if(/Zoom$/.test(k))next[k]=Math.min(2.5,Math.max(.8,Number(next[k])||1));else if(/[XY]$/.test(k))next[k]=Math.min(100,Math.max(-100,Number(next[k])||0));else next[k]=String(next[k]);}const nextPics={logo:null,p1:null,p2:null};for(const k of ['logo','p1','p2']){const a=project.data.assets?.[k];if(a&&typeof a.data==='string'&&/^data:image\\//.test(a.data)){nextPics[k]=await decodeImage(a.data);next.assets[k]={name:String(a.name||'이미지'),data:a.data};}}state=next;pics=nextPics;sync();message('프로젝트를 불러왔습니다.');}catch(err){message(err.message||'프로젝트를 열 수 없습니다.');}finally{e.target.value='';}});\n$('newBtn').addEventListener('click',()=>{if(!confirm('등록한 이미지와 문구를 모두 초기화하시겠습니까?'))return;state=structuredClone(DEFAULT);pics={logo:null,p1:null,p2:null};sync();message('새 프로젝트를 시작했습니다.');});\n\nfunction rgba(hex,alpha){const n=parseInt(hex.slice(1),16);return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},${alpha})`;}\nfunction rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h);}\nfunction line(c,x1,y1,x2,y2,color,width=1){c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}\nfunction poly(c,points,color,stroke=null,width=1){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();if(color){c.fillStyle=color;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}}\nfunction fitText(c,t,max,size,weight=800,family=koreanFont,min=12){t=String(t||'');let s=size;c.font=`${weight} ${s}px ${family}`;while(c.measureText(t).width>max&&s>min){s-=2;c.font=`${weight} ${s}px ${family}`;}return s;}\nfunction tx(c,t,x,y,max,size,color,weight=800,align='left',family=koreanFont,min=12){if(!t)return;fitText(c,t,max,size,weight,family,min);c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=color;c.fillText(String(t),x,y,max);}\nfunction tracked(c,t,x,y,size,gap,color,weight=800,align='left',max=Infinity){if(!t)return;const chars=Array.from(String(t));let s=size;const widths=()=>{c.font=`${weight} ${s}px ${koreanFont}`;return chars.map(ch=>c.measureText(ch).width);};let ws=widths(),total=ws.reduce((a,b)=>a+b,0)+Math.max(0,chars.length-1)*gap;while(total>max&&s>10){s-=1;ws=widths();total=ws.reduce((a,b)=>a+b,0)+Math.max(0,chars.length-1)*gap;}if(align==='center')x-=total/2;else if(align==='right')x-=total;c.textAlign='left';c.textBaseline='alphabetic';c.fillStyle=color;chars.forEach((ch,i)=>{c.fillText(ch,x,y);x+=ws[i]+gap;});}\nfunction rr(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}\nfunction logo(c,x,y,s,accent,align='left'){const im=pics.logo;if(align==='center')x-=s/2;if(align==='right')x-=s;if(im){let k=Math.min(s/im.width,s/im.height),dw=im.width*k,dh=im.height*k;c.drawImage(im,x+(s-dw)/2,y+(s-dh)/2,dw,dh);}else{c.save();c.translate(x+s/2,y+s/2);poly(c,[[-s*.38,-s*.34],[s*.43,-s*.34],[s*.34,s*.33],[-s*.43,s*.33]],null,accent,Math.max(2,s*.025));tx(c,Array.from(state.team.trim()||'GG').slice(0,2).join(''),0,s*.14,s*.65,s*.43,accent,900,'center',displayFont);c.restore();}}\nfunction backdrop(c,w,h,accent){const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#080808');g.addColorStop(.52,'#141311');g.addColorStop(1,'#080808');rect(c,0,0,w,h,g);const glow=c.createRadialGradient(w*.55,h*.45,0,w*.55,h*.45,Math.max(w,h)*.66);glow.addColorStop(0,rgba(accent,.22));glow.addColorStop(.43,rgba(accent,.07));glow.addColorStop(1,'rgba(0,0,0,0)');rect(c,0,0,w,h,glow);c.save();c.globalAlpha=.13;for(let k=-h;k<w;k+=30)line(c,k,0,k+h,h,'#c9b7a1',1);c.restore();}\nfunction grain(c,w,h){let seed=741;for(let i=0;i<Math.min(15000,Math.floor(w*h/170));i++){seed=(seed*16807)%2147483647;let x=seed%w;seed=(seed*16807)%2147483647;let y=seed%h;seed=(seed*16807)%2147483647;const a=.025+(seed%5)*.008;c.fillStyle=`rgba(255,255,255,${a})`;c.fillRect(x,y,1+(seed%2),1);}}\nfunction placeholder(c,x,y,w,h,accent){const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,rgba(accent,.16));g.addColorStop(1,'#0c0c0c');rect(c,x,y,w,h,g);const cx=x+w/2,cy=y+h*.31,r=Math.min(w,h)*.13;c.fillStyle='#292722';c.beginPath();c.ellipse(cx,cy,r*.82,r*1.08,0,0,Math.PI*2);c.fill();c.beginPath();c.moveTo(cx-r*.58,cy+r*.91);c.quadraticCurveTo(cx-r*.64,cy+r*1.32,cx-r*1.25,cy+r*1.55);c.quadraticCurveTo(cx-r*2.05,cy+r*1.83,cx-r*2.15,cy+r*3.6);c.lineTo(cx+r*2.15,cy+r*3.6);c.quadraticCurveTo(cx+r*2.05,cy+r*1.83,cx+r*1.25,cy+r*1.55);c.quadraticCurveTo(cx+r*.63,cy+r*1.32,cx+r*.58,cy+r*.91);c.fill();tx(c,'PLAYER PHOTO',cx,y+h*.85,w*.8,Math.min(w*.062,28),rgba(accent,.7),700,'center',koreanFont);}\nfunction portrait(c,k,x,y,w,h,accent,shape='rect'){\n c.save();if(shape==='slash'){poly(c,[[x+w*.10,y],[x+w,y],[x+w*.9,y+h],[x,y+h]],null);c.clip();}else if(shape==='arch'){c.beginPath();c.moveTo(x,y+h);c.lineTo(x,y+w*.48);c.bezierCurveTo(x,y-w*.14,x+w,y-w*.14,x+w,y+w*.48);c.lineTo(x+w,y+h);c.closePath();c.clip();}else{c.beginPath();c.rect(x,y,w,h);c.clip();}\n const pg=c.createLinearGradient(x,y,x+w,y+h);pg.addColorStop(0,rgba(accent,.19));pg.addColorStop(1,'#101010');rect(c,x,y,w,h,pg);\n const im=pics[k];if(im){const z=Number(state[k+'Zoom']);const base=Math.max(w/im.width,h/im.height),scale=base*z,dw=im.width*scale,dh=im.height*scale;const dx=x+(w-dw)/2+Number(state[k+'X'])*w*.006,dy=y+(h-dh)/2+Number(state[k+'Y'])*h*.006;c.drawImage(im,dx,dy,dw,dh);}else placeholder(c,x,y,w,h,accent);\n const shade=c.createLinearGradient(0,y+h*.48,0,y+h);shade.addColorStop(0,'rgba(0,0,0,0)');shade.addColorStop(.70,'rgba(0,0,0,.16)');shade.addColorStop(1,'rgba(0,0,0,.88)');rect(c,x,y,w,h,shade);c.restore();\n}\nfunction personLabel(c,k,x,y,w,scale,accent,align='left',compact=false){const a=align==='center'?x+w/2:x;const role=state[k+'Role'],name=state[k+'Name'],caption=state[k+'Caption'];tracked(c,role,a,y,25*scale,1.05*scale,accent,800,align,w);tx(c,name,a,y+(compact?69:82)*scale,w,compact?60*scale:82*scale,'#f9f5eb',900,align,koreanFont,16);tx(c,caption,a,y+(compact?104:119)*scale,w,24*scale,'#d2cbc0',500,align,koreanFont,13);}\nfunction commonHeader(c,w,h,accent,margin,unit,center=false){\n // Enlarged team logo: 140 design units, exactly twice the original 70.\n const sz=140*unit,top=35*unit,textX=margin+sz+16*unit,leftMax=Math.max(100*unit,w*.50-textX),rightMax=w*.43;\n logo(c,margin,top,sz,accent);\n tx(c,state.team,textX,top+64*unit,leftMax,48*unit,'#f4eee5',900,'left',koreanFont);\n tracked(c,state.season,textX,top+104*unit,24*unit,2.0*unit,accent,800,'left',leftMax);\n tracked(c,state.eyebrow,w-margin,top+60*unit,19*unit,1.8*unit,accent,800,'right',rightMax);\n tx(c,state.date,w-margin,top+90*unit,w*.4,18*unit,'#bdb6aa',600,'right',koreanFont);\n line(c,margin,186*unit,w-margin,186*unit,rgba(accent,.58),2*unit);\n}\nfunction commonFooter(c,w,h,accent,margin,unit){const y=h-margin*.72;line(c,margin,y-35*unit,w-margin,y-35*unit,rgba(accent,.6),2*unit);tracked(c,state.footer,margin,y,17*unit,2.1*unit,'#ded3c1',700,'left',w-2*margin);}\nfunction headline(c,w,x,y,max,accent,unit,align='left',size=83){tx(c,state.headline,x,y,max,size*unit,'#f7f3e9',900,align,displayFont,17);tx(c,state.subtitle,x,y+45*unit,max,31*unit,accent,800,align,koreanFont,14);}\nfunction frame(c,x,y,w,h,accent,lineWidth=2){c.strokeStyle=rgba(accent,.7);c.lineWidth=lineWidth;c.strokeRect(x,y,w,h);}\nfunction spotlight(c,w,h,a){const wide=w/h>1.3,dual=state.mode==='double',u=wide?h/1080:w/1080,m=wide?70*u:58*u;backdrop(c,w,h,a);\n // Overlapping metallic diagonals and restrained broadcast graphics.\n poly(c,[[w*.59,0],[w*.87,0],[w*.38,h],[w*.1,h]],rgba(a,.09));poly(c,[[w*.92,0],[w,0],[w*.55,h],[w*.49,h]],rgba(a,.12));line(c,w*.87,0,w*.38,h,rgba(a,.68),2*u);line(c,w*.92,0,w*.49,h,rgba(a,.43),1.5*u);\n c.save();c.globalAlpha=.06;tx(c,state.watermark,w*.54,h*.75,w*.94,h*.68,'#fff',900,'center',displayFont);c.restore();\n commonHeader(c,w,h,a,m,u);commonFooter(c,w,h,a,m,u);\n if(wide){const top=205*u,bottom=h-116*u,content=bottom-top;if(!dual){const px=w*.48,py=top, pw=w-m-px,ph=content;portrait(c,'p1',px,py,pw,ph,a,'slash');frame(c,px+pw*.1,py,pw*.9,ph,a,2*u);const x=m,y=top+116*u;headline(c,w,x,y,w*.43,a,u,'left',76);rect(c,x,y+79*u,58*u,6*u,a);personLabel(c,'p1',x,y+174*u,w*.40,1.08*u,a);}\n else{headline(c,w,m,top+58*u,w*.85,a,u,'left',69);const y=top+142*u,ph=bottom-y-127*u,gap=32*u,cw=(w-2*m-gap)/2;for(const [i,k] of ['p1','p2'].entries()){let x=m+i*(cw+gap);portrait(c,k,x,y,cw,ph,a,'slash');line(c,x,y,x+cw,y,a,3*u);personLabel(c,k,x+16*u,y+ph+31*u,cw-32*u,.78*u,a,'left',true);}}}\n else{const isSquare=h/w<1.13,top=205*u,titleY=top+77*u;headline(c,w,m,titleY,w-2*m,a,u,'left',isSquare?69:83);rect(c,m,titleY+67*u,72*u,6*u,a);const y=titleY+95*u,bot=h-115*u;\n if(!dual){const ph=bot-y-38*u;portrait(c,'p1',m,y,w-2*m,ph,a,'slash');poly(c,[[m,y],[m+82*u,y],[m,y+115*u]],a);line(c,m+w*.07,y,w-m,y,a,2*u);const labelY=bot-132*u;const fade=c.createLinearGradient(0,labelY-95*u,0,bot);fade.addColorStop(0,'rgba(0,0,0,0)');fade.addColorStop(1,'rgba(0,0,0,.95)');rect(c,m,labelY-95*u,w-2*m,bot-labelY+95*u,fade);personLabel(c,'p1',m+27*u,labelY,w-2*m-54*u,1.02*u,a);}\n else{const gap=18*u,cw=(w-2*m-gap)/2,ph=bot-y-128*u;for(const [i,k] of ['p1','p2'].entries()){let x=m+i*(cw+gap);portrait(c,k,x,y,cw,ph,a,'slash');line(c,x,y,x+cw,y,a,3*u);personLabel(c,k,x+8*u,y+ph+36*u,cw-16*u,.82*u,a,'center',true);}}}\n}\nfunction draft(c,w,h,a){const wide=w/h>1.3,dual=state.mode==='double',u=wide?h/1080:w/1080,m=(wide?72:58)*u;backdrop(c,w,h,a);rect(c,0,0,w,8*u,a);\n for(let i=0;i<9;i++){const y=h*.2+i*h*.085;line(c,w*.65,y,w,y-h*.18,rgba(a,i%2?.12:.28),2*u);}\n c.save();c.globalAlpha=.13;tx(c,state.watermark,w*.97,h*.71,w*.87,h*.5,a,900,'right',displayFont);c.restore();\n commonHeader(c,w,h,a,m,u);commonFooter(c,w,h,a,m,u);\n if(wide){const top=205*u,bottom=h-113*u;if(!dual){const lx=m,pw=w*.47,px=w-m-pw;headline(c,w,lx,top+100*u,w*.43,a,u,'left',82);rect(c,lx,top+164*u,w*.40,92*u,a);tx(c,state.p1Role,lx+22*u,top+225*u,w*.36,40*u,'#111',900,'left',koreanFont);tx(c,state.p1Name,lx,top+365*u,w*.43,96*u,'#f8f3ea',900);tx(c,state.p1Caption,lx,top+413*u,w*.43,29*u,'#cfc5b1',600);portrait(c,'p1',px,top,pw,bottom-top,a,'slash');poly(c,[[px+pw*.1,top],[px+pw*.27,top],[px+pw*.19,top+80*u],[px+pw*.02,top+80*u]],a);}\n else{headline(c,w,m,top+48*u,w*.7,a,u,'left',66);const y=top+121*u,gap=28*u,cw=(w-2*m-gap)/2,ph=bottom-y-125*u;for(const [i,k] of ['p1','p2'].entries()){const x=m+i*(cw+gap);portrait(c,k,x,y,cw,ph,a,'slash');rect(c,x,y+ph-40*u,cw*.54,40*u,a);tx(c,state[k+'Role'],x+12*u,y+ph-11*u,cw*.50,21*u,'#12110e',900);tx(c,state[k+'Name'],x,y+ph+62*u,cw,64*u,'#f6f1e8',900);tx(c,state[k+'Caption'],x,y+ph+100*u,cw,22*u,'#d5cab8',500);}}}\n else{const top=205*u,bottom=h-113*u;headline(c,w,m,top+64*u,w-2*m,a,u,'left',75);const y=top+135*u;\n if(!dual){const ph=bottom-y-137*u;portrait(c,'p1',m,y,w-2*m,ph,a,'slash');rect(c,m,y+ph-48*u,(w-2*m)*.62,48*u,a);tx(c,state.p1Role,m+15*u,y+ph-13*u,(w-2*m)*.6,30*u,'#14110c',900);tx(c,state.p1Name,m,bottom-49*u,w-2*m,88*u,'#f7f1e6',900);tx(c,state.p1Caption,m,bottom-8*u,w-2*m,27*u,'#d8cbb5',500);}\n else{const gap=18*u,cw=(w-2*m-gap)/2,ph=bottom-y-137*u;for(const [i,k] of ['p1','p2'].entries()){const x=m+i*(cw+gap);portrait(c,k,x,y,cw,ph,a,'slash');rect(c,x,y+ph-40*u,cw,40*u,a);tx(c,state[k+'Role'],x+9*u,y+ph-11*u,cw-18*u,23*u,'#14110c',900);tx(c,state[k+'Name'],x,bottom-51*u,cw,61*u,'#f7f1e6',900);tx(c,state[k+'Caption'],x,bottom-12*u,cw,22*u,'#d6cab5',500);}}}}\nfunction official(c,w,h,a){const wide=w/h>1.3,dual=state.mode==='double',u=wide?h/1080:w/1080,m=(wide?78:62)*u;const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#1b1915');g.addColorStop(.5,'#0b0b0a');g.addColorStop(1,'#11100e');rect(c,0,0,w,h,g);frame(c,21*u,21*u,w-42*u,h-42*u,a,2*u);frame(c,32*u,32*u,w-64*u,h-64*u,rgba(a,.32),1*u);c.save();c.globalAlpha=.08;tx(c,state.watermark,w/2,h*.73,w*.85,h*.56,a,900,'center',displayFont);c.restore();commonHeader(c,w,h,a,m,u);commonFooter(c,w,h,a,m,u);\n const top=205*u,bottom=h-115*u;headline(c,w,w/2,top+58*u,w-2*m,a,u,'center',wide?65:72);const y=top+142*u;\n if(wide){if(!dual){const pw=w*.32,px=w*.19,ph=bottom-y;portrait(c,'p1',px,y,pw,ph,a,'arch');line(c,px+pw*.04,bottom,px+pw*.96,bottom,a,2*u);const x=w*.57;personLabel(c,'p1',x,y+ph*.47,w*.36,1.11*u,a);}\n else{const gap=40*u,cw=(w-2*m-gap)/2,ph=bottom-y-123*u;for(const [i,k] of ['p1','p2'].entries()){const x=m+i*(cw+gap),pw=Math.min(cw*.8,ph*.8),px=x+(cw-pw)/2;portrait(c,k,px,y,pw,ph,a,'arch');line(c,px,y+ph,px+pw,y+ph,a,2*u);personLabel(c,k,x,y+ph+33*u,cw,.83*u,a,'center',true);}}}\n else{if(!dual){const ph=bottom-y-132*u,pw=Math.min(w*.72,ph*.9),px=(w-pw)/2;portrait(c,'p1',px,y,pw,ph,a,'arch');line(c,px,y+ph,px+pw,y+ph,a,2*u);personLabel(c,'p1',m,y+ph+29*u,w-2*m,.95*u,a,'center');}\n else{const cw=(w-2*m-18*u)/2,ph=bottom-y-130*u;for(const [i,k] of ['p1','p2'].entries()){const x=m+i*(cw+18*u),pw=Math.min(cw,ph*.83),px=x+(cw-pw)/2;portrait(c,k,px,y,pw,ph,a,'arch');line(c,px,y+ph,px+pw,y+ph,a,2*u);personLabel(c,k,x,y+ph+29*u,cw,.76*u,a,'center',true);}}}}\nfunction drawPoster(target,w,h,ctx){const c=ctx||target.getContext('2d');c.save();c.clearRect(0,0,w,h);if(state.template==='draft')draft(c,w,h,state.accent);else if(state.template==='official')official(c,w,h,state.accent);else spotlight(c,w,h,state.accent);grain(c,w,h);c.restore();}\nsync();\n</script>\n</body>\n</html>\n";

 const policy=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`;
 function configureImageLookup(hostOrigin){
  const fields={logo:'team',p1:'p1Name',p2:'p2Name'},pending=new Map(),automatic=new Map();
  let sequence=0;
  function cancel(slot){
   clearTimeout(pending.get(slot)?.timer);
   pending.delete(slot);
  }
  function current(slot,request){
   return pending.get(slot)===request&&state===request.project&&
    (!state.assets[slot]||state.assets[slot]===automatic.get(slot));
  }
  function lookup(slot){
   cancel(slot);
   const asset=state.assets[slot],previous=automatic.get(slot);
   if(asset&&asset!==previous)return;
   if(asset){state.assets[slot]=null;pics[slot]=null;automatic.delete(slot);sync();}
   const value=state[fields[slot]].trim();
   if(!value)return;
   const request={id:++sequence,project:state,value};
   pending.set(slot,request);
   $(slot+'FileName').textContent='GGFC 등록 이미지 확인 중…';
   request.timer=setTimeout(()=>{
    if(current(slot,request))parent.postMessage({type:'ggfc-appointment-image-request',slot,id:request.id,value,season:state.season},hostOrigin);
   },200);
  }
  document.addEventListener('input',event=>{
   const slot=Object.keys(fields).find(key=>fields[key]===event.target.id);
   if(slot)lookup(slot);
   else if(event.target.id==='season')for(const person of ['p1','p2'])if(automatic.has(person)||pending.has(person))lookup(person);
  });
  document.addEventListener('change',event=>{
   if(!event.target.files?.length)return;
   if(event.target.id==='projectFile')Object.keys(fields).forEach(cancel);
   const slot=event.target.id.replace(/Input$/,'');
   if(Object.hasOwn(fields,slot))cancel(slot);
  },true);
  document.addEventListener('click',event=>{
   const remove=event.target.closest('[data-remove]');
   if(remove)cancel(remove.dataset.remove);
   if(event.target.id==='newBtn'){
    const project=state;
    queueMicrotask(()=>{if(project!==state)Object.keys(fields).forEach(cancel);});
   }
   if(['exportBtn','saveBtn'].includes(event.target.id)&&[...pending.keys()].some(slot=>slot!=='p2'||state.mode==='double')){
    event.stopPropagation();
    message('등록 이미지 확인이 끝난 뒤 저장해 주세요.');
   }
  },true);
  window.addEventListener('message',async event=>{
   const {type,slot,id,image}=event.data||{};
   const request=pending.get(slot);
   if(event.source!==parent||event.origin!==hostOrigin||type!=='ggfc-appointment-image-result'||
     !request||request.id!==id||!current(slot,request))return;
   try{
    if(!image){
     $(slot+'FileName').textContent='등록 이미지를 불러오지 못했습니다. 직접 등록할 수 있습니다.';
     return;
    }
    const name=request.value+' · GGFC';
    const data=image instanceof Blob?(await readImage(new File([image],name,{type:image.type}))).data:image;
    const decoded=await decodeImage(data);
    if(!current(slot,request))return;
    const asset={name,data};
    automatic.set(slot,asset);state.assets[slot]=asset;pics[slot]=decoded;
    sync();
   }catch{
    if(current(slot,request))$(slot+'FileName').textContent='이미지를 읽지 못했습니다. 직접 등록할 수 있습니다.';
   }finally{
    if(pending.get(slot)===request)pending.delete(slot);
   }
  });
 }
 function configureChampionshipStars(hostOrigin){
  const competitions=[['league','리그 우승'],['champs','챔스 우승'],['fa','FA컵 우승']];
  const fields={logo:'team',p1:'p1Name',p2:'p2Name'},results=new Map();
  const displayOptions=document.createElement('div');
  displayOptions.className='control';
  displayOptions.style.cssText='display:grid;gap:6px;margin-top:12px';
  const checkboxes={
   showTopTitleStars:'사진 상단 통합우승 별 표시',showBottomTitleBox:'사진 하단 우승 박스 표시'
  };
  for(const [key,label] of Object.entries(checkboxes)){
   const row=document.createElement('label'),input=document.createElement('input');
   row.className='label';input.type='checkbox';input.id=key;
   row.append(input,' '+label);displayOptions.append(row);
   input.addEventListener('change',()=>{state[key]=input.checked;scheduleRender();});
  }
  $('resolution').closest('.section').append(displayOptions);
  let requestId=0,frames=null;
  const visibleSlots=()=>state.mode==='double'?['logo','p1','p2']:['logo','p1'];
  function requestTitles(){
   for(const slot of visibleSlots()){
    const value=state[fields[slot]].trim();
    if(results.get(slot)?.value===value)continue;
    const pending=!!value&&(slot==='logo'||value!==DEFAULT[fields[slot]]);
    const id=++requestId;
    results.set(slot,{value,id,pending,counts:{}});
    if(pending)parent.postMessage({type:'ggfc-appointment-title-request',slot,id,value},hostOrigin);
   }
  }
  window.addEventListener('message',event=>{
   const {type,slot,id,counts}=event.data||{};
   const result=results.get(slot);
   if(event.source!==parent||event.origin!==hostOrigin||type!=='ggfc-appointment-title-result'||
     !result||result.id!==id)return;
   result.pending=false;
   result.counts=Object.fromEntries(competitions.map(([key])=>[key,Number.isSafeInteger(counts?.[key])&&counts[key]>0?counts[key]:0]));
   scheduleRender();
  });
  document.addEventListener('click',event=>{
   if(event.target.id!=='exportBtn')return;
   if(!visibleSlots().some(slot=>(slot==='logo'||state.showTopTitleStars!==false||state.showBottomTitleBox!==false)&&results.get(slot)?.pending))return;
   event.stopPropagation();
   message('우승 기록 확인이 끝난 뒤 저장해 주세요.');
  },true);

  function star(c,x,y,r){
   const points=Array.from({length:10},(_,i)=>{
    const angle=i*Math.PI/5-Math.PI/2,radius=i%2?r*.45:r;
    return [x+Math.cos(angle)*radius,y+Math.sin(angle)*radius];
   });
   poly(c,points,'#e8c27b');
  }
  function drawStarCount(c,count,left,baseline,width,unit){
   const step=13*unit,y=baseline-5*unit;
   if(count*step<=width){
    for(let index=0;index<count;index++)star(c,left+(index+.5)*step,y,5.5*unit);
   }else{
    star(c,left+step/2,y,5.5*unit);
    tx(c,'× '+count,left+step,baseline,width-step,15*unit,'#e8c27b',800,'left',koreanFont,8);
   }
  }
  window.ggfcTeamChampionshipHeader=function(c,x,top,maxWidth,unit,posterWidth){
   const counts=results.get('logo')?.counts||{};
   const rows=competitions.filter(([key])=>counts[key]>0);
   if(!rows.length){
    tx(c,state.team,x,top+64*unit,maxWidth,48*unit,'#f4eee5',900,'left',koreanFont);
    return null;
   }
   const badgeUnit=unit*1.5;
   const boxWidth=174*badgeUnit,boxHeight=(8+22*rows.length)*badgeUnit;
   const left=posterWidth*.53-boxWidth/2;
   const boxTop=top+58*unit-boxHeight/2;
   const width=Math.min(maxWidth,left-x-14*unit);
   c.save();
   rr(c,left,boxTop,boxWidth,boxHeight,6*badgeUnit);
   c.fillStyle='rgba(13,11,9,.75)';c.fill();
   rows.forEach(([key,label],i)=>{
    const baseline=boxTop+(19+22*i)*badgeUnit;
    tx(c,label,left+8*badgeUnit,baseline,82*badgeUnit,16*badgeUnit,'#faf1df',800,'left',koreanFont,8);
    drawStarCount(c,counts[key],left+95*badgeUnit,baseline,boxWidth-100*badgeUnit,badgeUnit);
   });
   c.restore();
   tx(c,state.team,x,top+64*unit,width,48*unit,'#f4eee5',900,'left',koreanFont);
   return {left,right:left+boxWidth};
  };
  function drawTotalStars(c,frame,w,h){
   const counts=results.get(frame.slot)?.counts||{};
   const total=competitions.reduce((sum,[key])=>sum+(counts[key]||0),0);
   if(!total)return;
   const scale=w/h>1.3?h/1080:w/1080,width=frame.width*.88;
   const label='통합우승',labelSize=21*scale,gap=12*scale,radius=12*scale;
   const center=frame.x+frame.width/2,y=frame.y+31*scale,baseline=y+7*scale;
   c.save();
   fitText(c,label,width*.45,labelSize,800,koreanFont,10);
   const labelWidth=c.measureText(label).width;
   const available=width-labelWidth-gap;
   const step=total===1?0:Math.min(30*scale,(available-2*radius)/(total-1));
   if(total===1||step>=2.1*radius){
    const left=center-(labelWidth+gap+2*radius+(total-1)*step)/2;
    tx(c,label,left,baseline,labelWidth,labelSize,'#faf1df',800,'left',koreanFont,10);
    const first=left+labelWidth+gap+radius;
    for(let index=0;index<total;index++)star(c,first+index*step,y,radius);
   }else{
    const text='× '+total;
    const textWidth=Math.max(12*scale,available-2*radius-gap);
    fitText(c,text,textWidth,18*scale,800,koreanFont,10);
    const left=center-(labelWidth+2*gap+2*radius+Math.min(textWidth,c.measureText(text).width))/2;
    tx(c,label,left,baseline,labelWidth,labelSize,'#faf1df',800,'left',koreanFont,10);
    star(c,left+labelWidth+gap+radius,y,radius);
    tx(c,text,left+labelWidth+2*gap+2*radius,baseline,textWidth,18*scale,'#e8c27b',800,'left',koreanFont,10);
   }
   c.restore();
  }
  function drawTitles(c,frame,w,h){
   const counts=results.get(frame.slot)?.counts||{};
   const rows=competitions.filter(([key])=>counts[key]>0);
   if(!rows.length)return;
   const wide=w/h>1.3,scale=wide?h/1080:w/1080;
   const unit=Math.min(scale,frame.width/320,frame.height/300);
   const rowHeight=32*unit,padding=8*unit,boxHeight=rows.length*rowHeight+2*padding;
   const width=Math.min(frame.width*.74,308*unit);
   const inset=state.template==='draft'?56:state.template==='spotlight'&&!wide&&state.mode==='single'?126:18;
   const left=frame.x+(frame.width-width)/2,top=frame.y+frame.height-inset*scale-boxHeight;
   c.save();
   rr(c,left,top,width,boxHeight,10*unit);
   c.fillStyle='rgba(13,11,9,.85)';c.fill();
   c.strokeStyle='rgba(232,194,123,.6)';c.lineWidth=unit;c.stroke();
   rows.forEach(([key,label],i)=>{
    const baseline=top+padding+(i+1)*rowHeight-9*unit;
    tx(c,label,left+12*unit,baseline,94*unit,21*unit,'#faf1df',800,'left',koreanFont,10);
    const first=left+118*unit,right=left+width-12*unit,step=17*unit;
    const count=counts[key],center=baseline-6.6*unit;
    if(count*step<=right-first){
     for(let j=0;j<count;j++)star(c,first+j*step,center,7.5*unit);
    }else{
     star(c,first,center,7.5*unit);
     tx(c,'× '+count,first+14*unit,baseline,right-first-14*unit,20*unit,'#e8c27b',800,'left',koreanFont,10);
    }
   });
   c.restore();
  }
  const originalPortrait=portrait,originalDrawPoster=drawPoster,originalSync=sync;
  portrait=function(c,slot,x,y,width,height,...rest){
   originalPortrait(c,slot,x,y,width,height,...rest);
   if(frames)frames.push({slot,x,y,width,height});
  };
  drawPoster=function(target,w,h,context){
   frames=[];
   try{
    originalDrawPoster(target,w,h,context);
    const c=context||target.getContext('2d');
    for(const frame of frames){
     if(state.showTopTitleStars!==false)drawTotalStars(c,frame,w,h);
     if(state.showBottomTitleBox!==false)drawTitles(c,frame,w,h);
    }
   }finally{frames=null;}
  };
  sync=function(){
   originalSync();
   for(const key of Object.keys(checkboxes))$(key).checked=state[key]!==false;
   requestTitles();
  };
  sync();
 }
 let release=null;
 function unmount(){release?.();release=null;}
 async function readImageSource(sources,signal){
  for(const source of sources){
   if(signal.aborted)break;
   if(/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(source))return source;
   try{
    const response=await fetch(source,{signal,mode:'cors',credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)continue;
    const image=await response.blob();
    if(image.size&&image.type.startsWith('image/'))return image;
   }catch{}
  }
  return null;
 }
 function mount(root,{resolveSources,resolveTitles,authorized}){
  if(root.querySelector('iframe'))return;
  unmount();
  const frame=document.createElement('iframe');
  frame.title='GGFC 감독·코치 선임 발표 편집기';
  frame.setAttribute('sandbox','allow-scripts allow-downloads allow-modals');
  frame.style.cssText='display:block;width:100%;height:max(530px,74dvh);border:0;border-radius:12px;background:#111';
  const origin=JSON.stringify(location.origin);
  const bridge='<script>('+configureImageLookup.toString()+')('+origin+');('+configureChampionshipStars.toString()+')('+origin+');</'+'script>';
  const teamNameDraw="tx(c,state.team,textX,top+64*unit,leftMax,48*unit,'#f4eee5',900,'left',koreanFont);";
  const seasonDraw="tracked(c,state.season,textX,top+104*unit,24*unit,2.0*unit,accent,800,'left',leftMax);";
  const announcementDraw="tracked(c,state.eyebrow,w-margin,top+60*unit,19*unit,1.8*unit,accent,800,'right',rightMax);";
  const dateDraw="tx(c,state.date,w-margin,top+90*unit,w*.4,18*unit,'#bdb6aa',600,'right',koreanFont);";
  const teamHeaderDraw=`let teamAwards=null;
   if(typeof ggfcTeamChampionshipHeader==="function")teamAwards=ggfcTeamChampionshipHeader(c,textX,top,leftMax,unit,w);
   else ${teamNameDraw}
   const announcementWidth=teamAwards?w-margin-teamAwards.right-14*unit:rightMax;`;
  const projectApply='state=next;pics=nextPics;sync();';
  const displayRestore="for(const key of ['showTopTitleStars','showBottomTitleBox'])if(typeof project.data[key]==='boolean')next[key]=project.data[key];";
  frame.srcdoc=documentSource.replace('<head>','<head>'+policy)
   .replace(teamNameDraw,teamHeaderDraw)
   .replace(seasonDraw,seasonDraw.replace('leftMax','teamAwards?Math.min(leftMax,teamAwards.left-textX-14*unit):leftMax'))
   .replace(announcementDraw,announcementDraw.replace('rightMax','Math.min(rightMax,announcementWidth)'))
   .replace(dateDraw,dateDraw.replace('w*.4','teamAwards?Math.min(w*.4,announcementWidth):w*.4'))
   .replace(projectApply,displayRestore+projectApply)
   .replace('</body>',bridge+'</body>');
  const running=new Map();
  async function receive(event){
   const {type,slot,id,value,season}=event.data||{};
   if(!authorized()||event.source!==frame.contentWindow||event.origin!=='null'||!['logo','p1','p2'].includes(slot)||
     !Number.isSafeInteger(id)||typeof value!=='string'||value.length>80)return;
   if(type==='ggfc-appointment-title-request'){
    frame.contentWindow.postMessage({type:'ggfc-appointment-title-result',slot,id,counts:resolveTitles(slot,value)},'*');
    return;
   }
   if(type!=='ggfc-appointment-image-request'||
     typeof season!=='string'||season.length>40)return;
   running.get(slot)?.abort();
   const controller=new AbortController();
   running.set(slot,controller);
   const timeout=setTimeout(()=>controller.abort(),8000);
   let image=null;
   try{image=await readImageSource(resolveSources(slot,value,season),controller.signal);}
   catch{}finally{clearTimeout(timeout);}
   if(running.get(slot)!==controller)return;
   running.delete(slot);
   if(authorized()&&frame.isConnected)frame.contentWindow.postMessage({type:'ggfc-appointment-image-result',slot,id,image},'*');
  }
  window.addEventListener('message',receive);
  release=()=>{
   window.removeEventListener('message',receive);
   running.forEach(controller=>controller.abort());
   running.clear();
  };
  root.replaceChildren(frame);
 }
 return {mount,unmount};
})();
