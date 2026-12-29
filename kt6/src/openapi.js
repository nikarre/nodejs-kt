const ref = name=>({$ref:'#/components/schemas/'+name});
const json = schema=>({'application/json':{schema}});
const resp=(description,schema)=>({description,content:json(schema||ref('Success'))});
const id={name:'id',in:'path',required:true,schema:{type:'integer',minimum:1}};
const q=(name,type='string',extra={})=>({name,in:'query',schema:{type,...extra}});
const list=[q('page','integer',{minimum:1,default:1}),q('limit','integer',{minimum:1,maximum:100,default:20}),q('search')];
const errors={400:resp('Ошибка валидации',ref('Error')),401:resp('Не авторизован',ref('Error')),403:resp('Нет доступа',ref('Error')),404:resp('Не найдено',ref('Error')),409:resp('Конфликт',ref('Error')),500:resp('Ошибка сервера',ref('Error'))};
function op(summary,{auth=true,body,parameters=[],code=200,schema}={}){return {summary,security:auth?[{bearerAuth:[]}]:[],parameters,...(body?{requestBody:{required:true,content:json(ref(body))}}:{}),responses:{[code]:resp('Успех',schema),...errors}};}
const prop=(type='string',extra={})=>({type,...extra});
const str=prop();
const number=prop('integer');
const object=(properties,required=[])=>({type:'object',properties,required});
const wrap=data=>object({success:prop('boolean'),data},['success','data']);
const arr=items=>({type:'array',items});
const page=data=>object({success:prop('boolean'),data:arr(data),meta:ref('Pagination')});
const projectFields={title:str,description:str};
const taskFields={...projectFields,status:prop('string',{enum:['TODO','IN_PROGRESS','DONE']})};
module.exports={
 openapi:'3.0.3',info:{title:'Task Tracker API',version:'1.0.0',description:'REST API для проектов и задач'},
 paths:{
  '/health':{get:op('Проверить сервисы',{auth:false})},
  '/api/openapi.json':{get:{summary:'OpenAPI JSON',responses:{200:resp('Спецификация',{})}}},
  '/api/docs':{get:{summary:'Swagger UI',responses:{200:{description:'Документация'}}}},
  '/api/auth/register':{post:op('Регистрация',{auth:false,body:'Register',code:201,schema:wrap(ref('Tokens'))})},
  '/api/auth/login':{post:op('Вход',{auth:false,body:'Login',schema:wrap(ref('Tokens'))})},
  '/api/auth/refresh':{post:op('Обновить токены',{auth:false,body:'Refresh',schema:wrap(ref('Tokens'))})},
  '/api/auth/logout':{post:op('Выйти',{auth:false,body:'Refresh'})},
  '/api/me':{get:op('Текущий пользователь',{schema:wrap(ref('User'))})},
  '/api/admin/users':{get:op('Все пользователи (ADMIN)',{parameters:list,schema:page(ref('User'))})},
  '/api/projects':{get:op('Список проектов',{parameters:list,schema:page(ref('Project'))}),post:op('Создать проект',{body:'ProjectInput',code:201,schema:wrap(ref('Project'))})},
  '/api/projects/{id}':{get:op('Проект',{parameters:[id],schema:wrap(ref('Project'))}),patch:op('Обновить проект',{parameters:[id],body:'ProjectUpdate',schema:wrap(ref('Project'))}),delete:op('Удалить проект',{parameters:[id]})},
  '/api/tasks':{get:op('Список задач',{parameters:[...list,q('projectId','integer'),q('status','string',{enum:['TODO','IN_PROGRESS','DONE']})],schema:page(ref('Task'))}),post:op('Создать задачу',{body:'TaskInput',code:201,schema:wrap(ref('Task'))})},
  '/api/tasks/{id}':{get:op('Задача',{parameters:[id],schema:wrap(ref('Task'))}),patch:op('Обновить задачу',{parameters:[id],body:'TaskUpdate',schema:wrap(ref('Task'))}),delete:op('Удалить задачу',{parameters:[id]})}
 },
 components:{securitySchemes:{bearerAuth:{type:'http',scheme:'bearer',bearerFormat:'JWT'}},schemas:{
  Success:wrap({}),Error:object({success:prop('boolean'),error:object({message:str,details:{type:'array',items:{type:'object'}}})}),Pagination:object({page:number,limit:number,total:number}),
  Login:object({email:prop('string',{format:'email'}),password:prop('string',{minLength:8,maxLength:72})},['email','password']),
  Register:object({email:prop('string',{format:'email'}),password:prop('string',{minLength:8,maxLength:72}),name:str},['email','password','name']),
  Refresh:object({refreshToken:str},['refreshToken']),User:object({id:number,email:str,name:str,role:prop('string',{enum:['USER','ADMIN']})}),
  Tokens:object({accessToken:str,refreshToken:str,user:ref('User')}),
  ProjectInput:object(projectFields,['title']),ProjectUpdate:object(projectFields),
  Project:object({id:number,...projectFields,ownerId:number,createdAt:prop('string',{format:'date-time'})}),
  TaskInput:object({...taskFields,projectId:number},['title','projectId']),TaskUpdate:object(taskFields),
  Task:object({id:number,...taskFields,projectId:number,createdAt:prop('string',{format:'date-time'})})
 }}
};
