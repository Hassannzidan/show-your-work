# show-your-work

[![CI](https://github.com/Hassannzidan/show-your-work/actions/workflows/ci.yml/badge.svg)](https://github.com/Hassannzidan/show-your-work/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/Hassannzidan/show-your-work)](https://github.com/Hassannzidan/show-your-work/releases)

A Claude Code plugin that turns finished work into a short demo video and puts it in the pull request.

- **UI changes** are recorded from your real running app, before and after, with captions, a visible pointer and zoom.
- **Backend, data, performance and CI changes** become animated diagrams: where a request goes and where it used to stop, times before and after, two processes racing, who may do what, how tables changed.
- **Nothing is made up.** Each recording has to pass a check that the screen shows what the caption says, and each diagram names the test, log or run it came from.

![A demo made by the plugin: the intro, then the old and the new behaviour of a small app](docs/demo.gif)

## Install

In the Claude Code terminal, one line at a time:

```
/plugin marketplace add Hassannzidan/show-your-work
/plugin install show-your-work@show-your-work
```

Or from any other terminal, which also covers the Claude desktop app (Code tab) and VS Code on the same computer. Start a new session afterwards:

```
claude plugin marketplace add Hassannzidan/show-your-work
claude plugin install show-your-work@show-your-work
```

<details>
<summary>Without a marketplace, as a folder in your skills</summary>

Clone the whole repository, because the skills share its scripts, then start a new session:

```
git clone https://github.com/Hassannzidan/show-your-work ~/.claude/skills/show-your-work
```

Update it with `git -C ~/.claude/skills/show-your-work pull`. Use one way or the other, not both.
</details>

Then, once in each project:

```
/show-your-work:demo-setup
```

It checks your tools, finds how your app runs, and asks you to confirm.

## Use

```
/show-your-work:pr-demo 123
```

Leave the number out for the current branch. You can also just ask for a demo of your work. After you open a pull request with `gh`, Claude offers one, once; set `"offer": false` in the settings to stop that.

```
/show-your-work:whats-new-team
/show-your-work:whats-new-customer last month
```

One video and a short list of what you finished, the last 7 days unless you say otherwise. The team version covers merged work. The customer version covers only what reached production, in a customer's words. Both reuse the clips of your PR demos.

```
/show-your-work:intro
```

An animated opening made from your own logo, colours and tagline. The logo is cut into its pieces, which fly together, drop in or come out of a sweep of your colours. Claude describes the three styles, makes the one you choose, and asks which videos open with it. Made once, reused for free.

You see the scene list before anything is rendered, and the video before anything is published.

## What it needs

| Tool | Why |
|---|---|
| Node 22.19 or newer | runs the scripts |
| ffmpeg | encodes the video |
| Google Chrome | records your app, draws the scenes |
| [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0) | renders the video; setup installs a pinned version in `~/.cache/show-your-work`, about 130 MB |
| GitHub CLI, optional | reads pull requests and uploads the video. Without it, work comes from local git and the video stays on disk |

## What it keeps, and what leaves your machine

Settings, clips and videos live in `.show-your-work/` in your project. That folder ignores itself in git. Sign-in details for the demo account go in `.show-your-work/.env`, which you fill in yourself.

Recording and rendering run on your machine, with HyperFrames telemetry switched off. The video is uploaded to GitHub only when you say yes. Use made-up data: a video in a pull request is seen by everyone who can open it.

## Try it without a project

```
node examples/todo-app/serve.js
node scripts/record.js examples/todo-app/after.json after.mp4 --url http://localhost:4173
```

## Update or remove

```
claude plugin marketplace update show-your-work
claude plugin update show-your-work@show-your-work
claude plugin uninstall show-your-work
```

The video packages stay in `~/.cache/show-your-work` until you delete that folder.

## Licence

MIT. The video packages keep their own licences: HyperFrames is Apache-2.0, the Inter and Cairo fonts are OFL-1.1, and GSAP uses its free [standard licence](https://gsap.com/standard-license).
