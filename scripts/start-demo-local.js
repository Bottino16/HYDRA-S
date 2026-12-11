'use strict';
// Launcher local: nao grava .env, nao inicia tunel e nunca abre porta serial.
const {execFile}=require('node:child_process');
async function main(){
 process.chdir(require('node:path').resolve(__dirname,'..'));
 require('dotenv').config({quiet:true});
 const port=Number(process.argv[2]||3001);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Porta local invalida.');
 Object.assign(process.env,{SIMULATE:'true',HYDRA_DIAGNOSTIC:'false',HYDRA_NGROK:'false',RESERVOIR_MONITOR_MODE:'off',DB_MODE:'memory',HOST:'127.0.0.1',PORT:String(port),APP_ORIGIN:`http://localhost:${port}`,COOKIE_SECURE:'false'});
 if((process.env.SESSION_SECRET||'').length<32)process.env.SESSION_SECRET=require('node:crypto').randomBytes(32).toString('hex');
 const instance=await require('../server').createApplication();let closing=false;
 const close=async()=>{if(closing)return;closing=true;await instance.close();};
 const stop=()=>{void close().then(()=>process.exit(0));};
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
 try{
  await new Promise((resolve,reject)=>{instance.server.once('error',reject);instance.server.listen(port,'127.0.0.1',resolve);});
  delete process.env.ADMIN_PASSWORD;
  const url=`http://localhost:${port}/login.html`;
  console.log(`SIMULACAO local pronta: ${url}`);
  console.log(`Usuario MASTER: ${process.env.ADMIN_USER}. Use a senha informada. Ctrl+C encerra.`);
  execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],error=>{if(error)console.log('Abra o endereco acima no navegador.');});
 }catch(error){await close();throw error;}
}
main().catch(error=>{console.error('Falha ao iniciar: '+(error.code==='EADDRINUSE'?'porta ocupada; use -Port 3002 no comando.':error.message));process.exitCode=1;});
