export class TransportClient {
    private transport: WebTransport | null = null;
    private url: string;
    public isSimulated: boolean = false;

    constructor(url: string) {
        this.url = url;
    }

    async connect() {
        if (!('WebTransport' in window)) {
            console.warn('WebTransport not supported, using simulation mode');
            this.isSimulated = true;
            return;
        }

        try {
            this.transport = new WebTransport(this.url);
            await this.transport.ready;
            console.log('WebTransport connected via QUIC');
        } catch (e) {
            console.warn('WebTransport connection failed, falling back to simulation mode', e);
            this.isSimulated = true;
            // Short delay to simulate network handshake
            await new Promise(r => setTimeout(r, 800));
        }
    }

    async sendFrame(data: Uint8Array) {
        if (!this.transport) return;

        try {
            const writer = this.transport.datagrams.writable.getWriter();
            await writer.write(data);
            writer.releaseLock();
        } catch (e) {
            console.error('Failed to send frame', e);
        }
    }

    close() {
        this.transport?.close();
    }
}
