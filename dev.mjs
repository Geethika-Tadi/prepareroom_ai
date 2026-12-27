import { spawn } from "node:child_process";

const isProd = process.argv.includes("--prod");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function launch(name, cwd, args) {
  const cmdStr = `${npmCmd} ${args.join(" ")}`;
  const child = isWin
    ? spawn(cmdStr, { cwd, shell: true, stdio: ["inherit", "pipe", "pipe"] })
    : spawn(npmCmd, args, { cwd, stdio: ["inherit", "pipe", "pipe"] });

  const prefix = (stream, isErr) => {
    stream.on("data", (chunk) => {
      const lines = chunk.toString().split(/\r?\n/);
      for (const line of lines) {
        if (line.trim()) (isErr ? console.error : console.log)(`[${name}] ${line}`);
      }
    });
  };
  prefix(child.stdout, false);
  prefix(child.stderr, true);
  return child;
}

const api = launch("API", "server", [isProd ? "start" : "run", isProd ? undefined : "dev"].filter(Boolean));
const web = launch("WEB", "client", ["run", isProd ? "preview" : "dev"]);

function shutdown() {
  api.kill("SIGINT");
  web.kill("SIGINT");
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
