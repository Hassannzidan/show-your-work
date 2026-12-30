# Security

Please report a vulnerability privately: on this repository, open **Security**, then **Report a vulnerability**. Only the latest release gets fixes.

The plugin runs on your machine. It starts a headless Chrome and `ffmpeg`, reads your repository through `git` and `gh`, and uploads a video to GitHub only after you say yes. The demo account's sign-in details stay in `.show-your-work/.env`, which git ignores.
