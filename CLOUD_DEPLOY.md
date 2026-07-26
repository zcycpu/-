# 云端部署指南

本项目的目标不是只在本机运行，而是部署成一个公网问卷系统：

```text
https://你的域名.com/admin      管理员后台
https://你的域名.com/s/问卷短链接 问卷填写页面
```

当前版本使用：

```text
Node.js + Express + PostgreSQL
```

## 一、推荐部署方式

推荐优先顺序：

1. Render：配置清楚，适合一体化部署 Web 服务和 PostgreSQL。
2. Railway：部署简单，适合快速上线。
3. 腾讯云 / 阿里云：适合国内访问速度要求较高的正式调查。

如果受访者主要在国内，最终正式发放建议使用腾讯云或阿里云；如果先测试系统功能，Render / Railway 更快。

---

# 二、Render 部署流程

## 1. 准备代码仓库

把 `/Users/smithjames/survey-system` 上传到 GitHub 仓库。

项目中已经包含：

```text
render.yaml
Procfile
package.json
server.js
public/
```

## 2. 在 Render 新建 Blueprint

进入 Render：

```text
https://render.com
```

选择：

```text
New → Blueprint
```

连接你的 GitHub 仓库。

Render 会读取项目中的：

```text
render.yaml
```

并自动创建：

```text
一个 Web 服务
一个 PostgreSQL 数据库
```

## 3. 设置环境变量

至少需要设置：

```text
ADMIN_PASSWORD=你的后台管理员密码
PUBLIC_BASE_URL=https://你的Render域名或自定义域名
```

`SESSION_SECRET` 会自动生成。

`DATABASE_URL` 会自动从 Render PostgreSQL 注入。

## 4. 部署完成后访问

后台：

```text
https://你的Render域名/admin
```

问卷链接：

```text
https://你的Render域名/s/问卷短链接
```

---

# 三、Railway 部署流程

## 1. 准备代码仓库

同样先把项目上传到 GitHub。

项目中已经包含：

```text
railway.json
Procfile
package.json
server.js
public/
```

## 2. 在 Railway 创建项目

进入：

```text
https://railway.app
```

选择：

```text
New Project → Deploy from GitHub repo
```

选择你的问卷系统仓库。

## 3. 添加 PostgreSQL

在 Railway 项目中选择：

```text
New → Database → PostgreSQL
```

Railway 会自动生成 PostgreSQL 连接变量。

你需要在 Web 服务中设置：

```text
DATABASE_URL=PostgreSQL 的连接地址
ADMIN_PASSWORD=你的后台管理员密码
SESSION_SECRET=一串至少32位随机字符串
PUBLIC_BASE_URL=https://你的Railway域名或自定义域名
PGSSL=true
COOKIE_SECURE=true
```

## 4. 部署完成后访问

后台：

```text
https://你的Railway域名/admin
```

问卷链接：

```text
https://你的Railway域名/s/问卷短链接
```

---

# 四、腾讯云 / 阿里云部署思路

适合正式调查，尤其受访者主要在国内。

推荐结构：

```text
云服务器 ECS / 轻量服务器
PostgreSQL 数据库
Node.js 应用
Nginx 或 Caddy 反向代理
域名 + HTTPS
```

基本流程：

1. 购买服务器。
2. 安装 Node.js 22。
3. 安装 PostgreSQL，或购买云数据库 PostgreSQL。
4. 上传项目代码。
5. 设置 `.env` 环境变量。
6. 执行 `npm ci`。
7. 使用 `npm start` 或 PM2 启动服务。
8. 用 Nginx / Caddy 绑定域名。
9. 配置 HTTPS。
10. 访问 `/admin` 创建问卷。

---

# 五、必须配置的环境变量

```text
DATABASE_URL=postgresql://用户名:密码@数据库地址:5432/数据库名
ADMIN_PASSWORD=你的后台管理员密码
SESSION_SECRET=至少32位随机字符串
PUBLIC_BASE_URL=https://你的域名.com
PGSSL=true 或 false
COOKIE_SECURE=true 或 false
```

说明：

- `DATABASE_URL`：PostgreSQL 数据库地址。
- `ADMIN_PASSWORD`：后台管理员登录密码。
- `SESSION_SECRET`：用于登录会话加密，必须是长随机字符串。
- `PUBLIC_BASE_URL`：系统公网地址。
- `PGSSL`：托管 PostgreSQL 通常设为 `true`。
- `COOKIE_SECURE`：正式 HTTPS 部署设为 `true`。

---

# 六、正式使用前检查清单

上线前请确认：

- 后台可以打开：`/admin`
- 管理员密码可以登录
- 可以新建问卷
- 可以发布问卷
- 问卷链接可以在手机浏览器打开
- 可以提交答卷
- 后台可以看到答卷统计
- CSV 可以导出
- 已启用 HTTPS
- 管理员密码不是默认值
- PostgreSQL 已开启备份

---

# 七、注意事项

1. 不要把真实 `.env` 文件上传到 GitHub。
2. 不要使用默认管理员密码。
3. 正式收集数据前，建议先创建一份测试问卷，完整测试跳转逻辑和导出数据。
4. 如果收集敏感个人信息，应在问卷第一页加入知情同意说明。
5. 后续若样本量较大，应优先使用云数据库 PostgreSQL，而不是本地数据库。
