import crypto from 'crypto';
import { Keypair } from '@stellar/stellar-sdk';
import { prisma } from './prisma';
import { maskNationalId } from '@pikipesa/shared';

async function seed() {
  const stage = await prisma.stage.upsert({
    where: { name: 'Westlands Roundabout Stage' },
    update: {},
    create: {
      name: 'Westlands Roundabout Stage',
      location: 'Westlands, Nairobi',
      chairperson: 'Joseph Kamau',
    },
  });

  const existing = await prisma.rider.findUnique({
    where: { phoneNumber: '254712345678' },
  });

  if (!existing) {
    const kp = Keypair.random();
    await prisma.rider.create({
      data: {
        fullName: 'Brian Ochieng',
        phoneNumber: '254712345678',
        nationalIdHash: crypto.createHash('sha256').update('34567890').digest('hex'),
        nationalIdMasked: maskNationalId('34567890'),
        bikePlate: 'KMGE412B',
        mpesaTillRef: 'PKP-E412B',
        kycStatus: 'VERIFIED',
        stellarPublicKey: kp.publicKey(),
        stageId: stage.id,
        sweepRule: {
          create: {
            percentage: 10,
            minFareKes: 50,
            enabled: true,
          },
        },
      },
    });
    console.log('Seeded demo rider Brian Ochieng (254712345678, Till Ref PKP-E412B)');
  } else {
    console.log('Demo rider already exists');
  }
}

seed()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
