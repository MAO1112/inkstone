# inkstone 网页版部署（VM）

公网地址：**https://ink.shaomai.work**

这套部署把 inkstone 的浏览器模式运行在 VM 的 `127.0.0.1:17580`，由现有的
`shaomai.work` 登录门保护。文档通过 VM 端的 `dsh-sync` 定时通道与 MAO 的
`Documents\inkstone` 双向同步；网页版自己的 AI 配置独立，不参与同步。

## VM 布局

| 路径 | 内容 |
|---|---|
| `/home/ubuntu/inkstone-web/server/` | Node 服务端，来自仓库的 `server/` |
| `/home/ubuntu/inkstone-web/dist/` | 前端构建产物，来自 `pnpm build` 的 `dist/` |
| `/home/ubuntu/inkstone-web/data/config.json` | 网页版独立配置（0600，`ubuntu:ubuntu`），含 AI 设置与 DeepSeek Key |
| `/home/ubuntu/inkstone-web/workspace` | 指向 `/home/ubuntu/dsh-sync/inkstone-docs` 的软链，网页版的 Markdown 工作区 |
| `/etc/systemd/system/inkstone-web.service` | 开机启动单元，副本为 `deploy/inkstone-web.service` |

服务命令参数为 `--host 127.0.0.1 --port 17580 --data-dir .../data --workspace .../workspace`。
服务环境设置 `INKSTONE_ALLOWED_ORIGINS=https://ink.shaomai.work`；服务仍校验每个
`/api` 请求的 `x-inkstone-token`，并拒绝未知 Origin。不要把监听地址改成 `0.0.0.0`。

## 文档同步（VM 发起）

- MAO：`C:\Users\太阳家的猫\dsh-sync\inkstone-docs` 是 junction，指向 `Documents\inkstone`。
- VM：`/home/ubuntu/dsh-sync/inkstone-docs` 是仓库里的真实目录；`/home/ubuntu/inkstone-web/workspace` 软链到它。
- 调度：复用 VM 上已有的 `dsh-online-sync.timer`，每 60 秒一轮，由 VM 通过反向隧道调用 MAO 的 `bin/mao-git-sync.sh`；MAO 没有定时任务，MAO 离线时自动暂停。`dsh-sync/inkstone-docs` 纳入 Git，应用源码 `workspace/inkstone/` 仍按原 `.gitignore` 排除。
- 同步是双向的：网页版的修改会回 MAO，本机修改也会到网页版。两端同时修改同一处时由 `pull --rebase` 冲突保护处理，按 `dsh-sync` 日志人工处理，不会静默覆盖。
- 第一次接通前的网页版欢迎文件备份在 `/home/ubuntu/inkstone-web/workspace.pre-sync-*`；运行时可在网页版侧栏点刷新看到新同步的文件。

## 登录门

VM 的 `dsh-web-auth` 负责所有 `shaomai.work` 入口的 `dsg-session` 登录。
`ink.shaomai.work` 需要同时出现在 `publicHosts` 和 `routes`：

```json
{
  "ink.shaomai.work": {
    "host": "127.0.0.1",
    "port": 17580,
    "dshCookie": false,
    "rewriteHost": false,
    "rootProxy": true
  }
}
```

`rootProxy` 是 VM 登录门上的一个本地扩展：默认登录门的 `/` 是入口页，
带 `rootProxy` 的路由才把 `/` 也反代给上游。改登录门代码前先备份
`/home/ubuntu/dsh-web-auth/dsh-web-auth.js` 和 `config.json`；改后用
`node --check`，再重启 `dsh-web-auth`。

## Cloudflare 路由

`shaomai.work` zone 的通配路由会接到 apex 静态页，所以 `ink` 需要自己的三项：

- DNS：`ink` CNAME → `e6aa37fa-1599-4a66-b73e-03e5276fea00.cfargotunnel.com`（proxied）
- Worker 路由：`ink.shaomai.work/*` → `dsh-origin`
- 隧道 ingress：`ink.shaomai.work` → `http://127.0.0.1:8081`（在 `http_status:404` 之前）

隧道 ingress 是整份配置整体 PUT，更新时保留全部已有 hostname。改动前备份
`dns_records`、`workers/routes` 和 `cfd_tunnel/<id>/configurations`。

## 更新网页版

在 MAO 的项目根目录重新构建，上传 `dist/`、`server/` 和 `package.json` 到
`/home/ubuntu/inkstone-web/`（不包含 `node_modules`），保持 `data/` 和 `workspace/`
不动，然后：

```bash
sudo systemctl restart inkstone-web
sudo systemctl status inkstone-web --no-pager
```

升级服务端代码不会改动已有的 VM 工作区或配置。需要迁移新的 AI 模式或 Key 时，
单独更新 VM 的 `data/config.json`（600 权限），不要把 Key 放进本仓库。

## 验证

```bash
# VM 本机（公网 Origin 校验）
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:17580/

# MAO/公网：没有登录 cookie 必须是登录门 401，而不是应用页
curl -sS -o /dev/null -w '%{http_code} %{content_type}\n' https://ink.shaomai.work/
```

使用登录门生成的一次性测试设备后，确认 `https://ink.shaomai.work/` 返回 200、
标题为 `inkstone`、左侧栏底部出现「AI 指令」输入框、可以打开 `/api/file` 读写工作区；
测试完后撤销该设备。
