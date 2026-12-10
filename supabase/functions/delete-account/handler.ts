export interface VerifiedIdentity {
  owner: string;
  sessionId: string;
  methods: unknown;
}

export interface DeletionService {
  authenticate(token: string): Promise<VerifiedIdentity | null>;
  begin(owner: string): Promise<void>;
  paths(owner: string): Promise<string[]>;
  remove(paths: string[]): Promise<string[]>;
  acknowledge(owner: string, paths: string[], removed: string[]): Promise<void>;
  finish(owner: string): Promise<boolean>;
}

const passwordWindowSeconds = 5 * 60;

export function deletionHandler(service: DeletionService, origins: ReadonlySet<string>, now = Date.now) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get("origin");
    const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
    const reply = (status: number, result: string) => Response.json({ status: result }, { status, headers });

    if (origin && !origins.has(origin)) return reply(403, "forbidden");
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    if (request.method === "OPTIONS") {
      headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
      headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info");
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") return reply(405, "method");

    const token = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) return reply(401, "unauthorized");
    try {
      const identity = await service.authenticate(token);
      if (!identity || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(identity.owner))
        return reply(401, "unauthorized");
      const { owner } = identity;

      const body = await request.json().catch(() => null);
      if (!body || body.confirm !== "delete-account" ||
          Object.keys(body).some((key) => key !== "confirm" && key !== "proof"))
        return reply(400, "confirmation_required");

      const proof = typeof body.proof === "string" && body.proof !== token
        ? await service.authenticate(body.proof)
        : null;
      const seconds = Math.floor(now() / 1000);
      if (!proof || proof.owner !== owner || proof.sessionId === identity.sessionId ||
          !Array.isArray(proof.methods) || !proof.methods.some((method) =>
            method?.method === "password" && Number.isSafeInteger(method.timestamp) &&
            method.timestamp <= seconds && method.timestamp >= seconds - passwordWindowSeconds))
        return reply(403, "reauth_required");

      await service.begin(owner);
      for (let attempt = 0; attempt < 3; attempt++) {
        const paths = await service.paths(owner);
        if (!paths.length) return await service.finish(owner) ? reply(200, "deleted") : reply(202, "pending");
        const prefix = owner + "/";
        if (paths.length > 100 || new Set(paths).size !== paths.length ||
            paths.some((path) => typeof path !== "string" || !path.startsWith(prefix) ||
              path.split("/").some((part) => !part || part === "." || part === "..")))
          return reply(503, "retry");

        const removed = await service.remove(paths);
        if (new Set(removed).size !== removed.length || removed.some((path) => !paths.includes(path)))
          return reply(503, "retry");
        await service.acknowledge(owner, paths, removed);
        // A missing acknowledgement may mean the provider removed the row before
        // physical cleanup failed. Keep the durable batch and fail closed.
        if (removed.length !== paths.length) return reply(503, "retry");
      }
      return reply(202, "pending");
    } catch {
      return reply(503, "retry");
    }
  };
}
