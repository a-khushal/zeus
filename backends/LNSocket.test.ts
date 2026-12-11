// lnmessage ships ESM that Jest does not transform, and the TCP socket is
// a native module; stub both before importing the backend, as in
// CLNRest.test.ts.
jest.mock('lnmessage', () => ({
    __esModule: true,
    default: jest.fn(),
    createReactNativeTcpSocket: jest.fn()
}));
jest.mock(
    'react-native-tcp-socket',
    () => ({
        __esModule: true,
        default: {}
    }),
    { virtual: true }
);

import LnSocket, {
    parseHostPort,
    generateLnsocketPrivateKey,
    isValidSecp256k1PrivateKey
} from './LNSocket';

jest.mock('../stores/Stores', () => ({
    settingsStore: {
        pubkey: '02'.padEnd(66, 'a'),
        host: '127.0.0.1:9735',
        rune: 'test-rune',
        // Fixed valid secp256k1 key; jest.mock factories cannot reference
        // out-of-scope imports such as generateLnsocketPrivateKey.
        getOrCreateLnsocketPrivateKey: jest.fn(async () => '11'.repeat(32))
    },
    nodeInfoStore: {}
}));

describe('parseHostPort', () => {
    it('parses host:port', () => {
        expect(parseHostPort('example.com:9735')).toEqual({
            host: 'example.com',
            port: 9735
        });
    });

    it('strips pubkey@ prefix and scheme', () => {
        expect(
            parseHostPort('02abc@https://node.example.com:9736/path')
        ).toEqual({ host: 'node.example.com', port: 9736 });
    });

    it('defaults the port when missing or invalid', () => {
        expect(parseHostPort('example.com')).toEqual({
            host: 'example.com',
            port: 9735
        });
        expect(parseHostPort('example.com:notaport')).toEqual({
            host: 'example.com',
            port: 9735
        });
    });

    it('parses bracketed IPv6 with port', () => {
        expect(parseHostPort('[2001:db8::1]:9737')).toEqual({
            host: '2001:db8::1',
            port: 9737
        });
    });
});

describe('lnsocket private key generation', () => {
    it('generates valid, unique 32-byte hex keys', () => {
        const keys = new Set<string>();
        for (let i = 0; i < 50; i++) {
            const key = generateLnsocketPrivateKey();
            expect(isValidSecp256k1PrivateKey(key)).toBe(true);
            keys.add(key);
        }
        expect(keys.size).toBe(50);
    });

    it('rejects zero, out-of-range, and malformed keys', () => {
        expect(isValidSecp256k1PrivateKey('0'.repeat(64))).toBe(false);
        expect(isValidSecp256k1PrivateKey('f'.repeat(64))).toBe(false);
        expect(isValidSecp256k1PrivateKey('not-hex')).toBe(false);
        expect(isValidSecp256k1PrivateKey('abcd')).toBe(false);
    });
});

describe('lookup parity with CLNRest', () => {
    const makeBackend = (rpcImpl: (method: string, params: any) => any) => {
        const backend: any = new LnSocket();
        backend.rpc = jest.fn(async (method: string, params: any) =>
            rpcImpl(method, params)
        );
        return backend;
    };

    it('lookupInvoice returns the matching invoice', async () => {
        const backend = makeBackend(async (method: string, params: any) => {
            expect(method).toBe('listinvoices');
            expect(params.payment_hash).toBe('abc123');
            return {
                invoices: [{ payment_hash: 'abc123', status: 'paid' }]
            };
        });
        await expect(
            backend.lookupInvoice({ r_hash: 'abc123' })
        ).resolves.toEqual({ payment_hash: 'abc123', status: 'paid' });
    });

    it('lookupInvoice throws when no invoice matches', async () => {
        const backend = makeBackend(async () => ({ invoices: [] }));
        await expect(
            backend.lookupInvoice({ r_hash: 'missing' })
        ).rejects.toBeTruthy();
    });

    it('lookupPayment maps complete to SUCCEEDED and prefers settled attempts', async () => {
        const backend = makeBackend(async () => ({
            pays: [
                { payment_hash: 'h', status: 'failed', created_at: 1 },
                {
                    payment_hash: 'h',
                    status: 'complete',
                    created_at: 2,
                    amount_msat: 21000,
                    destination: '02dest',
                    bolt11: 'lnbc...'
                }
            ]
        }));
        const result = await backend.lookupPayment({ payment_hash: 'h' });
        expect(result.status).toBe('SUCCEEDED');
        expect(result.satoshi).toBe(21);
        expect(result.destination).toBe('02dest');
    });

    it('lookupPayment returns null when no payment exists', async () => {
        const backend = makeBackend(async () => ({ pays: [] }));
        await expect(
            backend.lookupPayment({ payment_hash: 'none' })
        ).resolves.toBeNull();
    });

    it('isConnected is false before init and after disconnect', async () => {
        const backend: any = new LnSocket();
        await expect(backend.isConnected()).resolves.toBe(false);
        backend.ln = { disconnect: jest.fn() };
        backend.connected = true;
        backend.disconnect();
        await expect(backend.isConnected()).resolves.toBe(false);
    });

    it('decode route calls the CLN decode RPC with string param', async () => {
        const backend = makeBackend(async (method: string, params: any) => {
            expect(method).toBe('decode');
            expect(params.string).toBe('lnbcrt10n1p...');
            return { type: 'bolt11 invoice', amount_msat: 1000 };
        });
        backend.clearCachedCalls();
        const result = await backend.restReq(
            {},
            '/v1/decode',
            'POST',
            { string: 'lnbcrt10n1p...' }
        );
        expect(result.amount_msat).toBe(1000);
    });

    it('decode route falls back to decodepay on older CLN nodes', async () => {
        const seen: string[] = [];
        const backend = makeBackend(async (method: string, params: any) => {
            seen.push(method);
            if (method === 'decode') {
                throw new Error("Unknown command 'decode'");
            }
            expect(method).toBe('decodepay');
            expect(params.bolt11).toBe('lnbcrt10n1p...');
            return { amount_msat: 1000 };
        });
        backend.clearCachedCalls();
        const result = await backend.restReq(
            {},
            '/v1/decode',
            'POST',
            { string: 'lnbcrt10n1p...' }
        );
        expect(result.amount_msat).toBe(1000);
        expect(seen).toEqual(['decode', 'decodepay']);
    });
});
