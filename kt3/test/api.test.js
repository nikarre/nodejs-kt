const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-test-'));
process.env.DATABASE_URL = 'file:' + path.join(dir,'test.db');
execFileSync(process.execPath, ['node_modules/prisma/build/index.js','migrate','deploy']);
const app = require('../src/index');
const { prisma } = require('../src/config');
let server;
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); await prisma.$disconnect(); fs.rmSync(dir,{recursive:true,force:true}); });
test('CRUD, связи, фильтры, теги и валидация', async () => {
  server = await new Promise(resolve => {const s=app.listen(0, () => resolve(s));});
  const base='http://127.0.0.1:'+server.address().port+'/api';
  async function req(method, route, body, status) {
    const res=await fetch(base+route,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    assert.equal(res.status,status,method+' '+route);
    return status===204?null:res.json();
  }
  const u=await req('POST','/users',{email:'nika@example.com',name:'Nika'},201);
  await req('POST','/users',{email:u.email,name:'same'},409);
  await req('GET','/users',undefined,200);
  await req('PATCH','/users/'+u.id,{name:'Ника'},200);
  const a=await req('POST','/posts',{title:'Тест пост',authorId:u.id,published:true,tags:['react','js']},201);
  const b=await req('POST','/posts',{title:'Второй',authorId:u.id,tags:['react']},201);
  assert.equal(a.tags.find(t=>t.name==='react').id,b.tags[0].id);
  await req('POST','/posts',{title:'error'},400);
  const result=await req('GET','/posts?search=ТЕСТ&published=true&authorId='+u.id+'&page=1&limit=1',undefined,200);
  assert.equal(result.data[0].id,a.id); assert.deepEqual(result.meta,{total:1,page:1,limit:1,pages:1});
  await req('GET','/posts/'+a.id,undefined,200);
  const edit=await req('PATCH','/posts/'+a.id,{title:'Новый',tags:['node']},200); assert.equal(edit.tags[0].name,'node');
  const user=await req('GET','/users/'+u.id,undefined,200); assert.equal(user.posts.length,2);
  await req('DELETE','/posts/'+a.id,undefined,204);
  await req('GET','/posts/'+a.id,undefined,404);
  await req('DELETE','/users/'+u.id,undefined,204);
});
