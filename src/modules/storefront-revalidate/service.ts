import type { Logger } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import {
  MAX_TAGS_PER_REQUEST,
  sign,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  unique,
} from "../../utils";
import type {
  RevalidatePayload,
  StorefrontRevalidateModuleOptions,
} from "./types";

type InjectedDependencies = {
  logger: Logger;
};

const DEFAULT_PATH = "/api/revalidate";
const DEFAULT_TIMEOUT_MS = 10_000;

// Sends the storefront the cache tags to drop. The plugin's options
// (medusa-config.ts) arrive here as the module's options.
export default class StorefrontRevalidateModuleService {
  protected readonly logger_: Logger;
  protected readonly options_: StorefrontRevalidateModuleOptions;

  constructor(
    { logger }: InjectedDependencies,
    options: StorefrontRevalidateModuleOptions = {},
  ) {
    this.logger_ = logger;
    this.options_ = options;

    if (!this.isEnabled()) {
      this.logger_.warn(
        "Storefront revalidate: storefrontUrl or secret is not set, the storefront cache is not refreshed.",
      );
    }
  }

  isEnabled(): boolean {
    return !!(this.options_.storefrontUrl && this.options_.secret);
  }

  // Resolves with the tags sent: none when disabled or given none. Throws when
  // the storefront answers with an error or can't be reached.
  async revalidate(tags: string[]): Promise<string[]> {
    const sent = unique(tags);
    if (!this.isEnabled() || !sent.length) {
      return [];
    }

    for (let i = 0; i < sent.length; i += MAX_TAGS_PER_REQUEST) {
      await this.send({ tags: sent.slice(i, i + MAX_TAGS_PER_REQUEST) });
    }

    return sent;
  }

  protected async send(payload: RevalidatePayload): Promise<void> {
    const body = JSON.stringify(payload);
    const timestamp = Math.floor(Date.now() / 1000);
    const url = new URL(
      this.options_.path || DEFAULT_PATH,
      this.options_.storefrontUrl,
    );

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [TIMESTAMP_HEADER]: String(timestamp),
        [SIGNATURE_HEADER]: await sign(this.options_.secret!, timestamp, body),
      },
      body,
      // A hung storefront would otherwise hold the subscriber indefinitely.
      signal: AbortSignal.timeout(
        this.options_.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      ),
    });

    if (!response.ok) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Storefront revalidate: ${url} answered ${response.status} ${response.statusText}`,
      );
    }
  }
}
