# pi-roam-vibe-acp

[![Test](https://github.com/andornaut/pi-roam-vibe-acp/actions/workflows/test.yml/badge.svg?branch=main&event=push)](https://github.com/andornaut/pi-roam-vibe-acp/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/license/MIT)

Use [Mistral Vibe](https://docs.mistral.ai/vibe/code/cli)'s models in Pi Roam. Requests go through Vibe's own `vibe-acp` program over the [Agent Client Protocol](https://agentclientprotocol.com/), signed in as you are in Vibe.

## Features

- Adds a **Mistral Vibe** provider to the model picker, beside the built-in Mistral provider, which uses an API key.
- Reads the model list, thinking levels and context sizes from the installed Vibe.
- Runs every tool call in Pi Roam, with Pi Roam's tools, approvals and transcript. Vibe's own tools are off unless you turn them on.
- Keeps one Vibe session per conversation, so later turns send only what is new. A Vibe session unused for 15 minutes, or the time you set, is closed, and the next turn opens another with the whole conversation.

## Requirements

- Pi Roam `^1.11.0`
- Mistral Vibe on the machine that runs Pi Roam, with `vibe-acp`. Tested with version `3.2.7`
- A Vibe sign-in for the account that runs Pi Roam: run `vibe --setup` once
- Node.js `26.15.1` or later for development

## Installation

With Pi Roam running, install the plugin from this repository. The command asks for confirmation; noninteractive use requires `--yes`:

```bash
pi-roam plugin install git:github.com/andornaut/pi-roam-vibe-acp
```

Restart Pi Roam if the Plugins page requests it. A foreground server started with `pi-roam server` must be restarted by its operator.

### Upgrading from `andornaut.vibe`

The plugin identity changed, so existing installations need a one-time store migration to keep their provider IDs and settings. Run these commands from a checkout of this repository, adjusting the Pi's paths if it is not the default one. The backup path must be new; the backup contains Pi data and must be kept private.

```bash
pi-roam plugin off andornaut.vibe
pi-roam stop
node docs/migrate-to-pi-roam-vibe-acp.ts \
  --backup ~/.local/state/pi/pis/default/pre-pi-roam-vibe-acp.sqlite \
  ~/.local/share/pi/pis/default/server/store.sqlite
pi-roam start
pi-roam plugin install git:github.com/andornaut/pi-roam-vibe-acp --yes
pi-roam plugin remove git:github.com/andornaut/pi-roam-vibe
```

Migrate before installing the renamed plugin; installing it first seeds a second provider. The migration requires Node.js 26, makes a consistent backup before writing, and refuses conflicting old and new data or provider things. It preserves provider thing IDs, settings and prompt-cache documents. It does not rewrite transcript or revision history. After starting Pi, confirm that `andornaut.pi-roam-vibe-acp` is loaded and the existing **Mistral Vibe** provider still has its settings.

## Configuration

Open **Settings** on the **Mistral Vibe** provider, or the same form in [Installation Settings](https://github.com/andornaut/pi-roam-installation-settings). The settings apply to the whole Pi, and only an Admin can change them. A change applies from each conversation's next message.

| Setting                         | Default | Meaning                                                                                  |
| ------------------------------- | ------- | ---------------------------------------------------------------------------------------- |
| Vibe's own tools                | Off     | Lets Vibe use its own file and shell tools beside Pi Roam's                              |
| Auto approval                   | Off     | Approves Vibe's requests to use its own tools without asking. When off, they are refused |
| vibe-acp path                   | Blank   | Full path of the program to start. Blank finds it automatically                          |
| Close unused sessions (minutes) | 15      | How long an unused Vibe session stays open, from 1 to 1440                               |

Auto approval has no effect while Vibe's own tools are off, because Pi Roam's tools never ask.

With a blank path, the plugin uses `VIBE_ACP_BIN` from the server's environment, then `~/.local/bin/vibe-acp` if it exists, then `vibe-acp` on the server's `PATH`.

The model list is read when Pi Roam starts and when the path changes. The last list is stored and offered until Vibe answers. After a Vibe upgrade, refresh it in the same form.

## Usage

Choose a model under **Mistral Vibe** in the model picker.

## Privacy and safety

Prompts, tool definitions and tool results go to `vibe-acp`, which sends them to the services behind its models. Vibe signs in for itself, and Pi Roam's own credential store holds nothing for it.

Each `vibe-acp` process gets a private temporary copy of Vibe's settings and sign-in files, so your Vibe settings stay as they are. A sign-in that Vibe renews is copied back, and the temporary folder is deleted when the process ends. Conversations are logged in Vibe's own session folder.

Vibe reaches Pi Roam's tools through a server on `127.0.0.1` that requires a token made for each session.

With **Vibe's own tools** on, Vibe can also read files and run commands as the machine's Pi Roam user. Pi Roam does not show, log or check those actions, and with **Auto approval** on nobody is asked. Without it, Vibe still runs what its own rules allow without a request.

Everyone who may use the provider uses the Vibe account of the machine's Pi Roam user.

## Limitations

- Vibe's own tools run on the Pi Roam machine and start in an empty temporary folder, not in the project folder or on another machine that the session works on.
- When `vibe-acp` crashes, is killed or stops answering, Pi Roam retries the turn. The retry can repeat commands that Vibe had already run.
- Vibe's own subagents and background processes are always off. Vibe would wait for input that Pi Roam delivers only after the turn.
- Images are sent only when Vibe and the selected model explicitly support them; other images remain text placeholders.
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
