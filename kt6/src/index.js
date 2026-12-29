require('dotenv').config();
const {PrismaClient}=require('@prisma/client');
const Redis=require('ioredis');
const {createApp}=require('./app');
const db=new PrismaClient();
const redis=process.env.REDIS_URL?new Redis(process.env.REDIS_URL,{maxRetriesPerRequest:1}):null;
const port=Number(process.env.PORT || 3000);
const app=createApp({db,redis,accessSecret:process.env.JWT_ACCESS_SECRET,refreshSecret:process.env.JWT_REFRESH_SECRET});
db.$connect().then(()=>{
 const server=app.listen(port,()=>console.log('Server: http://localhost:'+port));
 async function close(){server.close();await db.$disconnect();if(redis)await redis.quit();}
 process.once('SIGTERM',close);process.once('SIGINT',close);
}).catch(err=>{console.error(err);process.exit(1);});
