Scripts based off of alainbryden's bitburner scripts plus my own modifications

## Bitburner 3.0.2

Back up the save and stop existing automation before changing versions. From home, install this branch with

    wget https://raw.githubusercontent.com/LeonzeT/bitburner-scripts-LeonzeT/bb-stable-302/sync.js sync.js
    run sync.js bb-stable-302

Wait for zero failures. Rerun the same sync command to retry missing files.
The optional argument selects a branch or commit. Omitting it selects main.
Sync overwrites changed managed scripts and preserves runtime state and local config.
Refresh sync.js with wget when upgrading the installer itself.

    run autopilot.js --help

Review the flags first. Running autopilot.js without --help starts progression including augmentation resets.
The daemon and HWGW manager should be restarted together after upgrading. Claims expire after 60 seconds
without a manager heartbeat. The standalone corporation launcher is corp/corp.js.

## Development

Run python3 generate-manifest.py after script updates, then node --experimental-vm-modules tests/check.mjs
(tested with Node 24). The checks link every deployed module and exercise selected entry points with simulated
Netscript calls. They do not model game timing, RAM accounting or earnings. The manifest excludes historical
backups, Temp, deploy utilities, personal config and saved state. Legacy git-pull.js without arguments and
bitburner-update.js select the main installer. Use the explicit commands above for branch testing.
