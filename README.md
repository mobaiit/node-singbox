# node-singbox

用 Node.js 拉起 sing-box，对外提供订阅与多种入站协议，可选接入 cloudflared、Komari、Telegram 推送和订阅上传。

本项目从 Docker 镜像 `thessalorn/nodejs:latest` 还原而来。

## 还原来源

镜像的 OCI attestation / SLSA provenance 记录了构建来源：

| 项目 | 值 |
|---|---|
| 原始仓库 | `sukonzer/node-singbox`（私有） |
| 构建提交 | `5cfdaae27fc0121d265d478a2b316f2559c532d4` |
| 构建时间 | 2026-10-03 21:02:44 +08:00 |
| 工作流 | `.github/workflows/docker-publish.yml` |
| Actions Run | `37124872076` |
| 镜像 | `thessalorn/nodejs:latest` |

从镜像层原样提取的文件：

- `index-docker.js`（镜像内 `/app/index-docker.js`）
- `package.json`
- `package-lock.json`

依据镜像构建历史、provenance 和 Docker Hub 描述重建的文件：

- `Dockerfile`
- `.github/workflows/docker-publish.yml`
- `.env.example`
- `README.md`
- `LICENSE`

镜像内的运行时二进制版本信息（来自 Go build info）：

- sing-box：`v1.12.12`
- cloudflared：`v0.0.0-20251107163058-17533b124c22+dirty`
- komari-agent：`v0.0.0-20260917063746-c7bafb79b1a7`

二进制文件不提交到仓库，Docker 构建阶段会按 `TARGETARCH` 下载固定版本的 release 并安装到镜像内。

## 功能

- **订阅**：监听 `PORT`，访问 `/{SUB_PATH}`（默认 `/sub`）获取 Base64 节点列表。
- **VMess + Argo**：WebSocket 走 Cloudflare 隧道，支持临时隧道、固定域名和 Token。
- **可选直连入站**：VLESS Reality、Hysteria2、TUIC、SOCKS5、AnyTLS、AnyTLS + Reality，填写对应端口后启用。
- **分流**：Netflix 走 WARP；YouTube 可自动检测或通过 `YT_WARPOUT` 强制走 WARP。
- **可选组件**：Komari 探针、Telegram 推送节点、上传到 Merge-sub、项目 URL 保活。
- **根路径代理**：配置 `REDIRECT_URL` 后，根路径会拉取并返回目标页面。

## Docker 运行

```bash
docker run -d \
  --name nodejs \
  --restart unless-stopped \
  -p 3000:3000 \
  -e UUID=your-uuid-here \
  -e ARGO_DOMAIN=your-domain \
  -e ARGO_AUTH=your-token \
  your-dockerhub-username/nodejs:latest
```

也可以使用 `.env` 配合 `docker compose` 或 `docker run --env-file .env`。

## 环境变量

| 变量 | 说明 | 默认值 |
|---|---|---|
| `UUID` | 用户 UUID | 空 |
| `PORT` | HTTP 订阅端口 | `3000` |
| `SUB_PATH` | 订阅路径 | `sub` |
| `SUB_FILE` | 订阅保存文件名 | `sub.txt` |
| `FILE_PATH` | 运行时文件与临时目录 | `/app/data` |
| `REDIRECT_URL` | 根路径反向代理目标地址 | 空 |
| `SHOW_LOG` | 是否显示控制台日志 | `false` |
| `ARGO_DOMAIN` | Argo 固定隧道域名 | 空 |
| `ARGO_AUTH` | Argo Token / JSON | 空 |
| `ARGO_PORT` | Argo 隧道端口 | `8001` |
| `DISABLE_ARGO` | 禁用 Argo | `false` |
| `DIRECT_WS_HOST` | 直连模式下订阅里使用的平台域名（设置后 Node 在 `PORT` 上把 `/vmess-argo` 的 WebSocket 升级转发给 sing-box，不再需要 cloudflared） | 空 |
| `DIRECT_WS_PORT` | 直连模式下订阅里的端口 | `443` |
| `HY2_PORT` | Hysteria2 端口 | 空 |
| `TUIC_PORT` | TUIC 端口 | 空 |
| `REALITY_PORT` | VLESS Reality 端口 | 空 |
| `S5_PORT` | SOCKS5 端口 | 空 |
| `ANYTLS_PORT` | AnyTLS 端口 | 空 |
| `ANYREALITY_PORT` | AnyTLS + Reality 端口 | 空 |
| `REALITY_SNI` | Reality SNI | `www.iij.ad.jp` |
| `REALITY_HANDSHAKE_PORT` | Reality 握手端口 | `443` |
| `REALITY_SHORT_ID` | Reality short id | 空 |
| `TLS_SNI` | TLS SNI | `www.bing.com` |
| `TLS_CERT_CN` | 自签证书 CN | `bing.com` |
| `KOMARI_SERVER` | Komari 探针地址 | 空 |
| `KOMARI_TOKEN` | Komari Token | 空 |
| `KOMARI_DISABLE_WEB_SSH` | 禁用 Komari Web SSH | `true` |
| `CFIP` | CF 优选域名 | `saas.sin.fan` |
| `CFPORT` | CF 优选端口 | `443` |
| `NAME` | 节点名称前缀 | 空 |
| `CHAT_ID` | Telegram Chat ID | 空 |
| `BOT_TOKEN` | Telegram Bot Token | 空 |
| `UPLOAD_URL` | 节点订阅上传地址 | 空 |
| `PROJECT_URL` | 项目访问 URL | 空 |
| `AUTO_ACCESS` | 自动添加访问任务 | `false` |
| `YT_WARPOUT` | YouTube 强制走 WARP | `false` |
| `GH_PROXY` | GitHub 代理前缀 | 空 |

## 本地构建

无需预先准备二进制文件，直接构建即可：

```bash
docker build -t node-singbox .
```

Dockerfile 会根据 `TARGETARCH` 自动下载 `amd64` 或 `arm64` 版本的 sing-box、cloudflared、komari-agent。也可以覆盖版本：

```bash
docker build \
  --build-arg SING_BOX_VERSION=1.12.12 \
  --build-arg CLOUDFLARED_VERSION=2026.12.0 \
  --build-arg KOMARI_AGENT_VERSION=1.6.20 \
  -t node-singbox .
```

## Fly.io 部署

仓库已包含 `fly.toml`，可以直接部署。至少需要设置 `UUID`：

```bash
flyctl secrets set UUID=your-uuid-here -a node-singbox
flyctl deploy -a node-singbox
```

使用固定 Cloudflare 隧道时再设置：

```bash
flyctl secrets set ARGO_DOMAIN=your-domain ARGO_AUTH=your-token -a node-singbox
```

说明：

- Fly 只把公网 443/80 映射到容器 `3000` 端口，适合 HTTP 订阅和 Argo/VMess 模式。
- `REALITY_PORT`、`HY2_PORT`、`TUIC_PORT`、`S5_PORT`、`ANYTLS_PORT`、`ANYREALITY_PORT` 这些直连端口不会随 `fly.toml` 自动暴露，Fly 上建议保持为空。
- `fly.toml` 默认 `256mb` 内存；如果出现 OOM，可把 `[[vm]]` 的 `memory` 调到 `512mb`。
- Fly 容器文件系统是临时的，`/app/data` 中的订阅文件会在重启后重建。

镜像入口为：

```bash
node index-docker.js
```

说明：镜像中的 `package.json` 保留原样，其 `main` 和 `start` 指向 `index.js`，但镜像层只包含 `index-docker.js`。容器运行时使用的是 `CMD ["node", "index-docker.js"]`。

## GitHub Actions 自动构建

推送到 `main` 分支或手动触发 `Build and Push Docker Image` 工作流时，会分别构建 `linux/amd64` 和 `linux/arm64`，然后合并为多架构 manifest 并推送 Docker Hub。

未配置 Docker Hub secrets 时，工作流会跳过构建并正常结束。

需要在 GitHub 仓库的 **Settings → Secrets and variables → Actions** 添加：

- `DOCKERHUB_USERNAME`：Docker Hub 用户名
- `DOCKERHUB_TOKEN`：Docker Hub Access Token

推送的标签：

- `latest`

## 许可

原项目 `package.json` 声明 MIT License。详见 [LICENSE](LICENSE)。

实现参考：[eooce/Sing-box](https://github.com/eooce/Sing-box)。
