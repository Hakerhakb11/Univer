const weatherStore = localforage.createInstance({
    name: 'weather-pwa',
    storeName: 'weather_cache'
});

async function getOrCreateCryptoKey() {
    const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('security-test', 1);
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains('keys')) {
                req.result.createObjectStore('keys');
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });

    try {
        const existingKey = await new Promise((resolve, reject) => {
            const tx = db.transaction('keys', 'readonly');
            const req = tx.objectStore('keys').get('session_key');
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });

        if (existingKey) {
            return existingKey;
        }

        const key = await crypto.subtle.generateKey(
            { name: 'AES-GCM', length: 256 },
            false, // extractable: false — ключ нельзя экспортировать
            ['encrypt', 'decrypt']
        );

        const tx = db.transaction('keys', 'readwrite');
        tx.objectStore('keys').put(key, 'session_key');
        await new Promise((resolve, reject) => {
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
        });

        return key;
    } finally {
        db.close();
    }
}

async function saveWeatherToCache(city, data) {
    try {
        const key = await getOrCreateCryptoKey();
        const iv = crypto.getRandomValues(new Uint8Array(12));
        // 12 байт (96 бит) — рекомендованный стандарт NIST для AES-GCM
        const encoded = new TextEncoder().encode(JSON.stringify(data));
        const ciphertext = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv },
            key,
            encoded
        );

        await weatherStore.setItem(city.toLowerCase(), {
            iv: iv,
            ciphertext: new Uint8Array(ciphertext),
            timestamp: Date.now()
        });
    } catch (err) {
        console.error('Ошибка сохранения и шифрования:', err);
    }
}

async function getWeatherFromCache(city) {
    try {
        const cached = await weatherStore.getItem(city.toLowerCase());
        if (!cached) return null;

        const age = Date.now() - cached.timestamp;
        const maxAge = 24 * 60 * 60 * 1000;

        if (cached.ciphertext && cached.iv) {
            const key = await getOrCreateCryptoKey();
            const decrypted = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: cached.iv },
                key,
                cached.ciphertext
            );
            const data = JSON.parse(new TextDecoder().decode(decrypted));

            return {
                data: data,
                isStale: age > maxAge
            };
        }

        return {
            data: cached.data,
            isStale: age > maxAge
        };
    } catch (err) {
        console.error('Ошибка чтения/дешифрования кэша:', err);
        return null;
    }
}
