# Deplexo 部署说明（node-singbox）

## 状态

`Waiting for a build slot · 12 builds ahead` 只是构建排队，不是报错。不要重复点部署，
等队列轮到这个构建即可；构建成功后会进入启动与健康检查阶段。

## 必填环境变量（Deplexo 控制台 → 应用 → Environment）

| 变量 | 值 | 原因 |
|---|---|---|
| `UUID` | 一个合法 UUID，例如用 `[guid]::NewGuid().ToString()` 生成 | 代码不会自动生成；为空时 sing-box 配置无效，订阅里节点也不可用 |
| `FILE_PATH` | `/tmp` 或 `/data` | 代码默认写 `/app/data`，Deplexo 根文件系统只读，会在启动时 `mkdirSync` 直接崩溃。填 `/tmp` 用临时目录（重启即清空，不占持久卷）；填 `/data` 用 Deplexo 的持久卷。代码已支持 `FILE_PATH` 变量，无需改动 |

建议首次部署加：

| 变量 | 值 | 说明 |
|---|---|---|
| `SHOW_LOG` | `true` | 代码默认把 console.log 全部吞掉，排障时打开，稳定后可改回 `false` |

保持为空（不要填）的变量：`REALITY_PORT`、`HY2_PORT`、`TUIC_PORT`、`S5_PORT`、
`ANYTLS_PORT`、`ANYREALITY_PORT`。Deplexo 只把 Web 的 `PORT`（3000）映射到公网，
这些直连端口即使监听成功也无法从外部访问，填了只会让订阅里出现连不上的节点。

## 工作方式

- Web 进程监听 `PORT`（Deplexo 默认 3000），根路径 `/` 返回 `Hello world!`，健康检查可通过。
- 默认 `DISABLE_ARGO=false` 且 `ARGO_DOMAIN`/`ARGO_AUTH` 为空 → cloudflared 自动开 quick tunnel，
  订阅地址 `https://<应用域名>/sub`，返回 Base64 节点列表（VMess + Argo WebSocket）。
- quick tunnel 域名每次重启都会变，重新访问 `/sub` 取最新订阅即可。
- 订阅在启动后约 5–15 秒生成，期间 `/sub` 返回 503 属正常。

## 构建与启动注意点

- Dockerfile 会从 GitHub Releases 下载 sing-box 1.12.12、cloudflared 2026.12.0、
  komari-agent 1.6.20，三个地址已核对存在；`TARGETARCH` 由 BuildKit 注入（amd64/arm64）。
- 运行期容器只读，`/app/data` 不可写，所以必须用 `FILE_PATH` 指到可写目录：`/tmp`（临时）或 `/data`（持久卷）。
- `/tmp` 只有 100 MB 且不可执行，但本程序只往 `FILE_PATH` 写配置、密钥、证书、日志和订阅文件（都是小文件，只读不执行），二进制在 `/usr/local/bin`，所以 `/tmp` 完全够用。
- `FILE_PATH=/tmp` 时容器重启后文件清空：启动时会重新生成 Reality 密钥、自签证书和订阅；quick tunnel 域名本来每次重启也会变，重新取 `/sub` 即可，不影响使用。
- 若构建失败，先看 Deployments → 该次部署的 Build logs；常见是 GitHub 下载超时，
  重新部署（rebuild）即可。

## 部署后自检

1. 打开 `https://<应用域名>/`，应看到 `Hello world!`。
2. 打开 `https://<应用域名>/sub`，应返回一段 Base64；解码后应包含 `vmess://...`，
   其中 `host` 为 `*.trycloudflare.com`。
3. 把解码后的节点导入客户端测试。
