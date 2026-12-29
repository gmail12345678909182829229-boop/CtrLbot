# CtrLbot

Use your own Discord bot like an account: read and write messages, talk in voice channels and run your servers. On Windows, or in the browser.

**[ctrl-client.cloud](https://ctrl-client.cloud)** · [Download for Windows](https://ctrl-client.cloud/CtrLbot-Setup.exe) · [Open in the browser](https://ctrl-client.cloud/app/)

- Messages, replies, reactions, threads, embeds, polls, voice messages, attachments
- Voice channels with your real voice, end-to-end encrypted when Discord allows it
- Servers: channels, roles, permissions, members, tickets, giveaways, commands
- 29 optional plugins: deleted messages, edited messages, reminders, translation…
- Liquid glass interface, themes, your own background
- French and English

CtrLbot only works with **bot tokens**, made in the [Discord Developer Portal](https://discord.com/developers/applications). It is an independent project, neither affiliated with nor endorsed by Discord.

## Privacy

There is no CtrLbot account and no tracking. Your token stays on your device. The Windows app talks to Discord directly. In the browser, Discord refuses direct calls from a page, so they go through a small relay (`public/api.php`) which records nothing.

The Windows app connects to Discord, and to ctrl-client.cloud to learn about new versions. It installs for the current user only, without administrator rights, and is removed from the settings of Windows.

## Code signing policy

Releases are not signed yet. We are asking [SignPath Foundation](https://signpath.org) for a free certificate. Every push is built by [GitHub Actions](.github/workflows/build.yml).

- Committers, reviewers and approvers: the [owner of this repository](../../)
- This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it, apart from the two connections described under [Privacy](#privacy).

## Build

You need [Node.js](https://nodejs.org) 24 or newer. For the Windows app, also [Rust](https://rustup.rs) and the Visual Studio Build Tools (Desktop development with C++).

```
npm install
npm run mock        # a fake Discord, token: mock-token
npm run dev:mock    # the interface, against that fake Discord
npm run build       # the site, in dist/
npm run app         # the Windows app and its installer, in installateur/
```

[GUIDE.md](GUIDE.md) says more, in French: where to change what, and how to host your own copy.

## Licence

[GNU GPL version 3](LICENSE) or later. Components by other authors keep their own licence: see [NOTICES.txt](public/NOTICES.txt). The CtrLbot name and logo are not part of the licence: a changed copy must use another name.
