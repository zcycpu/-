# PostgreSQL 正式部署说明

目标形态：

```text
https://你的域名.com/admin      管理员后台
https://你的域名.com/s/abc123   受访者问卷页面
```

## 一、本地 Docker 预览

```bash
cd /Users/smithjames/survey-system
# 修改 docker-compose.yml 里的数据库密码、管理员密码、SESSION_SECRET
docker compose up --build
```

访问：

```text
http://localhost:3000/admin
```

## 二、服务器部署

### 1. 准备服务器

建议使用：

- 腾讯云轻量应用服务器
- 阿里云 ECS
- Railway / Render / Fly.io

服务器需要：

- Node.js 22 或 Docker
- PostgreSQL 16，或托管 PostgreSQL
- 域名
- HTTPS 证书

### 2. 环境变量

复制 `.env.example` 并改名为 `.env`：

```bash
cp .env.example .env
```

必须修改：

```text
DATABASE_URL=postgresql://用户名:密码@数据库地址:5432/数据库名
ADMIN_PASSWORD=你的后台管理员密码
SESSION_SECRET=至少32位随机字符串
PUBLIC_BASE_URL=https://你的域名.com
PGSSL=true 或 false
COOKIE_SECURE=true
```

如果用 HTTPS 正式部署，建议：

```text
COOKIE_SECURE=true
```

如果数据库是 Supabase、Railway、Render 等托管 PostgreSQL，通常需要：

```text
PGSSL=true
```

## 三、使用 Docker Compose 部署

在服务器上执行：

```bash
git clone <你的仓库地址> survey-system
cd survey-system
# 修改 docker-compose.yml 中的密码和 PUBLIC_BASE_URL
docker compose up -d --build
```

应用默认监听：

```text
http://服务器IP:3000
```

然后用 Nginx/Caddy 反向代理到域名。

## 四、Nginx 反向代理示例

```nginx
server {
    listen 80;
    server_name survey.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

建议用 Certbot 或 Caddy 自动配置 HTTPS。

## 五、正式使用流程

1. 打开后台：`https://你的域名.com/admin`
2. 输入管理员密码
3. 新建问卷
4. 编辑问卷 JSON 结构
5. 发布问卷
6. 复制系统生成的链接：`https://你的域名.com/s/xxxx`
7. 发给受访者填写
8. 后台查看统计、导出 CSV

## 六、数据安全建议

- `ADMIN_PASSWORD` 不要使用默认值
- `SESSION_SECRET` 不要使用默认值
- 数据库密码不要写入公开仓库
- 定期备份 PostgreSQL
- 正式部署必须启用 HTTPS
- 如果收集敏感信息，应加入知情同意页和数据用途说明

## 七、PostgreSQL 备份

Docker Compose 方式：

```bash
docker compose exec db pg_dump -U survey_user survey_system > survey_backup.sql
```

恢复：

```bash
cat survey_backup.sql | docker compose exec -T db psql -U survey_user survey_system
```
