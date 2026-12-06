/**
 * Vygeneruje klíče pro web push (VAPID). Spusťte jednou pro každé prostředí a výstup vložte do `.env`
 * (na serveru do proměnných prostředí). Soukromý klíč nikam jinam nekopírujte – ani do chatu, ani do repozitáře.
 * Po změně klíčů si musí každý znovu zapnout upozornění v telefonu.
 */
import { generateVapidKeys } from '@mtsales/integrations';

const { publicKey, privateKey } = generateVapidKeys();
console.log('# Vložte do .env:');
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
