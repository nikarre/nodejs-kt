# КТ6 — Task Tracker API

Backend для управления личными проектами и задачами. Пользователь создаёт проекты, добавляет задачи и меняет их статус. ADMIN может просматривать и редактировать ресурсы всех пользователей; USER работает только со своими проектами. Регистрация всегда создаёт USER (назначение ADMIN выполняется администратором вручную).

Стек: Node.js 22+, Express, Prisma/PostgreSQL, Redis (проверка доступности вспомогательного сервиса), JWT access/refresh, bcrypt, Zod, Swagger/OpenAPI, Jest/Supertest, Docker Compose.

## Запуск (Docker)
1. `cp .env.example .env`: задайте уникальный пароль PostgreSQL и два разных случайных JWT-секрета. Например, дважды выполните `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. `docker compose up --build` — создаются контейнеры app, db, redis, выполняются миграции. DB и Redis сохраняют данные в отдельных volumes.
3. Открыть http://localhost:3000/api/docs, здоровье сервисов — http://localhost:3000/health.
4. После регистрации можно назначить ADMIN: `docker compose exec app npm run admin:promote -- user@example.com`.

## Локальный запуск без Docker
Нужен запущенный PostgreSQL, Redis можно отключить (удалить REDIS_URL из .env).
```bash
cp .env.example .env
npm ci
npm run db:generate
npm run db:migrate
npm start
```
Настройте DATABASE_URL и секреты в .env.

## Модели
- User — владелец, email уникален, пароль хранится только как bcrypt hash.
- Project — принадлежит User, имеет много задач.
- Task — принадлежит Project, статус TODO / IN_PROGRESS / DONE.
- RefreshToken — токены связаны с User; в базе хранится SHA-256, не сами токены.

Связи 1:N; при удалении проекта удаляются его задачи. При удалении пользователя каскадно удаляются его проекты и refresh-токены.

## Эндпоинты (JSON)
| Метод | Путь | Назначение |
|---|---|---|
| POST | /api/auth/register | name, email, password; получить токены |
| POST | /api/auth/login | email, password; получить токены |
| POST | /api/auth/refresh | refreshToken; ротация пары |
| POST | /api/auth/logout | refreshToken; отзывает токен |
| GET | /api/me | свой профиль |
| GET | /api/admin/users | список пользователей (ADMIN) |
| GET | /api/projects | список, search/page/limit |
| POST | /api/projects | title, description |
| GET | /api/projects/:id | один проект |
| PATCH | /api/projects/:id | title и/или description |
| DELETE | /api/projects/:id | удалить проект |
| GET | /api/tasks | список, search/status/projectId/page/limit |
| POST | /api/tasks | title, description, projectId, status |
| GET | /api/tasks/:id | одна задача |
| PATCH | /api/tasks/:id | title, description и/или status |
| DELETE | /api/tasks/:id | удалить задачу |
| GET | /health | состояние DB и Redis |
| GET | /api/docs | Swagger UI |
| GET | /api/openapi.json | JSON OpenAPI |

Для защищённых маршрутов: `Authorization: Bearer <accessToken>`. Access живёт 15 минут; refresh — 7 дней, при обновлении прежний токен отзывается. Все ответы API содержат success и data либо error. Списки содержат meta: page, limit, total. Статусы 200/201, 400, 401, 403, 404, 409, 429, 500.

## Тесты
Создайте отдельную тестовую базу PostgreSQL, примените миграции через DATABASE_URL, затем:
```bash
export DATABASE_URL="postgresql://test_user:password@localhost:5432/tasks_test"
npm run db:migrate
export TEST_DATABASE_URL="$DATABASE_URL"
npm test
```
14 сценариев: регистрация, дублирующий email, логин, CRUD, фильтрация, валидация, права, ротация и отзыв refresh, роль администратора. Тесты используют уникальные email и убирают только свои записи после выполнения.

## Подготовка к публичному деплою (Render / Railway)
- Создайте PostgreSQL и при необходимости Redis (внешние сервисы предоставляют URL подключения).
- Подключите GitHub-репозиторий с проектом и выберите Dockerfile. Рабочий каталог — папка КТ6, если репозиторий общий.
- Задайте DATABASE_URL (полученный от БД), JWT_ACCESS_SECRET и JWT_REFRESH_SECRET (случайные значения), REDIS_URL (если есть Redis). PORT выставляет хостинг; Dockerfile автоматически запускает миграции перед стартом.
- Проверяйте `/health` и `/api/docs` по реальному URL после развёртывания. URL не следует придумывать до успешного деплоя.
- Не публикуйте .env и не используйте секреты-примеры в продакшене.

## Что показывать на защите
Регистрация в Swagger, копирование accessToken в Authorize; создать проект и задачу, обновить статус; второй пользователь получает 403 при доступе к чужому проекту. Затем показать refresh и npm test.
