const {Server}=require('socket.io');
const {z}=require('zod');
const {prisma}=require('./config');
const {verifyAccessToken}=require('./utils/jwt');
const roomSchema=z.object({room:z.string().trim().min(1).max(64).regex(/^[\p{L}\p{N}_ -]+$/u)}).strict();
const messageSchema=z.object({text:z.string().trim().min(1).max(1000)}).strict();
const roomMessageSchema=messageSchema.extend({room:roomSchema.shape.room}).strict();
const getPublic=user=>({id:user.id,name:user.name,role:user.role});

function attachRealtime(server) {
  const io=new Server(server,{maxHttpBufferSize:10_000});
  const online=new Map(); // id -> {user, sockets}
  const listOnline=()=>Array.from(online.values(),v=>v.user);
  const channel=room=>'room:'+room;
  io.use(async(socket,next)=>{
    try{
      const token=socket.handshake.auth.token || (socket.handshake.headers.authorization||'').replace(/^Bearer /,'');
      const payload=verifyAccessToken(token);
      const user=await prisma.user.findUnique({where:{id:Number(payload.sub)},select:{id:true,name:true,role:true}});
      if(!user) throw Error('Пользователь не найден');
      socket.data.user=getPublic(user);
      // Do not keep an expired access token connected.
      socket.data.expires=payload.exp * 1000;
      next();
    }catch{next(new Error('Unauthorized'));}
  });
  const register=(socket,event,schema,handler)=>{
    socket.on(event,async(input,ack)=>{
      const reply=typeof ack==='function'?ack:()=>{};
      try{
        if(Date.now()>=socket.data.expires){reply({success:false,error:'Токен просрочен'});return socket.disconnect(true);}
        const result=await handler(schema.parse(input));reply({success:true,data:result});
      }catch(err){
        reply({success:false,error:err instanceof z.ZodError?'Ошибка валидации':err.message});
      }
    });
  };
  io.on('connection',socket=>{
    const user=socket.data.user;
    const previous=online.get(user.id);
    if(previous)previous.sockets.add(socket.id);
    else online.set(user.id,{user,sockets:new Set([socket.id])});
    socket.emit('users:online',listOnline());
    if(!previous)socket.broadcast.emit('user:online',user);
    const expiration=setTimeout(()=>socket.disconnect(true),Math.max(1,socket.data.expires-Date.now()));
    expiration.unref?.();
    const saveMessage=async(text,room=null)=>{
      const row=await prisma.message.create({data:{text,room,senderId:user.id}});
      return {...row,sender:user};
    };
    register(socket,'message:send',messageSchema,async({text})=>{
      const message=await saveMessage(text);
      io.emit('message:new',message);return message;
    });
    register(socket,'room:join',roomSchema,async({room})=>{
      await socket.join(channel(room));
      socket.to(channel(room)).emit('room:joined',{room,user});
      const history=await prisma.message.findMany({where:{room},orderBy:{id:'desc'},take:20,include:{sender:{select:{id:true,name:true,role:true}}}});
      socket.emit('room:history',{room,messages:history.reverse()});
      return {room};
    });
    register(socket,'room:leave',roomSchema,async({room})=>{
      await socket.leave(channel(room));
      socket.to(channel(room)).emit('room:left',{room,user});
      return {room};
    });
    register(socket,'room:message',roomMessageSchema,async({room,text})=>{
      if(!socket.rooms.has(channel(room))) throw Error('Сначала войдите в комнату');
      const message=await saveMessage(text,room);
      io.to(channel(room)).emit('room:message',message);return message;
    });
    socket.on('disconnect',()=>{
      clearTimeout(expiration);
      const record=online.get(user.id);
      if(!record)return;record.sockets.delete(socket.id);
      if(!record.sockets.size){online.delete(user.id);socket.broadcast.emit('user:offline',user);}
    });
  });
  return io;
}
module.exports={attachRealtime};
