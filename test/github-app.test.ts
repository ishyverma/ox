import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { connectRoute, syncRepos } from "../src/connect.js";
import { loadConfig } from "../src/config.js";
import { appJwt, GitHubApp, manifest } from "../src/github-app.js";

describe("GitHub App", () => {
  it("signs a short-lived app token GitHub can verify", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwt = appJwt(42, privateKey.export({ type: "pkcs1", format: "pem" }).toString(), 1_000_000);
    const [header, payload, signature] = jwt.split(".");
    const claims = JSON.parse(Buffer.from(payload!, "base64url").toString());
    expect(claims).toEqual({ iat: 999_940, exp: 1_000_540, iss: 42 });
    const verify = createVerify("RSA-SHA256");
    verify.update(`${header}.${payload}`);
    expect(verify.verify(publicKey, Buffer.from(signature!, "base64url"))).toBe(true);
  });

  it("asks for the least it needs, comes back to localhost, and uses no webhook", () => {
    const m = manifest(4319, "ox-agent-abc");
    expect(m.default_permissions).toEqual({ contents: "write", pull_requests: "write", issues: "write", workflows: "write", metadata: "read" });
    expect(m.redirect_url).toBe("http://localhost:4319/connect/github/created");
    expect(m.setup_url).toBe("http://localhost:4319/connect/github/installed");
    expect((m.hook_attributes as { active: boolean }).active).toBe(false);
    expect(m.public).toBe(false);
  });

  it("only finishes a flow it started", async () => {
    const app = new GitHubApp("/nonexistent/ox-test-app.json");
    const config = loadConfig({});
    const page = await connectRoute(new URL("http://localhost/connect/github"), app, config, undefined);
    expect(page?.html).toContain("https://github.com/settings/apps/new?state=");
    const forged = await connectRoute(new URL("http://localhost/connect/github/created?code=abc&state=forged"), app, config, undefined);
    expect(forged?.status).toBe(400);
    expect(await connectRoute(new URL("http://localhost/api/overview"), app, config, undefined)).toBeUndefined();
  });

  it("starts over only from its own form, never from a plain link", async () => {
    const config = loadConfig({});
    let forgot = 0;
    const app = { ready: false, app: { slug: "ox-agent-x" }, forget: () => void (forgot += 1), installUrl: () => "https://github.com/apps/ox-agent-x/installations/new" } as unknown as GitHubApp;
    const viaGet = await connectRoute(new URL("http://localhost/connect/github/reset"), app, config, undefined, "GET");
    const forged = await connectRoute(new URL("http://localhost/connect/github/reset"), app, config, undefined, "POST", "state=forged");
    expect(viaGet?.location).toBe("/connect/github");
    expect(forged?.location).toBe("/connect/github");
    expect(forgot).toBe(0);
  });

  it("adds the installation's repositories and drops removed ones, keeping OX_REPOS", async () => {
    const config = loadConfig({ OX_REPOS: "me/site" });
    let names = ["me/dply", "me/ox"];
    const app = { ready: true, repositories: async () => names } as unknown as GitHubApp;
    await syncRepos(app, config);
    expect(Object.keys(config.repos).sort()).toEqual(["dply", "ox", "site"]);
    names = ["me/dply"];
    await syncRepos(app, config);
    expect(Object.keys(config.repos).sort()).toEqual(["dply", "site"]);
  });
});
