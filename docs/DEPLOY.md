# Установка на сервер

Сампо ставится на один сервер Ubuntu или Debian. Nginx отдаёт собранный клиент и проксирует `/api` на Node.js, который слушает только `127.0.0.1:3000`. PostgreSQL стоит на той же машине. Миграции применяются при старте процесса.

После пуша в ветку `main` GitHub Actions выкладывает код двумя независимыми workflow. Боевой `vparaplane.ru` забирается по SSH (секреты `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`). Домашний мини-ПК — через self-hosted runner с меткой `sampo`, когда до машины нельзя достучаться SSH из интернета. Если runner выключен, выкладка на мини-ПК пропускается и не помечает боевой деплой ошибкой. Каждый сервер сам забирает `origin/main`, собирает клиент и перезапускает службу.

Доступ по SSH — в локальном `docs/server.local.md`. Этого файла нет в git. Файл `server/.env` деплой не перезаписывает.

## Один раз на сервере

Репозиторий: `git@github.com:AtexKayne/sampo.git`.

На чистом сервере от root:

```bash
apt-get update && apt-get install -y git
ssh-keygen -t ed25519 -f /root/.ssh/github_bootstrap -N ""
cat /root/.ssh/github_bootstrap.pub
```

Публичный ключ добавьте в GitHub → Settings → Deploy keys без права записи. Затем:

```bash
GIT_SSH_COMMAND='ssh -i /root/.ssh/github_bootstrap -o IdentitiesOnly=yes' \
  git clone git@github.com:AtexKayne/sampo.git /opt/sampo
bash /opt/sampo/deploy/install.sh \
  --domain sampo.example.com \
  --admin-login admin \
  --admin-password 'длинный-пароль' \
  --email admin@example.com
```

`--email` нужен для HTTPS. Домен уже должен указывать на сервер, иначе сертификат не выпустится и сайт останется на HTTP. Логин — 3–32 символа: строчные латинские буквы, цифры и `_`. Пароль — от 8 до 128 символов. Администратор создаётся только если в базе ещё нет пользователей.

Скрипт ставит Node.js 22, nginx, PostgreSQL, пользователя `sampo`, базу `sampo` и файлы:

- код: `/opt/sampo`
- секреты: `/opt/sampo/server/.env` (в git не входит, повторный запуск его не перезаписывает)
- служба: `systemctl status sampo`
- сайт: `/etc/nginx/sites-available/sampo`

В конце скрипт печатает публичный ключ сервера. Добавьте его в GitHub → Settings → Deploy keys без права записи. Им сервер забирает код. Временный `/root/.ssh/github_bootstrap` после этого можно убрать из Deploy keys.

На домашнем сервере в LAN поставьте GitHub Actions runner от пользователя `sampo` с меткой `sampo` и включите его в systemd. Боевой сервер в интернете выкладывается по SSH: секреты `DEPLOY_HOST`, `DEPLOY_USER` и `DEPLOY_SSH_KEY`. Для мини-ПК эти секреты не нужны.

## Что происходит при пуше

Workflow `.github/workflows/deploy.yml` и `.github/workflows/deploy-home.yml` запускаются на пуш в `main` и вручную из вкладки Actions. На каждом сервере выполняется `deploy/pull.sh`:

1. `git fetch` и `git reset --hard origin/main`
2. `npm ci` и production-сборка клиента
3. `systemctl restart sampo`
4. проверка `http://127.0.0.1:3000/api/health`

Файл `server/.env` и база при этом не трогаются. Правки, сделанные прямо на сервере в отслеживаемых файлах, затрутся следующим пушем.

Первый пуш без установки сервера или без SSH-секретов завершится ошибкой только у боевого workflow. Выключенный мини-ПК этот workflow не трогает: отдельный workflow «Мини-ПК» видит, что runner с меткой `sampo` не в сети, и пропускает выкладку. После установки откройте Actions и перезапустите нужный workflow.

## Проверка и логи

```bash
systemctl status sampo
journalctl -u sampo -n 100 --no-pager
curl -fsS http://127.0.0.1:3000/api/health
```

Ручной запуск той же выкладки:

```bash
sudo -u sampo bash /opt/sampo/deploy/pull.sh
```

## Переменные

`APP_ORIGIN` — адрес, который видит браузер, без слэша на конце, например `https://sampo.example.com`. От него зависит проверка живых уведомлений.

`COOKIE_SECURE=1` оставляет куку входа только для HTTPS. Для сайта без сертификата поставьте `0`, иначе браузер не сохранит вход. После включения HTTPS верните `1` и перезапустите службу:

```bash
systemctl restart sampo
```
