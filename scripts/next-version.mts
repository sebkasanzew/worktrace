import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

type BumpMode = "auto" | "patch" | "minor" | "major";

const bumpArg = (process.argv[2] ?? "auto") as BumpMode;
if (!["auto", "patch", "minor", "major"].includes(bumpArg)) {
  console.error("Usage: node scripts/next-version.mts [auto|patch|minor|major]");
  process.exit(1);
}

const packageJsonPath = path.join(projectRoot, "package.json");
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8")) as {
  version: string;
};
const currentVersion = packageJson.version;

const versionMatch = /^(\d+)\.(\d+)\.(\d+)$/.exec(currentVersion);
if (!versionMatch) {
  console.error(`Invalid current version in package.json: ${currentVersion}`);
  process.exit(1);
}

const major = Number(versionMatch[1]);
const minor = Number(versionMatch[2]);
const patch = Number(versionMatch[3]);

function writeOutput(key: string, value: string): void {
  const githubOutput = process.env.GITHUB_OUTPUT;
  if (githubOutput) {
    fs.appendFileSync(githubOutput, `${key}=${value}\n`);
  }
  console.log(`${key}=${value}`);
}

let lastTag = "";
try {
  lastTag = execFileSync(
    "git",
    ["describe", "--tags", "--abbrev=0", "--match", "v*"],
    { cwd: projectRoot, encoding: "utf-8" },
  ).trim();
} catch {
  lastTag = "";
}

const range = lastTag ? `${lastTag}..HEAD` : "HEAD";
const rawLog = execFileSync(
  "git",
  ["log", range, "--format=%s%x1f%b%x1e"],
  { cwd: projectRoot, encoding: "utf-8" },
).trim();

const commits = rawLog
  ? rawLog
      .split("\x1e")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const [subject = "", body = ""] = entry.split("\x1f");
        return { subject: subject.trim(), body: body.trim() };
      })
  : [];

const nonReleasablePattern = /^(docs(\([^)]+\))?:|chore\(release\):)/;
const releasableCommits = commits.filter(
  ({ subject }) => !nonReleasablePattern.test(subject),
);

if (bumpArg === "auto" && releasableCommits.length === 0) {
  console.log(`No releasable commits since ${lastTag || "start of history"}.`);
  writeOutput("should_release", "false");
  writeOutput("next_version", currentVersion);
  process.exit(0);
}

let resolvedBump: Exclude<BumpMode, "auto">;
if (bumpArg !== "auto") {
  resolvedBump = bumpArg;
} else {
  const hasBreaking = releasableCommits.some(
    ({ subject, body }) =>
      /^[a-z]+(\([^)]+\))?!:/.test(subject) || body.includes("BREAKING CHANGE"),
  );
  const hasFeat = releasableCommits.some(({ subject }) =>
    /^feat(\([^)]+\))?:/.test(subject),
  );

  if (hasBreaking) {
    resolvedBump = major >= 1 ? "major" : "minor";
  } else if (hasFeat) {
    resolvedBump = "minor";
  } else {
    resolvedBump = "patch";
  }
}

let nextVersion: string;
if (resolvedBump === "major") {
  nextVersion = `${major + 1}.0.0`;
} else if (resolvedBump === "minor") {
  nextVersion = `${major}.${minor + 1}.0`;
} else {
  nextVersion = `${major}.${minor}.${patch + 1}`;
}

writeOutput("should_release", "true");
writeOutput("next_version", nextVersion);
writeOutput("bump_type", resolvedBump);
writeOutput("last_tag", lastTag);
