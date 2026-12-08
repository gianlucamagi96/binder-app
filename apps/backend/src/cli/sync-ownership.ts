import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { OwnedCardsService } from '../collection/owned-cards.service';
import { PrismaService } from '../prisma/prisma.service';

// Allinea una volta i binder nati quando "posseduta" valeva solo per il
// singolo binder: le carte possedute in un binder entrano in "Le mie carte" e
// le carte di "Le mie carte" risultano possedute in tutti i binder.
// Senza --apply mostra soltanto cosa cambierebbe.
//   npm run build && npm run sync:ownership [-- --apply]
async function main() {
  const apply = process.argv.includes('--apply');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const prisma = app.get(PrismaService);
    const ownedCards = app.get(OwnedCardsService);
    const users = await prisma.user.findMany({ select: { id: true, username: true } });
    for (const user of users) {
      const result = await ownedCards.reconcile(user.id, { dryRun: !apply });
      console.log(
        `${user.username}: ${result.addedToCollection} carte in «Le mie carte», ` +
          `${result.slotsMarkedOwned} tasche segnate possedute`,
      );
    }
    console.log(apply ? 'Fatto.' : 'Prova senza modifiche: rilancia con --apply per applicare.');
  } finally {
    await app.close();
  }
}

void main();
