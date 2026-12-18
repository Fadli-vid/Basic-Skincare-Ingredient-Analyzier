// prisma/backfill-inci-flags.ts
// Skrip idempoten untuk mengisi otomatis kolom isLowDosePotent & isOnePercentMarker
// pada seluruh data IngredientDictionary yang sudah ada di PostgreSQL.

import { prisma } from "../src/lib/prisma";
import { splitAliases } from "../src/lib/splitAliases";
import {
  isPotentAtLowDose,
  isStrictOnePercentMarker,
} from "../src/lib/clinicalEvidence/inciPositionModel";

async function main() {
  const all = await prisma.ingredientDictionary.findMany({
    select: {
      id: true,
      name: true,
      aliases: true,
      isLowDosePotent: true,
      isOnePercentMarker: true,
    },
  });

  let updatedPotent = 0;
  let updatedMarker = 0;
  let unchanged = 0;

  for (const ing of all) {
    const candidates = [
      ing.name,
      ...(ing.aliases ? splitAliases(ing.aliases) : []),
    ];

    const shouldBePotent = candidates.some((c) => isPotentAtLowDose(c, false));
    const shouldBeMarker = candidates.some((c) =>
      isStrictOnePercentMarker(c, false)
    );

    if (
      shouldBePotent !== ing.isLowDosePotent ||
      shouldBeMarker !== ing.isOnePercentMarker
    ) {
      await prisma.ingredientDictionary.update({
        where: { id: ing.id },
        data: {
          isLowDosePotent: shouldBePotent,
          isOnePercentMarker: shouldBeMarker,
        },
      });
      if (shouldBePotent) updatedPotent++;
      if (shouldBeMarker) updatedMarker++;
    } else {
      unchanged++;
    }
  }

  const [totalPotent, totalMarker] = await Promise.all([
    prisma.ingredientDictionary.count({ where: { isLowDosePotent: true } }),
    prisma.ingredientDictionary.count({ where: { isOnePercentMarker: true } }),
  ]);

  console.log(`✅ Backfill selesai untuk ${all.length} bahan:`);
  console.log(`   • Diperbarui isLowDosePotent=true   : ${updatedPotent} (Total di DB: ${totalPotent})`);
  console.log(`   • Diperbarui isOnePercentMarker=true: ${updatedMarker} (Total di DB: ${totalMarker})`);
  console.log(`   • Tidak berubah                     : ${unchanged}`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("❌ Backfill gagal:", err);
  await prisma.$disconnect();
  process.exit(1);
});
