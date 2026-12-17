# Twine Collaboration

An unofficial collaboration extension for [Twine](https://twinery.org/), based on the actual [Twine 2.12.1 desktop application](https://github.com/klembot/twinejs/tree/2.12.1). It adds shared editing, presence, comments, chat, invitations, and checkpoints to Twine's story map and passage editor.

The original Twine project is [klembot/twinejs](https://github.com/klembot/twinejs), created by Chris Klimas and maintained by its contributors. This project is independently maintained and is not an official Twine release. It is not affiliated with Lucidchart.

No example story, personal server, account, invitation, or deployment credential is included. A new installation starts with an empty library.

## Status and platform support

| Edition | Status | How it stores stories |
| --- | --- | --- |
| Windows desktop | Built locally against Twine 2.12.1 and covered by local collaboration tests | Separate Documents/Twine Collaboration/Stories and Backups folders |
| Browser | Standalone HTML built from the same patched renderer, with creation and invitation controls | Browser storage and downloaded HTML exports |
| macOS desktop | Experimental port requiring testing on a Mac | Separate desktop library and application profile |

The project implements the collaboration features described below. It does not provide complete Lucidchart feature parity, enterprise identity, email accounts, or end-to-end encryption. The Mac desktop build has not been validated on Mac hardware. Browser users on Mac can use the browser edition.

## Features

- Twine's real story map, passage editor, links, tags, story JavaScript and stylesheets.
- Standard Twine HTML import and publication, with the story formats supplied by Twine 2.12.1.
- Shared passage text, passage movement, story settings, script and stylesheet updates.
- Concurrent text editing with Yjs, reconnect, locally cached updates, and per-session selective undo.
- Collaborator avatars, cursors, selected passages, location tracking, following and presentation invitations.
- Persistent chat, cursor chat, passage comments, quoted text, replies, assignments, mentions and resolution.
- Private bearer invitations with viewer, commenter, editor and manager roles.
- Owner-controlled permission changes, revocation and ownership transfer.
- Automatic and named checkpoints, version comparison, shared restoration, and recovery into a separate local story.
- HTML source inspection, including viewing an original file without importing or republishing it.
- A Server settings panel for configuring a personal deployment. Local testing must be explicitly selected.
- Internet collaboration through Cloudflare Workers and SQLite-backed Durable Objects.

## Requirements

For building and deploying, install [Node.js](https://nodejs.org/) 22 or newer. Download and install the official [Twine 2.12.1 release](https://github.com/klembot/twinejs/releases/tag/2.12.1). The overlay deliberately stops if the upstream version or integration anchors differ.

Download this repository as a ZIP and extract it, or clone it with Git. Open a terminal in the extracted repository.

```sh
npm install
npm test
```

The local collaboration tests use vendored dependencies and can run without npm install. npm install supplies the browser bundler and deployment CLI. Package versions are pinned directly in package.json. There is currently no committed dependency lockfile.

## Windows desktop

Twine is expected under your user profile at AppData/Local/Programs/Twine. For another installation location, set TWINE_HOME to the folder containing Twine.exe.

```powershell
# Only needed for a nonstandard installation
$env:TWINE_HOME = 'D:\Applications\Twine'
npm run build
```

With a standard installation, run npm run build directly.

Open Start Twine.cmd or runtime/Twine Collaboration.exe. Keep the runtime folder together. The builder copies the original installation and patches that copy. It does not overwrite your installed vanilla Twine.

Close the app before rebuilding. Builds use the exact Twine 2.12.1 renderer and main-process integration anchors.

The app keeps its profile under your operating system's application-data directory in Twine Collaboration/Main. The optional second local window uses a separate Guest profile.

## Browser edition

For a ready-to-open copy, download [Twine-Collaboration.html](downloads/Twine-Collaboration.html) using GitHub's Download raw file control. Open the downloaded file in your browser. Configure Server to create shares, or use Join story to enter an existing room.

First build the desktop overlay, then run the browser builder.

```sh
npm run build
npm run build:browser
```

Open dist/Twine-Collaboration.html in a current browser with JavaScript enabled. This file contains the renderer, fonts, translations, collaboration code and bundled story formats. It contains no stories or deployment secrets.

On a Mac, a locally built macOS overlay can also supply the archive.

```sh
TWINE_ASAR="$HOME/Applications/Twine Collaboration.app/Contents/Resources/app.asar" npm run build:browser
```

You can give the generated HTML file to collaborators or serve it over HTTPS as a static file. Joining needs only an invitation. Creating new shared stories also requires server configuration.

Browser storage is tied to the browser, its profile and the file/origin. Private browsing, clearing website data, moving the file, or restrictions on local-file storage can affect persistence. Regularly use Twine's Build menu to publish an HTML backup. The browser edition cannot automatically write the desktop's native library folder. If persistent browser storage is unavailable, local caching falls back to memory for that session.

The HTML panel can inspect an original file's source without altering it. To play an original file with relative media, open that file directly from its folder in your browser. Native desktop file-opening controls are replaced by browser file selection and export.

## macOS desktop experimental build

Install Twine 2.12.1 at /Applications/Twine.app and Node.js 22 or newer. From this repository run the following.

```sh
npm run build:mac
```

The output defaults to ~/Applications/Twine Collaboration.app. You may set TWINE_HOME to another Twine.app path and TWINE_OUTPUT to a new destination. The builder refuses to overwrite an existing destination.

The build command patches the application copy but does not sign it. Install macOS.command additionally attempts ad-hoc signing and verification. Make it executable with chmod +x "Install macOS.command" before running it from Terminal.

Apple signing, notarization, application-integrity validation and launch behavior still require Mac testing. Builds with ElectronAsarIntegrity currently require further signing support. This repository does not supply a notarized DMG. Do not distribute the experimental result as a validated macOS release.

## Set up your own Cloudflare service

Only the service owner needs a Cloudflare account and the repository. Collaborators can join from other networks without running a local server or configuring a router.

1. Create or sign in to your account at [Cloudflare](https://dash.cloudflare.com/).
2. Verify your email if Cloudflare requests it. In Workers & Pages, confirm the account uses Workers Free if your goal is zero billing. Do not enable a paid plan just to use this project.
3. Choose a workers.dev subdomain if prompted. You do not need to buy a domain.
4. Run npm install in the repository, then authorize Wrangler.

```sh
npx wrangler login
```

5. Deploy the service.

```sh
npm run deploy
```

The script deploys a randomly named Worker, binds a SQLite-backed Durable Object namespace through wrangler.jsonc, generates a cryptographically random room creation key, and sets it as the CREATE_KEY secret. On a later deployment it reuses the name and key in your local connection.json. It does not create a sample story.

The generated connection.json is private and ignored by Git. It contains base, key and name. The base value is the HTTPS workers.dev address. The key allows creation of new shared stories. It is not a Cloudflare account token.

6. Open Twine Collaboration and choose Server in the collaboration toolbar. Copy base into Server address and key into Room creation key, then choose Save server. Desktop installations also support connection.json beside the runtime folder, but explicit settings saved through Server take precedence.
7. Open or create a local story. Choose Share, confirm the server address, then Start sharing. Wait until the status says Live.
8. Choose Share again, select Can edit, create a named invitation and copy the complete link. Give that invitation to your collaborator.

The creator's computer can close the app after synchronization. The Cloudflare service stores the shared room independently.

### Collaborators

Open the app's library, choose Join story, enter a display name and paste the entire invitation, including everything after the # character. Join from the library rather than while editing another local story.

Collaborators do not need a Cloudflare account or the room creation key to join an existing story.

Someone who should create their own shared stories can deploy a separate service, or the service owner can privately give them the base and key to save under Server. A creation key grants creation rights across that deployment. There are currently no separately revocable per-person creation keys. Rotating it affects every creator using that key. It does not replace the invitation needed to enter an existing room.

Never include connection.json, browser profiles, cached invitations or an owner's private link in a public distribution.

### Costs and quotas

The software has no license fee. Cloudflare Workers Free supports SQLite-backed Durable Objects. It can run at no Cloudflare charge while the account remains on the Free plan and usage stays within its quotas. Availability and quotas are Cloudflare's policies and can change. No unlimited-service guarantee is made.

Workers Free currently includes 100,000 Worker requests per day. Durable Objects have separate request, compute and storage quotas. Exceeding free Durable Object limits can cause operations to fail, and daily free limits reset at 00:00 UTC. Monitor usage in the dashboard.

Read the official [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), and [Wrangler commands](https://developers.cloudflare.com/workers/wrangler/commands/) before deploying. This project does not switch your account plan, enable payment methods, purchase a domain, or set spending controls.

### Verify and maintain a deployment

To validate the Worker bundle without deploying it, run the following.

```sh
node deploy.cjs --check
```

For an optional live two-client connectivity check, run the following.

```sh
npm run verify:remote
```

That explicit test creates a small isolated test room in your deployment. It never imports a story from your library. The default deploy command performs no story creation.

Keep connection.json in private storage so updates target the same deployment. Run npm run deploy again to publish server changes. Replacing the Worker name creates a different service and does not move existing rooms.

To rotate a creation key, generate a new random value, set CREATE_KEY with npx wrangler secret put CREATE_KEY --name YOUR_WORKER_NAME, update the private connection.json, and update each creator's Server settings. Existing invitation credentials remain independent.

Before retiring the service, export all needed stories. Removing the Worker or its Durable Object namespace can make shared data unavailable. Deleting a local story does not delete its cloud room.

## Local testing

The desktop Server panel has Use local testing. Its loopback address is http://127.0.0.1:8797. Start sharing a story and use Open local guest window for another profile.

You can separately run npm run local to start the development server. It binds only to loopback. Local invitation links work only on that computer. The browser edition requires an HTTPS service for shared-story creation.

To move a local room online, export a backup, choose Share then Disconnect, configure the Cloudflare service under Server, and start sharing the retained local story. A new cloud room is created. Old invitations, local conversations and checkpoints do not migrate.

## Twine compatibility and HTML

Import existing stories through Twine's Library menu. Publish stories through its Build menu. The output is standard Twine HTML that vanilla Twine can import and play.

Collaboration roles, invitations, comments, chat and history are stored separately from story HTML. They do not become passages or macros. The shared script and stylesheet remain normal Twine fields.

The desktop's HTML panel can read the exact saved library file or an untouched original file. View current build publishes the current in-memory story through Twine's normal story-format writer.

Do not let vanilla Twine and this application write the same library directory simultaneously. Copy external media with the same relative directory layout. Install custom story formats on each device. Import and republish can normalize HTML, so retain an original file when its exact markup matters.

## Synchronization and permissions

A story synchronizes while it is open. Wait for Live before closing. Saving means an update is awaiting acknowledgement. Locally cached offline updates merge after reconnect if the user still has edit permission.

Concurrent text edits merge. Concurrent edits to one metadata field may resolve to one value. Deleting a passage takes precedence over concurrent typing. Undo affects the current user's local edit history in the current session.

Viewer can read, commenter can discuss, editor can edit, and manager can edit and create most invitations. Owners control access changes, ownership transfer and manager invitations. Anyone holding an invitation receives its permissions. Display names are self-reported. Revocation prevents future service access but cannot erase copies already downloaded.

History keeps up to 30 checkpoints. A change after five minutes triggers an automatic checkpoint. Make a named checkpoint before a major revision. Restoring changes the shared story for all connected editors.

## Security and storage limits

Only collaborate with trusted people and install trusted story formats. Playing a story may execute its JavaScript. HTTPS encrypts transport, while the service stores readable story content. End-to-end encryption is not implemented.

The deployment accepts at most 100 active invitations per room, 400 discussion entries, 30 snapshots and a 6,000,000-character encoded document. Media is referenced by story content, not uploaded as shared files. Cloudflare quotas apply to the whole account.

Room creation requires a secret. The public service has no account registration, email verification, abuse dashboard, access audit export or automatic media hosting. Monitor a deployment before opening it to a large group.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| A link uses 127.0.0.1 | That room was created in local testing. Disconnect it, save your cloud settings, and create a new share. |
| No cloud address appears | Open Server and save the deployment address. Restart an older app after changing connection.json. |
| Invitation unavailable | Paste the full link. Ask the owner to check revocation and permissions. |
| A creator cannot start sharing | Check base and key against the deployment. The Worker secret must match. Joining permissions alone do not allow creation. |
| Offline or reconnecting | Check network availability, the deployment address and Cloudflare quotas. Keep the local copy and export a backup. |
| The builder rejects Twine | Install exactly 2.12.1. Updating integration anchors needs source review. |
| Mac launch or signing fails | The native Mac build is experimental. Record the error and use the browser edition while investigating. |
| Browser stories disappear | Use the same browser/profile/file origin and restore an exported HTML backup. |

## Development and validation

The builder applies checked, version-specific patches to Twine's renderer, main process and preload bridge, then writes a separate ASAR. Browser builds embed that patched renderer with browser storage and file-selection adapters.

| Location | Purpose |
| --- | --- |
| build.cjs | Windows desktop overlay |
| scripts/build-mac.cjs | Experimental macOS overlay |
| scripts/build-browser.cjs | Standalone browser generator |
| client/model.js | Yjs representation and merge operations |
| client/session.js | WebSocket sessions, caching and reconnect |
| client/app.js and client/ui.css | Collaboration controls and editor integration |
| server/room.js | Permissions, invitations, discussion and history |
| server/worker.js | Cloudflare Worker and hibernating Durable Objects |
| server/local.mjs | Loopback development server |
| test | Synthetic protocol and synchronization tests |

Run npm test before publishing source changes. CI runs protocol tests on Windows, Linux and macOS. Those tests do not establish that the native macOS application launches. Renderer and signing validation require the relevant desktop platform.

## Credits and license

This project is licensed under GPL-3.0-only. See LICENSE. The original [Twine source at 2.12.1](https://github.com/klembot/twinejs/tree/2.12.1) and [Twine repository](https://github.com/klembot/twinejs) contain the upstream application and attribution.

Changes include collaboration state hooks, native IPC bridges, separate storage, serialized HTML writes, the sharing UI, browser packaging and the synchronization service.

Vendored dependencies retain their licenses and notices.

- [Yjs 13.6.27](https://github.com/yjs/yjs/tree/v13.6.27), MIT.
- [lib0 0.2.114](https://github.com/dmonad/lib0/tree/v0.2.114), MIT.
- [ws 8.18.3](https://github.com/websockets/ws/tree/8.18.3), MIT.

Twine's bundled story formats and Electron/Chromium components have their own notices and licenses. Keep those when distributing a built application. Provide this modification source and the corresponding upstream source when distributing binaries. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
