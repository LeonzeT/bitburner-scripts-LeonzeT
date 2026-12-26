Scripts based off of alainbryden's bitburner scripts plus my own modifications

## Bitburner 3.0.2

Back up the save and stop existing automation before changing versions. From home, install this branch with

    wget https://raw.githubusercontent.com/LeonzeT/bitburner-scripts-LeonzeT/bb-stable-302/sync.js sync.js
    run sync.js bb-stable-302

Wait for zero failures. Rerun the same sync command to retry missing files.
The optional argument selects a branch or commit. Omitting it selects bb-stable-302.
Sync overwrites changed managed scripts and preserves runtime state and local config.
Refresh sync.js with wget when upgrading the installer itself.

    run autopilot.js --help

Review the flags first. Running autopilot.js without --help starts progression including augmentation resets.
The daemon and HWGW manager should be restarted together after upgrading. Claims expire after 60 seconds
without a manager heartbeat. The standalone corporation launcher is corp/corp.js.

Sync checks the SHA-256 of installed text (UTF-8, no BOM, LF line endings), downloads
changes to a temporary file and verifies them before replacing each local file. It
also verifies the write. Back up local edits first. The installer cannot replace itself.

## Early progression

The daemon checks the fleet every 15 seconds. It budgets up to the configured
max-purchased-server-spend fraction of the larger of hacking proceeds and cash plus
prior fleet spending, less prior spending. It honors the cash reserve. Each pass makes
up to four purchases or upgrades. Inspect /Temp/fleet-status.txt for the latest buyer pass.
Manual host-manager.js remains available separately.

Autopilot checks for space on home for the HWGW manager and its largest startup child.
The manager can use rooted world servers and cloud servers. It tries smaller steal
fractions on small fleets, unless explicitly configured. Remote workers remain a fallback
during startup and when no viable target exists. Read /Temp/hwgw-status.txt for targets.
Gang members start with recruitment and training. Warfare rotations begin after the
fourth recruit and exclude members below the defense floor.

## Development

Run python3 generate-manifest.py after script updates, then node --experimental-vm-modules tests/check.mjs
(tested with Node 24). The checks link every deployed module and exercise selected entry points with simulated
Netscript calls. They do not model game timing, RAM accounting or earnings. The manifest excludes historical
backups, Temp, deploy utilities, personal config and saved state. Legacy git-pull.js without arguments and
bitburner-update.js select the bb-stable-302 installer. Use the explicit commands above for branch testing.
