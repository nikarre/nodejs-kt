const request=require('supertest');
const {PrismaClient}=require('@prisma/client');
const {createApp}=require('../src/app');
const {randomUUID}=require('node:crypto');

if(!process.env.TEST_DATABASE_URL) throw new Error('Укажите отдельную тестовую базу TEST_DATABASE_URL (с уже применённой миграцией)');
const db=new PrismaClient({datasourceUrl:process.env.TEST_DATABASE_URL});
const api=request(createApp({db,accessSecret:'test-access-secret-only',refreshSecret:'test-refresh-secret-only'}));
const suffix=randomUUID();
const one={email:'one-'+suffix+'@test.example',name:'One',password:'password123'};
const two={email:'two-'+suffix+'@test.example',name:'Two',password:'password123'};
let first,other,project,task,rotated;
const headers=t=>({Authorization:'Bearer '+t.accessToken});
beforeAll(async()=>{await db.$connect();});
afterAll(async()=>{await db.user.deleteMany({where:{email:{in:[one.email,two.email]}}});await db.$disconnect();});
test('Регистрация создаёт пользователя и токены',async()=>{
 const r=await api.post('/api/auth/register').send(one);
 expect(r.status).toBe(201);first=r.body.data;
 expect(first.user.email).toBe(one.email);expect(first.user.passwordHash).toBeUndefined();
 expect(first.refreshToken).toBeTruthy();
 const second=await api.post('/api/auth/register').send(two);expect(second.status).toBe(201);other=second.body.data;
});
test('Дублирующийся email — 409',async()=>{expect((await api.post('/api/auth/register').send(one)).status).toBe(409);});
test('Вход работает, неправильный пароль не принимается',async()=>{
 expect((await api.post('/api/auth/login').send({email:one.email,password:one.password})).status).toBe(200);
 expect((await api.post('/api/auth/login').send({email:one.email,password:'invalidxxx'})).status).toBe(401);
});
test('Проекты требуют авторизации',async()=>{expect((await api.get('/api/projects')).status).toBe(401);});
test('Создание и получение проекта',async()=>{
 const r=await api.post('/api/projects').set(headers(first)).send({title:'Учебный проект '+suffix});
 expect(r.status).toBe(201);project=r.body.data;
 expect((await api.get('/api/projects/'+project.id).set(headers(first))).body.data.id).toBe(project.id);
});
test('Обновление и фильтрация проектов',async()=>{
 const r=await api.patch('/api/projects/'+project.id).set(headers(first)).send({title:'Updated '+suffix});
 expect(r.status).toBe(200);
 const list=await api.get('/api/projects').set(headers(first)).query({search:suffix,page:1,limit:2});
 expect(list.body.meta.total).toBe(1);expect(list.body.data[0].title).toBe('Updated '+suffix);
});
test('Другой пользователь не видит проект и не может менять его',async()=>{
 expect((await api.get('/api/projects/'+project.id).set(headers(other))).status).toBe(403);
 expect((await api.patch('/api/projects/'+project.id).set(headers(other)).send({title:'changed'})).status).toBe(403);
});
test('CRUD задачи в своём проекте',async()=>{
 const r=await api.post('/api/tasks').set(headers(first)).send({title:'Написать тесты',projectId:project.id});
 expect(r.status).toBe(201);task=r.body.data;
 expect((await api.get('/api/tasks/'+task.id).set(headers(first))).status).toBe(200);
 expect((await api.patch('/api/tasks/'+task.id).set(headers(first)).send({status:'DONE'})).body.data.status).toBe('DONE');
 const list=await api.get('/api/tasks').set(headers(first)).query({projectId:project.id,status:'DONE',limit:1});
 expect(list.body.meta.total).toBe(1);
});
test('Проверка владельца при создании/удалении задачи',async()=>{
 expect((await api.post('/api/tasks').set(headers(other)).send({title:'wrong',projectId:project.id})).status).toBe(403);
 expect((await api.delete('/api/tasks/'+task.id).set(headers(other))).status).toBe(403);
});
test('Валидация некорректных данных',async()=>{
 expect((await api.post('/api/projects').set(headers(first)).send({title:''})).status).toBe(400);
 expect((await api.get('/api/tasks').set(headers(first)).query({limit:1000})).status).toBe(400);
});
test('Refresh-token ротируется и старый больше не действителен',async()=>{
 const r=await api.post('/api/auth/refresh').send({refreshToken:first.refreshToken});
 expect(r.status).toBe(200);rotated=r.body.data;
 expect(rotated.refreshToken).not.toBe(first.refreshToken);
 expect((await api.post('/api/auth/refresh').send({refreshToken:first.refreshToken})).status).toBe(401);
});
test('Роль ADMIN даёт расширенный доступ',async()=>{
 expect((await api.get('/api/admin/users').set(headers(other))).status).toBe(403);
 await db.user.update({where:{id:other.user.id},data:{role:'ADMIN'}});
 expect((await api.get('/api/admin/users').set(headers(other))).status).toBe(200);
 expect((await api.get('/api/projects/'+project.id).set(headers(other))).status).toBe(200);
});
test('Владелец удаляет задачу и проект',async()=>{
 expect((await api.delete('/api/tasks/'+task.id).set(headers(first))).status).toBe(200);
 expect((await api.delete('/api/projects/'+project.id).set(headers(first))).status).toBe(200);
 expect((await api.get('/api/projects/'+project.id).set(headers(first))).status).toBe(404);
});
test('Logout отзывает refresh-token',async()=>{
 expect((await api.post('/api/auth/logout').send({refreshToken:rotated.refreshToken})).status).toBe(200);
 expect((await api.post('/api/auth/refresh').send({refreshToken:rotated.refreshToken})).status).toBe(401);
});
