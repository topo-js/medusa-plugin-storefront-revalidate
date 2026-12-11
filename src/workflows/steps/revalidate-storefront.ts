import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { STOREFRONT_REVALIDATE_MODULE } from "../../modules/storefront-revalidate";
import type StorefrontRevalidateModuleService from "../../modules/storefront-revalidate/service";

export type RevalidateStorefrontStepInput = { tags: string[] };

export const revalidateStorefrontStepId = "revalidate-storefront";

// Returns the tags sent. A failed request is retried 3 times, 30 seconds apart;
// sending a tag twice only refreshes it twice. A revalidation can't be taken
// back, so there is no compensation.
export const revalidateStorefrontStep = createStep(
  {
    name: revalidateStorefrontStepId,
    maxRetries: 3,
    retryInterval: 30,
  },
  async ({ tags }: RevalidateStorefrontStepInput, { container }) => {
    const service = container.resolve<StorefrontRevalidateModuleService>(
      STOREFRONT_REVALIDATE_MODULE,
    );

    return new StepResponse(await service.revalidate(tags));
  },
);
