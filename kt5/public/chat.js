
const el=id=>document.getElementById(id);
let socket;
function log(event,data){el('events').textContent+=event+' '+JSON.stringify(data)+'\n';}
async function auth(path){
 const body={email:el('email').value,password:el('password').value};
 if(path==='register')body.name=el('name').value;
 const response=await fetch('/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json();if(!response.ok){log('Ошибка',data);return;}
 if(path==='register'){log('Регистрация успешна',data.name);return;}
 socket?.disconnect();socket=io({auth:{token:data.accessToken}});
 for(const event of ['connect','connect_error','users:online','user:online','user:offline','message:new','room:message','room:history','room:joined','room:left']){
  socket.on(event,msg=>log(event,msg?.message||msg||'ok'));
 }
}
el('register').onclick=()=>auth('register');el('login').onclick=()=>auth('login');
const emit=(event,data)=>{if(!socket?.connected){log('Ошибка','Войдите в чат');return;}socket.emit(event,data,result=>log('Ответ',result));};
el('join').onclick=()=>emit('room:join',{room:el('room').value});
el('leave').onclick=()=>emit('room:leave',{room:el('room').value});
el('send').onclick=()=>emit('message:send',{text:el('msg').value});
el('roomSend').onclick=()=>emit('room:message',{room:el('room').value,text:el('msg').value});
