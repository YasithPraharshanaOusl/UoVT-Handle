// The TLS options for a database connection, shared by the PostgreSQL and the MySQL engine.
// No TLS for a database on this computer; a verified TLS connection to any other host. The CA certificate of a host that signs with its own CA
// comes from DB_CA_CERT (pasted text) or DB_CA_CERT_FILE.
import { readFileSync } from 'node:fs';
import { databaseSsl, databaseCaCert, databaseCaCertFile, hostNeedsOwnCa, normalizeCaCertificate } from './settings.js';

export function tlsOptions(connection, env = process.env, log = console) {
    const ssl = databaseSsl(connection, env);
    if (!ssl) return false;
    const caText = databaseCaCert(env);
    const caFile = databaseCaCertFile(env);
    if (caText || caFile) {
        let certificateText = caText;
        if (!certificateText && caFile) {
            try { certificateText = readFileSync(caFile, 'utf8'); } catch (error) { log.error?.('[db] Could not read DB_CA_CERT_FILE:', error.code || error.message); }
        }
        const ca = normalizeCaCertificate(certificateText);
        if (ca) ssl.ca = ca;
        else log.warn?.('[db] The database CA certificate is missing or unreadable.');
    } else if (hostNeedsOwnCa(connection.connectionString)) {
        log.warn?.('[db] DB_CA_CERT is not set; the TLS connection to this host may be refused.');
    }
    return ssl;
}
