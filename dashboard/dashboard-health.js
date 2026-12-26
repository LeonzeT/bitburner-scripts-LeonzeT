/**
 * Dashboard snapshot validation and independent merge. The UI never treats
 * old data from a prior launch/augmentation or a failed gather as live.
 */
const BASE = ['/Temp/dashboard-data.txt', 'dataTimestamp', 8000];
const GANG = ['/Temp/dashboard-gangs.txt', 'gangsTimestamp', 35000];
const TABS = {
    Factions: ['/Temp/dashboard-factions.txt', 'factionsTimestamp', 15000],
    Shortcuts: ['/Temp/dashboard-shortcuts.txt', 'shortcutsTimestamp', 12000],
    Servers: ['/Temp/dashboard-servers.txt', 'serversTimestamp', 12000],
    Stocks: ['/Temp/dashboard-stocks.txt', 'stocksTimestamp', 12000],
    Corp: ['/Temp/dashboard-corp-ui.txt', 'corpTimestamp', 12000],
    Gang: ['/Temp/dashboard-gang-status.txt', 'gangStatusTimestamp', 15000],
    Sleeves: ['/Temp/dashboard-sleeves.txt', '_ts', 12000],
};

export function readSnapshot(read, [file, timeKey, maxAge], now, since = 0) {
    let raw, data;
    try {
        raw = read(file);
        if (!raw) return { status: 'waiting for data' };
        data = JSON.parse(raw);
    } catch { return { status: 'invalid or unreadable snapshot' }; }
    if (!data || typeof data !== 'object' || Array.isArray(data))
        return { status: 'invalid snapshot' };
    const ts = data[timeKey];
    if (!Number.isFinite(ts) || ts < since || ts > now || now - ts > maxAge)
        return { status: 'waiting for fresh data' };
    return { status: 'ready', data };
}

export function mergeDashboardData(read, tab, now, sessionStart, tabSince, launch = {}) {
    const base = readSnapshot(read, BASE, now, sessionStart);
    // The gang controller independently owns this snapshot; it can remain
    // valid across a dashboard restart. Only include live snapshots.
    const gang = readSnapshot(read, GANG, now, base.data?.dashboardResetAt ?? sessionStart);
    const active = tab === 'Factions' && base.data?.singularityAvailable === false ?
        { status:'ready', data:{ factionsLoaded:true, factionsAvailable:false } } :
        TABS[tab] ? readSnapshot(read, TABS[tab], now, tabSince) : null;
    const merged = { ...base.data, ...gang.data, ...active?.data };
    let tabReady = !active || active.status === 'ready';
    if (tab === 'Gang') {
        // A live full gang snapshot is sufficient. The separate probe handles
        // players without a gang or an independently running gang manager.
        tabReady = tabReady || gang.status === 'ready';
        if (gang.status === 'ready' && active?.data?.gangMembership !== false)
            Object.assign(merged, gang.data);
        else if (active?.data?.gangMembership === false) {
            merged.gangsLoaded = true;
            merged.inGang = false;
        }
    }
    const messages = [];
    if (base.status !== 'ready')
        messages.push('Core: ' + (launch.base || base.status + ' (collector may need free RAM)'));
    if (!tabReady)
        messages.push(tab + ': ' + (launch.tab || active.status + ' (collector may need free RAM)'));
    return { ...merged, dashboardHealth: { messages, tabReady, baseReady: base.status === 'ready' } };
}

// Called at a bounded interval by the UI. A launch failure must not stop the
// overlay from retrying once optional jobs exit and RAM becomes available.
export function tickWorker({ running, retryAt, now, launch }) {
    if (running) return { retryAt: 0, message: null };
    if (now < retryAt) return { retryAt, message: 'start blocked; retrying (missing script or low RAM)' };
    try {
        if (launch()) return { retryAt: now + 5000, message: 'starting collector' };
    } catch {}
    return { retryAt: now + 5000, message: 'start blocked; retrying (missing script or low RAM)' };
}
