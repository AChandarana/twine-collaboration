# Third-party notices

Twine Collaboration modifies Twine 2.12.1, created by Chris Klimas and contributors.

Upstream source and license are available at https://github.com/klembot/twinejs/tree/2.12.1.
This repository contains the modification source under GPL-3.0-only and its full license in LICENSE.

The overlay requires the separately installed official Twine application. Its original source is not vendored here. The build retains the upstream runtime, bundled formats, dependencies and notices.

Yjs 13.6.27 is vendored under vendor/yjs. Its license is vendor/yjs/LICENSE.
lib0 0.2.114 is vendored under vendor/yjs/lib0. Its license is vendor/yjs/lib0/LICENSE.
ws 8.18.3 is vendored under vendor/ws. Its license is vendor/ws/LICENSE.

Vendored import paths were adjusted to resolve locally. Original authorship and license notices are retained.

Story formats bundled by Twine include Chapbook, Harlowe, Paperthin, Snowman and SugarCube in the versions supplied by Twine 2.12.1. Their respective notices remain in the upstream format files. Installing or distributing additional formats requires their applicable license terms.

Electron and Chromium runtime notices must accompany distributed desktop binaries. This source repository does not redistribute those binaries.
