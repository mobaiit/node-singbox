#!/usr/bin/env node

const fs = require("fs");
const http = require("http");
const net = require("net");
const path = require("path");
const axios = require("axios");
const express = require("express");
const { exec, execSync } = require("child_process");

process.env.DOTENV_CONFIG_QUIET = "true";
require("dotenv").config({ quiet: true });

const app = express();

// ---------------------------------------------------------------------------
// 环境变量
// ---------------------------------------------------------------------------
const UPLOAD_URL = process.env.UPLOAD_URL || "";
const PROJECT_URL = process.env.PROJECT_URL || "";
const REDIRECT_URL = process.env.REDIRECT_URL || "";
const AUTO_ACCESS = envBool(process.env.AUTO_ACCESS, false);
const YT_WARPOUT = envBool(process.env.YT_WARPOUT, false);
const FILE_PATH = process.env.FILE_PATH || "/app/data";
const SUB_PATH = process.env.SUB_PATH || "sub";
const SUB_FILE = process.env.SUB_FILE || "sub.txt";
const UUID = process.env.UUID || "";

const KOMARI_SERVER = process.env.KOMARI_SERVER || "";
const KOMARI_TOKEN = process.env.KOMARI_TOKEN || "";
const KOMARI_DISABLE_WEB_SSH = envBool(process.env.KOMARI_DISABLE_WEB_SSH, true);
const GH_PROXY = (process.env.GH_PROXY || "").replace(/\/$/, "");

const ARGO_DOMAIN = process.env.ARGO_DOMAIN || "";
const ARGO_AUTH = process.env.ARGO_AUTH || "";
const ARGO_PORT = Number(process.env.ARGO_PORT || 8001);
const DISABLE_ARGO = envBool(process.env.DISABLE_ARGO, false);
// Optional direct WebSocket endpoint served on the app's own HTTPS port.
// Set DIRECT_WS_HOST (e.g. the platform domain) and DISABLE_ARGO=true to skip
// cloudflared and let Node forward /vmess-argo upgrades to sing-box on ARGO_PORT.
const DIRECT_WS_HOST = process.env.DIRECT_WS_HOST || "";
const DIRECT_WS_PORT = Number(process.env.DIRECT_WS_PORT || 443);

const S5_PORT = process.env.S5_PORT || "";
const TUIC_PORT = process.env.TUIC_PORT || "";
const HY2_PORT = process.env.HY2_PORT || "";
const ANYTLS_PORT = process.env.ANYTLS_PORT || "";
const REALITY_PORT = process.env.REALITY_PORT || "";
const ANYREALITY_PORT = process.env.ANYREALITY_PORT || "";

const CFIP = process.env.CFIP || "saas.sin.fan";
const CFPORT = Number(process.env.CFPORT || 443);
const PORT = Number(process.env.PORT || 3000);
const NAME = process.env.NAME || "";
const CHAT_ID = process.env.CHAT_ID || "";
const BOT_TOKEN = process.env.BOT_TOKEN || "";
const SHOW_LOG = envBool(process.env.SHOW_LOG, false);

// ---------------------------------------------------------------------------
// 日志控制 (Hook console.log)
// ---------------------------------------------------------------------------
const rawLog = console.log;
console.log = (...args) => {
  if (args.length > 1 && args[args.length - 1] === true) {
    rawLog(...args.slice(0, -1));
  } else if (SHOW_LOG) {
    rawLog(...args);
  }
};

// ---------------------------------------------------------------------------
// 协议公共配置：改这里即可全协议生效
// ---------------------------------------------------------------------------
const REALITY_SNI = process.env.REALITY_SNI || "www.iij.ad.jp";
const REALITY_HANDSHAKE_PORT = Number(process.env.REALITY_HANDSHAKE_PORT || 443);
const REALITY_SHORT_ID = process.env.REALITY_SHORT_ID || "";
const REALITY_FLOW = "xtls-rprx-vision";
const REALITY_FINGERPRINT = "firefox";

const TLS_SNI = process.env.TLS_SNI || "www.bing.com";
const TLS_CERT_CN = process.env.TLS_CERT_CN || "bing.com";
const TLS_ALPN_H3 = ["h3"];
const TUIC_CONGESTION = "bbr";
const ANYTLS_FINGERPRINT = "chrome";

const LISTEN_HOST = "::";
const VMESS_WS_PATH = "/vmess-argo";
const VMESS_EARLY_DATA_HEADER = "Sec-WebSocket-Protocol";
const HY2_MASQUERADE = `https://${TLS_CERT_CN}`;

const GEOSITE = {
  netflix: "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/sing/geo/geosite/netflix.srs",
  openai: "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/sing/geo/geosite/openai.srs",
  youtube: "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/sing/geo/geosite/youtube.srs",
};

// ---------------------------------------------------------------------------
// 运行时路径（Docker 预置模式：二进制已在镜像内）
// ---------------------------------------------------------------------------
ensureDir(FILE_PATH);

const paths = {
  web: "/usr/local/bin/sing-box",
  bot: "/usr/local/bin/cloudflared",
  komari: "/usr/local/bin/komari-agent",
  sub: path.join(FILE_PATH, SUB_FILE),
  bootLog: path.join(FILE_PATH, "boot.log"),
  komariLog: path.join(FILE_PATH, "komari.log"),
  config: path.join(FILE_PATH, "config.json"),
  key: path.join(FILE_PATH, "key.txt"),
  cert: path.join(FILE_PATH, "cert.pem"),
  privateKeyFile: path.join(FILE_PATH, "private.key"),
};

let privateKey = "";
let publicKey = "";
let cachedSubBase64 = "";

// ---------------------------------------------------------------------------
// 公共协议片段
// ---------------------------------------------------------------------------
function inboundBase(tag, type, port) {
  return {
    tag,
    type,
    listen: LISTEN_HOST,
    listen_port: parseInt(port, 10),
  };
}

function selfSignedTls(extra = {}) {
  return {
    enabled: true,
    certificate_path: paths.cert,
    key_path: paths.privateKeyFile,
    ...extra,
  };
}

function realityTls() {
  return {
    enabled: true,
    server_name: REALITY_SNI,
    reality: {
      enabled: true,
      handshake: {
        server: REALITY_SNI,
        server_port: REALITY_HANDSHAKE_PORT,
      },
      private_key: privateKey,
      short_id: [REALITY_SHORT_ID],
    },
  };
}

function remoteRuleSet(tag, url) {
  return {
    tag,
    type: "remote",
    format: "binary",
    url,
    download_detour: "direct",
  };
}

function buildInbounds() {
  const inbounds = [
    {
      ...inboundBase("vmess-ws-in", "vmess", ARGO_PORT),
      users: [{ uuid: UUID }],
      transport: {
        type: "ws",
        path: VMESS_WS_PATH,
        early_data_header_name: VMESS_EARLY_DATA_HEADER,
      },
    },
  ];

  if (isValidPort(REALITY_PORT)) {
    inbounds.push({
      ...inboundBase("vless-in", "vless", REALITY_PORT),
      users: [{ uuid: UUID, flow: REALITY_FLOW }],
      tls: realityTls(),
    });
  }

  if (isValidPort(HY2_PORT)) {
    inbounds.push({
      ...inboundBase("hysteria-in", "hysteria2", HY2_PORT),
      users: [{ password: UUID }],
      masquerade: HY2_MASQUERADE,
      tls: selfSignedTls({ alpn: TLS_ALPN_H3 }),
    });
  }

  if (isValidPort(TUIC_PORT)) {
    inbounds.push({
      ...inboundBase("tuic-in", "tuic", TUIC_PORT),
      users: [{ uuid: UUID, password: UUID }],
      congestion_control: TUIC_CONGESTION,
      tls: selfSignedTls({ alpn: TLS_ALPN_H3 }),
    });
  }

  if (isValidPort(S5_PORT)) {
    inbounds.push({
      ...inboundBase("s5-in", "socks", S5_PORT),
      users: [{ username: UUID.substring(0, 8), password: UUID.slice(-12) }],
    });
  }

  if (isValidPort(ANYTLS_PORT)) {
    inbounds.push({
      ...inboundBase("anytls-in", "anytls", ANYTLS_PORT),
      users: [{ password: UUID }],
      tls: selfSignedTls(),
    });
  }

  if (isValidPort(ANYREALITY_PORT)) {
    inbounds.push({
      ...inboundBase("anyreality-in", "anytls", ANYREALITY_PORT),
      users: [{ password: UUID }],
      tls: realityTls(),
    });
  }

  return inbounds;
}

function buildBaseConfig() {
  return {
    log: { disabled: true, level: "error", timestamp: true },
    inbounds: buildInbounds(),
    endpoints: [
      {
        type: "wireguard",
        tag: "wireguard-out",
        mtu: 1280,
        address: ["172.16.0.2/32", "2606:4700:110:8dfe:d141:69bb:6b80:925/128"],
        private_key: "YFYOAdbw1bKTHlNNi+aEjBM3BO7unuFC5rOkMRAz9XY=",
        peers: [
          {
            address: "engage.cloudflareclient.com",
            port: 2408,
            public_key: "bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=",
            allowed_ips: ["0.0.0.0/0", "::/0"],
            reserved: [78, 135, 76],
          },
        ],
      },
    ],
    outbounds: [{ type: "direct", tag: "direct" }],
    route: {
      rule_set: [remoteRuleSet("netflix", GEOSITE.netflix), remoteRuleSet("openai", GEOSITE.openai)],
      rules: [{ rule_set: ["netflix"], outbound: "wireguard-out" }],
      final: "direct",
    },
  };
}

function applyYoutubeWarp(config) {
  let youtubeAccessible = true;

  if (YT_WARPOUT) {
    youtubeAccessible = false;
  } else {
    try {
      const code = execSync('curl -o /dev/null -m 2 -s -w "%{http_code}" https://www.youtube.com', {
        encoding: "utf8",
      }).trim();
      youtubeAccessible = code === "200";
    } catch (err) {
      const code = err.output && err.output[1] ? err.output[1].toString().trim() : "";
      youtubeAccessible = code === "200";
    }
  }

  if (youtubeAccessible) return;

  config.route = config.route || {};
  config.route.rule_set = config.route.rule_set || [];
  config.route.rules = config.route.rules || [];

  if (!config.route.rule_set.some((item) => item.tag === "youtube")) {
    config.route.rule_set.push(remoteRuleSet("youtube", GEOSITE.youtube));
  }

  let wgRule = config.route.rules.find((rule) => rule.outbound === "wireguard-out");
  if (!wgRule) {
    wgRule = { rule_set: ["openai", "netflix", "youtube"], outbound: "wireguard-out" };
    config.route.rules.push(wgRule);
  } else if (!wgRule.rule_set.includes("youtube")) {
    wgRule.rule_set.push("youtube");
  }

  console.log("Add YouTube outbound rule");
}

function buildNodeList(argoDomain, serverIp, nodeName) {
  const lines = [];

  const direct = Boolean(DIRECT_WS_HOST);
  const wsHost = direct ? DIRECT_WS_HOST : argoDomain;
  if ((!DISABLE_ARGO && argoDomain) || direct) {
    lines.push(
      `vmess://${Buffer.from(
        JSON.stringify({
          v: "2",
          ps: nodeName,
          add: direct ? DIRECT_WS_HOST : CFIP,
          port: direct ? DIRECT_WS_PORT : CFPORT,
          id: UUID,
          aid: "0",
          scy: "auto",
          net: "ws",
          type: "none",
          host: wsHost,
          path: `${VMESS_WS_PATH}?ed=2560`,
          tls: "tls",
          sni: wsHost,
          alpn: "",
          fp: REALITY_FINGERPRINT,
        })
      ).toString("base64")}`
    );
  }

  if (isValidPort(TUIC_PORT)) {
    lines.push(
      `tuic://${UUID}:${UUID}@${serverIp}:${TUIC_PORT}?sni=${TLS_SNI}&congestion_control=${TUIC_CONGESTION}&udp_relay_mode=native&alpn=${TLS_ALPN_H3[0]}&allow_insecure=1#${nodeName}`
    );
  }

  if (isValidPort(HY2_PORT)) {
    lines.push(
      `hysteria2://${UUID}@${serverIp}:${HY2_PORT}/?sni=${TLS_SNI}&insecure=1&alpn=${TLS_ALPN_H3[0]}&obfs=none#${nodeName}`
    );
  }

  if (isValidPort(REALITY_PORT)) {
    lines.push(
      `vless://${UUID}@${serverIp}:${REALITY_PORT}?encryption=none&flow=${REALITY_FLOW}&security=reality&sni=${REALITY_SNI}&fp=${REALITY_FINGERPRINT}&pbk=${publicKey}&type=tcp&headerType=none#${nodeName}`
    );
  }

  if (isValidPort(ANYTLS_PORT)) {
    lines.push(
      `anytls://${UUID}@${serverIp}:${ANYTLS_PORT}?security=tls&sni=${serverIp}&fp=${ANYTLS_FINGERPRINT}&insecure=1&allowInsecure=1#${nodeName}`
    );
  }

  if (isValidPort(ANYREALITY_PORT)) {
    lines.push(
      `anytls://${UUID}@${serverIp}:${ANYREALITY_PORT}?security=reality&sni=${REALITY_SNI}&fp=${ANYTLS_FINGERPRINT}&pbk=${publicKey}&type=tcp&headerType=none#${nodeName}`
    );
  }

  if (isValidPort(S5_PORT)) {
    const auth = Buffer.from(`${UUID.substring(0, 8)}:${UUID.slice(-12)}`).toString("base64");
    lines.push(`socks://${auth}@${serverIp}:${S5_PORT}#${nodeName}`);
  }

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------
function envBool(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const str = String(value).trim().toLowerCase();
  return str === "true" || str === "yes" || str === "1";
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log(`${dir} is created`);
    return;
  }
  console.log(`${dir} already exists`);
}

function isValidPort(port) {
  if (port === null || port === undefined || port === "") return false;
  if (typeof port === "string" && port.trim() === "") return false;
  const portNum = parseInt(port, 10);
  return !Number.isNaN(portNum) && portNum >= 1 && portNum <= 65535;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function execPromise(command) {
  return new Promise((resolve, reject) => {
    exec(command, (error, stdout, stderr) => {
      if (error) reject(error);
      else resolve(stdout || stderr);
    });
  });
}

function parseRealityKeys(text) {
  const privateMatch = text.match(/PrivateKey:\s*(.*)/);
  const publicMatch = text.match(/PublicKey:\s*(.*)/);
  return {
    privateKey: privateMatch ? privateMatch[1].trim() : "",
    publicKey: publicMatch ? publicMatch[1].trim() : "",
  };
}

async function ensureTlsCert() {
  try {
    const opensslPath = execSync("which openssl", { encoding: "utf8" }).trim();
    if (!opensslPath) throw new Error("openssl missing");
    await execPromise(`openssl ecparam -genkey -name prime256v1 -out "${paths.privateKeyFile}"`);
    await execPromise(
      `openssl req -new -x509 -days 3650 -key "${paths.privateKeyFile}" -out "${paths.cert}" -subj "/CN=${TLS_CERT_CN}"`
    );
  } catch (_err) {
    fs.writeFileSync(
      paths.privateKeyFile,
      `-----BEGIN EC PARAMETERS-----
BggqhkjOPQMBBw==
-----END EC PARAMETERS-----
-----BEGIN EC PRIVATE KEY-----
MHcCAQEEIM4792SEtPqIt1ywqTd/0bYidBqpYV/++siNnfBYsdUYoAoGCCqGSM49
AwEHoUQDQgAE1kHafPj07rJG+HboH2ekAI4r+e6TL38GWASANnngZreoQDF16ARa
/TsyLyFoPkhLxSbehH/NBEjHtSZGaDhMqQ==
-----END EC PRIVATE KEY-----`
    );
    fs.writeFileSync(
      paths.cert,
      `-----BEGIN CERTIFICATE-----
MIIBejCCASGgAwIBAgIUfWeQL3556PNJLp/veCFxGNj9crkwCgYIKoZIzj0EAwIw
EzERMA8GA1UEAwwIYmluZy5jb20wHhcNMjUwOTE4MTgyMDIyWhcNMzUwOTE2MTgy
MDIyWjATMREwDwYDVQQDDAhiaW5nLmNvbTBZMBMGByqGSM49AgEGCCqGSM49AwEH
A0IABNZB2nz49O6yRvh26B9npACOK/nuky9/BlgEgDZ54Ga3qEAxdegEWv07Mi8h
aD5IS8Um3oR/zQRIx7UmRmg4TKmjUzBRMB0GA1UdDgQWBBTV1cFID7UISE7PLTBR
BfGbgkrMNzAfBgNVHSMEGDAWgBTV1cFID7UISE7PLTBRBfGbgkrMNzAPBgNVHRMB
Af8EBTADAQH/MAoGCCqGSM49BAMCA0cAMEQCIAIDAJvg0vd/ytrQVvEcSm6XTlB+
eQ6OFb9LbLYL9f+sAiAffoMbi4y/0YUSlTtz7as9S8/lciBF5VCUoVIKS+vX2g==
-----END CERTIFICATE-----`
    );
  }
}

async function ensureRealityKeys() {
  if (fs.existsSync(paths.key)) {
    const parsed = parseRealityKeys(fs.readFileSync(paths.key, "utf8"));
    privateKey = parsed.privateKey;
    publicKey = parsed.publicKey;
  } else {
    const stdout = await execPromise(`${paths.web} generate reality-keypair`);
    const parsed = parseRealityKeys(stdout);
    privateKey = parsed.privateKey;
    publicKey = parsed.publicKey;
    fs.writeFileSync(paths.key, `PrivateKey: ${privateKey}\nPublicKey: ${publicKey}\n`, "utf8");
  }

  if (!privateKey || !publicKey) {
    throw new Error("Failed to extract privateKey or publicKey");
  }

  console.log("Private Key:", privateKey);
  console.log("Public Key:", publicKey);
}

async function fetchText(url) {
  const response = await axios.get(url, { timeout: 3000, headers: { "User-Agent": "Mozilla/5.0" } });
  return typeof response.data === "string" ? response.data.trim() : response.data;
}

async function getServerIp() {
  try {
    return (await fetchText("http://ipv4.ip.sb")).trim();
  } catch (_err) {
    try {
      return execSync("curl -sm 3 ipv4.ip.sb").toString().trim();
    } catch (_curlErr) {
      try {
        return `[${(await fetchText("http://ipv6.ip.sb")).trim()}]`;
      } catch (_ipv6Err) {
        try {
          return `[${execSync("curl -sm 3 ipv6.ip.sb").toString().trim()}]`;
        } catch (lastErr) {
          console.error("Failed to get IP address:", lastErr.message);
          return "";
        }
      }
    }
  }
}

async function getMetaInfo() {
  try {
    const data = await fetchText("https://api.ip.sb/geoip");
    if (data && data.country_code && data.isp) {
      return `${data.country_code}-${data.isp}`.replace(/\s+/g, "_");
    }
  } catch (_err) {
    try {
      const data = await fetchText("http://ip-api.com/json");
      if (data && data.status === "success" && data.countryCode && data.org) {
        return `${data.countryCode}-${data.org}`.replace(/\s+/g, "_");
      }
    } catch (_backupErr) {
      // ignore
    }
  }
  return "Unknown";
}

// ---------------------------------------------------------------------------
// Argo 隧道
// ---------------------------------------------------------------------------
function argoArgs() {
  if (/^[A-Z0-9a-z=]{120,250}$/.test(ARGO_AUTH)) {
    return `tunnel --edge-ip-version auto --no-autoupdate --protocol http2 run --token ${ARGO_AUTH}`;
  }
  if (ARGO_AUTH.includes("TunnelSecret")) {
    return `tunnel --edge-ip-version auto --config ${path.join(FILE_PATH, "tunnel.yml")} run`;
  }
  return `tunnel --edge-ip-version auto --no-autoupdate --protocol http2 --logfile ${paths.bootLog} --loglevel info --url http://localhost:${ARGO_PORT}`;
}

function argoType() {
  if (DISABLE_ARGO) {
    console.log("DISABLE_ARGO is set to true, disable argo tunnel");
    return;
  }
  if (!ARGO_AUTH || !ARGO_DOMAIN) {
    console.log("ARGO_DOMAIN or ARGO_AUTH variable is empty, use quick tunnels");
    return;
  }
  if (!ARGO_AUTH.includes("TunnelSecret")) {
    console.log("ARGO_AUTH mismatch TunnelSecret,use token connect to tunnel");
    return;
  }

  fs.writeFileSync(path.join(FILE_PATH, "tunnel.json"), ARGO_AUTH);
  const tunnelYaml = `
  tunnel: ${ARGO_AUTH.split('"')[11]}
  credentials-file: ${path.join(FILE_PATH, "tunnel.json")}
  protocol: http2

  ingress:
    - hostname: ${ARGO_DOMAIN}
      service: http://localhost:${ARGO_PORT}
      originRequest:
        noTLSVerify: true
    - service: http_status:404
  `;
  fs.writeFileSync(path.join(FILE_PATH, "tunnel.yml"), tunnelYaml);
}

// ---------------------------------------------------------------------------
// 业务流程
// ---------------------------------------------------------------------------
function deleteNodes() {
  try {
    if (!UPLOAD_URL || !fs.existsSync(paths.sub)) return;
    const decoded = Buffer.from(fs.readFileSync(paths.sub, "utf-8"), "base64").toString("utf-8");
    const nodes = decoded.split("\n").filter((line) => /(vless|vmess|trojan|hysteria2|tuic):\/\//.test(line));
    if (nodes.length === 0) return;
    return axios
      .post(`${UPLOAD_URL}/api/delete-nodes`, JSON.stringify({ nodes }), {
        headers: { "Content-Type": "application/json" },
      })
      .catch(() => null);
  } catch (_err) {
    return null;
  }
}

async function runKomari() {
  if (!KOMARI_SERVER || !KOMARI_TOKEN) {
    console.log("KOMARI variable is empty, skipping running");
    return;
  }

  const extra = KOMARI_DISABLE_WEB_SSH ? " --disable-web-ssh" : "";
  const command = `nohup ${paths.komari} -e "${KOMARI_SERVER}" -t "${KOMARI_TOKEN}" --disable-auto-update${extra} > "${paths.komariLog}" 2>&1 &`;
  try {
    await execPromise(command);
    console.log("komari is running");
    await sleep(1000);
  } catch (error) {
    console.error(`komari running error: ${error}`);
  }
}

async function runSingBox() {
  try {
    await execPromise(`nohup ${paths.web} run -c ${paths.config} >/dev/null 2>&1 &`);
    console.log("sing-box is running");
    await sleep(1000);
  } catch (error) {
    console.error(`sing-box running error: ${error}`);
  }
}

async function runArgo(args) {
  if (DISABLE_ARGO) return;
  try {
    await execPromise(`nohup ${paths.bot} ${args} >/dev/null 2>&1 &`);
    console.log("cloudflared is running");
    await sleep(2000);
  } catch (error) {
    console.error(`Error executing command: ${error}`);
  }
}

async function initAndRun() {
  try {
    await ensureRealityKeys();
    await ensureTlsCert();
  } catch (err) {
    console.error(err.message);
    return;
  }

  const config = buildBaseConfig();
  try {
    applyYoutubeWarp(config);
  } catch (error) {
    console.error("YouTube check error:", error);
  }

  fs.writeFileSync(paths.config, JSON.stringify(config, null, 2));

  await runKomari();
  await runSingBox();
  await runArgo(argoArgs());
  await sleep(5000);
  await extractDomains();
}

async function extractDomains() {
  if (DISABLE_ARGO) {
    await generateLinks(null);
    return;
  }

  if (ARGO_AUTH && ARGO_DOMAIN) {
    console.log("ARGO_DOMAIN:", ARGO_DOMAIN);
    await generateLinks(ARGO_DOMAIN);
    return;
  }

  try {
    const fileContent = fs.readFileSync(paths.bootLog, "utf-8");
    const argoDomains = fileContent
      .split("\n")
      .map((line) => {
        const match = line.match(/https?:\/\/([^ ]*trycloudflare\.com)\/?/);
        return match ? match[1] : null;
      })
      .filter(Boolean);

    if (argoDomains.length > 0) {
      console.log("ArgoDomain:", argoDomains[0]);
      await generateLinks(argoDomains[0]);
      return;
    }

    console.log("ArgoDomain not found, re-running cloudflared to obtain ArgoDomain");
    fs.unlinkSync(paths.bootLog);
    try {
      await execPromise(`pkill -f "cloudflared" > /dev/null 2>&1`);
    } catch (_err) {
      // ignore
    }
    await sleep(1000);
    const args = `tunnel --edge-ip-version auto --no-autoupdate --protocol http2 --logfile ${paths.bootLog} --loglevel info --url http://localhost:${ARGO_PORT}`;
    try {
      await execPromise(`nohup ${paths.bot} ${args} >/dev/null 2>&1 &`);
      console.log("cloudflared is running.");
      await sleep(6000);
      await extractDomains();
    } catch (error) {
      console.error(`Error executing command: ${error}`);
    }
  } catch (error) {
    console.error("Error reading boot.log:", error);
  }
}

async function generateLinks(argoDomain) {
  const serverIp = await getServerIp();
  const isp = await getMetaInfo();
  const nodeName = NAME ? `${NAME}-${isp}` : isp;

  await sleep(2000);
  const subTxt = buildNodeList(argoDomain, serverIp, nodeName);

  cachedSubBase64 = Buffer.from(subTxt).toString("base64");
  fs.writeFileSync(paths.sub, cachedSubBase64);
  console.log(`${FILE_PATH}/${paths.sub} saved successfully`);

  await sendTelegram();
  await uploadNodes(subTxt);

  return subTxt;
}

async function sendTelegram() {
  if (!BOT_TOKEN || !CHAT_ID) {
    console.log("TG variables is empty,Skipping push nodes to TG");
    return;
  }
  try {
    const message = fs.readFileSync(paths.sub, "utf8");
    const isp = await getMetaInfo();
    const nodeName = NAME ? `${NAME}-${isp}` : isp;
    const escapedName = nodeName.replace(/[_*[\]()~`>#+=|{}.!-]/g, "\\$&");
    await axios.post(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, null, {
      params: {
        chat_id: CHAT_ID,
        text: `**${escapedName}节点推送通知**\n\`\`\`${message}\`\`\``,
        parse_mode: "MarkdownV2",
      },
    });
    console.log("Telegram message sent successfully");
  } catch (error) {
    console.error("Failed to send Telegram message", error);
  }
}

async function uploadNodes(subTxt) {
  if (UPLOAD_URL && PROJECT_URL) {
    try {
      const response = await axios.post(
        `${UPLOAD_URL}/api/add-subscriptions`,
        { subscription: [`${PROJECT_URL}/${SUB_PATH}`] },
        { headers: { "Content-Type": "application/json" } }
      );
      if (response.status === 200) console.log("Subscription uploaded successfully");
    } catch (_error) {
      // ignore
    }
    return;
  }

  if (!UPLOAD_URL) return;
  let content = subTxt;
  if (!content && fs.existsSync(paths.sub)) {
    try {
      content = Buffer.from(fs.readFileSync(paths.sub, "utf-8"), "base64").toString("utf-8");
    } catch (_err) {
      // ignore
    }
  }
  if (!content) return;

  const nodes = content.split("\n").filter((line) => /(vless|vmess|trojan|hysteria2|tuic):\/\//.test(line));
  if (nodes.length === 0) return;

  try {
    const response = await axios.post(`${UPLOAD_URL}/api/add-nodes`, JSON.stringify({ nodes }), {
      headers: { "Content-Type": "application/json" },
    });
    if (response.status === 200) console.log("Subscription uploaded successfully");
  } catch (_error) {
    // ignore
  }
}

async function addVisitTask() {
  if (!AUTO_ACCESS || !PROJECT_URL) {
    console.log("Skipping adding automatic access task");
    return;
  }
  try {
    await axios.post(
      "https://keep.gvrander.eu.org/add-url",
      { url: PROJECT_URL },
      { headers: { "Content-Type": "application/json" } }
    );
    console.log("automatic access task added successfully");
  } catch (error) {
    console.error(`添加 URL 失败: ${error.message}`);
  }
}

async function startServer() {
  console.log("server are starting, please wait...", true);
  deleteNodes();
  argoType();
  await initAndRun();
  await addVisitTask();
}

app.get("/", async (_req, res) => {
  if (REDIRECT_URL) {
    try {
      const response = await axios.get(REDIRECT_URL, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        responseType: "text",
        timeout: 10000,
      });
      if (response.headers["content-type"]) {
        res.set("Content-Type", response.headers["content-type"]);
      }
      return res.send(response.data);
    } catch (_err) {
      // 代理拉取失败时走本地兜底
    }
  }
  try {
    const data = await fs.promises.readFile(path.join(__dirname, "index.html"), "utf8");
    res.send(data);
  } catch (_err) {
    res.send("Hello world!");
  }
});

app.get(`/${SUB_PATH}`, (_req, res) => {
  res.set("Content-Type", "text/plain; charset=utf-8");
  if (cachedSubBase64) {
    return res.send(cachedSubBase64);
  }
  if (fs.existsSync(paths.sub)) {
    try {
      cachedSubBase64 = fs.readFileSync(paths.sub, "utf8");
      return res.send(cachedSubBase64);
    } catch (_err) {
      // ignore
    }
  }
  res.status(503).send("Nodes are generating, please wait a moment...");
});

const server = http.createServer(app);

// Direct mode: forward VMess WebSocket upgrades from the app's HTTPS port to
// the local sing-box inbound, so no cloudflared tunnel is required.
if (DIRECT_WS_HOST) {
  server.on("upgrade", (req, socket, head) => {
    const reqPath = (req.url || "").split("?")[0];
    if (reqPath !== VMESS_WS_PATH) {
      socket.destroy();
      return;
    }
    const upstream = net.connect(ARGO_PORT, "127.0.0.1", () => {
      let raw = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
      }
      raw += "\r\n";
      upstream.write(raw);
      if (head && head.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on("error", () => socket.destroy());
    socket.on("error", () => upstream.destroy());
  });
}

server.listen(PORT, () => console.log(`server is running on port:${PORT}!`));
startServer();

