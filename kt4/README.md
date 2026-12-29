# КТ 4. Безопасность и тестирование API блога
Развитие КТ3: Express, SQLite/Prisma, JWT, bcrypt, роли и тесты.
## Запуск (Node.js 18+)
1. npm ci
2. Скопируйте .env.example в .env, замените два JWT-секрета случайными разными строками.
3. npm run migrate
4. npm run generate
5. npm start
## Маршруты
POST /auth/register — email, name, password (8–72 символов). Пароль хранится как bcrypt-хэш.
POST /auth/login — email и password. Возвращает пару JWT, устанавливает refreshToken в HttpOnly cookie.
POST /auth/refresh — принимает refreshToken из cookie; обновляет access token и cookie.
POST /auth/logout — удаляет cookie и отзывает refresh token. GET /auth/me — профиль.
Запросы к защищённым маршрутам: заголовок Authorization: Bearer <accessToken>.
GET/POST /api/posts — все авторизованные пользователи; GET/PATCH/DELETE /api/posts/:id.
USER может редактировать и удалять только свои записи, MODERATOR и ADMIN — любые.
GET /api/users — только MODERATOR и ADMIN. PATCH /admin/users/:id/role — только ADMIN, тело {"role":"MODERATOR"}.
Регистрация всегда даёт USER. Для первого администратора после регистрации через Prisma Studio (npx prisma studio) поменяйте role на ADMIN в тестовой базе (не открывать Studio наружу).
Helmet устанавливает заголовки безопасности; 10 входов за 15 минут; JSON до 10 КБ; ошибки 500 не возвращают стек.
В production необходимо HTTPS (Secure cookie) и собственные секреты.
## Тестирование
npm test — Jest + Supertest, 14 тестов. Поднимается независимая временная SQLite с миграцией. Тесты проверяют регистрацию, дубликат, вход, неправильный пароль, защищённые маршруты, владение, JWT, валидацию, роли, refresh/logout, заголовки и ограничение тела.
