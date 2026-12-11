import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import type { RevalidateStorefrontWorkflowInput } from "../types";
import { type CacheTagsQuery, getCacheTags } from "../utils/get-cache-tags";

export type GetStorefrontCacheTagsStepInput = RevalidateStorefrontWorkflowInput;

export const getStorefrontCacheTagsStepId = "get-storefront-cache-tags";

// Works out the storefront cache tags of the changed records: a variant, price,
// stock level or translation becomes its product's tags, and so on.
export const getStorefrontCacheTagsStep = createStep(
  getStorefrontCacheTagsStepId,
  async (input: GetStorefrontCacheTagsStepInput, { container }) => {
    const query = container.resolve(
      ContainerRegistrationKeys.QUERY,
    ) as unknown as CacheTagsQuery;

    return new StepResponse(await getCacheTags(query, input));
  },
);
