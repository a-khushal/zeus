// Jest applies this mock to every test that loads react-native-tcp-socket,
// because the package initializes its native module at import time
// (new NativeEventEmitter(NativeModules.TcpSockets)), which throws under
// Jest. LNSocket only passes the module to lnmessage's
// createReactNativeTcpSocket, so a plain stub is enough. Tests that need
// other behavior can still pass their own jest.mock factory.
const TcpSocket = {
    createConnection: jest.fn(),
    createServer: jest.fn()
};

export default TcpSocket;
