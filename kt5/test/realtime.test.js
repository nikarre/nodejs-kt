const os=require('node:os');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {execFileSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kt5-test-'));
process.env.DATABASE_URL='file:'+path.join(dir,'test.db');
process.env.JWT_SECRET='test-access-key-only-not-for-production';
process.env.REFRESH_SECRET='test-refresh-key-only-not-for-production';
execFileSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{env:{...process.env}});
const request=require('supertest');
const {io:client}=require('socket.io-client');
const app=require('../src/app');
const {attachRealtime}=require('../src/realtime');
const {prisma}=require('../src/config');
let server,io,url,a,b,tokenA,tokenB,userA,userB;
const once=(socket,event)=>new Promise(resolve=>socket.once(event,resolve));
const emit=(socket,event,payload)=>new Promise(resolve=>socket.emit(event,payload,resolve));
const connect=token=>{
 const socket=client(url,{auth:{token},autoConnect:false,forceNew:true,reconnection:false});
 const users=once(socket,'users:online');socket.connect();return {socket,users};
};
beforeAll(async()=>{
 server=http.createServer(app);io=attachRealtime(server);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+server.address().port;
 for(const [name,email] of [['A','ws-a@example.com'],['B','ws-b@example.com']]){
  const user=(await request(app).post('/auth/register').send({name,email,password:'password123'}).expect(201)).body;
  const token=(await request(app).post('/auth/login').send({email,password:'password123'}).expect(200)).body.accessToken;
  if(name==='A'){userA=user;tokenA=token;}else{userB=user;tokenB=token;}
 }
});
afterAll(async()=>{
 a?.disconnect();b?.disconnect();
 await new Promise(resolve=>io.close(resolve));
 await prisma.$disconnect();fs.rmSync(dir,{recursive:true,force:true});
});
test('Socket.IO отвергает неверный JWT',async()=>{
 const socket=client(url,{auth:{token:'invalid'},autoConnect:false,forceNew:true,reconnection:false});
 const error=once(socket,'connect_error');socket.connect();
 expect((await error).message).toBe('Unauthorized');socket.close();
});
test('Список онлайн и уведомление о подключении',async()=>{
 const first=connect(tokenA);a=first.socket;
 expect((await first.users).map(v=>v.id)).toEqual([userA.id]);
 const notification=once(a,'user:online');
 const second=connect(tokenB);b=second.socket;
 expect((await second.users).map(v=>v.id)).toEqual([userA.id,userB.id]);
 expect((await notification).id).toBe(userB.id);
});
test('Общее сообщение доставлено и сохранено в БД',async()=>{
 const event=once(b,'message:new');
 const ack=await emit(a,'message:send',{text:'hello'});
 expect(ack.success).toBe(true);expect((await event).sender.id).toBe(userA.id);
 expect(await prisma.message.findUnique({where:{id:ack.data.id}})).toMatchObject({text:'hello',senderId:userA.id});
});
test('Комната, сообщения и история',async()=>{
 expect((await emit(a,'room:message',{room:'blog',text:'not joined'})).success).toBe(false);
 expect((await emit(a,'room:join',{room:'blog'})).success).toBe(true);
 expect((await emit(b,'room:join',{room:'blog'})).success).toBe(true);
 const event=once(b,'room:message');
 expect((await emit(a,'room:message',{room:'blog',text:'private room'})).success).toBe(true);
 expect((await event).room).toBe('blog');
 expect((await emit(b,'room:leave',{room:'blog'})).success).toBe(true);
 expect((await emit(b,'room:message',{room:'blog',text:'no'})).success).toBe(false);
 const history=once(b,'room:history');
 await emit(b,'room:join',{room:'blog'});
 expect((await history).messages[0].text).toBe('private room');
});
test('Некорректное сообщение отклоняется',async()=>{
 expect((await emit(a,'message:send',{text:''})).success).toBe(false);
});
test('При отключении пользователь исчезает из online',async()=>{
 const event=once(a,'user:offline');b.disconnect();expect((await event).id).toBe(userB.id);
});
