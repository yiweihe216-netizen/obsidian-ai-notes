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
