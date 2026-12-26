// Hash the text Bitburner stores. Fetch strips a UTF-8 BOM and editors may change line endings.
async function digest(text) {
    const bytes = new TextEncoder().encode(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
    const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('');
}

/** @param {NS} ns */
export async function main(ns) {
    if (ns.getHostname() !== 'home') return ns.tprint('Run sync.js on home.');
    const ref = String(ns.args?.[0] ?? 'bb-stable-302');
    if (!/^[a-zA-Z0-9_-]+$/.test(ref)) return ns.tprint('Expected a branch name or commit SHA.');
    const base = 'https://raw.githubusercontent.com/LeonzeT/bitburner-scripts-LeonzeT/' + ref + '/';
    const stage = '/Temp/sync-' + ns.pid + '.txt';
    const fetchText = async (file, version) => {
        if (!await ns.wget(base + file + '?v=' + version, stage, 'home')) throw Error('download failed');
        return ns.read(stage);
    };
    try {
        const index = JSON.parse(await fetchText('manifest.json', Date.now()));
        const files = Object.keys(index);
        if (!index['autopilot.js'] || !index['Remote/weak-target.js'] || !index['script-paths.json'] ||
            files.some(f => !/^(?:[\w-]+\/)*[\w.-]+\.(js|json|script)$/.test(f) || !/^[a-f0-9]{64}$/.test(index[f])))
            throw Error('Invalid manifest or incompatible branch');
        let changed = 0, failed = 0, unchanged = 0;
        for (const file of files) {
            if (file === 'sync.js') {
                if (await digest(ns.read(file)) !== index[file])
                    ns.tprint('Installer update available. Download sync.js separately with wget.');
                continue;
            }
            if (await digest(ns.read(file)) === index[file]) { unchanged++; continue; }
            try {
                const data = await fetchText(file, index[file]);
                if (await digest(data) !== index[file]) throw Error('download hash mismatch, original preserved');
                ns.write(file, data, 'w');
                if (await digest(ns.read(file)) !== index[file]) throw Error('installed hash mismatch');
                changed++;
                ns.tprint('Updated ' + file);
            } catch (error) {
                failed++;
                ns.tprint('ERR ' + file + ' ' + error);
            }
        }
        ns.tprint(ref + ' — ' + changed + ' updated, ' + unchanged + ' unchanged, ' + failed + ' failed.');
    } catch (error) { ns.tprint('Sync stopped: ' + error); }
    finally { ns.rm(stage); }
}
