// Claude API stand-in: a message with NATIVE-RUN starts one native subagent; the subagent's own request is refused.
import http from 'node:http'; import fs from 'node:fs';
const textOf=(c)=>typeof c==='string'?c:(c??[]).map(b=>b.type==='text'?b.text:'').join('\n');
http.createServer((req,res)=>{let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{
  const json=(o,s=200)=>{res.statusCode=s;res.setHeader('content-type','application/json');res.end(JSON.stringify(o));};
  if(!req.url.startsWith('/v1/messages')||req.url.includes('count_tokens'))return json(req.url.includes('count_tokens')?{input_tokens:10}:{data:[]});
  const body=JSON.parse(raw||'{}'),msgs=body.messages??[],last=msgs.at(-1),all=msgs.map(m=>textOf(m.content)).join('\n');
  const isResult=Array.isArray(last?.content)&&last.content.some(b=>b.type==='tool_result');
  const agent=(body.tools??[]).find(t=>t.name==='Agent'||t.name==='Task');
  fs.appendFileSync(process.argv[3],JSON.stringify({agent:agent?.name,isResult,last:textOf(last?.content).slice(-200)})+'\n');
  if(all.includes('SUB-FAIL')&&!all.includes('NATIVE-RUN'))return json({type:'error',error:{type:'invalid_request_error',message:'Subagent could not start'}},400);
  const call=!isResult&&agent&&textOf(last?.content).includes('NATIVE-RUN');
  const block=call?{type:'tool_use',id:'toolu_'+Math.random().toString(36).slice(2),name:agent.name,input:{}}:{type:'text',text:''};
  const delta=call?{type:'input_json_delta',partial_json:JSON.stringify({description:'Native fails on start',prompt:'SUB-FAIL',subagent_type:'general-purpose'})}:{type:'text_delta',text:'Done.'};
  const stop=call?'tool_use':'end_turn',usage={input_tokens:10,output_tokens:5,cache_creation_input_tokens:0,cache_read_input_tokens:0};
  const message={id:'msg_'+Date.now(),type:'message',role:'assistant',model:body.model,content:[],stop_reason:null,stop_sequence:null,usage};
  if(!body.stream)return json({...message,content:[{type:'text',text:'Done.'}],stop_reason:'end_turn'});
  res.setHeader('content-type','text/event-stream');const send=(t,o)=>res.write(`event: ${t}\ndata: ${JSON.stringify({type:t,...o})}\n\n`);
  send('message_start',{message});send('content_block_start',{index:0,content_block:block});send('content_block_delta',{index:0,delta});send('content_block_stop',{index:0});send('message_delta',{delta:{stop_reason:stop,stop_sequence:null},usage});send('message_stop',{});res.end();
});}).listen(Number(process.argv[2]),'127.0.0.1');
