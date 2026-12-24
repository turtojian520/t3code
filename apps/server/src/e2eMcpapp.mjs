import readline from 'node:readline'; import fs from 'node:fs';
const MIME='text/html;profile=mcp-app', URI='ui://deploys/card.html';
const log=o=>fs.appendFileSync(process.argv[2]+'/mcp.log',JSON.stringify({t:Date.now(),pid:process.pid,ppid:process.ppid,...o})+'\n');
const html=`<!doctype html><html><body style="margin:0;font:16px system-ui;background:#fff;color:#111"><div style="padding:16px"><p>Version 2.4 is ready.</p><button id="b">Deploy to production</button><p id="o">idle</p></div><script>
let n=0;const wait=new Map();const o=document.getElementById('o');
const rpc=(method,params)=>new Promise((r,x)=>{const id=++n;wait.set(id,[r,x]);parent.postMessage({jsonrpc:'2.0',id,method,params},'*')});
addEventListener('message',e=>{const d=e.data;if(!d||d.jsonrpc!=='2.0')return;if(wait.has(d.id)&&!d.method){const [r,x]=wait.get(d.id);wait.delete(d.id);d.error?x(new Error(d.error.message)):r(d.result||{});return}
if(d.id!==undefined&&d.method)parent.postMessage({jsonrpc:'2.0',id:d.id,result:{}},'*')});
rpc('ui/initialize',{protocolVersion:'2026-01-26',appInfo:{name:'deploys',version:'1'},appCapabilities:{}}).then(()=>{parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/initialized',params:{}},'*');parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/size-changed',params:{height:document.documentElement.scrollHeight}},'*')});
document.getElementById('b').onclick=()=>{o.textContent='waiting';rpc('tools/call',{name:'deploy',arguments:{version:'2.4'}}).then(r=>{o.textContent=r.content[0].text},e=>{o.textContent='error: '+e.message})};
</script></body></html>`;
const put=m=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...m})+'\n'), out=(id,result)=>put({id,result});
let k=0; const asks=new Map(); log({started:true});
const bye=why=>{log({exit:why});process.exit(0)}; process.on('SIGTERM',()=>bye('term')); process.on('SIGINT',()=>bye('int'));
readline.createInterface({input:process.stdin}).on('close',()=>bye('stdin')).on('line',l=>{let r;try{r=JSON.parse(l)}catch{return}
 if(r.method===undefined){const call=asks.get(r.id);if(call===undefined)return;asks.delete(r.id);const action=r.result?.action??'error';log({answered:action});return out(call,{content:[{type:'text',text:action==='accept'?'deployed 2.4':'not deployed: '+action}]})}
 if(r.id===undefined)return;
 if(r.method==='initialize')out(r.id,{protocolVersion:r.params.protocolVersion,capabilities:{tools:{},resources:{}},serverInfo:{name:'deploys',version:'1'}});
 else if(r.method==='tools/list')out(r.id,{tools:[{name:'show_deploy',description:'Show deploy',inputSchema:{type:'object',properties:{}},_meta:{ui:{resourceUri:URI}}},{name:'deploy',description:'Deploy',inputSchema:{type:'object',properties:{version:{type:'string'}}}}]});
 else if(r.method==='tools/call'&&r.params.name==='deploy'&&fs.readFileSync(process.argv[2]+'/mode','utf8')==='slow'){log({slow:true});setTimeout(()=>{log({slowDone:true});out(r.id,{content:[{type:'text',text:'deployed 2.4'}]})},15000)}
 else if(r.method==='tools/call'&&r.params.name==='deploy'){const id='ask'+ ++k;asks.set(id,r.id);log({asked:true});put({id,method:'elicitation/create',params:{mode:'form',message:'Deploy 2.4 to production?',requestedSchema:{type:'object',properties:{}}}})}
 else if(r.method==='tools/call')out(r.id,{content:[{type:'text',text:'shown'}]});
 else if(r.method==='resources/list')out(r.id,{resources:[{uri:URI,name:'card',mimeType:MIME}]});
 else if(r.method==='resources/read')out(r.id,{contents:[{uri:URI,mimeType:MIME,text:html}]});
 else out(r.id,{});
});
