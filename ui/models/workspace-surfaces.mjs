// Generated from src/ui/models/workspace-surfaces.mts by scripts/build-typescript.mjs
export function shellReadState(state = {}) {
    const hasData = state.data !== null && state.data !== undefined;
    return {
        kind: !hasData
            ? state.status === 'error'
                ? 'failed'
                : 'loading'
            : state.status === 'error'
                ? 'stale'
                : 'ready',
        error: typeof state.error === 'string' ? state.error : '',
        observedAt: state.observedAt ?? null,
    };
}
// Display only the actual listener ports, never default configuration guesses.
export function networkPortHint(self) {
    const valid = (port) => Number.isInteger(port) && port >= 1 && port <= 65535;
    return [valid(self?.discoveryPort) && 'UDP ' + self?.discoveryPort, valid(self?.port) && 'TCP ' + self?.port]
        .filter(Boolean).join('、');
}
export function networkWorkspaceView({ self, peers, agents, agentsStatus, stale = false, pairing } = {}) {
    const pairingView = pairing && typeof pairing === 'object'
        ? {
            mode: pairing.mode === 'required' ? 'required' : 'open',
            pairedCount: Number.isFinite(pairing.pairedCount) ? pairing.pairedCount : 0,
            pendingIn: Array.isArray(pairing.pendingIn) ? pairing.pendingIn : [],
            pendingOut: Array.isArray(pairing.pendingOut) ? pairing.pendingOut : [],
            paired: Array.isArray(pairing.paired) ? pairing.paired : [],
            trustedPeers: Array.isArray(pairing.trustedPeers) ? pairing.trustedPeers : [],
            clusterSecretSet: pairing.clusterSecretSet === true || self?.secured === true,
        }
        : null;
    const pairingStatusOf = (nodeId, peerRow) => {
        if (typeof peerRow?.pairing === 'string')
            return peerRow.pairing;
        if (!pairingView)
            return 'unpaired';
        if (pairingView.paired.some((row) => row.nodeId === nodeId))
            return 'paired';
        if (pairingView.pendingIn.some((row) => row.nodeId === nodeId))
            return 'pending-in';
        if (pairingView.pendingOut.some((row) => row.nodeId === nodeId))
            return 'pending-out';
        return 'unpaired';
    };
    const nodes = [], seen = new Set(), catalogueReady = agentsStatus === 'ready';
    const list = Array.isArray(peers) ? peers : [];
    if (typeof self?.nodeId === 'string' && self.nodeId) {
        seen.add(self.nodeId);
        const local = Array.isArray(agents?.local) ? agents.local : [];
        nodes.push({
            id: self.nodeId,
            name: self.selfName || self.name || self.nodeId,
            local: true,
            pairing: 'self',
            trusted: false,
            ageSeconds: null,
            sessions: catalogueReady ? local.length : null,
            running: catalogueReady && local.every((a) => a?.status === 'running' || a?.status === 'idle')
                ? local.filter((a) => a.status === 'running').length
                : null,
        });
    }
    for (const peer of list) {
        if (!peer || typeof peer.nodeId !== 'string' || !peer.nodeId || seen.has(peer.nodeId))
            continue;
        seen.add(peer.nodeId);
        const identity = typeof peer.selfName === 'string' ? peer.selfName.trim() : '';
        nodes.push({
            id: peer.nodeId,
            name: identity || (typeof peer.name === 'string' && peer.name ? peer.name : peer.nodeId),
            local: false,
            pairing: pairingStatusOf(peer.nodeId, peer),
            trusted: peer.trusted === true || (pairingView?.trustedPeers.includes(peer.nodeId) ?? false),
            ageSeconds: Number.isFinite(peer.ageSeconds) && peer.ageSeconds >= 0 ? peer.ageSeconds : null,
            sessions: null,
            running: null,
        });
    }
    // The remote catalogue can be partial. A positive match is evidence, absence isn't zero.
    if (catalogueReady)
        for (const n of nodes.filter((n) => !n.local)) {
            const matches = (Array.isArray(agents?.remote) ? agents.remote : []).filter((a) => a.nodeId === n.id);
            if (matches.length)
                n.sessions = matches.length;
        }
    const discoveredCount = nodes.filter((n) => !n.local).length;
    // Paired or pending devices that are not currently discovered still belong
    // in the overview: a pending request must be answerable and a pairing must
    // be revocable even while the other device is away.
    if (pairingView) {
        for (const [rows, status] of [
            [pairingView.pendingIn, 'pending-in'],
            [pairingView.pendingOut, 'pending-out'],
            [pairingView.paired, 'paired'],
        ]) {
            for (const row of rows) {
                if (!row || typeof row.nodeId !== 'string' || !row.nodeId || seen.has(row.nodeId))
                    continue;
                seen.add(row.nodeId);
                nodes.push({
                    id: row.nodeId,
                    name: typeof row.name === 'string' && row.name ? row.name : row.nodeId,
                    local: false,
                    pairing: status,
                    trusted: pairingView.trustedPeers.includes(row.nodeId),
                    observed: false,
                    ageSeconds: null,
                    sessions: null,
                    running: null,
                });
            }
        }
    }
    return {
        nodes,
        portHint: networkPortHint(self),
        peerCount: Array.isArray(peers) ? discoveredCount : null,
        stale,
        pairing: pairingView,
    };
}
