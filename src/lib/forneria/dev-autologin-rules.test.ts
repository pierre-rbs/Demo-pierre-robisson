import { describe, expect, it } from "vitest";
import { devAutoLoginRefusal, type DevAutoLoginEnv } from "./dev-autologin-rules";

const local: DevAutoLoginEnv = {
  NODE_ENV: "development",
  NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54331",
  DEV_AUTOLOGIN_EMAIL: "admin@exemple.fr",
};

describe("devAutoLoginRefusal", () => {
  it("s'ouvre seulement quand tout est local", () => {
    expect(devAutoLoginRefusal(local, "localhost:3100")).toBeNull();
    expect(devAutoLoginRefusal({ ...local, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54331" }, "127.0.0.1:3100")).toBeNull();
    expect(devAutoLoginRefusal(local, "[::1]:3100")).toBeNull();
  });

  it("refuse tout build de prod, même lancé en local", () => {
    expect(devAutoLoginRefusal({ ...local, NODE_ENV: "production" }, "localhost:3100")).not.toBeNull();
    expect(devAutoLoginRefusal({ ...local, NODE_ENV: "test" }, "localhost:3100")).not.toBeNull();
    expect(devAutoLoginRefusal({ ...local, NODE_ENV: undefined }, "localhost:3100")).not.toBeNull();
  });

  it("refuse sur Vercel, preview comprise", () => {
    expect(devAutoLoginRefusal({ ...local, VERCEL: "1" }, "localhost:3100")).not.toBeNull();
    expect(devAutoLoginRefusal({ ...local, VERCEL_ENV: "preview" }, "localhost:3100")).not.toBeNull();
  });

  it("refuse une base Supabase qui n'est pas sur la machine", () => {
    expect(devAutoLoginRefusal({ ...local, NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co" }, "localhost:3100")).not.toBeNull();
    expect(devAutoLoginRefusal({ ...local, NEXT_PUBLIC_SUPABASE_URL: "http://localhost.evil.com:54331" }, "localhost:3100")).not.toBeNull();
    expect(devAutoLoginRefusal({ ...local, NEXT_PUBLIC_SUPABASE_URL: undefined }, "localhost:3100")).not.toBeNull();
    expect(devAutoLoginRefusal({ ...local, NEXT_PUBLIC_SUPABASE_URL: "pas une url" }, "localhost:3100")).not.toBeNull();
  });

  it("refuse une requête venue du réseau ou d'un autre nom d'hôte", () => {
    expect(devAutoLoginRefusal(local, "192.168.1.20:3100")).not.toBeNull();
    expect(devAutoLoginRefusal(local, "forneria.fr")).not.toBeNull();
    expect(devAutoLoginRefusal(local, "localhost.evil.com:3100")).not.toBeNull();
    expect(devAutoLoginRefusal(local, "evil.localhost:3100")).not.toBeNull();
    expect(devAutoLoginRefusal(local, null)).not.toBeNull();
  });

  it("reste fermée sans activation explicite dans .env.local", () => {
    expect(devAutoLoginRefusal({ ...local, DEV_AUTOLOGIN_EMAIL: undefined }, "localhost:3100")).not.toBeNull();
    expect(devAutoLoginRefusal({ ...local, DEV_AUTOLOGIN_EMAIL: "  " }, "localhost:3100")).not.toBeNull();
  });
});
