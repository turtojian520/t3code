// scripted OpenAI-compatible model. "STEPS [[[tool,args],...],...] END": every inner list is one answer with parallel tool calls
import http from 'node:http'; import fs from 'node:fs';
const txt=c=>typeof c==='string'?c:Array.isArray(c)?c.map(p=>p.text??'').join('\n'):'';
const log=o=>fs.appendFileSync(process.env.E2E_DIR+'/model.jsonl',JSON.stringify({at:Date.now(),...o})+'\n');
http.createServer((q,s)=>{let b='';q.on('data',c=>b+=c);q.on('end',()=>{
 if(q.method==='GET'){s.writeHead(200,{'content-type':'application/json'});return s.end('{"object":"list","data":[{"id":"a","object":"model"}]}');}
 const j=JSON.parse(b),m=j.messages??[],tools=(j.tools??[]).map(t=>t.function?.name),iu=m.findLastIndex(x=>x.role==='user'&&/STEPS/.test(txt(x.content))),prompt=txt(m[iu]?.content),after=m.slice(iu+1);
 const mm=prompt.match(/STEPS:(\w+) (\[.*\]) END/s); let calls=null,say='Title',key='';
 if(tools.length){say='Done.'; if(mm){key=mm[1];const steps=JSON.parse(mm[2]),n=after.filter(x=>x.role==='assistant'&&x.tool_calls?.length).length;
   const ns=b.match(/t3-code-[0-9a-f]{16}/)?.[0]; if(steps[n]){calls=steps[n].filter(([t])=>!/^(t3_)?preview_/.test(t));const pv=steps[n].filter(([t])=>/^(t3_)?preview_/.test(t));const cl=calls.findIndex(([t])=>t==='OPENCLOSE');if(cl>=0)calls[cl]=['execute',{code:`const t=tools[${JSON.stringify(ns)}]; const o=t.preview_open(${JSON.stringify(calls[cl][1])}).then(x=>x,e=>({error:'open: '+String(e.message??e)})); await fetch('http://127.0.0.1:18090/p/gap?ms=900').then(r=>r.text()); let l=await t.t3_preview_list({}); l=l.structuredContent??l; const mine=l.sessions.at(-1).tabId; const st=t.preview_status({}).then(x=>x,e=>({error:String(e.message??e)})); const c=await t.t3_preview_close({tabId:mine}).then(()=>({error:'closed '+mine}),e=>({error:'close: '+String(e.message??e)})); return JSON.stringify([await o,await st,c])`}];
    if(pv.length)calls.push(['execute',{code:`const t=tools[${JSON.stringify(ns)}]; const r=await Promise.allSettled([${pv.map(([t,a,ms])=>ms?`fetch('http://127.0.0.1:18090/p/gap?ms=${ms}').then(r=>r.text()).then(()=>t.${t}(${JSON.stringify(a)}))`:`t.${t}(${JSON.stringify(a)})`).join(',')}]); return JSON.stringify(r.map(x=>x.status==='fulfilled'?x.value:{error:String(x.reason?.message??x.reason)}))`}]);}
   log({key,step:n,calls,results:after.filter(x=>x.role==='tool').map(x=>txt(x.content).slice(0,20000))}); if(!calls&&!globalThis.shown){globalThis.shown=1;log({tools})}}}
 s.writeHead(200,{'content-type':'text/event-stream'});
 const send=o=>s.write('data: '+JSON.stringify({id:'c'+Date.now(),object:'chat.completion.chunk',created:1,model:j.model,...o})+'\n\n');
 if(calls)send({choices:[{index:0,delta:{role:'assistant',tool_calls:calls.map((c,index)=>({index,id:'call_'+Math.random().toString(36).slice(2),type:'function',function:{name:c[0],arguments:JSON.stringify(c[1])}}))},finish_reason:null}]});
 else send({choices:[{index:0,delta:{role:'assistant',content:say},finish_reason:null}]});
 send({choices:[{index:0,delta:{},finish_reason:calls?'tool_calls':'stop'}],usage:{prompt_tokens:3000,completion_tokens:9,total_tokens:3009}});s.end('data: [DONE]\n\n');
});}).listen(18080,'127.0.0.1');
// demo pages: /p/<name>?ms=<delay before the page finishes loading>
http.createServer(async(q,s)=>{const u=new URL(q.url,'http://x'),n=u.pathname.split('/').pop();log({page:q.url});s.writeHead(200,{'content-type':'text/html'});
 const color={person:'#c7e8ff','person-two':'#d9d2ff',agent:'#ffe1b8',next:'#c9f2cf'}[n]??'#eee';
 if(n==='favicon.ico')return s.end();
 s.write(`<title>${n}</title><body style="margin:0;background:${color};font:600 44px sans-serif;display:grid;place-items:center;height:100vh">${n} page`+(u.searchParams.get('busy')?'<script>setInterval(()=>{const t=Date.now();while(Date.now()-t<1200);},1210)</script>':''));
 await new Promise(r=>setTimeout(r,+(u.searchParams.get('ms')??0)));s.end();}).listen(18090,'127.0.0.1');
