const os=require('node:os');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kt4-test-'));
process.env.DATABASE_URL='file:'+path.join(dir,'test.db');
process.env.JWT_SECRET='test-access-key-only-not-for-production';
process.env.REFRESH_SECRET='test-refresh-key-only-not-for-production';
execFileSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{env:{...process.env}});
const request=require('supertest');
const app=require('../src/app');
const {prisma}=require('../src/config');
const {makeAccessToken,verifyAccessToken}=require('../src/utils/jwt');
let tokenA,tokenB,userA,userB,refreshCookie;
const bearer=(token)=>'Bearer '+token;
afterAll(async()=>{await prisma.$disconnect();fs.rmSync(dir,{recursive:true,force:true});});
test('registration: password is hashed and not returned',async()=>{
  const result=await request(app).post('/auth/register').send({email:'a@example.com',name:'A',password:'passwordA'}).expect(201);
  userA=result.body;
  expect(userA.passwordHash).toBeUndefined();
  const stored=await prisma.user.findUnique({where:{id:userA.id}});
  expect(stored.passwordHash).not.toBe('passwordA');
});
test('registration: duplicate email',async()=>{
  await request(app).post('/auth/register').send({email:'a@example.com',name:'A',password:'passwordA'}).expect(409);
});
test('login success: access and refresh token, HttpOnly cookie',async()=>{
  const result=await request(app).post('/auth/login').send({email:'a@example.com',password:'passwordA'}).expect(200);
  tokenA=result.body.accessToken;refreshCookie=result.headers['set-cookie'][0];
  expect(tokenA).toBeTruthy();expect(result.body.refreshToken).toBeTruthy();expect(refreshCookie).toContain('HttpOnly');
});
test('login: wrong password',async()=>{
  await request(app).post('/auth/login').send({email:'a@example.com',password:'wrong'}).expect(401);
});
test('protected route with token',async()=>{
  const result=await request(app).get('/auth/me').set('Authorization',bearer(tokenA)).expect(200);
  expect(result.body.id).toBe(userA.id);
  await request(app).get('/api/posts').set('Authorization',bearer(tokenA)).expect(200);
});
test('protected route without token',async()=>{
  await request(app).get('/api/posts').expect(401);
});
test('user cannot delete another user post',async()=>{
  userB=(await request(app).post('/auth/register').send({email:'b@example.com',name:'B',password:'passwordB'}).expect(201)).body;
  tokenB=(await request(app).post('/auth/login').send({email:'b@example.com',password:'passwordB'}).expect(200)).body.accessToken;
  const post=(await request(app).post('/api/posts').set('Authorization',bearer(tokenA)).send({title:'Mine'}).expect(201)).body;
  await request(app).delete('/api/posts/'+post.id).set('Authorization',bearer(tokenB)).expect(403);
  await request(app).patch('/api/posts/'+post.id).set('Authorization',bearer(tokenB)).send({title:'No'}).expect(403);
});
test('user can delete own post',async()=>{
  const post=(await request(app).post('/api/posts').set('Authorization',bearer(tokenA)).send({title:'Delete me'}).expect(201)).body;
  await request(app).delete('/api/posts/'+post.id).set('Authorization',bearer(tokenA)).expect(204);
});
test('JWT sign and verify and reject modified token',()=>{
  const token=makeAccessToken({id:42,role:'USER'});
  expect(verifyAccessToken(token).sub).toBe('42');
  expect(()=>verifyAccessToken(token+'bad')).toThrow();
});
test('validation',async()=>{
  await request(app).post('/auth/register').send({email:'invalid',name:'',password:'x'}).expect(400);
});
test('permissions: moderator can inspect users and change posts but not roles',async()=>{
  await prisma.user.update({where:{id:userB.id},data:{role:'MODERATOR'}});
  await request(app).get('/api/users').set('Authorization',bearer(tokenB)).expect(200);
  await request(app).get('/api/users').set('Authorization',bearer(tokenA)).expect(403);
  const post=(await request(app).post('/api/posts').set('Authorization',bearer(tokenA)).send({title:'Test moderation'}).expect(201)).body;
  await request(app).delete('/api/posts/'+post.id).set('Authorization',bearer(tokenB)).expect(204);
  await request(app).patch('/admin/users/'+userA.id+'/role').set('Authorization',bearer(tokenB)).send({role:'ADMIN'}).expect(403);
});
test('admin can change role',async()=>{
  await prisma.user.update({where:{id:userB.id},data:{role:'ADMIN'}});
  await request(app).patch('/admin/users/'+userA.id+'/role').set('Authorization',bearer(tokenB)).send({role:'MODERATOR'}).expect(200);
});
test('refresh rotates cookie, logout revokes',async()=>{
  const fresh=await request(app).post('/auth/refresh').set('Cookie',refreshCookie.split(';')[0]).expect(200);
  expect(fresh.body.accessToken).toBeTruthy();
  await request(app).post('/auth/refresh').set('Cookie',refreshCookie.split(';')[0]).expect(401);
  const newCookie=fresh.headers['set-cookie'][0].split(';')[0];
  await request(app).post('/auth/logout').set('Cookie',newCookie).expect(204);
  await request(app).post('/auth/refresh').set('Cookie',newCookie).expect(401);
});
test('helmet and JSON body size',async()=>{
  const result=await request(app).get('/auth/me').expect(401);
  expect(result.headers['x-frame-options']).toBeTruthy();
  expect(result.headers['x-content-type-options']).toBe('nosniff');
  await request(app).post('/auth/register').send({name:'x'.repeat(11000)}).expect(413);
});
