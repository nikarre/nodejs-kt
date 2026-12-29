# КТ 3. API блога с базой данных
Express, Prisma и SQLite. Модели User, Post, Tag и связи 1:N и N:M.
## Запуск (Node.js 18+)
1. npm ci
2. Скопировать .env.example в .env
3. npm run migrate
4. npm run generate
5. npm start
API: http://localhost:3000/api
## Запросы
- GET, POST /api/users; GET, PATCH, DELETE /api/users/:id.
- POST user: {"email":"nika@example.com","name":"Ника"}.
- GET, POST /api/posts; GET, PATCH, DELETE /api/posts/:id.
- POST post: {"title":"Первый пост","content":"Текст","authorId":1,"published":true,"tags":["node","prisma"]}.
- GET /api/posts?search=пост&published=true&authorId=1&page=1&limit=10
Ответ списка постов: {"data":[...],"meta":{"total":1,"page":1,"limit":10,"pages":1}}.
Поиск содержит указанный текст независимо от регистра (включая кириллицу). Теги повторно используют существующие записи, удаление пользователя удаляет его посты.
## Тест
npm test — отдельная временная SQLite с применением миграций, проверяет API через HTTP, включая CRUD, связи, повторный тег, фильтрацию и ошибки.
