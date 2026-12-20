type SessionInfo = { id: string; exp: number | null; user_id: number };
type SessionBridge = {
    info(): SessionInfo | null;
    save(jwt: string): boolean;
    clear(): boolean;
};
const bridge = () => (window as Window & { electron?: { authSession?: SessionBridge } }).electron?.authSession;

export function sessionInfo(): SessionInfo | null | undefined {
    const native = bridge();
    if (!native) return undefined;
    const saved = native.info();
    const legacy = localStorage.getItem('token');
    if (!legacy) return saved;
    if (saved || native.save(legacy)) localStorage.removeItem('token');
    return saved ?? native.info();
}

// Electron returns an opaque reference. Only the main process resolves it.
export function readSession(): string | null {
    const info = sessionInfo();
    return info === undefined ? localStorage.getItem('token') : info?.id ?? null;
}

export function saveSession(token: string) {
    const native = bridge();
    if (!native) return localStorage.setItem('token', token);
    if (!native.save(token)) throw new Error('Invalid session');
    localStorage.removeItem('token');
}

export function clearSession() {
    localStorage.removeItem('token');
    bridge()?.clear();
}
