// Pure functions; bundled into main.js at build time so no Node API on mobile.
const RX = (() => {
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const section = (src, heading) => {
    const lines = src.split(/\r?\n/);
    let fence = null, start = -1, end = lines.length;
    for (let i=0;i<lines.length;i++) {
      const f = lines[i].match(/^\s*(`{3,}|~{3,})/);
      if(f){if(!fence)fence=f[1][0];else if(fence===f[1][0])fence=null;continue;}
      if(fence)continue;
      if(lines[i].trim()===heading){if(start!==-1)throw Error('重复区块：'+heading);start=i+1;continue;}
      if(start!==-1 && end===lines.length && /^#{1,2}\s/.test(lines[i]))end=i;
    }
    if(start===-1)throw Error('缺少区块：'+heading+'；请勿覆盖原文，手动补齐标题。');
    return {lines,start,end};
  };
  const change=(src,heading,fn)=>{
    const s=section(src,heading); const nl=src.includes('\r\n')?'\r\n':'\n';
    s.lines.splice(s.start,s.end-s.start,...fn(s.lines.slice(s.start,s.end)));
    return s.lines.join(nl);
  };
  const TASK='## 今日任务', DATA='## 数据记录';
  const taskRe=/^- \[([ xX])\]\s+(?:(\d{2}:\d{2})\s+)?(.+?)\s*$/;
  const tasks=src=>{const s=section(src,TASK);return s.lines.slice(s.start,s.end).flatMap((raw,i)=>{
    const m=raw.match(taskRe); return m?[{raw,index:i,time:m[2]&&TIME.test(m[2])?m[2]:'',name:m[2]&&!TIME.test(m[2])?m[2]+' '+m[3]:m[3],done:m[1].toLowerCase()==='x'}]:[];
  });};
  const clean=s=>String(s).trim().replace(/[\r\n]+/g,' ');
  const taskLine=(name,time,done=false)=>{
    name=clean(name);time=clean(time);if(!name)throw Error('请填写任务');if(time&&!TIME.test(time))throw Error('时间格式应为 HH:mm');
    return '- ['+(done?'x':' ')+'] '+(time?time+' ':'')+name;
  };
  const addTask=(src,name,time)=>change(src,TASK,lines=>[...lines,taskLine(name,time),'']);
  const editTask=(src,t,name,time,done)=>change(src,TASK,lines=>{
    if(lines[t.index]!==t.raw)throw Error('任务已变更，请重新打开日记后重试');
    lines[t.index]=taskLine(name,time,done);return lines;
  });
  const metrics=src=>{const s=section(src,DATA);let weight=null, expenses=[],invalid=0;
    for(const l of s.lines.slice(s.start,s.end)){
      let m=l.match(/^- 支出：([^|]+)\|\s*(\d+(?:\.\d{1,2})?)\s*元\s*$/);
      if(m){let cents=Math.round(Number(m[2])*100);if(Number.isSafeInteger(cents))expenses.push({name:m[1].trim(),cents});else invalid++;continue;}
      m=l.match(/^- 体重：\s*(\d+(?:\.\d{1,2})?)\s*kg\s*$/i);
      if(m && Number(m[1])>0 && Number.isFinite(Number(m[1]))){weight=Number(m[1]);continue;}
      if(/^- (支出|体重)：/.test(l))invalid++;
    }
    return {weight,expenses,invalid};
  };
  const addExpense=(src,name,amount)=>{
    name=clean(name).replace(/\|/g,'｜');amount=clean(amount);
    if(!name||!/^\d+(?:\.\d{1,2})?$/.test(amount)||Number(amount)<=0||!Number.isSafeInteger(Math.round(Number(amount)*100)))throw Error('请输入用途和正金额（最多两位小数）');
    return change(src,DATA,lines=>[...lines,'- 支出：'+name+' | '+Number(amount).toFixed(2)+' 元','']);
  };
  const setWeight=(src,value)=>{
    value=clean(value);if(!/^\d+(?:\.\d{1,2})?$/.test(value)||Number(value)<=0||!Number.isFinite(Number(value)))throw Error('请输入正数体重（kg）');
    return change(src,DATA,lines=>[...lines,'- 体重：'+Number(value)+' kg','']);
  };
  const dateLocal=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const template=date=>{if(!DATE.test(date))throw Error('无效日期');return '# '+date+'\n\n```rixin\ndiary\n```\n\n## 今日任务\n\n## 自由记录\n\n## 数据记录\n\n';};
  return {DATE,TIME,section,change,tasks,taskLine,addTask,editTask,metrics,addExpense,setWeight,dateLocal,template};
})();
const {Plugin,Notice,MarkdownRenderChild,TFile}=require('obsidian');
const DIR='日记',SUB='学科笔记',WORK='智能体工作区';
const make=(p,tag,cls,text)=>{const el=p.createEl(tag,{cls});if(text!==undefined)el.setText(String(text));return el;};
const btn=(p,label,fn)=>{const b=make(p,'button','rx-button',label);b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){new Notice('日新月异：'+e.message,6000);}finally{b.disabled=false;}});return b;};
const input=(p,label,type='text',value='')=>{const wrap=make(p,'label','rx-field');make(wrap,'span','rx-muted',label);const el=make(wrap,'input','rx-input');el.type=type;el.value=value;return el;};
const card=(p,title)=>{const c=make(p,'section','rx-card');make(c,'h3','rx-heading',title);return c;};
const open=async(app,path)=>{const f=app.vault.getAbstractFileByPath(path);if(!(f instanceof TFile))throw Error('文件不存在：'+path);await app.workspace.getLeaf(false).openFile(f);};
const folder=async(app,path)=>{if(!app.vault.getAbstractFileByPath(path))await app.vault.createFolder(path);};
const create=async(app,path,body)=>{let f=app.vault.getAbstractFileByPath(path);if(!f){try{f=await app.vault.create(path,body);}catch(e){f=app.vault.getAbstractFileByPath(path);if(!f)throw e;}}if(!(f instanceof TFile))throw Error('路径已被占用');return f;};
const dates=app=>app.vault.getMarkdownFiles().filter(f=>f.parent?.path===DIR&&RX.DATE.test(f.basename)).sort((a,b)=>a.basename.localeCompare(b.basename));
const formatMoney=cents=>'¥'+(cents/100).toFixed(2);
function spark(parent,points,unit){
  if(!points.length){make(parent,'p','rx-muted','暂无记录');return;}
  const low=Math.min(...points.map(p=>p.v)),high=Math.max(...points.map(p=>p.v)),span=high-low||1;
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 260 68');svg.setAttribute('role','img');svg.setAttribute('aria-label',points.map(p=>p.d+' '+p.v+unit).join('；'));svg.classList.add('rx-spark');parent.appendChild(svg);
  const coords=points.map((p,i)=>[points.length===1?130:8+i*244/(points.length-1),high===low?34:58-(p.v-low)/span*48]);
  const line=document.createElementNS(ns,'polyline');line.setAttribute('points',coords.map(p=>p.join(',')).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','2');svg.appendChild(line);
  for(const [x,y] of coords){const d=document.createElementNS(ns,'circle');d.setAttribute('cx',x);d.setAttribute('cy',y);d.setAttribute('r','3');d.setAttribute('fill','currentColor');svg.appendChild(d);}
  make(parent,'p','rx-muted',points[0].d+' — '+points.at(-1).d+' · '+low+'–'+high+unit);
}
class View extends MarkdownRenderChild{
  constructor(el,app,kind,path){super(el);this.app=app;this.kind=kind;this.path=path;this.seq=0;}
  onload(){this.draw();}
  async draw(){
    const seq=++this.seq, root=this.containerEl;root.empty();root.addClass('rx-root');
    try{if(this.kind==='home')await this.home(root,seq);else if(this.kind==='subjects')await this.subjects(root);else if(this.kind==='diary')await this.diary(root,seq);else throw Error('未知视图');}
    catch(e){if(seq===this.seq){root.empty();make(root,'p','rx-warning','视图不可用：'+e.message+'。原始 Markdown 可继续使用。');}}
  }
  async home(root,seq){
    const app=this.app, today=RX.dateLocal(), grid=make(root,'div','rx-grid');
    const d=card(grid,'每日日记');make(d,'p','rx-muted','任务、生活、思考与随手记录');btn(d,'打开今日日记',async()=>{await folder(app,DIR);await create(app,DIR+'/'+today+'.md',RX.template(today));await open(app,DIR+'/'+today+'.md');});
    const s=card(grid,'学科笔记');make(s,'p','rx-muted','学习、推导、知识积累');btn(s,'进入学科中心',()=>open(app,'学科中心.md'));
    const report=card(root,'本周改进与反馈');
    const practice=app.vault.getAbstractFileByPath(WORK+'/长期问题/当前实践.md');
    if(practice instanceof TFile){const txt=await app.vault.read(practice);const suggestion=txt.match(/^- 本周唯一建议：(.+)$/m);const check=txt.match(/^- 验收指标：(.+)$/m);make(report,'p','',suggestion?suggestion[1]:'打开当前实践查看建议');if(check)make(report,'p','rx-muted','验收：'+check[1]);}
    btn(report,'阅读最新周报',async()=>{
      const f=app.vault.getMarkdownFiles().filter(f=>f.parent?.path===WORK+'/每周报告'&&/^\d{4}-\d{2}-\d{2}$/.test(f.basename)).sort((a,b)=>b.basename.localeCompare(a.basename))[0];
      await open(app,f?.path||WORK+'/每周报告/说明.md');
    });btn(report,'查看长期问题',()=>open(app,WORK+'/长期问题/索引.md'));
    btn(report,'查看当前实践',()=>open(app,WORK+'/长期问题/当前实践.md'));
    const all=[];let invalid=0, skipped=0;
    for(const f of dates(app)){try{const m=RX.metrics(await app.vault.read(f));all.push({date:f.basename,...m});invalid+=m.invalid;}catch{skipped++;}}
    if(seq!==this.seq)return;
    const stats=make(root,'div','rx-grid'), exp=card(stats,'本月支出'), weight=card(stats,'最近体重');
    const month=all.filter(x=>x.date.startsWith(today.slice(0,7))&&x.date<=today&&x.expenses.length);
    const costs=month.map(x=>({d:x.date.slice(5),v:x.expenses.reduce((a,b)=>a+b.cents,0)/100}));
    make(exp,'div','rx-number',month.length?formatMoney(month.reduce((a,x)=>a+x.expenses.reduce((v,e)=>v+e.cents,0),0)):'暂无记录');
    make(exp,'p','rx-muted','已记录 '+month.length+' 天；不含历史库及未登记支出');spark(exp,costs,'元');
    const w=all.filter(x=>x.weight!==null&&x.date<=today).slice(-14);
    make(weight,'div','rx-number',w.length?w.at(-1).weight+' kg':'暂无记录');spark(weight,w.map(x=>({d:x.date.slice(5),v:x.weight})),'kg');
    if(invalid||skipped)make(root,'p','rx-warning','有 '+invalid+' 条无法解析的数据、'+skipped+' 篇缺少数据区块的日记；未计入。');
    const recent=card(root,'最近日记');for(const f of dates(app).slice(-7).reverse())btn(recent,f.basename,()=>open(app,f.path));if(!dates(app).length)make(recent,'p','rx-muted','还没有日记。');
    btn(root,'刷新展示',()=>this.draw());
  }
  async subjects(root){
    const app=this.app, c=card(root,'学科笔记'), row=make(c,'div','rx-row');
    const n=input(row,'学科名称');n.placeholder='例如：货币金融学';
    btn(row,'新建 / 打开',async()=>{
      const name=n.value.trim();if(!name||name.length>80||/[\\/<>:"|?*\[\]#^\r\n]/.test(name)||/[. ]$/.test(name)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)||name.startsWith('.'))throw Error('请使用普通学科名称');
      await folder(app,SUB);const path=SUB+'/'+name+'.md';await create(app,path,'# '+name+'\n\n');await open(app,path);
    });
    const grid=make(root,'div','rx-grid');
    const list=app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(SUB+'/')&&f.basename!=='说明').sort((a,b)=>a.path.localeCompare(b.path,'zh'));
    for(const f of list){const item=card(grid,f.basename);make(item,'p','rx-muted',f.parent.path);btn(item,'打开笔记',()=>open(app,f.path));}
    if(!list.length)make(root,'p','rx-muted','从一门学科开始；没有必须填写的模板。');
    btn(root,'学习与复习索引',()=>open(app,WORK+'/学习与复习/索引.md'));
    btn(root,'返回主页',()=>open(app,'主页.md'));
  }
  async diary(root,seq){
    const app=this.app,f=app.vault.getAbstractFileByPath(this.path);
    if(!(f instanceof TFile)||f.parent?.path!==DIR||!RX.DATE.test(f.basename))throw Error('任务视图只能在日记/YYYY-MM-DD.md 中使用');
    const raw=await app.vault.read(f);if(seq!==this.seq)return;
    const ts=RX.tasks(raw),m=RX.metrics(raw);
    const write=async(fn)=>{await app.vault.process(f,fn);await this.draw();};
    const timeline=card(root,'今日任务时间轴');
    make(timeline,'p','rx-muted',ts.filter(t=>t.done).length+'/'+ts.length+' 完成 · 时间可留空');
    const prog=make(timeline,'progress','rx-progress');prog.max=Math.max(1,ts.length);prog.value=ts.filter(t=>t.done).length;
    const groups=[['已安排时间',ts.filter(t=>t.time).sort((a,b)=>a.time.localeCompare(b.time))],['未安排时间',ts.filter(t=>!t.time)]];
    for(const [label,items] of groups){
      make(timeline,'h4','rx-sub',label);
      for(const t of items){
        const item=make(timeline,'div','rx-timeitem');
        const checkbox=make(item,'input','rx-check');checkbox.type='checkbox';checkbox.checked=t.done;checkbox.setAttribute('aria-label','完成 '+t.name);
        const body=make(item,'div','rx-taskbody');make(body,'span','rx-time',t.time||'待安排');make(body,'span',t.done?'rx-done':'',t.name);
        checkbox.addEventListener('change',async()=>{checkbox.disabled=true;try{await write(src=>RX.editTask(src,t,t.name,t.time,checkbox.checked));}catch(e){new Notice(e.message);await this.draw();}});
        const edit=make(body,'details','rx-edit');make(edit,'summary','','编辑时间或名称');
        const fields=make(edit,'div','rx-row'),time=input(fields,'时间（可空）','text',t.time),name=input(fields,'任务','text',t.name);time.placeholder='HH:mm';
        btn(fields,'保存',()=>write(src=>RX.editTask(src,t,name.value,time.value,t.done)));
      }
      if(!items.length)make(timeline,'p','rx-muted','无任务');
    }
    const row=make(timeline,'div','rx-row'),time=input(row,'时间（可空）'),name=input(row,'新增任务');time.placeholder='HH:mm';
    btn(row,'添加',()=>write(src=>RX.addTask(src,name.value,time.value)));
    const data=card(root,'日记内数据记录'),grid=make(data,'div','rx-grid');
    const expense=card(grid,'今日支出');make(expense,'div','rx-number',m.expenses.length?formatMoney(m.expenses.reduce((a,e)=>a+e.cents,0)):'暂无记录');
    for(const e of m.expenses)make(expense,'p','rx-muted',e.name+' '+formatMoney(e.cents));
    const purpose=input(expense,'用途'),amount=input(expense,'金额（元）','number');amount.step='0.01';
    btn(expense,'记一笔',()=>write(src=>RX.addExpense(src,purpose.value,amount.value)));
    const weight=card(grid,'今日体重');make(weight,'div','rx-number',m.weight===null?'暂无记录':m.weight+' kg');
    const kg=input(weight,'体重（kg）','number');kg.step='0.01';btn(weight,'记录体重',()=>write(src=>RX.setWeight(src,kg.value)));
    if(m.invalid)make(data,'p','rx-warning',m.invalid+' 条数据格式无法识别；请检查原文。');
    make(root,'p','rx-muted','在下方「自由记录」随意书写；按钮即时保存到当前 Markdown。修改或删除原始任务、账目可直接编辑正文。');
    btn(root,'刷新展示',()=>this.draw());btn(root,'返回主页',()=>open(app,'主页.md'));
  }
}
module.exports=class RiXin extends Plugin{
  onload(){this.registerMarkdownCodeBlockProcessor('rixin',(source,el,ctx)=>{ctx.addChild(new View(el,this.app,source.trim(),ctx.sourcePath));});
    this.addCommand({id:'open-home',name:'打开日新月异主页',callback:()=>open(this.app,'主页.md').catch(e=>new Notice(e.message))});
  }
};
