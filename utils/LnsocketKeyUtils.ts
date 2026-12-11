// secp256k1 group order; a valid private key is a scalar in [1, n - 1].
const SECP256K1_ORDER = BigInt(
    '0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141'
);

export const isValidSecp256k1PrivateKey = (hex: string): boolean => {
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) return false;
    const scalar = BigInt(`0x${hex}`);
    return scalar > BigInt(0) && scalar < SECP256K1_ORDER;
};

export const generateLnsocketPrivateKey = (): string => {
    // globalThis.crypto.getRandomValues is polyfilled app-wide via
    // react-native-get-random-values (already a ZEUS dependency).
    for (;;) {
        const bytes = new Uint8Array(32);
        globalThis.crypto.getRandomValues(bytes);
        const hex = Array.from(bytes)
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
        if (isValidSecp256k1PrivateKey(hex)) return hex;
    }
};
