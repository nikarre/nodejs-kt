require('dotenv').config();
const {PrismaClient}=require('@prisma/client');
const db=new PrismaClient();
async function main(){
 const email=process.argv[2]?.toLowerCase();
 if(!email) throw new Error('Укажите email существующего пользователя');
 await db.user.update({where:{email},data:{role:'ADMIN'}});
 console.log('Роль ADMIN назначена');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.$disconnect());
