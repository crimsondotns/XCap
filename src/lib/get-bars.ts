// DexScreener's chart asks for bars over Connect RPC:
//   /feed/rpc/dex_feed.PublicService/GetBars?…&message=<base64 protobuf>
// The message carries what the old /dex/chart/…/bars/… path spelled out:
//   1: chain, 2: chart adapter (DexID), 3: pool address, 4: quote token
// Field meanings are read off real requests; there is no published schema.
// Keep in step with decodeGetBars in public/xcap-extension/content-dexscreener.js.

export type BarsRequest = { chain: string; dexId: string; pair: string; quote: string };

const GET_BARS_RE = /\/dex_feed\.PublicService\/GetBars$/;

/** The length-delimited fields of a protobuf message, as text. */
function textFields(bytes: Uint8Array): Record<number, string> {
  const out: Record<number, string> = {};
  let i = 0;
  const varint = () => {
    let n = 0;
    let scale = 1;
    for (;;) {
      if (i >= bytes.length) throw new Error("truncated message");
      const b = bytes[i++];
      n += (b & 127) * scale;
      if (b < 128) return n;
      scale *= 128;
    }
  };
  while (i < bytes.length) {
    const tag = varint();
    const wire = tag % 8;
    if (wire === 0) varint();
    else if (wire === 1) i += 8;
    else if (wire === 5) i += 4;
    else if (wire === 2) {
      const len = varint();
      if (i + len > bytes.length) throw new Error("truncated message");
      out[Math.floor(tag / 8)] = new TextDecoder().decode(bytes.subarray(i, i + len));
      i += len;
    } else throw new Error("unknown wire type");
  }
  return out;
}

/** What a GetBars URL asks for, or null when it is not one that can be read. */
export function decodeGetBars(raw: string): BarsRequest | null {
  try {
    const u = new URL(raw.trim());
    if (!GET_BARS_RE.test(u.pathname)) return null;
    // An unescaped "+" reads back as a space; base64url and lost padding are
    // both normal here.
    const b64 = (u.searchParams.get("message") || "")
      .replace(/ /g, "+")
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .replace(/=+$/, "");
    const f = textFields(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    if (!f[1] || !f[2] || !f[3]) return null;
    return { chain: f[1], dexId: f[2], pair: f[3], quote: f[4] || "" };
  } catch {
    return null;
  }
}
