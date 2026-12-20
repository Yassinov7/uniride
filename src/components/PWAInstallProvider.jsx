'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';

const PWAInstallContext = createContext(null);

export function usePWAInstall() {
    return useContext(PWAInstallContext);
}

export default function PWAInstallProvider({ children }) {
    const [prompt, setPrompt] = useState(null);
    const [installed, setInstalled] = useState(false);
    const [standalone, setStandalone] = useState(false);
    const [busy, setBusy] = useState(false);
    const pending = useRef(null);
    const installing = useRef(false);
    const confirmedInstalled = useRef(false);

    useEffect(() => {
        const media = window.matchMedia('(display-mode: standalone)');

        const update = () => {
            const running = media.matches || navigator.standalone === true;
            setStandalone(running);
            setInstalled(confirmedInstalled.current || running);
        };

        const available = event => {
            event.preventDefault();
            if (confirmedInstalled.current || installing.current) return;
            pending.current = event;
            setPrompt(event);
        };

        const completed = () => {
            confirmedInstalled.current = true;
            pending.current = null;
            setInstalled(true);
            setPrompt(null);
        };

        update();

        media.addEventListener?.('change', update);
        window.addEventListener('beforeinstallprompt', available);
        window.addEventListener('appinstalled', completed);

        return () => {
            media.removeEventListener?.('change', update);
            window.removeEventListener('beforeinstallprompt', available);
            window.removeEventListener('appinstalled', completed);
        };
    }, []);

    const install = async () => {
        const request = pending.current;
        if (!request || installing.current || installed) return null;
        installing.current = true;
        pending.current = null;
        setBusy(true);

        try {
            await request.prompt();
            const choice = await request.userChoice;
            return choice.outcome;
        } catch {
            return 'error';
        } finally {
            installing.current = false;
            setPrompt(null);
            setBusy(false);
        }
    };

    return (
        <PWAInstallContext.Provider
            value={{
                canInstall: Boolean(prompt) && !installed,
                installed,
                standalone,
                busy,
                install
            }}
        >
            {children}
        </PWAInstallContext.Provider>
    );
}
