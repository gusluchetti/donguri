import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serverVersion } from "./version";

/**
 * scripts/version.sh, run in a made-up repository: "origin" is a second repository beside it,
 * so origin/main is a real name and the script reads it as it does on the dev site.
 */
describe("scripts/version.sh", () => {
  let dir: string;
  let repo: string;

  const git = (args: string, at?: string) =>
    execFileSync("git", args.split(" "), {
      cwd: repo,
      encoding: "utf8",
      stdio: "pipe",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@example.com",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@example.com",
        ...(at ? { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } : {}),
      },
    }).trim();
  const commit = (at: string) => git("commit --quiet --allow-empty -m x", at);
  /** What a merged pull request leaves on main: one merge commit, its work behind it. */
  const mergePullRequest = (name: string, at: string) => {
    git(`switch --quiet -c ${name}`);
    commit(at);
    commit(at);
    git("switch --quiet main");
    git(`merge --quiet --no-ff -m merge ${name}`, at);
  };
  const push = () => git("push --quiet origin main");
  const version = () =>
    execFileSync("bash", [join(repo, "scripts/version.sh")], { encoding: "utf8", stdio: "pipe" })
      .trim()
      .replace(/\.[0-9a-f]{7}$/, ".<commit>");

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "donguri-version-"));
    repo = join(dir, "repo");
    mkdirSync(join(repo, "scripts"), { recursive: true });
    cpSync("scripts/version.sh", join(repo, "scripts/version.sh"));
    execFileSync("git", ["init", "--quiet", "--bare", join(dir, "origin.git")]);
    git("init --quiet --initial-branch=main");
    git(`remote add origin ${join(dir, "origin.git")}`);
    commit("2026-12-15T23:50:00-03:00");
    push();
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("ends in _0 for the first push of a day", () => {
    expect(version()).toBe("v2026-12-15_0");
    mergePullRequest("first", "2026-12-16T09:00:00-03:00");
    push();
    expect(version()).toBe("v2026-12-16_0");
  });

  it("counts a merged pull request as one push, whatever it held", () => {
    mergePullRequest("second", "2026-12-16T11:00:00-03:00");
    mergePullRequest("third", "2026-12-16T23:59:00-03:00");
    push();
    expect(version()).toBe("v2026-12-16_2");
  });

  it("takes the day from the clock of whoever merged", () => {
    // 01:30 in UTC is still the evening before in São Paulo.
    mergePullRequest("late", "2026-12-17T22:30:00-03:00");
    push();
    expect(version()).toBe("v2026-12-17_0");
  });

  it("names what a branch has on top of main", () => {
    git("switch --quiet -c dev-all");
    commit("2026-12-18T10:00:00-03:00");
    expect(version()).toBe("v2026-12-17_0+dev-all.<commit>");
  });

  it("still names the newest push a branch has once main has moved on", () => {
    git("switch --quiet main");
    mergePullRequest("fourth", "2026-12-18T12:00:00-03:00");
    push();
    expect(version()).toBe("v2026-12-18_0");
    git("switch --quiet dev-all");
    expect(version()).toBe("v2026-12-17_0+dev-all.<commit>");
    // A pull request merged into main after the dev branch took it changes nothing here.
    git("merge --quiet --no-ff -m merge main", "2026-12-18T13:00:00-03:00");
    expect(version()).toBe("v2026-12-18_0+dev-all.<commit>");
  });

  it("refuses a shallow clone, which cannot count the day", () => {
    const shallow = join(dir, "shallow");
    execFileSync(
      "git",
      ["clone", "--quiet", "--depth", "1", `file://${join(dir, "origin.git")}`, shallow],
      {
        stdio: "pipe",
      },
    );
    mkdirSync(join(shallow, "scripts"), { recursive: true });
    cpSync("scripts/version.sh", join(shallow, "scripts/version.sh"));
    expect(() =>
      execFileSync("bash", [join(shallow, "scripts/version.sh")], { stdio: "pipe" }),
    ).toThrow(/shallow/);
  });
});

describe("serverVersion", () => {
  // CI's test job has a shallow clone, where the script refuses and the answer is "unversioned".
  it("asks git while developing, and says so when git cannot tell", async () => {
    expect(await serverVersion()).toMatch(/^(v\d{4}-\d{2}-\d{2}_\d+(\+.+)?|unversioned)$/);
  });
});
