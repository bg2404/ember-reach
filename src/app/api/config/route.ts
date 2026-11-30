import { NextResponse } from "next/server";
import { getMetaApiConfig } from "@/lib/ember/client";
import { readLedger } from "@/lib/ember/cache";
import { EMBER_PRICING } from "@/lib/ember/pricing";

export const dynamic = "force-dynamic";

export async function GET() {
  const meta = getMetaApiConfig();
  const ledger = await readLedger();
  const hasGooglePlacesKey = Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim());

  return NextResponse.json({
    hasModelApiKey: meta.hasKey,
    model: meta.model,
    baseURL: meta.baseURL,
    hasGooglePlacesKey,
    budgetCapUsd: EMBER_PRICING.HACKATHON_BUDGET_CAP_USD,
    cumulativeSpendUsd: ledger.cumulativeSpendUsd,
    totalCalls: ledger.totalCalls,
    totalPromptTokens: ledger.totalPromptTokens,
    totalCachedTokens: ledger.totalCachedTokens,
  });
}
