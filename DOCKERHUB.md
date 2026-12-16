# Docker Hub 仓库描述（复制到 Docker Hub → 仓库 → Edit）

> Docker Hub 的描述按仓库生效，不分 tag；改一次 `latest` 和所有版本共用。

## Short description（≤100 字符）

```text
Node.js + sing-box 多协议节点镜像：VMess+Argo、VLESS Reality、Hysteria2、TUIC、AnyTLS、SOCKS5，内置订阅。
```

## Full description（Markdown）

```markdown
# node-singbox

用 Node.js 拉起 sing-box 的一体化代理节点镜像，内置 sing-box 1.12.12、cloudflared 与 komari-agent。

## 功能

- **订阅**：HTTP 访问 `/{SUB_PATH}`（默认 `/sub`）返回 Base64 节点列表
- **VMess + Argo**：WebSocket 走 Cloudflare 隧道，支持临时隧道、固定域名与 Token
- **可选直连入站**：VLESS Reality、Hysteria2、TUIC、SOCKS5、AnyTLS、AnyTLS + Reality
- **分流**：Netflix / OpenAI 走 WARP，YouTube 可自动检测或强制走 WARP
- **可选组件**：Komari 探针、Telegram 推送节点、上传到 Merge-sub、项目 URL 保活
- **根路径代理**：设置 `REDIRECT_URL` 后，根路径会拉取并返回目标页面

## 快速开始

```bash
docker run -d \
  --name node-singbox \
  --restart unless-stopped \
  -p 3000:3000 \
  -v node-singbox-data:/app/data \
  -e UUID=your-uuid-here \
  your-dockerhub-username/nodejs:latest
```

启动后访问 `http://<host>:3000/sub` 获取订阅。

## 主要环境变量

| 变量 | 说明 | 默认值 |
|---|---|---|
| `UUID` | 用户 UUID（必填） | 空 |
| `PORT` | HTTP 订阅端口 | `3000` |
| `SUB_PATH` | 订阅路径 | `sub` |
| `FILE_PATH` | 运行时文件目录（只读根文件系统上可设为 `/tmp`） | `/app/data` |
| `ARGO_DOMAIN` / `ARGO_AUTH` | 固定 Cloudflare 隧道域名与 Token | 空 |
| `DISABLE_ARGO` | 禁用 Argo | `false` |
| `REALITY_PORT` / `HY2_PORT` / `TUIC_PORT` | 直连入站端口 | 空 |
| `S5_PORT` / `ANYTLS_PORT` / `ANYREALITY_PORT` | 直连入站端口 | 空 |
| `SHOW_LOG` | 显示控制台日志 | `false` |
| `YT_WARPOUT` | YouTube 强制走 WARP | `false` |

完整变量列表、部署说明与源码：

**https://github.com/mobaiit/node-singbox**

## 注意

- `UUID` 必填，且必须是合法 UUID 格式
- 直连端口需要在防火墙 / 安全组中自行放行
- 本项目仅供个人学习与自用
```
