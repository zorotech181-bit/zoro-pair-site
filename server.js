import express from 'express';
import pino from 'pino';
import makeWASocket, {
    useMultiFileAuthState,
    delay,
    makeCacheableSignalKeyStore,
    fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// API pou mande pairing code
app.get('/pair', async (req, res) => {
    let phone = req.query.phone;
    if (!phone) {
        return res.json({ error: 'Tanpri antre yon nimewo telefòn valid!' });
    }
    
    // Netwaye nimewo a
    phone = phone.replace(/[^0-9]/g, '');
    if (phone.length < 10) {
        return res.json({ error: 'Nimewo a twò kout, mete kòd peyi a tou (egz: 509...)' });
    }

    const tempFolder = path.join(__dirname, 'temp_auth', `session_${phone}_${Date.now()}`);

    try {
        const { state, saveCreds } = await useMultiFileAuthState(tempFolder);
        const { version } = await fetchLatestBaileysVersion();

        const sock = makeWASocket({
            version,
            logger: pino({ level: 'silent' }),
            printQRInTerminal: false,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' })),
            },
            browser: ['Ubuntu', 'Chrome', '20.0.04']
        });

        sock.ev.on('creds.update', saveCreds);

        await delay(3000);

        if (!sock.authState.creds.registered) {
            const code = await sock.requestPairingCode(phone);
            res.json({ success: true, code });
        } else {
            res.json({ error: 'Nimewo sa a deja anrejistre sou yon lòt sesyon!' });
        }

        // Netwaye fichye tanporè yo apre 2 minit pou pa pran espas
        setTimeout(() => {
            try {
                sock.ws?.close();
                if (fs.existsSync(tempFolder)) {
                    fs.rmSync(tempFolder, { recursive: true, force: true });
                }
            } catch (e) {}
        }, 120000);

    } catch (err) {
        console.error(err);
        res.json({ error: 'Sèvè a okipe, tanpri re-eseye nan 10 segonn!' });
        try {
            if (fs.existsSync(tempFolder)) {
                fs.rmSync(tempFolder, { recursive: true, force: true });
            }
        } catch (e) {}
    }
});

app.listen(PORT, () => {
    console.log(`🌐 Sit ZORO-MD Pair Code ap kouri sou pò ${PORT}`);
});
