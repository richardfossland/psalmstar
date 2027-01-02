import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./src/index.ts",
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        // Kort frist (1 s), så stenging kan testes uten å vente i ti minutter. Ikke kortere: på en treg
        // CI-maskin rakk ikke verten å koble til før rommet ble stengt.
        bindings: { HOST_GRACE_MS_OVERRIDE: "1000", DEAD_AFTER_MS_OVERRIDE: "1000", UNJOINED_MS_OVERRIDE: "600" },
        // De ekte grensene fra wrangler.jsonc ville stoppet testene (alle kommer fra samme «IP»).
        // Ratebegrensningen testes i hardening.test.ts med falske bindinger.
        ratelimits: {
          RL_ROOMS: { namespace_id: "1001", simple: { limit: 1_000_000, period: 60 } },
          RL_JOIN: { namespace_id: "1002", simple: { limit: 1_000_000, period: 60 } },
        },
      },
    }),
  ],
  test: { include: ["test/**/*.test.ts"] },
});
