// Jest applies this mock to every test that loads lnmessage, because the
// package ships ESM that Jest does not transform. Tests that need other
// behavior can still pass their own jest.mock factory.
class Lnmessage {
    connect = jest.fn().mockResolvedValue(undefined);
    disconnect = jest.fn();
    commando = jest.fn();
}

export const createReactNativeTcpSocket = jest.fn(() => ({}));

export default Lnmessage;
