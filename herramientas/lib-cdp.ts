// Driver minimo de Chrome DevTools Protocol sobre WebSocket (runtime bun).
export const BASE = "http://127.0.0.1:9222";

let idc = 0;

export async function newTarget(url: string) {
  const r = await fetch(`${BASE}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
  return await r.json();
}

export class CDP {
  ws: WebSocket;
  pending = new Map<number, (v: any) => void>();
  events: any[] = [];
  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener("message", (ev: any) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const cb = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        cb(msg);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  static async connect(wsUrl: string) {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((res, rej) => {
      ws.addEventListener("open", () => res());
      ws.addEventListener("error", (e) => rej(e));
    });
    return new CDP(ws);
  }
  send(method: string, params: any = {}): Promise<any> {
    const id = ++idc;
    return new Promise((res) => {
      this.pending.set(id, res);
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression: string) {
    const r = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (r.result?.exceptionDetails) {
      return { error: JSON.stringify(r.result.exceptionDetails).slice(0, 500) };
    }
    return r.result?.result?.value;
  }
  async waitFor(expr: string, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const v = await this.eval(expr);
      if (v) return v;
      await Bun.sleep(250);
    }
    return null;
  }
}
