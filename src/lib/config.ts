import { prisma } from "@/lib/prisma";
import {
  DEFAULT_INITIAL_POINTS,
  DEFAULT_DAILY_REFRESH,
} from "@/lib/creditPolicy";

export {
  TOPUP_TEMPORARILY_CLOSED,
  DEFAULT_INITIAL_POINTS,
  DEFAULT_DAILY_REFRESH,
  DAILY_REFRESH_MAX_POINTS,
  computeDailyPointRefresh,
} from "@/lib/creditPolicy";

export async function getSubscriptionConfig() {
  try {
    let config = await prisma.subscriptionConfig.findUnique({
      where: { id: "singleton_sub_config" }
    });

    if (!config) {
      config = await prisma.subscriptionConfig.create({
        data: {
          id: "singleton_sub_config",
          pricePro: 10000,
          pointsPro: 100,
          priceProPlus: 30000,
          pointsProPlus: 500,
          initialPoints: DEFAULT_INITIAL_POINTS,
          dailyRefresh: DEFAULT_DAILY_REFRESH,
          costFast: 1,
          costHybrid: 2,
        }
      });
    }

    return config;
  } catch (error) {
    console.error("Error fetching SubscriptionConfig:", error);
    // Fallback static jika terjadi kendala koneksi DB sementara
    return {
      id: "singleton_sub_config",
      pricePro: 10000,
      pointsPro: 100,
      priceProPlus: 30000,
      pointsProPlus: 500,
      initialPoints: DEFAULT_INITIAL_POINTS,
      dailyRefresh: DEFAULT_DAILY_REFRESH,
      costFast: 1,
      costHybrid: 2,
    };
  }
}
