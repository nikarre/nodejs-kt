const http=require('node:http');
const {port}=require('./config');
const app=require('./app');
const {attachRealtime}=require('./realtime');
const server=http.createServer(app);
attachRealtime(server);
server.listen(port,()=>console.log('API: http://localhost:'+port+'; demo: /chat'));
