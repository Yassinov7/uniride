'use client';

import { createContext, useContext, useEffect, useState } from 'react';

const PWAInstallContext = createContext(null);

export function usePWAInstall() {
    return useContext(PWAInstallContext);
}

export default function PWAInstallProvider({ children }) {
    const [prompt, setPrompt] = useState(null);
    const [installed, setInstalled] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const media = window.matchMedia('(display-mode: standalone)');

        const update = () => {
            setInstalled(
                media.matches || navigator.standalone === true
            );
        };

        const available = event => {
            event.preventDefault();
            setPrompt(event);
        };

        const completed = () => {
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
        if (!prompt || busy) return null;

        setBusy(true);

        try {
            await prompt.prompt();
            const choice = await prompt.userChoice;
            return choice.outcome;
        } catch {
            return 'error';
        } finally {
            setPrompt(null);
            setBusy(false);
        }
    };

    return (
        <PWAInstallContext.Provider
            value={{
                canInstall: Boolean(prompt),
                installed,
                busy,
                install
            }}
        >
            {children}
        </PWAInstallContext.Provider>
    );
}