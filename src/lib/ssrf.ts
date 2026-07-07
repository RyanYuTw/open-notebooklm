import dns from "dns";
import net from "net";
import { Agent } from "undici";

// SSRF 防護：只允許連線到公開網際網路位址，阻擋 localhost / 內網 / 雲端 metadata。

function ipv4IsPrivate(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10/8
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local + 雲端 metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
  if (a === 192 && b === 168) return true; // 192.168/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 (CGNAT)
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function ipv6IsPrivate(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (lower === "::1" || lower === "::") return true; // loopback / unspecified
  if (lower.startsWith("fe80")) return true; // link-local
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // unique-local fc00::/7
  // IPv4-mapped，如 ::ffff:127.0.0.1
  const mapped = lower.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4IsPrivate(mapped[1]);
  return false;
}

function isPrivateAddress(ip: string): boolean {
  const type = net.isIP(ip);
  if (type === 4) return ipv4IsPrivate(ip);
  if (type === 6) return ipv6IsPrivate(ip);
  return true; // 無法辨識一律拒絕
}

// 驗證 URL 為 http(s) 且其解析出的所有 IP 都是公開位址，回傳已驗證的位址清單。
// 呼叫端須搭配 pinnedDispatcher() 把實際連線釘死在這些位址，避免驗證與連線之間 DNS 被置換（DNS rebinding）。
export async function assertPublicHttpUrl(rawUrl: string): Promise<string[]> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("網址格式無效");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("只允許 http/https 網址");
  }
  const host = url.hostname;
  // 主機本身就是 IP：直接檢查
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new Error("拒絕連線至內網或保留位址");
    return [host];
  }
  // 解析所有 A/AAAA，任一為私有位址即拒絕（防 DNS rebinding 到內網）
  const records = await dns.promises.lookup(host, { all: true }).catch(() => {
    throw new Error("無法解析網址主機");
  });
  if (records.length === 0) throw new Error("無法解析網址主機");
  for (const { address } of records) {
    if (isPrivateAddress(address)) throw new Error("拒絕連線至內網或保留位址");
  }
  return records.map((r) => r.address);
}

// 建立一個把 DNS 解析釘死在指定位址的 undici dispatcher，
// 讓 fetch() 實際連線時略過真正的 DNS 查詢，避免驗證通過後主機記錄被置換成內網位址。
export function pinnedDispatcher(addresses: string[]): Agent {
  return new Agent({
    connect: {
      lookup: (_hostname, _options, callback) => {
        callback(
          null,
          addresses.map((address) => ({ address, family: net.isIP(address) === 6 ? 6 : 4 }))
        );
      },
    },
  });
}
