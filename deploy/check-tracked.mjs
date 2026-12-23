import { execFileSync, spawnSync } from "node:child_process";
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
const paths = git("ls-files", "-z").split("\0").filter(Boolean);
const sensitive =
  /(^|\/)(benchmark_data|backups|secrets)(\/|$)|(^|\/)\.env(?:\.|$)|\.(?:env|pem|key|p12|pfx|age|pdf|csv|xlsx|sqlite|truth\.json)$/i;
const blocked = paths.some(
  (name) =>
    ![".env.example", ".env.production.example"].includes(name) &&
    sensitive.test(name),
);
const secret =
  /(?:sk_(?:live|test)_|whsec_|sk-(?:proj-)?|re_)[A-Za-z0-9_-]{22,}|(?:ghp_|github_pat_)[a-zA-Z0-9_]{20,}|-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|AGE-SECRET-KEY-1[A-Z0-9]{20,}|[0-9]{7,}:[a-zA-Z0-9_-]{30,}/;
const scan = spawnSync(
  "git",
  [
    "grep",
    "--cached",
    "-I",
    "-q",
    "-E",
    secret.source.replaceAll("(?:", "("),
    "--",
    ".",
    ":!web/pnpm-lock.yaml",
  ],
  { stdio: "ignore" },
);
if (blocked || scan.status !== 1) {
  console.error("Blocked sensitive file or credential in Git index");
  process.exit(1);
}
