# Mistral Vibe

[![Test](https://github.com/andornaut/pi-roam-vibe/actions/workflows/test.yml/badge.svg?branch=main&event=push)](https://github.com/andornaut/pi-roam-vibe/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/license/MIT)

Use [Mistral Vibe](https://docs.mistral.ai/vibe/code/cli)'s models in Pi Roam. Requests go through Vibe's own `vibe-acp` program over the [Agent Client Protocol](https://agentclientprotocol.com/), signed in as you are in Vibe.

## Features

- Adds a **Mistral Vibe** provider to the model picker, beside the built-in Mistral provider, which uses an API key.
- Reads the model list, thinking levels and context sizes from the installed Vibe.
- Runs every tool call in Pi Roam, with Pi Roam's tools, approvals and transcript. Vibe's own tools are turned off.
- Keeps one Vibe session per conversation, so later turns send only what is new. A Vibe session unused for 15 minutes is closed, and the next turn opens another with the whole conversation.

## Requirements

- Pi Roam `^1.11.0`
- Mistral Vibe on the machine that runs Pi Roam, with `vibe-acp`. Tested with version `3.2.7`
- A Vibe sign-in for the account that runs Pi Roam: run `vibe --setup` once
- Node.js `26.15.1` or later for development

## Installation

With Pi Roam running, install the plugin from this repository. The command asks for confirmation; noninteractive use requires `--yes`:

```bash
pi-roam plugin install git:github.com/andornaut/pi-roam-vibe
```

Restart Pi Roam if the Plugins page requests it. A foreground server started with `pi-roam server` must be restarted by its operator.

## Configuration

The plugin starts `~/.local/bin/vibe-acp` if it exists, and otherwise looks for `vibe-acp` on the `PATH` of the Pi Roam server. Set `VIBE_ACP_BIN` in the server's environment to use another file.

The model list is read when Pi Roam starts. After a Vibe upgrade, choose **Refresh models** on the provider.

## Usage

Choose a model under **Mistral Vibe** in the model picker.

## Privacy and safety

Prompts, tool definitions and tool results go to `vibe-acp`, which sends them to the services behind its models. Vibe signs in for itself, and Pi Roam's own credential store holds nothing for it.

Each `vibe-acp` process gets a private temporary copy of Vibe's settings and sign-in files, so your Vibe settings stay as they are. A sign-in that Vibe renews is copied back, and the temporary folder is deleted when the process ends. Conversations are logged in Vibe's own session folder.

Vibe reaches Pi Roam's tools through a server on `127.0.0.1` that requires a token made for each session. Requests to use a Vibe tool are denied.

Everyone who may use the provider uses the Vibe account of the machine's Pi Roam user.

## Limitations

- Images are not sent to the model.
- A turn starts a few seconds later when it opens a new Vibe session.
- Token counts show the size of the conversation, not what Vibe charges.
- Vibe adds its own instructions to those of Pi Roam.

## Developing

Requires Node.js `26.15.1` or later, Make, Bash, Git, GNU coreutils/findutils and Docker. CI uses Docker `29.10.2`. Container checks follow the [container check contract](./docs/container-checks.md).

```bash
make check  # Static checks, all tests, markdownlint, ShellCheck and package dry run
make lint   # Static checks, markdownlint and ShellCheck
make test   # Unit and browser tests
make build  # Package dry run
```

For host-side checks without containers:

```bash
npm install --ignore-scripts
npx husky
npm run format
npm run check
npm test
npm run test:page
```

The Vibe client is [our fork](https://github.com/andornaut/pi-vibe-acp) of `pi-vibe-acp`, pinned to a commit in `package.json`.

## License

[MIT](./LICENSE)
