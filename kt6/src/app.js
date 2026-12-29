const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const {randomUUID, createHash} = require('node:crypto');
const {z} = require('zod');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const swagger = require('swagger-ui-express');
const spec = require('./openapi');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const safeUser = ({id, email, name, role}) => ({id, email, name, role});
const hash = (token) => createHash('sha256').update(token).digest('hex');
const registerSchema = z.object({
  email:z.string().email().max(254).transform(v => v.toLowerCase()),
  password:z.string().min(8).max(72),
  name:z.string().trim().min(1).max(100)
}).strict();
const loginSchema = registerSchema.omit({name:true});
const refreshSchema = z.object({refreshToken:z.string().min(1)}).strict();
const idSchema = z.coerce.number().int().positive();
const projectSchema = z.object({title:z.string().trim().min(1).max(120),description:z.string().max(2000).optional()}).strict();
const taskSchema = projectSchema.extend({projectId:idSchema,status:z.enum(['TODO','IN_PROGRESS','DONE']).optional()}).strict();
const updateProjectSchema = projectSchema.partial().refine(v => Object.keys(v).length > 0, 'Нет данных для обновления');
const updateTaskSchema = taskSchema.omit({projectId:true}).partial().refine(v => Object.keys(v).length > 0, 'Нет данных для обновления');
const listSchema = z.object({page:idSchema.default(1),limit:z.coerce.number().int().min(1).max(100).default(20),search:z.string().max(120).optional()}).strict();
const listTasksSchema = listSchema.extend({projectId:idSchema.optional(),status:z.enum(['TODO','IN_PROGRESS','DONE']).optional()});

function createApp({db, accessSecret, refreshSecret, redis}) {
  if (!accessSecret || !refreshSecret || accessSecret === refreshSecret) throw new Error('Укажите два разных JWT секрета');
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({contentSecurityPolicy:false}));
  app.use(express.json({limit:'100kb'}));
  const ok = (res,data,status=200,meta) => res.status(status).json({success:true,data,...(meta ? {meta}: {})});
  const asyncRoute = f => (req,res,next) => Promise.resolve(f(req,res,next)).catch(next);
  const scope = user => user.role === 'ADMIN' ? {} : {ownerId:user.id};
  const getProject = async (id,user) => {
    const project = await db.project.findFirst({where:{id,...scope(user)}});
    if (project) return project;
    if (await db.project.findUnique({where:{id}})) throw new HttpError(403,'Нет доступа');
    throw new HttpError(404,'Проект не найден');
  };
  const getTask = async (id,user) => {
    const task = await db.task.findUnique({where:{id},include:{project:true}});
    if (!task) throw new HttpError(404,'Задача не найдена');
    if (user.role !== 'ADMIN' && task.project.ownerId !== user.id) throw new HttpError(403,'Нет доступа');
    return task;
  };
  async function issueTokens(user) {
    const accessToken = jwt.sign({sub:String(user.id),type:'access'},accessSecret,{expiresIn:'15m'});
    const refreshToken = jwt.sign({sub:String(user.id),type:'refresh',jti:randomUUID()},refreshSecret,{expiresIn:'7d'});
    await db.refreshToken.create({data:{userId:user.id,tokenHash:hash(refreshToken),expiresAt:new Date(Date.now()+7*86400000)}});
    return {accessToken,refreshToken,user:safeUser(user)};
  }
  const auth = asyncRoute(async (req,res,next) => {
    const match = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
    if (!match) throw new HttpError(401,'Нужен токен доступа');
    let claims;
    try { claims=jwt.verify(match[1],accessSecret,{algorithms:['HS256']}); } catch { throw new HttpError(401,'Неверный или просроченный токен'); }
    if (claims.type !== 'access') throw new HttpError(401,'Требуется access token');
    req.user=await db.user.findUnique({where:{id:idSchema.parse(claims.sub)}});
    if (!req.user) throw new HttpError(401,'Пользователь не найден');
    next();
  });
  const authRouter = express.Router();
  authRouter.use(rateLimit({windowMs:15*60*1000,limit:100,standardHeaders:true,legacyHeaders:false,handler:(req,res)=>res.status(429).json({success:false,error:{message:'Слишком много запросов'}})}));
  authRouter.post('/register',asyncRoute(async (req,res)=>{
    const {email,name,password}=registerSchema.parse(req.body);
    const user=await db.user.create({data:{email,name,passwordHash:await bcrypt.hash(password,12)}});
    ok(res,await issueTokens(user),201);
  }));
  authRouter.post('/login',asyncRoute(async (req,res)=>{
    const {email,password}=loginSchema.parse(req.body);
    const user=await db.user.findUnique({where:{email}});
    if (!user || !await bcrypt.compare(password,user.passwordHash)) throw new HttpError(401,'Неверный email или пароль');
    ok(res,await issueTokens(user));
  }));
  async function refreshRecord(token) {
    let claims;
    try { claims=jwt.verify(token,refreshSecret,{algorithms:['HS256']}); } catch { throw new HttpError(401,'Неверный refresh token'); }
    if (claims.type !== 'refresh') throw new HttpError(401,'Неверный refresh token');
    const record=await db.refreshToken.findUnique({where:{tokenHash:hash(token)},include:{user:true}});
    if (!record || record.expiresAt < new Date() || String(record.userId)!==claims.sub) throw new HttpError(401,'Токен отозван или просрочен');
    return record;
  }
  authRouter.post('/refresh',asyncRoute(async(req,res)=>{
    const {refreshToken}=refreshSchema.parse(req.body);
    const record=await refreshRecord(refreshToken);
    const {count}=await db.refreshToken.deleteMany({where:{id:record.id}});
    if (count!==1) throw new HttpError(401,'Токен уже использован');
    ok(res,await issueTokens(record.user));
  }));
  authRouter.post('/logout',asyncRoute(async(req,res)=>{
    const {refreshToken}=refreshSchema.parse(req.body);
    const record=await refreshRecord(refreshToken);
    await db.refreshToken.deleteMany({where:{id:record.id}});
    ok(res,null);
  }));
  app.use('/api/auth',authRouter);
  app.get('/api/me',auth,(req,res)=>ok(res,safeUser(req.user)));
  app.get('/api/admin/users',auth,asyncRoute(async(req,res)=>{
    if(req.user.role!=='ADMIN') throw new HttpError(403,'Только администратор');
    const {page,limit,search}=listSchema.parse(req.query);
    const where=search?{name:{contains:search,mode:'insensitive'}}:{};
    const [users,total]=await Promise.all([db.user.findMany({where,skip:(page-1)*limit,take:limit,orderBy:{id:'asc'}}),db.user.count({where})]);
    ok(res,users.map(safeUser),200,{page,limit,total});
  }));
  app.get('/api/projects',auth,asyncRoute(async(req,res)=>{
    const {page,limit,search}=listSchema.parse(req.query);
    const where={...scope(req.user),...(search?{title:{contains:search,mode:'insensitive'}}:{})};
    const [data,total]=await Promise.all([db.project.findMany({where,skip:(page-1)*limit,take:limit,orderBy:{id:'asc'}}),db.project.count({where})]);
    ok(res,data,200,{page,limit,total});
  }));
  app.post('/api/projects',auth,asyncRoute(async(req,res)=>ok(res,await db.project.create({data:{...projectSchema.parse(req.body),ownerId:req.user.id}}),201)));
  app.get('/api/projects/:id',auth,asyncRoute(async(req,res)=>ok(res,await getProject(idSchema.parse(req.params.id),req.user))));
  app.patch('/api/projects/:id',auth,asyncRoute(async(req,res)=>{
    const id=idSchema.parse(req.params.id); await getProject(id,req.user);
    ok(res,await db.project.update({where:{id},data:updateProjectSchema.parse(req.body)}));
  }));
  app.delete('/api/projects/:id',auth,asyncRoute(async(req,res)=>{
    const id=idSchema.parse(req.params.id);await getProject(id,req.user);
    await db.project.delete({where:{id}});ok(res,null);
  }));
  app.get('/api/tasks',auth,asyncRoute(async(req,res)=>{
    const {page,limit,search,status,projectId}=listTasksSchema.parse(req.query);
    const where={project:scope(req.user),...(search?{title:{contains:search,mode:'insensitive'}}:{}),...(status?{status}:{}),...(projectId?{projectId}:{})};
    const [data,total]=await Promise.all([db.task.findMany({where,skip:(page-1)*limit,take:limit,orderBy:{id:'asc'}}),db.task.count({where})]);
    ok(res,data,200,{page,limit,total});
  }));
  app.post('/api/tasks',auth,asyncRoute(async(req,res)=>{
    const data=taskSchema.parse(req.body);await getProject(data.projectId,req.user);
    ok(res,await db.task.create({data}),201);
  }));
  app.get('/api/tasks/:id',auth,asyncRoute(async(req,res)=>ok(res,await getTask(idSchema.parse(req.params.id),req.user))));
  app.patch('/api/tasks/:id',auth,asyncRoute(async(req,res)=>{
    const id=idSchema.parse(req.params.id);await getTask(id,req.user);
    ok(res,await db.task.update({where:{id},data:updateTaskSchema.parse(req.body)}));
  }));
  app.delete('/api/tasks/:id',auth,asyncRoute(async(req,res)=>{
    const id=idSchema.parse(req.params.id);await getTask(id,req.user);
    await db.task.delete({where:{id}});ok(res,null);
  }));
  app.get('/health',asyncRoute(async(req,res)=>{
    await db.$queryRaw`SELECT 1`;
    const cache=redis ? await redis.ping() : 'disabled';
    ok(res,{db:'ok',redis:cache});
  }));
  app.get('/api/openapi.json',(req,res)=>res.json(spec));
  app.use('/api/docs',swagger.serve,swagger.setup(spec));
  app.use((req,res,next)=>next(new HttpError(404,'Маршрут не найден')));
  app.use((err,req,res,next)=>{
    if(err instanceof z.ZodError) return res.status(400).json({success:false,error:{message:'Ошибка валидации',details:err.issues.map(i=>({path:i.path.join('.'),message:i.message}))}});
    if(err.code==='P2002') return res.status(409).json({success:false,error:{message:'Ресурс с таким значением уже существует'}});
    if(err.code==='P2025') return res.status(404).json({success:false,error:{message:'Ресурс не найден'}});
    const status=err.status || 500;
    if(status===500) console.error(err);
    res.status(status).json({success:false,error:{message:status===500?'Внутренняя ошибка сервера':err.message}});
  });
  return app;
}
module.exports={createApp};
