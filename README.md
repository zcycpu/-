# 自建网页问卷管理系统

这是一个可公网部署的 PostgreSQL 版问卷管理系统：

- 管理后台：`/admin`
- 前台问卷：`/s/:slug`
- 管理员密码登录
- 后台创建、编辑、发布、关闭、删除问卷
- JSON 配置驱动题目层级、显示条件、多条件联动
- 手机端问卷页面
- 答卷保存到 PostgreSQL
- 后台查看单题统计、总体答卷数、最近答卷
- 导出 CSV

正式部署后的形态：

```text
https://你的域名.com/admin      管理员后台
https://你的域名.com/s/abc123   受访者问卷页面
```

## 运行

### Docker 方式

```bash
cd /Users/smithjames/survey-system
# 先修改 docker-compose.yml 中的数据库密码、管理员密码和 SESSION_SECRET
docker compose up --build
```

启动后访问：

```text
http://localhost:3000/admin
```

### Node.js 方式

```bash
cd /Users/smithjames/survey-system
cp .env.example .env
# 修改 .env 中的 DATABASE_URL、ADMIN_PASSWORD、SESSION_SECRET
npm start
```

如果不用 Docker，本机或服务器需先准备 PostgreSQL，并创建数据库。

## 条件逻辑写法

页面或题目都可以设置 `showIf`。

单条件：

```json
{"question":"Q3","op":"eq","value":"yes"}
```

多条件 AND：

```json
{"all":[
  {"question":"Q1","op":"eq","value":"male"},
  {"question":"Q2","op":"gte","value":18}
]}
```

多条件 OR：

```json
{"any":[
  {"question":"Q10","op":"includes","value":"agri"},
  {"question":"Q11","op":"eq","value":"yes"}
]}
```

支持操作符：

- `eq`
- `neq`
- `includes`
- `notIncludes`
- `gt`
- `gte`
- `lt`
- `lte`
- `exists`

## 题型

- `single`：单选
- `multi`：多选
- `text`：文本
- `number`：数字
- `scale`：量表
- `note`：说明文本

## 数据位置

PostgreSQL 数据库由 `DATABASE_URL` 指定。Docker Compose 默认使用名为 `postgres_data` 的持久化卷。

```text
DATABASE_URL=postgresql://survey_user:survey_password@数据库地址:5432/survey_system
```

## 更多说明

- `DEPLOY.md`：服务器和 Docker 部署说明
- `CLOUD_DEPLOY.md`：Render、Railway、腾讯云、阿里云等云端部署说明
- `USAGE.md`：管理员和受访者的完整使用流程

## 下一步可扩展

- 拖拽式问卷设计器
- 独立题目编辑弹窗
- 问卷版本冻结
- 邀请码、防重复提交
- 配额控制
- Excel 导出
- Stata `.dta` 导出
- 多管理员账号和权限分级
