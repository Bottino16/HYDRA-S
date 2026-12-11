'use strict';
const {spawn,spawnSync}=require('node:child_process');
const readline=require('node:readline/promises');
function domain(value){
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!u.hostname.includes('.')||/^[\d.]+$/.test(u.hostname)||u.hostname==='localhost')throw Error('Informe somente o domínio HTTPS fixo da sua conta ngrok.');
 return u.origin;
}
async function main(args=process.argv.slice(2)){
 const local=args.includes('--local'),at=name=>args[args.indexOf(name)+1];
 const port=Number(args.includes('--port')?at('--port'):3000);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Porta inválida.');
 const origin=local?`http://localhost:${port}`:domain(at('--domain'));
 if(!local){const checked=spawnSync('ngrok',['version'],{stdio:'ignore'});if(checked.status!==0)throw Error('ngrok não encontrado. Instale/configure o agente antes de continuar.');}
 // Somente ambiente deste processo. Não escreve nem sobrescreve o .env real.
 Object.assign(process.env,{HYDRA_DIAGNOSTIC:'false',SIMULATE:'true',HOST:'127.0.0.1',PORT:String(port),APP_ORIGIN:origin,COOKIE_SECURE:String(!local),HYDRA_NGROK:String(!local),RESERVOIR_MONITOR_MODE:'off'});
 const {config}=require('../src/config'),{createApplication}=require('../server');
 const cfg=config();let instance,agent,closing=false;
 async function close(){if(closing)return;closing=true;if(agent&&agent.exitCode===null){await new Promise(resolve=>{agent.once('exit',resolve);agent.kill();});}if(instance)await instance.close();}
 const stop=()=>{void close().then(()=>{process.exitCode=0;});};
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
 try{
  instance=await createApplication({config:cfg});
  await new Promise((resolve,reject)=>{instance.server.once('error',reject);instance.server.listen(port,'127.0.0.1',resolve);});
  if(!instance.store.users.some(u=>u.ativo&&u.nivel==='master'))throw Error('Nenhuma conta MASTER ativa. Configure uma conta segura antes de publicar.');
  const base=`http://127.0.0.1:${port}`;
  const probe=async(path,expected,headers={})=>{const r=await fetch(base+path,{headers,redirect:'manual',signal:AbortSignal.timeout(5000)});await r.arrayBuffer();if(r.status!==expected)throw Error(`Pré-verificação recusou ${path}: esperado ${expected}, recebido ${r.status}.`);};
  await probe('/api/me',401);await probe('/api/usuarios',401);
  await probe('/api/auth/csrf',403,{Origin:'https://origem-nao-autorizada.example'});
  for(const path of ['/.env','/server.js','/db/setup.js','/knowledge/hydra-modos-protecoes.md'])await probe(path,404);
  if(!instance.device.snapshot().simulate||!cfg.simulate)throw Error('SIMULAÇÃO não confirmada.');
  console.log('SIMULAÇÃO confirmada; autenticação, origem restrita e arquivos internos verificados.');
  if(local){console.log(`Acesso exclusivamente local: ${origin}/login.html — Ctrl+C para encerrar.`);await new Promise(resolve=>instance.server.once('close',resolve));return;}
  console.log(`Publicação proposta: ${origin}/login.html (somente o backend na porta ${port}).`);
  const rl=readline.createInterface({input:process.stdin,output:process.stdout});let answer;
  try{answer=await rl.question('Autoriza abrir o túnel público agora? Digite PUBLICAR: ');}finally{rl.close();}
  if(answer.trim()!=='PUBLICAR'||closing){console.log('Túnel não aberto.');return;}
  agent=spawn('ngrok',['http',base,'--url',origin,'--inspect=false'],{stdio:'ignore',windowsHide:true});
  await new Promise((resolve,reject)=>{agent.once('spawn',resolve);agent.once('error',reject);});
  console.log(`ngrok iniciado. URL solicitada: ${origin}/login.html — Ctrl+C encerra servidor e túnel.`);
  console.log('A disponibilidade externa ainda precisa ser confirmada no navegador.');
  const code=await new Promise((resolve,reject)=>{agent.once('exit',resolve);agent.once('error',reject);});
  if(code&&!closing)throw Error('ngrok encerrou com erro. Verifique autenticação, domínio e limites da conta no agente ngrok.');
 }finally{await close();process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
}
if(require.main===module)main().catch(()=>{console.error('Não foi possível iniciar/concluir. Verifique porta livre, configuração local, conta MASTER e ngrok; nenhum segredo foi exibido.');process.exitCode=1;});
module.exports={domain};
